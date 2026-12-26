// Starts the packaged desktop app (the files that go into the installer) and
// checks that it stays up with a page process running. desktop-smoke.mjs runs
// the source with a stock Electron, so it can't see signing, fuse or packaging
// problems, such as macOS refusing to load a badly signed framework.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const release = join(dirname(dirname(fileURLToPath(import.meta.url))), 'desktop', 'release');
const only = (dir) => { const l = readdirSync(dir); if (l.length !== 1) throw new Error(`expected one file in ${dir}, got ${l.join(', ')}`); return join(dir, l[0]); };
const exe = process.platform === 'darwin' ? only(join(release, 'mac-universal', 'local-toolbox.app', 'Contents', 'MacOS'))
  : process.platform === 'win32' ? join(release, 'win-unpacked', 'local-toolbox.exe')
  : join(release, 'linux-unpacked', 'local-toolbox');
if (!existsSync(exe)) throw new Error(`packaged app not found: ${exe}`);

const profile = mkdtempSync(join(tmpdir(), 'local-toolbox-launch-'));
const args = [`--user-data-dir=${profile}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
/** Command lines of every process that belongs to this run (they all carry the profile path). */
const commands = () => (process.platform === 'win32'
  ? execFileSync('powershell', ['-NoProfile', '-Command', 'Get-CimInstance Win32_Process | ForEach-Object { $_.CommandLine }'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  : execFileSync('ps', ['-axww', '-o', 'command='], { encoding: 'utf8', maxBuffer: 1 << 26 })).split(/\r?\n/).filter((l) => l.includes(profile));

const child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; let ended = null;
child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
child.on('error', (e) => { ended = String(e); });
child.on('exit', (code, signal) => { ended ??= `exited with ${signal ?? code}`; });
const sleep = (ms) => new Promise((r) => { setTimeout(r, ms); });

let page = false;
for (const end = Date.now() + 60_000; Date.now() < end && !ended && !page;) { await sleep(1000); page = commands().some((l) => l.includes('--type=renderer')); }
if (page) { await sleep(5000); page = commands().some((l) => l.includes('--type=renderer')); } // still there, not crash-looping
const failure = ended ?? (page ? null : 'no page process within 60 s');
if (!ended) { child.kill(); await Promise.race([new Promise((r) => { child.on('exit', r); }), sleep(5000)]); }
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }); } catch { /* a helper may still hold a file */ }
if (failure) { console.error(`✘ packaged app did not start: ${failure}\n${log.slice(-3000)}`); process.exit(1); }
console.log(`✔ packaged app starts and stays up: ${exe}`);
process.exit(0);

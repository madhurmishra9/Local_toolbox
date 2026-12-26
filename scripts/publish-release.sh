#!/usr/bin/env bash
# Attach files to the GitHub Release of the current tag, creating the release if
# needed. Works whether the tag was pushed with git (no release yet) or made on
# GitHub's "Draft a new release" page (the release already exists), and when the
# desktop and Android workflows get here at the same time.
# Usage: scripts/publish-release.sh <file>...   (needs GH_TOKEN; CI sets the rest)
set -euo pipefail
tag="${GITHUB_REF_NAME:?}"; repo="${GITHUB_REPOSITORY:?}"
cd "$(dirname "$0")/.."
version="$(sed -n 's/^  "version": "\(.*\)",$/\1/p' package.json)"
if [ "$tag" != "v$version" ]; then echo "Tag $tag doesn't match version $version in package.json" >&2; exit 1; fi
[ "$#" -gt 0 ] || { echo "No files to attach" >&2; exit 1; }
for f in "$@"; do [ -s "$f" ] || { echo "Missing or empty: $f" >&2; exit 1; }; done

notes="docs/releases/$tag.md"
[ -f "$notes" ] || { echo "Write the release notes first: $notes" >&2; exit 1; }
if ! gh release view "$tag" --repo "$repo" >/dev/null 2>&1; then
  # If the other workflow creates it first, this fails and the edit below settles it.
  gh release create "$tag" --repo "$repo" --verify-tag --title "Local Toolbox $tag" --notes-file "$notes" || true
fi
gh release edit "$tag" --repo "$repo" --title "Local Toolbox $tag" --notes-file "$notes"
gh release upload "$tag" "$@" --repo "$repo" --clobber

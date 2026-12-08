#!/usr/bin/env bash
# @title Git Clone Copy
# @description Shallow-clone a git repository and copy its files (without .git) to a destination,
# @description replacing the destination if it exists.
# @icon Download green
#
# @arg repository (custom): Git URL of the repository to clone, one of yours on GitHub or any other
# @values-from gh repo list --limit 1000 --json sshUrl,description --jq '.[] | [.sshUrl, .description // ""] | @tsv'
# @arg destination: Folder to copy the files to; replaced if it exists
# @arg branch (optional, custom): Branch or tag to clone; the default branch when skipped
# @values-from GIT_TERMINAL_PROMPT=0 git ls-remote --heads --tags --refs "$1" | awk '{ ref = $2; kind = sub("^refs/heads/", "", ref) ? "branch" : "tag"; sub("^refs/tags/", "", ref); print ref "\t" kind }'

set -euo pipefail

usage="Usage: git-clone-copy.sh <repository> <destination> [branch]"
repo="${1:?$usage}"
# Expand a leading ~ and strip a trailing slash so the safety checks below are reliable.
dest="${2:?$usage}"
dest="${dest/#\~/$HOME}"
dest="${dest%/}"
branch="${3:-}"

# Guard against catastrophic overwrites — never wipe an empty path, the FS root, or $HOME.
case "$dest" in
    "" | "/" | "$HOME") echo "Refusing to overwrite '$dest'" >&2; exit 1 ;;
esac

# Clone into a sibling temp dir so the final move is an atomic rename on the same filesystem,
# rather than a slow cp that leaves the destination missing for its entire duration.
parent=$(dirname "$dest")
mkdir -p "$parent"
tmp=$(mktemp -d "$parent/.git-clone-copy.XXXXXX")
trap 'rm -rf "$tmp"' EXIT

# Shallow clone: the history is discarded anyway, so skip fetching it.
clone_args=(--depth 1)
[[ -n "$branch" ]] && clone_args+=(--branch "$branch")
git clone "${clone_args[@]}" "$repo" "$tmp/repo"
rm -rf "$tmp/repo/.git"

rm -rf "$dest"
mv "$tmp/repo" "$dest"

count=$(find "$dest" -type f | wc -l | tr -d ' ')
echo "Done: $repo → $dest ($count files)"

#!/usr/bin/env bash
set -euo pipefail
# A glob over an empty folder expands to nothing instead of to itself.
shopt -s nullglob

# Builds the custom Raycast extensions and installs them into Tinycast, which runs Raycast
# extensions (see .docs/tinycast.md):
# - local extensions: every folder with a package.json in ~/.config/tinycast-extensions, built
#   from the work tree as it is;
# - remote extensions: the repos in its repos.txt, each built from the latest commit of its
#   default branch in a checkout of its own (separate from any dev clone under ~/repos, so an
#   update never builds or disturbs work in progress). A fork on GitHub is first synced with its
#   upstream.
# A run also uninstalls the extensions it installed earlier whose source is gone, unless an
# extension failed in it, and restarts a running Tinycast so it loads the result. Arguments name
# extensions (a local folder or a listed repo): then only those are installed, and nothing is
# uninstalled.

local_dir="$HOME/.config/tinycast-extensions"
repos_file="$local_dir/repos.txt"
checkouts_dir="${XDG_DATA_HOME:-$HOME/.local/share}/tinycast-extensions"
tinycast_extensions_dir="$HOME/Library/Application Support/com.abueammar.tinycast/extensions"
tinycast_bundle_id="com.abueammar.tinycast"

# Written into every extension this step installs: its source, the repo URL or the local folder.
# It tells them apart from store extensions, so a later run can uninstall them.
source_file=".dots-source"

# On a fresh machine this is the first SSH connection to github.com; accept its
# host key instead of stopping at a prompt (a changed key is still refused).
export GIT_SSH_COMMAND="ssh -o StrictHostKeyChecking=accept-new"
# A repo that asks for a password fails instead of waiting for one.
export GIT_TERMINAL_PROMPT=0

staging_dir="$(mktemp -d)"
trap 'rm -rf "$staging_dir"' EXIT

warn() {
  echo "Warning: $*" >&2
}

# One URL per line; # starts a comment.
read_repos() {
  local line
  if [[ ! -f "$repos_file" ]]; then
    echo "Error: $repos_file is missing" >&2
    return 1
  fi
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%%#*}"
    line="${line//[[:space:]]/}"
    if [[ -n "$line" ]]; then
      if ! repo_path "$line" >/dev/null; then
        echo "Error: '$line' in $repos_file isn't a repo URL" >&2
        return 1
      fi
      repos+=("$line")
    fi
  done <"$repos_file"
}

# owner/repo of a URL in any of git's forms (git@host:owner/repo.git, https://host/owner/repo).
repo_path() {
  local url="${1%/}" pattern='([^/:]+)[/:]([^/:]+)$'
  url="${url%.git}"
  if [[ ! "$url" =~ $pattern ]]; then
    return 1
  fi
  echo "${BASH_REMATCH[1]}/${BASH_REMATCH[2]}"
}

repo_name() {
  basename "$(repo_path "$1")"
}

checkout_path() {
  echo "$checkouts_dir/$(repo_path "$1")"
}

# owner/repo of a GitHub URL; nothing for other hosts.
github_repo() {
  local pattern='^(git@github\.com:|ssh://git@github\.com/|https://github\.com/)([^/]+/[^/]+)$'
  if [[ "${1%/}" =~ $pattern ]]; then
    echo "${BASH_REMATCH[2]%.git}"
  fi
}

# The sources of the extensions this step installs: listed repo URLs and local folders.
is_known_source() {
  local source
  for source in ${repos[@]+"${repos[@]}"} ${local_extensions[@]+"${local_extensions[@]}"}; do
    if [[ "$source" == "$1" ]]; then
      return 0
    fi
  done
  return 1
}

is_known_name() {
  local url dir
  for url in ${repos[@]+"${repos[@]}"}; do
    if [[ "$(repo_name "$url")" == "$1" ]]; then
      return 0
    fi
  done
  for dir in ${local_extensions[@]+"${local_extensions[@]}"}; do
    if [[ "$(basename "$dir")" == "$1" ]]; then
      return 0
    fi
  done
  return 1
}

# Without arguments, every extension is selected.
is_selected() {
  local name
  if ((${#selected[@]} == 0)); then
    return 0
  fi
  for name in "${selected[@]}"; do
    if [[ "$name" == "$1" ]]; then
      return 0
    fi
  done
  return 1
}

# Set once gh turned out to be missing or logged out, so that is reported only once.
gh_unusable=false

# Syncs a fork's default branch with its upstream's on GitHub, like its "Sync fork" button (gh
# calls the same merge-upstream API): GitHub fast-forwards the branch, or adds a merge commit when
# the fork has commits of its own, so it never discards them. When they conflict with the
# upstream's, the sync fails and the fork is installed as it is.
sync_fork() {
  local repo parent gh_status=0

  repo="$(github_repo "$1")"
  if [[ -z "$repo" || "$gh_unusable" == true ]]; then
    return 0
  fi
  if ! command -v gh >/dev/null; then
    warn "gh isn't installed, so forks aren't synced with their upstream"
    gh_unusable=true
    return 0
  fi

  parent="$(gh repo view "$repo" --json parent --jq '.parent // empty | .owner.login + "/" + .name' 2>"$staging_dir/gh-error")" ||
    gh_status=$?
  # gh exits 4 when it isn't logged in.
  if ((gh_status == 4)); then
    warn "gh isn't logged in, so forks aren't synced with their upstream: run 'gh auth login'"
    gh_unusable=true
    return 0
  fi
  if ((gh_status != 0)); then
    warn "can't tell whether $repo is a fork, so it isn't synced with an upstream: $(<"$staging_dir/gh-error")"
    return 0
  fi
  if [[ -z "$parent" ]]; then
    return 0
  fi

  echo "Syncing the fork $repo with $parent..."
  if ! gh repo sync "$repo"; then
    warn "could not sync $repo with $parent, so the fork is installed as it is. Sync it on GitHub (resolve the conflicts there), then run this step again."
  fi
}

# Resets onto the tip of the remote's default branch instead of merging, so a rewritten
# history or a renamed default branch still ends on the latest commit.
sync_checkout() {
  local url="$1" checkout="$2"

  if [[ ! -d "$checkout/.git" ]]; then
    rm -rf "$checkout" && git clone --quiet "$url" "$checkout"
    return
  fi

  git -C "$checkout" remote set-url origin "$url" &&
    git -C "$checkout" fetch --quiet origin HEAD &&
    git -C "$checkout" reset --quiet --hard FETCH_HEAD &&
    git -C "$checkout" clean --quiet -ffdx
}

uninstall_extensions_from() {
  local source="$1" dir

  for dir in "$tinycast_extensions_dir"/*/; do
    if [[ -f "$dir$source_file" && "$(<"$dir$source_file")" == "$source" ]]; then
      rm -rf "${dir%/}" || return 1
    fi
  done
}

# Builds the extension in folder $1 and installs it into Tinycast, with $2 as its source.
# Called in a condition, where errexit is off, so every step checks its own result.
build_and_install() {
  local dir="$1" source="$2"
  local name dir_name build_dir installed_source

  # Tinycast keeps an extension in a folder named after its manifest name, with "/" turned
  # into "-" (what its own "Add from folder" does), and loads package.json, the built
  # <command>.js files, assets/ and a bundled node_modules/ from it: the layout of `ray build`.
  name="$(node -p 'require(process.argv[1]).name' "$dir/package.json")" || return 1
  if [[ -z "$name" || "$name" == undefined ]]; then
    echo "Error: $dir/package.json has no name" >&2
    return 1
  fi
  dir_name="${name//\//-}"
  build_dir="$staging_dir/$dir_name"

  # Otherwise two sources of one extension would replace each other on every run.
  if [[ -f "$tinycast_extensions_dir/$dir_name/$source_file" ]]; then
    installed_source="$(<"$tinycast_extensions_dir/$dir_name/$source_file")" || return 1
    if [[ "$installed_source" != "$source" ]] && is_known_source "$installed_source"; then
      echo "Error: $source and $installed_source both build the Tinycast extension $name; keep one of them" >&2
      return 1
    fi
  fi

  # --ignore-scripts: the dependencies' install scripts are third-party code that ray build
  # doesn't need.
  if ! (
    cd "$dir" &&
      npm ci --ignore-scripts --no-audit --no-fund &&
      ./node_modules/.bin/ray build --non-interactive -e dist -o "$build_dir"
  ); then
    echo "Error: could not build $source" >&2
    return 1
  fi
  printf '%s\n' "$source" >"$build_dir/$source_file" || return 1

  # Also removes a build installed under the extension's earlier manifest name.
  uninstall_extensions_from "$source" &&
    rm -rf "${tinycast_extensions_dir:?}/${dir_name:?}" &&
    mv "$build_dir" "$tinycast_extensions_dir/$dir_name"
}

# Builds in the folder itself, so its node_modules also serves `dots check` and the editor.
install_local_extension() {
  echo "Building the Tinycast extension in $1..."
  build_and_install "$1" "$1"
}

install_remote_extension() {
  local url="$1" checkout

  checkout="$(checkout_path "$url")"
  echo "Updating the Tinycast extension from $url..."
  sync_fork "$url"
  if ! sync_checkout "$url" "$checkout"; then
    echo "Error: could not fetch $url" >&2
    if [[ "$url" != https://* ]]; then
      # On a fresh Mac, the terminal that ran .init.sh has neither Homebrew nor ~/.bin on its
      # PATH; a new one gets both from ~/.zprofile.
      echo "Private repos need 1Password's SSH agent: unlock 1Password, turn on Settings → Developer → SSH agent, then run 'dots init' or this step again in a new terminal." >&2
    fi
    return 1
  fi
  echo "Building $(git -C "$checkout" log -1 --format='%h (%cs)')..."
  build_and_install "$checkout" "$url"
}

# Only the folder goes: Tinycast keeps the extension's preferences and data.
uninstall_removed_extensions() {
  local dir source

  for dir in "$tinycast_extensions_dir"/*/; do
    if [[ -f "$dir$source_file" ]]; then
      source="$(<"$dir$source_file")" || return 1
      if ! is_known_source "$source"; then
        echo "Uninstalling the Tinycast extension from $source..."
        rm -rf "${dir%/}" || return 1
      fi
    fi
  done
}

# Checkouts live in <owner>/<repo>. A checkout directly in the folder is one of an earlier
# version of this step, which named them after the repo only.
remove_unused_checkouts() {
  local owner_dir checkout url listed kept

  for owner_dir in "$checkouts_dir"/*/; do
    if [[ -d "$owner_dir.git" ]]; then
      rm -rf "${owner_dir%/}" || return 1
      continue
    fi
    kept=false
    for checkout in "$owner_dir"*/; do
      listed=false
      for url in ${repos[@]+"${repos[@]}"}; do
        if [[ "$(checkout_path "$url")" == "${checkout%/}" ]]; then
          listed=true
        fi
      done
      if [[ "$listed" == true ]]; then
        kept=true
      else
        rm -rf "${checkout%/}" || return 1
      fi
    done
    if [[ "$kept" == false ]]; then
      rm -rf "${owner_dir%/}" || return 1
    fi
  done
}

# Tinycast loads extensions only at launch and when Settings → Extensions opens.
restart_tinycast() {
  if ! pgrep -xq Tinycast; then
    return 0
  fi

  echo "Restarting Tinycast..."
  if ! osascript -e "tell application id \"$tinycast_bundle_id\" to quit"; then
    echo "Error: could not quit Tinycast; restart it to load the updated extensions." >&2
    return 1
  fi
  for _ in {1..50}; do
    if ! pgrep -xq Tinycast; then
      open -g -b "$tinycast_bundle_id"
      return
    fi
    sleep 0.2
  done
  echo "Error: Tinycast didn't quit within 10 seconds; restart it to load the updated extensions." >&2
  return 1
}

selected=("$@")
repos=()
read_repos
local_extensions=()
for dir in "$local_dir"/*/; do
  if [[ -f "${dir}package.json" ]]; then
    local_extensions+=("${dir%/}")
  fi
done

for name in ${selected[@]+"${selected[@]}"}; do
  if ! is_known_name "$name"; then
    echo "Error: no Tinycast extension named $name: neither a folder in $local_dir nor a repo in $repos_file" >&2
    exit 1
  fi
done

mkdir -p "$checkouts_dir" "$tinycast_extensions_dir"

# One failing extension (a broken build, a locked 1Password) doesn't hold back the others. Local
# extensions go first: they need no SSH agent, which a fresh machine doesn't have yet.
failures=0
for dir in ${local_extensions[@]+"${local_extensions[@]}"}; do
  if is_selected "$(basename "$dir")" && ! install_local_extension "$dir"; then
    failures=$((failures + 1))
  fi
done
for url in ${repos[@]+"${repos[@]}"}; do
  if is_selected "$(repo_name "$url")" && ! install_remote_extension "$url"; then
    failures=$((failures + 1))
  fi
done

status=0
if ((${#selected[@]} == 0)); then
  # A failed build or clone leaves the old build installed, and its source may no longer be
  # listed (a repos.txt URL changed from SSH to HTTPS, a repo became a local folder): uninstalling
  # it would leave no build at all. Unused checkouts still go: they belong to repos no longer
  # listed, never to one that failed.
  if ((failures == 0)); then
    uninstall_removed_extensions || status=1
  else
    warn "an extension failed, so no installed extension is uninstalled in this run"
  fi
  remove_unused_checkouts || status=1
fi
restart_tinycast || status=1
if ((failures > 0)); then
  echo "Error: $failures Tinycast extension(s) failed to install" >&2
  status=1
fi
exit "$status"

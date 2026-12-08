#!/usr/bin/env bash
set -euo pipefail
# A glob over an empty folder expands to nothing instead of to itself.
shopt -s nullglob

# Custom Raycast extensions, built from source and installed into Tinycast, which runs Raycast
# extensions. Each repo gets its own checkout managed by this script (separate from any dev
# clone under ~/repos), so an update never builds or disturbs work in progress. Every run
# installs the latest commit of each repo's default branch, uninstalls the extensions whose
# repo left this list, and restarts a running Tinycast so it loads the result.

extensions=(
  "git@github.com:lonetis/reponizer.git"
  "git@github.com:lonetis/raycast-extension-pull-window.git"
  "git@github.com:lonetis/tinycast-scripts.git"
)

checkouts_dir="${XDG_DATA_HOME:-$HOME/.local/share}/tinycast-extensions"
tinycast_extensions_dir="$HOME/Library/Application Support/com.abueammar.tinycast/extensions"
tinycast_bundle_id="com.abueammar.tinycast"

# Written into every extension this script installs: it tells them apart from store
# extensions and records their repo, so a later run can uninstall them.
source_file=".dots-source"

# On a fresh machine this is the first SSH connection to github.com; accept its
# host key instead of stopping at a prompt (a changed key is still refused).
export GIT_SSH_COMMAND="ssh -o StrictHostKeyChecking=accept-new"

staging_dir="$(mktemp -d)"
trap 'rm -rf "$staging_dir"' EXIT

checkout_path() {
  echo "$checkouts_dir/$(basename "$1" .git)"
}

is_listed() {
  local url
  for url in "${extensions[@]}"; do
    if [[ "$url" == "$1" ]]; then
      return 0
    fi
  done
  return 1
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
  local url="$1" dir

  for dir in "$tinycast_extensions_dir"/*/; do
    if [[ -f "$dir$source_file" && "$(<"$dir$source_file")" == "$url" ]]; then
      rm -rf "${dir%/}" || return 1
    fi
  done
}

# Called in a condition, where errexit is off, so every step checks its own result.
install_extension() {
  local url="$1"
  local checkout name dir_name build_dir

  checkout="$(checkout_path "$url")"
  echo "Updating Tinycast extension from $url..."

  if ! sync_checkout "$url" "$checkout"; then
    echo "Error: could not fetch $url" >&2
    echo "Private repos need the 1Password SSH agent: unlock 1Password, enable Settings → Developer → SSH agent, then re-run 'yadm bootstrap'." >&2
    return 1
  fi
  echo "Building $(git -C "$checkout" log -1 --format='%h (%cs)')..."

  # Tinycast keeps an extension in a folder named after its manifest name, with "/" turned
  # into "-" (what its own "Add from folder" does), and loads package.json, the built
  # <command>.js files, assets/ and a bundled node_modules/ from it: the layout of `ray build`.
  name="$(node -p 'require(process.argv[1]).name' "$checkout/package.json")" || return 1
  dir_name="${name//\//-}"
  build_dir="$staging_dir/$dir_name"

  if ! (
    cd "$checkout" &&
      npm ci --no-audit --no-fund &&
      ./node_modules/.bin/ray build --non-interactive -e dist -o "$build_dir"
  ); then
    echo "Error: could not build $url" >&2
    return 1
  fi
  printf '%s\n' "$url" >"$build_dir/$source_file" || return 1

  # Also removes a build installed under the extension's earlier manifest name.
  uninstall_extensions_from "$url" &&
    rm -rf "${tinycast_extensions_dir:?}/${dir_name:?}" &&
    mv "$build_dir" "$tinycast_extensions_dir/$dir_name"
}

uninstall_removed_extensions() {
  local dir url checkout listed

  for dir in "$tinycast_extensions_dir"/*/; do
    if [[ ! -f "$dir$source_file" ]]; then
      continue
    fi
    url="$(<"$dir$source_file")"
    if ! is_listed "$url"; then
      echo "Uninstalling Tinycast extension from $url..."
      rm -rf "${dir%/}"
    fi
  done

  for checkout in "$checkouts_dir"/*/; do
    checkout="${checkout%/}"
    listed=false
    for url in "${extensions[@]}"; do
      if [[ "$(checkout_path "$url")" == "$checkout" ]]; then
        listed=true
      fi
    done
    if [[ "$listed" == false ]]; then
      rm -rf "$checkout"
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

mkdir -p "$checkouts_dir" "$tinycast_extensions_dir"

# One failing repo (a locked 1Password, a broken build) doesn't hold back the others.
failures=0
for url in "${extensions[@]}"; do
  if ! install_extension "$url"; then
    failures=$((failures + 1))
  fi
done

uninstall_removed_extensions
restart_tinycast

if ((failures > 0)); then
  echo "Error: $failures Tinycast extension(s) failed to install" >&2
  exit 1
fi

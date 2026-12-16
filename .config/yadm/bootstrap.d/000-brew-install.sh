#!/usr/bin/env bash
set -euo pipefail

# Homebrew and git-crypt first: step 001 unlocks the repo with git-crypt, and every later
# step that installs software needs Homebrew. .init.sh installs both already; this covers a
# `yadm bootstrap` run without them. The runner puts /opt/homebrew/bin on PATH, so the later
# steps find what this step installs.
brew="/opt/homebrew/bin/brew"

if [[ ! -x "$brew" ]]; then
  # Downloaded first: a failed curl inside the argument wouldn't stop errexit, and
  # `bash -c ""` would succeed without installing anything.
  installer="$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || {
    echo "Error: could not download the Homebrew installer" >&2
    exit 1
  }
  NONINTERACTIVE=1 /bin/bash -c "$installer"
  if [[ ! -x "$brew" ]]; then
    echo "Error: $brew not found after installing Homebrew" >&2
    exit 1
  fi
fi

if ! command -v git-crypt >/dev/null 2>&1; then
  "$brew" install git-crypt
fi

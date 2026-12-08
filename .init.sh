#!/usr/bin/env bash
set -euo pipefail

# Clone over HTTPS (no SSH key needed on a fresh machine), then switch the remote to SSH
# before bootstrap, so a failing step can't leave it on HTTPS and future pulls and pushes
# use the 1Password SSH agent.
DOTS_REPO_HTTPS="https://github.com/lonetis/dots.git"
DOTS_REPO_SSH="git@github.com:lonetis/dots.git"

# Checked by path, not on PATH: a fresh shell doesn't have Homebrew on PATH yet, even when
# an earlier, interrupted run installed it.
BREW="/opt/homebrew/bin/brew"

if [[ ! -x "$BREW" ]]; then
  echo "Installing Homebrew..."
  /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
else
  echo "Homebrew already installed."
fi

if [[ ! -x "$BREW" ]]; then
  echo "Error: $BREW not found after installing Homebrew." >&2
  exit 1
fi
eval "$("$BREW" shellenv)"

if ! command -v yadm >/dev/null 2>&1; then
  echo "Installing yadm..."
  brew install yadm
else
  echo "yadm already installed."
fi

if ! command -v git-crypt >/dev/null 2>&1; then
  echo "Installing git-crypt..."
  brew install git-crypt
else
  echo "git-crypt already installed."
fi

YADM_REPO="${XDG_DATA_HOME:-$HOME/.local/share}/yadm/repo.git"

if [[ -d "$YADM_REPO" ]]; then
  echo "Dotfiles already cloned, pulling latest..."
  yadm pull
else
  echo "Cloning dotfiles from ${DOTS_REPO_HTTPS}..."
  yadm clone --no-bootstrap "${DOTS_REPO_HTTPS}"
  echo "Switching remote to SSH (${DOTS_REPO_SSH})..."
  yadm remote set-url origin "${DOTS_REPO_SSH}"
fi

echo "Running bootstrap..."
yadm bootstrap

echo "Done."

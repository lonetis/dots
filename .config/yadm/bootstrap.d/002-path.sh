#!/usr/bin/env bash
set -euo pipefail

# PATH for programs that macOS starts outside a login shell and that therefore never read
# ~/.zprofile. Keep the order in sync with .zprofile.
path="/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$HOME/.local/bin:$HOME/.bin"

# Under the runner, `sudo -A` authenticates through its SUDO_ASKPASS helper, even right after
# brew (step 000) has reset the sudo timestamp. Run on its own, the step has no helper, where
# -A would fail, so it uses plain `sudo`, which prompts on the terminal.
as_root() {
  if [[ -n "${SUDO_ASKPASS:-}" ]]; then
    sudo -A "$@"
  else
    sudo "$@"
  fi
}

# Apps started by launchd, e.g. Tinycast, whose script commands run `bash`, `http`, `wg` and
# `node` from Homebrew. Without it they get /usr/bin:/bin:/usr/sbin:/sbin. Applies after a reboot.
as_root launchctl config user path "$path"

# Karabiner-Elements reads the PATH for its shell commands (omniwmctl, node, ~/.bin) from this
# file instead.
karabiner_dir="/Library/Application Support/org.pqrs/config"
as_root install -d -o root -g wheel -m 755 "$karabiner_dir"
printf 'PATH=%s\n' "$path" | as_root tee "$karabiner_dir/karabiner_environment" >/dev/null
as_root chown root:wheel "$karabiner_dir/karabiner_environment"
as_root chmod 644 "$karabiner_dir/karabiner_environment"

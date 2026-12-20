# Bootstrap

Sets up a Mac from scratch, or brings an existing one up to date: Homebrew, yadm, the dotfiles, all software, macOS settings, the Dock and apps built from source.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.init.sh` | yes | manual | `bash -c "$(curl …)"` installer: Homebrew, yadm, git-crypt, clone, then bootstrap |
| `.config/yadm/bootstrap` | yes | manual | Asks for the admin password once, then runs `bootstrap.d/*.sh` |
| `.config/yadm/bootstrap.d/NNN-*.sh` | yes | manual | One idempotent step per file, run in sort order |
| `~/.git-crypt` | no | manual | The git-crypt key; step `001` unlocks the repo with it ([yadm.md](yadm.md)) |
| launchd's user PATH (`/private/var/db/com.apple.xpc.launchd/config/user.plist`) | no | bootstrap | PATH for apps started by launchd, written by step `002` |
| `/Library/Application Support/org.pqrs/config/karabiner_environment` | no | bootstrap | PATH for Karabiner's shell commands, written by step `002` ([karabiner.md](karabiner.md)) |
| `NSWindowShouldDragOnGesture`, `NSAutomaticWindowAnimationsEnabled` (`defaults read -g`) | no | bootstrap | Global defaults written by step `003` |
| The Dock's preferences (`defaults read com.apple.dock`) | no | bootstrap | Rewritten by step `020`; changes made in the Dock last until the next run |
| `~/.codex/config.toml` | no | Codex | Step `021` merges the [Codex defaults](codex.md) into the local config |
| Tinycast's custom extensions and step `031`'s working folders | no | bootstrap | Listed in [tinycast.md](tinycast.md) |

| Step | Does |
|---|---|
| `000-brew-install.sh` | Installs Homebrew and git-crypt if missing, before anything that needs them |
| `001-git-crypt.sh` | Unlocks git-crypt with `~/.git-crypt`; skipped when already unlocked |
| `002-path.sh` | PATH for programs started outside a shell: launchd's user PATH (apps like Tinycast) and Karabiner's `karabiner_environment` |
| `003-defaults.sh` | `defaults write`: ⌃⌘-drag moves windows, no window animations |
| `011-brew-update.sh` | `brew update` |
| `012-brew-bundle.sh` | `brew bundle install --global`, then `brew bundle cleanup --global --force`, which **uninstalls everything not in `.Brewfile`** |
| `013-brew-cleanup.sh` | `brew cleanup --prune=all`, `brew autoremove` |
| `020-dock.sh` | Rebuilds the Dock with `dockutil`, leaving out (with a warning) apps that aren't installed and the Downloads folder until iCloud Drive has synced it |
| `021-codex.sh` | Applies GPT-6.3 Astra, `xhigh`, YOLO mode and the [Codex status line](codex.md) through the Codex app server |
| `030-omniwm-helper.sh` | Runs `npm ci` in `karabiner-config`, then builds the OmniWM helper, which isn't tracked, see [omniwm.md](omniwm.md#helper) |
| `031-tinycast-extensions.sh` | Builds and installs the custom Raycast extensions into Tinycast: the local ones in `~/.config/tinycast-extensions` and the repos in its `repos.txt`, syncing forks with their upstream; uninstalls removed ones and restarts Tinycast, see [tinycast.md](tinycast.md) |

## How it works

- The README runs `.init.sh` with `bash -c "$(curl …)"`, not through a pipe: with a piped stdin, the Homebrew installer runs non-interactively and can't ask for the sudo password. `dots init` runs it the same way. On a fresh machine it clones over HTTPS (no SSH key yet) and switches `origin` to SSH; on an existing machine it runs `yadm pull`. Then it runs `yadm bootstrap`, so a failing step can be fixed and rerun with `dots init` without leaving `origin` on HTTPS.
- `bootstrap` asks for the admin password once, validates it and exports a `SUDO_ASKPASS` helper that reads it from a private temporary file. Homebrew and the steps (`sudo -A`) authenticate through the helper, so they don't prompt even right after brew has reset the sudo timestamp, which it does before it first needs sudo. A background loop also refreshes the timestamp every minute, for programs that call plain `sudo`.
- It puts Homebrew's directories on PATH, so the steps after `000` find a Homebrew installed there, then runs every `bootstrap.d/*.sh` in sort order and stops at the first failing step, including one that isn't executable or whose name doesn't start with a number.
- Steps from `020` on get no sudo: before the first of them, `bootstrap` stops the refresh loop, deletes the password file and the helper, unsets `SUDO_ASKPASS` and clears the sudo timestamp (`sudo -K`). Some of them run third-party code (npm install scripts), which must not get the password.
- Steps `000–009` cover prerequisites and system settings, `010–019` Homebrew packages, `020–029` the Dock and app settings, and `030–039` apps built from source.
- `002-path.sh` holds the one PATH for GUI contexts. launchd's user PATH (`launchctl config user path`) applies after a reboot; Karabiner reads its file at once.
- `020-dock.sh` checks each app and the iCloud Drive Downloads folder before adding it, because `dockutil` adds a missing one as a dead `?` icon.
- `030` runs before `031` because `031` needs 1Password's SSH agent for private repos, which a fresh machine doesn't have on the first run. `030` doesn't need the agent, so the helper is built even when `031` fails.

## Changing it

- Add a step as `bootstrap.d/NNN-name.sh` in the matching range. Start it with `#!/usr/bin/env bash` and `set -euo pipefail`, make it idempotent (it runs again on every `dots init`) and executable (git tracks the mode), then stage it. A step that needs root goes below `020` and runs its root commands through `sudo -A` when `SUDO_ASKPASS` is set (under the runner) and plain `sudo` otherwise (run on its own, without the helper, where `-A` fails): copy `as_root` from `002-path.sh`.
- `.init.sh` and everything in `.config/yadm/` run under macOS's `/bin/bash` 3.2 on a fresh machine, before Homebrew's bash exists: no associative arrays, `mapfile` or `${var,,}`. Expand arrays that can be empty as `${arr[@]+"${arr[@]}"}` (or check `${#arr[@]}` first) and give optional variables a default (`${1:-}`): under 3.2, an unbound-variable error in a script with an EXIT trap exits 0, so a broken step looks like it succeeded.
- Agents never run `yadm bootstrap` or `dots init`, and run a single step only when the user asks. They prompt for the sudo password (`002`), uninstall software (`012`), rebuild the Dock (`020`) and restart Tinycast (`031`).

## Per-machine setup

- The git-crypt key at `~/.git-crypt` before the first run ([yadm.md](yadm.md)).
- Sign in to the App Store before `brew bundle` installs the `mas` apps.
- Sign in to iCloud Drive: the Dock's Downloads stack is iCloud Drive's `Downloads` folder, which step `020` leaves out until it exists.
- Step `031` fetches the private repos in `repos.txt` over SSH through 1Password's agent, and 1Password is installed only by step `012`, so on the first run `031` fails. Sign in to 1Password and turn on Settings → Developer → SSH agent ([ssh.md](ssh.md)). Then open a new terminal window, which puts Homebrew and `dots` on PATH (the shell that ran the installer has neither), and run `gh auth login` (syncing forks with their upstream needs it) and `dots init`.
- Install Rex (`/Applications/Rex.app`, Hyper + d) by hand: Homebrew has no cask for it. Step `020` leaves it out of the Dock until it's there.
- Everything else that bootstrap can't do is listed in the doc of each component.

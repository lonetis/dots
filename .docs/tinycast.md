# Tinycast

[Tinycast](https://tinycast.dev) (`cask "tinycast"`, bundle ID `com.abueammar.tinycast`) is the launcher. It runs Raycast extensions, among them the custom Tinycast Scripts extension, which runs the scripts in `.config/tinycast-scripts`.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/tinycast/settings.json` | yes | app | Tinycast's "Sync settings file": preferences, aliases of apps, commands and system actions, window management |
| `.config/tinycast-scripts/*.sh` | yes | manual | Scripts, one self-contained executable each, listed and run by the Tinycast Scripts extension |
| `.config/yadm/bootstrap.d/030-tinycast-extensions.sh` | yes | manual | Builds, installs and uninstalls custom extensions, then restarts Tinycast |
| `~/Library/Application Support/com.abueammar.tinycast/` | no | app | Installed extensions, snippets, quicklinks, notes, clipboard history; each custom extension's folder also holds `.dots-source`, its repo URL, written by bootstrap |
| Tinycast's preferences (`defaults read com.abueammar.tinycast`) | no | app | Custom commands, in `customCommands` (none at the moment: the scripts run through the Tinycast Scripts extension) |
| `~/.local/share/tinycast-extensions/` | no | bootstrap | Checkouts of the custom extensions |
| `~/.cache/burp-chrome/`, `~/.local/share/burp-chrome/profiles/` | no | app | `burp-chrome.sh`: Burp's CA, and the persistent Chrome profiles |
| `/tmp/pk-passkeys-tools-cache/`, `/tmp/pk-*` | no | app | `passkeys-tools.sh`: the Chrome for Testing download, and each run's profile, wiped when its browser closes |

## How it works

- `settings.json` is turned on in Settings → Backup → Settings File. Tinycast rewrites it whenever a setting changes, and applies edits to it at once. It can't turn on features that need consent (Extensions, Snippets, Calendar, …).
- Deeplinks: `tinycast://` opens the launcher (a second link doesn't close it, unlike a hotkey), `tinycast://command/<id>` runs a built-in command and `tinycast://extensions/<author>/<extension>/<command>` an extension command. "Copy Deeplink" (⇧⌘C) in the launcher shows any row's link. Karabiner opens them with `open -g` ([karabiner.md](karabiner.md)). Tinycast asks once before it runs a link that carries text (`fallbackText`), and it also claims `raycast://` links.
- Shortcuts are Karabiner bindings in `rules/tinycast.ts` that open deeplinks ([karabiner.md](karabiner.md)): ⌃⌥ plus `d` folders, `f` files, `m` menu items, `s` screenshots, `z` Zotero, `e` emoji, `r` and `c` Reponizer, `t` scripts. The launcher is the exception, because only a hotkey also closes it: Tinycast's Show Launcher (Settings → General) is ⌃⌥⇧⌘F19, a combo no keyboard has, and Karabiner sends it for left ⌘Space. Tinycast binds no other hotkeys.
- Store extensions are installed in Settings → Extensions, which searches the Raycast Store; Tinycast records each one's store commit in `extension-versions.json`. Bindings use Folder Search (`GastroGeek/folder-search`), Zotero (`reckoning-dev/zotero`) and Downloads Manager (`thomas/downloads-manager`) for screenshots: Tinycast's file search lists a folder but doesn't show its images, and Downloads Manager's grid layout does, so its folder is set to the screenshots folder.
- Custom extensions live in their own repos, and bootstrap step `030` installs them. Tinycast's own Install from GitHub keeps neither the source nor a version, so it can't update what it installed.
  - The step fetches each checkout, resets it hard onto the tip of the remote's default branch (so rewritten history and a renamed default branch still update), and builds it with `ray build` into `~/Library/Application Support/com.abueammar.tinycast/extensions/<manifest name>`: every run installs the latest commit of each default branch.
  - It writes the repo URL into the build's `.dots-source`, which tells its extensions apart from store ones. A folder whose URL left `extensions` is uninstalled (only the folder; its preferences and data under `extension-data/`, `extension-support/` and `extension-commands.json` stay), and so is a folder left under an earlier manifest name.
  - One failing repo doesn't stop the others; the step still fails at the end. Tinycast loads extensions only at launch and when Settings → Extensions opens, so the step then quits a running Tinycast and opens it again.
- Scripts: the Tinycast Scripts extension (⌃⌥T, `rules/tinycast.ts`) lists the executables in `.config/tinycast-scripts` and reads the metadata header of each, every time it opens (⌘R reads them again). The header format, all shortcuts and the extension's preferences are in the extension's README.
  - Running one asks for each argument in turn: its listed values, the values its `@values-from` command prints, a typed value, Skip for an optional one, a password field for a secret one. The last used values come first, so ↵ on every step repeats the last run.
  - It then executes the file itself in `~` with the values as positional arguments and streams its output. Hiding Tinycast doesn't stop a running script, but its end then goes unreported.
- Settings → Commands → Import Raycast Scripts isn't used: it reads `@raycast.*` headers, which the scripts no longer have, and copies them once into `customCommands`, so its commands never followed header changes.
- Commands run with launchd's PATH, which [bootstrap](bootstrap.md) step `002` sets to include Homebrew (bash 5, `http`, `wg`, `node`).

## Changing it

- Change preferences in Tinycast; review and stage the rewritten `settings.json`.
- Bind shortcuts in Karabiner, never in Tinycast: copy the row's deeplink and add it to `rules/tinycast.ts`.
- To add a custom extension, public or private, append its SSH URL to `extensions` in `030-tinycast-extensions.sh`. To remove one, delete its URL: the next run uninstalls it and deletes its checkout.
- To update the custom extensions, run step `030` again: `~/.config/yadm/bootstrap.d/030-tinycast-extensions.sh` (`dots init` runs it too). It rebuilds every extension and restarts Tinycast if it's running.
- New scripts follow the existing ones:
  - A metadata header: the comment lines right after the shebang, up to the first line that isn't a comment. The extension flags a script whose header it can't parse, and won't run it.
    - `@title`, `@description` (repeat it for more lines), `@icon <Raycast icon name or emoji> [color]`, and `@output hud` for quick scripts that should close Tinycast and flash their last output line.
    - One `@arg <name> [(optional, custom, secret)]: <description>` per positional argument, each followed by its `@value <value> <description>` lines and at most one `@values-from <command>`. An argument with values accepts only those unless it's `custom`.
    - `@values-from` is a shell command, run when the argument's step opens, that prints one value per line, optionally followed by a tab and a description. `$1`, `$2`, … in it are the values picked before, as in the script: `git-clone-copy.sh` lists your GitHub repositories with `gh` and then the branches of the picked one.
  - `set -euo pipefail`, required commands checked up front, clear errors on stderr.
  - Configuration **only** from environment variables, each with an inline default and a short comment, e.g. `proxy="${BURP_PROXY:-127.0.0.1:8080}"  # Burp proxy listener`. Caches go to `~/.cache/<name>`, persistent data to `~/.local/share/<name>`, never into this folder. A large download that is cheap to fetch again may go to `/tmp`, which macOS clears at reboot, like the ~170 MB Chrome for Testing of `passkeys-tools.sh`.
  - Read arguments by position. A required one fails with its usage (`username="${1:?Usage: entra-user-lookup.sh <username>}"`); a skipped optional one arrives as an empty string (`"${2:-default}"`). Validate a choice with the script's own `choose` function too, since the terminal bypasses the header: it also takes any unique prefix in any case.
  - Stay executable: the extension runs the file itself, so its shebang picks the interpreter.
  - Pass `dots check`, which lints them with shellcheck and checks that they're executable.
  - One self-contained script each: no shared libraries or helper files; embedded helper code (JavaScript, …) stays in a heredoc.

## Per-machine setup

- Turn on the settings file (Settings → Backup → Settings File). With the file already present, Tinycast asks whether to import or replace it: import.
- Turn on Extensions, Snippets, Calendar and the other consent-gated features.
- Install the store extensions the bindings use: Folder Search, Zotero and Downloads Manager. Set Downloads Manager's Downloads Folder to `~/Documents/Screenshots` (the `location` in `defaults read com.apple.screencapture`) and its Downloads Layout (a preference of Manage Downloads) to Grid.

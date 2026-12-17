# Tinycast

[Tinycast](https://tinycast.dev) (`cask "tinycast"`, bundle ID `com.abueammar.tinycast`) is the launcher. It runs Raycast extensions: store extensions, installed in Tinycast, and custom extensions, which bootstrap step `031` builds from the folders in `.config/tinycast-extensions` and from the repos in its `repos.txt`. One of them, Tinycast Scripts, runs the scripts in `.config/tinycast-scripts` ([tinycast-scripts.md](tinycast-scripts.md)).

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/tinycast/settings.json` | yes | app | Tinycast's "Sync settings file": preferences, aliases of apps, commands and system actions, window management |
| `.config/tinycast-extensions/<name>/` | yes | manual | A local custom extension: one folder with a `package.json` each, Tinycast Scripts ([tinycast-scripts.md](tinycast-scripts.md)) and Karabiner Shortcuts ([karabiner-shortcuts.md](karabiner-shortcuts.md)) |
| `.config/tinycast-extensions/<name>/node_modules/` | no | npm | A local extension's dependencies, installed by step `031` or `npm ci`; `dots check` needs them |
| `.config/tinycast-extensions/repos.txt` | yes | manual | The remote custom extensions: one git URL per line |
| `.config/yadm/bootstrap.d/031-tinycast-extensions.sh` | yes | manual | Builds, installs and uninstalls the custom extensions, then restarts Tinycast |
| `~/.local/share/tinycast-extensions/<owner>/<repo>/` | no | bootstrap | Step `031`'s checkout of each remote extension |
| `~/Library/Application Support/com.abueammar.tinycast/` | no | Tinycast | Snippets, quicklinks, notes, clipboard history, store extensions in `extensions/`, the store commit of each in `extension-versions.json` |
| `~/Library/Application Support/com.abueammar.tinycast/extensions/<manifest name>/` with `.dots-source` | no | bootstrap | A custom extension as step `031` built it; `.dots-source` holds its source, the repo URL or the local folder |
| `~/Library/Application Support/com.abueammar.tinycast/extension-data/<manifest name>.json`, `extension-support/<manifest name>/`, `extension-commands.json` | no | Tinycast | Each extension's preferences, LocalStorage (such as Tinycast Scripts' recent argument values) and support files, kept when the extension is uninstalled |
| Tinycast's preferences (`defaults read com.abueammar.tinycast`) | no | Tinycast | The Show Launcher hotkey, the deeplinks allowed to carry text (`allowedDeepLinks`) and custom commands (`customCommands`, none at the moment) |

## How it works

- `settings.json` is turned on in Settings → Backup → Settings File. Tinycast rewrites it whenever a setting changes, and applies edits to it at once. It can't turn on features that need consent (Extensions, Snippets, Calendar, …).
- Deeplinks: `tinycast://` opens the launcher (a second link doesn't close it, unlike a hotkey), `tinycast://command/<id>` runs a built-in command and `tinycast://extensions/<author>/<name>/<command>` an extension command, by the `author` and `name` of the extension's manifest. "Copy Deeplink" (⇧⌘C) in the launcher shows any row's link. Karabiner opens them with `open -g` ([karabiner.md](karabiner.md)). Tinycast asks once before it runs a link that carries text (`fallbackText`), and it also claims `raycast://` links.
- Shortcuts are Karabiner bindings in `rules/tinycast.ts` that open deeplinks ([karabiner.md](karabiner.md)): ⌃⌥ plus `d` folders, `f` files, `m` menu items, `s` screenshots, `z` Zotero, `e` emoji, `r`, `p` and `c` Reponizer, `t` scripts, `k` Karabiner shortcuts, and left ⌘⌥Space clipboard history. The launcher is the exception, because only a hotkey also closes it: Tinycast's Show Launcher (Settings → General) is ⌃⌥⇧⌘F19, a combo no keyboard has, and Karabiner sends it for left ⌘Space. Tinycast binds no other hotkeys.
- Store extensions are installed in Settings → Extensions, which searches the Raycast Store. Bindings use Folder Search (`GastroGeek/folder-search`), Zotero (`reckoning-dev/zotero`) and Downloads Manager (`thomas/downloads-manager`) for screenshots: Tinycast's file search lists a folder but doesn't show its images, and Downloads Manager's grid layout does, so its folder is set to the screenshots folder.
- Commands and extensions run with launchd's PATH, which [bootstrap](bootstrap.md) step `002` sets to include Homebrew (bash 5, `node`, `gh`, …).

### Custom extensions

Bootstrap step `031` builds and installs them, because Tinycast's own Install from GitHub keeps neither the source nor a version, so it can't update what it installed.

| Extension (manifest name) | Source | Commands | Binding |
|---|---|---|---|
| Tinycast Scripts (`tinycast-scripts`) | Local: `.config/tinycast-extensions/tinycast-scripts` ([tinycast-scripts.md](tinycast-scripts.md)) | Run Script | ⌃⌥T |
| Karabiner Shortcuts (`karabiner-shortcuts`) | Local: `.config/tinycast-extensions/karabiner-shortcuts` ([karabiner-shortcuts.md](karabiner-shortcuts.md)) | Search Shortcuts, Keyboard Map | ⌃⌥K Search Shortcuts |
| Reponizer (`reponizer`) | Remote: `lonetis/reponizer`, public | Search Repositories, Search Projects, Clone Repository, Create Repository, Create Project, Fetch All Repositories, Pull All Repositories (also daily), Export and Import Repository List, Repository Health (menu bar) | ⌃⌥R Search Repositories, ⌃⌥P Search Projects, ⌃⌥C Create Repository |
| Tiling Window Management (`raycast-extension-pull-window`) | Remote: `lonetis/raycast-extension-pull-window`, a private fork | Search Windows, Search Workspaces | None |

- Local extensions are the folders in `.config/tinycast-extensions` that hold a `package.json`. The step builds each in the folder itself, from the work tree as it is, so its `node_modules` also serves `dots check` and the editor. `ray build` regenerates the folder's tracked `raycast-env.d.ts` from the manifest.
- Remote extensions are the repos in `repos.txt`: one git URL per line, `#` starts a comment. Each gets a checkout of its own in `~/.local/share/tinycast-extensions/<owner>/<repo>` (separate from any dev clone under `~/repos`, so an update never builds or disturbs work in progress). The step fetches it and resets it hard onto the tip of the remote's default branch, so rewritten history and a renamed default branch still update: every run installs the latest commit of each default branch.
- A remote repo on GitHub that is a fork is first synced with its upstream on GitHub, like its "Sync fork" button (`gh repo sync`). GitHub fast-forwards the fork's default branch, or adds a merge commit to it when the fork has commits of its own, so it never discards them. The step asks GitHub for the upstream at run time, so `repos.txt` lists only the fork: the upstream of the pull-window fork is a third party's private repo, whose name stays out of the dotfiles. Without `gh`, or with `gh` not logged in, the step warns once and syncs nothing. When a sync fails (the fork has commits that conflict with the upstream's), it warns and installs the fork as it is.
- Each extension is built with `npm ci --ignore-scripts` (the dependencies' install scripts are third-party code that `ray build` doesn't need) and `ray build`, into a temporary folder. Only a successful build replaces the installed one in `~/Library/Application Support/com.abueammar.tinycast/extensions/<manifest name>` (with `/` turned into `-`, as Tinycast's own "Add from folder" does), together with a store install of that name and the extension's build under an earlier manifest name. The step writes the extension's source, its repo URL or local folder, into the build's `.dots-source`, which tells its extensions apart from store ones. When two sources build the same manifest name, the second fails.
- A run builds the local extensions first, because they need no SSH agent, which a fresh machine doesn't have yet, then the remote ones. It then uninstalls every installed folder whose `.dots-source` is neither a listed URL nor an existing local folder (only the folder: its preferences and data stay), and deletes the checkouts of repos no longer listed. One failing extension doesn't stop the others; the step still fails at the end, and uninstalls nothing in that run (unused checkouts still go): a failed build leaves the old one installed, whose source may no longer be listed (a URL changed from SSH to HTTPS), and removing it would leave none.
- Tinycast loads extensions only at launch and when Settings → Extensions opens, so the step then quits a running Tinycast and opens it again in the background.
- With arguments, each the name of a local folder or of a listed repo (`tinycast-scripts`, `karabiner-shortcuts`, `reponizer`), the step installs only those and uninstalls nothing. An unknown name is an error.

### Tinycast's runtime

Tinycast runs extensions in its own JavaScript runtime (`/Applications/Tinycast.app/Contents/Resources/RaycastRuntime.generated.js`), not in Node. What a Raycast extension can rely on differs:

- Node APIs exist only as far as the runtime shims them. `fs.watch` throws. `accessSync` ignores its mode, so an executable bit has to come from `stat.mode`.
- `child_process`: `exit` and `close` both wait for the end of the child's stdout and stderr, so while a grandchild keeps them open, the child counts as running even after it ended. `detached` takes effect only when stdout is ignored. `execFile`'s timeout kills only the process it started, not that process's children.
- Hiding the window ends the command and its JavaScript at once: no cleanup or callback runs afterwards, but child processes keep running.
- `showHUD` doesn't close the window as it does in Raycast: call `closeMainWindow` and `popToRoot` after it.
- ↵ and a click on a row both run the row's first action, so it has to be harmless, such as showing details: selecting a row with the mouse runs it. Give the action meant for ⌘↵ that shortcut explicitly, since Raycast's implicit ⌘↵ for the second action isn't reliable in Tinycast.
- The whole React tree, every screen on the navigation stack included, is sent to Tinycast as JSON after every commit. Large lists stay fast when only the selected row and the first row (which Tinycast selects by itself) carry their full action panel, the others only their ↵ and ⌘↵ actions, only those and the rows next to the selection carry a detail pane, and a screen covered by a pushed one renders its rows without either.
- `getFrontmostApplication()` returns the app under the window when the command is opened by a deeplink with `open -g`.
- `navigationTitle` isn't displayed, and a `Detail` shows an unused search bar. Code blocks in markdown don't wrap. `Icon.Dot` renders as a large filled disc.
- A list that has rows shows no loading indicator, and an `EmptyView` shows only when it has none.
- `Keyboard.Shortcut.Common` comes from the runtime and matches Raycast's table: for example Copy Name is `⌘⇧.`, Copy Path `⌘⇧,` and Edit ⌘E.
- SSH goes through 1Password's agent (`IdentityAgent` in `~/.ssh/config`, [ssh.md](ssh.md)). In testing, `git ls-remote` over SSH started from Tinycast hung while the same command from a terminal answered at once, most likely while 1Password waited to authorize Tinycast as a new client.
- Computer-use tools can't target Tinycast, a menu-bar app without a Dock entry. To check a view in the real runtime, build a throwaway extension whose commands render the view directly, open it by deeplink, take a screenshot with `screencapture`, then delete it with its `extension-data/<name>.json` and `extension-support/<name>/`.

## Changing it

- Change preferences in Tinycast; review and stage the rewritten `settings.json`.
- Bind shortcuts in Karabiner, never in Tinycast: copy the row's deeplink and add it to `rules/tinycast.ts`.
- Keep the `name` and `author` in a custom extension's manifest: its deeplinks and Tinycast's stored preferences and data (`extension-data/<name>.json`) depend on them.
- To add a local extension, put it in a new folder in `.config/tinycast-extensions`, with a `package.json` and a `package-lock.json`, give it a `check` npm script that runs offline (`dots check` runs it, see [bin.md](bin.md)), run `npm ci` in it and stage its files one by one, never `node_modules`. To remove one, delete its folder: the next run without arguments uninstalls it.
- To add a remote extension, append its URL to `repos.txt`: HTTPS for a public repo (it needs no SSH agent on a fresh machine), SSH for a private one, and for a fork only the fork. The dotfiles are public, so its name becomes public. To remove one, delete its line: the next run without arguments uninstalls it and deletes its checkout.
- To try a change to a local extension in Tinycast, run the step with the extension's folder name: `~/.config/yadm/bootstrap.d/031-tinycast-extensions.sh tinycast-scripts`. To update the remote ones, run it without arguments (`dots init` runs it too). The step quits and relaunches Tinycast and, without arguments, fetches the private repos over SSH through 1Password, so agents run it only when the user asks.
- Store extensions: install them in Settings → Extensions, and list the ones a binding needs in Per-machine setup.

## Per-machine setup

- Turn on the settings file (Settings → Backup → Settings File). With the file already present, Tinycast asks whether to import or replace it: import.
- Turn on Extensions, Snippets, Calendar and the other consent-gated features.
- Install the store extensions the bindings use: Folder Search, Zotero and Downloads Manager. Set Downloads Manager's Downloads Folder to `~/Documents/Screenshots` (the `location` in `defaults read com.apple.screencapture`) and its Downloads Layout (a preference of Manage Downloads) to Grid.
- Step `031` fetches the private repos in `repos.txt` over SSH through 1Password's agent, which needs 1Password set up first ([bootstrap.md](bootstrap.md#per-machine-setup)).
- Log in to GitHub with `gh auth login`, so that step `031` syncs forks with their upstream.
- Tiling Window Management: set its Window Manager preference to OmniWM (marked experimental; the default is AeroSpace). It drives OmniWM through `omniwmctl`, which needs OmniWM's IPC, turned on by `general.ipcEnabled` in OmniWM's settings ([omniwm.md](omniwm.md)); without it the extension reports OmniWM Not Running.

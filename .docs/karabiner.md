# Karabiner-Elements

Every keybinding lives here, including all of OmniWM's ([omniwm.md](omniwm.md)). The config is TypeScript written with [karabiner.ts](https://karabiner.ts.evanliu.dev/) for a German Mac keyboard; a build turns it into Karabiner's JSON, the generated parts of OmniWM's settings and the data of the shortcuts sheet.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/karabiner-config/src/` | yes | manual | The sources, see below |
| `.config/karabiner-config/package.json`, `package-lock.json`, `tsconfig.json` | yes | manual | Build setup; `npm run update` rewrites the lock file |
| `.config/karabiner-config/node_modules/` | no | npm | Dependencies |
| `.config/karabiner/karabiner.json` | yes | hybrid | The build writes the rules of "Default profile"; Karabiner's Settings window writes devices, function keys and global settings |
| `.config/karabiner/automatic_backups/` | no | Karabiner-Elements | Karabiner's backups |
| `~/.local/share/karabiner/log/console_user_server.log` | no | Karabiner-Elements | Log of the shell commands bindings run: their errors, the OmniWM helper's included |
| `/Library/Application Support/org.pqrs/config/karabiner_environment` | no | bootstrap | PATH for shell commands, written by [bootstrap](bootstrap.md) step `002` |

| Source | Purpose |
|---|---|
| `src/index.ts` | Entry point: builds and checks the rules, then writes the outputs, or in check mode compares them and checks the OmniWM helper |
| `src/rules/` | Bindings outside simlayers, one file per layer: `system.ts`, the OmniWM layers `focus.ts` (Hyper), `move-windows.ts` (left ⌘ and left ⌘⇧ + Hyper), `move-workspaces.ts` (left ⌥ + Hyper), `push-windows.ts` (left ⌥⌘ + Hyper), `actions.ts` (left ⌃ + Hyper) and `scratchpads.ts` (right ⌘ and right ⌘⌥), then `utm.ts` and `tinycast.ts`. Each OmniWM layer and Tinycast is one rule; the order in `rules/index.ts` is their priority |
| `src/layers/` | Simlayers, one file per trigger key, registered in `layers/index.ts` |
| `src/keys.ts` | `deKey()` (German key labels → US key codes), the modifier constants (`hyper`, `lCmdHyper`, `rCmd`, …), and `keyLabel()` and `modifierLabel()`, which turn a binding's key and modifiers back into labels |
| `src/commands.ts` | Builders for the shell commands bindings run: `omniwm()`, `omniwmHelper()`, `orElse()`, `openApp()`, `tinycast()`, `tinycastExtension()`, `omniwmShell()`, `systemSettings()`, `notify()` |
| `src/helper.ts` | The OmniWM helper's settings, which every helper command passes and the descriptions quote (`followSeconds`, `swapSeconds`, `pullRestoreSeconds`, `fallbackKey`), the description wording that several rules share (`fallbackLabel`, `followAgain`, `displayOrder`), and the checks that the helper is built from its current sources and speaks OmniWM's protocol version |
| `src/descriptions.ts` | `listOf()` for description wording; copies each simlayer binding's description onto its trigger and fails the build when a binding has none |
| `src/apps.json`, `apps.ts`, `workspaces.ts` | Workspace keys, and each app's name, workspace and key (`apps.ts` also gives the rules `bundleIds()` and `appNames()`), see [omniwm.md](omniwm.md#workspaces-and-apps) |
| `src/conflicts.ts` | Fails the build when two bindings share a trigger and conditions |
| `src/karabiner-json.ts` | Puts the rules into `karabiner.json` |
| `src/shortcuts.ts` | Generates `bindings.luau`, the data of the shortcuts sheet: groups the bindings into rows and shortens their descriptions to titles ([omniwm.md](omniwm.md#shortcuts-sheet)) |
| `src/omniwm-settings.ts`, `src/luau.ts` | Generate `workspaces` and the `assignToWorkspace` entries of `appRules` in OmniWM's `settings.luau`; `luau.ts` parses those two table literals and writes them back in OmniWM's layout, leaving the rest of the file as it was, and also formats `bindings.luau` |
| `src/output.ts` | Writes each output only when it changed, or in check mode only compares it |
| `src/config.ts` | Output paths, overridable with `KARABINER_JSON`, `KARABINER_PROFILE`, `OMNIWM_SETTINGS`, `OMNIWM_SHORTCUTS`; check mode with `KARABINER_CHECK=1` |

## How it works

- Hyper is Caps Lock, mapped to right ⌘⌥⌃⇧. Rules tell left and right modifiers apart, so a left modifier on top of Hyper gives a separate set of bindings. The OmniWM bindings are layers built that way (the scratchpads sit on right ⌘), one rule each ([omniwm.md](omniwm.md#workspaces-and-apps)), so the shortcuts sheet shows each layer as one section. Karabiner applies the first matching rule.
- Simlayers: hold one key and press another. Each trigger key has exactly one simlayer: `d` dotfiles (`e` runs `dots edit`, `k` updates and rebuilds this config), `s` symbols, space (navigation and programming symbols), `,` System Settings, `.` emoji.
- Every binding has a description that says in full what it does, which `karabiner.json` keeps next to it, so the descriptions are the reference of all shortcuts. For the OmniWM bindings that includes a second press and its time, which window or workspace is picked, fallbacks, the order of displays, pinned workspaces and what's skipped. Left ⌃ + Hyper + `k` shows them in the shortcuts sheet, grouped and with a filter ([omniwm.md](omniwm.md#shortcuts-sheet)). List them in a terminal with:
  `jq -r '.profiles[] | select(.name == "Default profile") | .complex_modifications.rules[] | .description as $rule | .manipulators[] | select(.from.key_code) | "\($rule) | \(.from.modifiers.mandatory // [] | join(" ")) \(.from.key_code) | \(.description)"' ~/.config/karabiner/karabiner.json`
- karabiner.ts adds a second manipulator for every simlayer binding, for the press that turns the layer on (trigger key and second key together), and leaves it without a description. The build copies the binding's description onto it (`descriptions.ts`).
- Shell commands run with `/bin/sh` and the PATH from `karabiner_environment`. Their errors, the OmniWM helper's included, end up in `~/.local/share/karabiner/log/console_user_server.log`. Tinycast deeplinks open with `open -g`, so the app in front keeps focus.
- OmniWM helper commands pass the helper's settings as `OMNIWM_*` variables: the pinned workspaces from `workspaces.ts` and, from `helper.ts`, the fallback workspace and the times of a second press. The descriptions quote the same constants, so they can't disagree with the helper ([omniwm.md](omniwm.md#helper)).
- The build (`npm run build`) type-checks with `tsc` (`npm run typecheck`), runs `go vet` and `go test` on the OmniWM helper and builds it (`npm run helper`, see [omniwm.md](omniwm.md#helper)), then runs `node src/index.ts`, which writes each output only when it changed.
- It stops before writing any output when type checking fails, the helper's tests fail or it doesn't build, `apps.json` is invalid, two bindings conflict, a binding has no description, `karabiner.json` or `settings.luau` can't be read, `workspaces` or `appRules` in `settings.luau` isn't a literal table, or the profile is missing. The helper program is built before the rest is checked, so a build that fails later has already replaced it.
- `npm run check` (part of `dots check`, see [bin.md](bin.md)) writes nothing: it type-checks, runs `go vet` and `go test` on the helper and runs `src/index.ts` with `KARABINER_CHECK=1`. That fails when a binding has no description, when an output differs from what the sources generate, which catches a forgotten build and a hand edit to a generated part, and when the helper program is older than its Go sources, e.g. after a pull of the dotfiles without a build. It also compares the helper's IPC protocol version (`protocolVersion` in `ipc.go`) with `omniwmctl version` and fails when they differ. That comparison needs OmniWM running: when `omniwmctl` is missing or OmniWM isn't running, it only warns and passes, and `dots check` shows the warning under its ✓ line.
- Node runs the TypeScript natively, so local imports carry their `.ts` extension and only erasable syntax is allowed (`tsconfig.json` enforces both). karabiner.ts's own `writeToProfile()` can't be used: its ES module build calls `require()`.
- TypeScript stays on 6 because the `typescript-lsp` plugin needs `tsserver` ([claude-code.md](claude-code.md)).

## Changing it

- Wrap every key in `deKey()`, reuse the modifier constants and the command builders, and add bindings to the file of their layer, the one for their modifiers. Only key codes that no key sends, such as `mission_control`, stay as they are. To use a simlayer trigger that's taken, add to its file in `src/layers/`.
- Split every binding, in rules and layers alike: `map(…)` on its own line, then each chained call (`.to…()`, `.description()`) on its own line, indented two more. An argument stays on its call's line however long it is; only strings joined with `+` wrap inside the call. The exceptions are the emoji and space fn layers: their bindings are short and read as a table, so each stays on one line.
- Comments: `/** … */` directly above a declaration (function, type, constant, field) that it documents, on one line when it's a single sentence and as a ` * ` block otherwise; `//` for everything else: a file's header after its imports, followed by a blank line, comments inside code, and short trailing remarks in lower case. Comments are full sentences ending in a period (trailing remarks excepted), one sentence per line however long, never wrapped; code samples and tables stay as they are.
- Code: `type` rather than `interface`, `T[]` rather than `Array<T>`, top-level `function` declarations with return types rather than arrow constants, and single quotes unless the string holds an apostrophe. Imports go `node:` modules first, then packages, then local files, each group sorted.
- Every binding needs a `.description()`, and the build fails listing each one without. Write it in lower case, naming apps as Finder does, and say completely what the binding does: for an OmniWM binding also the second press and its time, which window or workspace it picks, its fallbacks, the order it goes through, pinned workspaces and what it skips. Take times and the fallback workspace from `helper.ts` and app names from `apps.json` instead of writing them out. Start it with the action in a few words, up to the first `,`, `;` or `:`, because the shortcuts sheet shows that part as the binding's title and the rest only in the tooltip. Comments only explain why; don't repeat a description in a comment.
- Bindings that do the same for different apps, workspaces or values share their description's wording except for that value, which `withMapper` and the builders in `rules/` already give. The shortcuts sheet makes such bindings of a rule one row when their titles differ only in that value ([omniwm.md](omniwm.md#shortcuts-sheet)).
- When a change to the OmniWM helper or an OmniWM update alters what a binding does, update the binding's description with it ([omniwm.md](omniwm.md#changing-it)).
- Build with `npm run build` in `~/.config/karabiner-config`, then stage the sources and the changed outputs together. Never edit the rules in `karabiner.json`, the generated parts of `settings.luau` or `bindings.luau` by hand; `npm run check` flags it when they don't match the sources.
- Test build without touching the live configs: point `KARABINER_JSON`, `OMNIWM_SETTINGS` and `OMNIWM_SHORTCUTS` at copies and run `node src/index.ts`; `npm run build` would also rebuild the live helper.
- `npm run update` updates packages within their ranges and rewrites `package-lock.json`; a new major version needs `npm install <package>@latest`. The `d` simlayer's `k` updates and rebuilds; its output is lost, so run the build in a terminal to see why one failed.

## Per-machine setup

- Grant Accessibility to `/Library/Application Support/org.pqrs/Karabiner-Elements/Karabiner-Console-User-Server.app`, which runs the shell commands. Without it `toPaste()` (the symbols and emoji layers, `t` and `c` in the space layer) fails with `osascript is not allowed to send keystrokes (1002)` in `~/.local/share/karabiner/log/console_user_server.log`. A grant for the older `bin/karabiner_console_user_server` path is stale.
- The usual Karabiner-Elements driver and Input Monitoring approvals.
- `node_modules/` isn't tracked: bootstrap step `030` runs `npm ci` in `~/.config/karabiner-config`; otherwise run it there before the first `npm run build` or `npm run check`. The `d` simlayer's `k` installs the packages too.

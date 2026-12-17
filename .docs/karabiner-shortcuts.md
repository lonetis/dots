# Karabiner Shortcuts

The Karabiner Shortcuts extension shows every Karabiner binding with what it does: ⌃⌥K opens a searchable, filterable list, read from `karabiner.json` each time it opens, so a new binding shows up as soon as the Karabiner config is built ([karabiner.md](karabiner.md)). Bindings that do the same for different apps, workspaces or values are one row with a placeholder (‹app›, ‹workspace›, ‹emoji›), and nearly every binding can be tried from the list: the extension runs its outputs. Everything comes from the file through generic rules, with nothing specific to this config. The extension is a Raycast extension, built for and tested in Tinycast, and a local custom extension in `.config/tinycast-extensions/karabiner-shortcuts`, which bootstrap step `031` builds and installs ([tinycast.md](tinycast.md#custom-extensions)).

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/tinycast-extensions/karabiner-shortcuts/src/`, `tests/` | yes | manual | The extension's code and its vitest tests, see the layout below |
| `.config/tinycast-extensions/karabiner-shortcuts/package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `.prettierrc`, `.prettierignore` | yes | manual | The manifest (name, author, the two commands, the preferences), the npm scripts and the build setup; `npm install` rewrites the lock file |
| `.config/tinycast-extensions/karabiner-shortcuts/assets/icon.png` | yes | manual | The extension's icon |
| `.config/tinycast-extensions/karabiner-shortcuts/raycast-env.d.ts` | yes | build | Types of the manifest's preferences, which `ray build` regenerates from `package.json` |
| `.config/tinycast-extensions/karabiner-shortcuts/tests/fixtures/karabiner.json` | yes | manual | A frozen, minified copy of `karabiner.json` that the tests with exact counts run against |
| `.config/tinycast-extensions/karabiner-shortcuts/node_modules/` | no | npm | Dependencies, installed by step `031` or `npm ci`; `npm run check` needs them |
| `.config/karabiner/karabiner.json` | yes | hybrid | The bindings, read when a command opens and on ⌘R, never written ([karabiner.md](karabiner.md)) |
| `/Library/Application Support/org.pqrs/config/karabiner_environment` | no | bootstrap | The PATH that triggered shell commands get, as Karabiner's own do |
| `~/Library/Application Support/com.abueammar.tinycast/extension-data/karabiner-shortcuts.json` | no | Tinycast | The extension's preferences, its Cache (the detail pane switch, the installed apps, the keyboard layout and the grouping of the current `karabiner.json`) and its LocalStorage (the value triggered last in each family) |
| `~/Library/Application Support/com.abueammar.tinycast/extension-support/karabiner-shortcuts/trigger.log` | no | Karabiner Shortcuts | One line per failed trigger: time, binding id (`r8.m8` is rule 8, manipulator 8, both counted from 0; the detail's Source line calls it manipulator 9), exit status, seconds, error. Cut to the last 500 lines past 1000 |

## How it works

- ⌃⌥K opens Search Shortcuts (`tinycast://extensions/lonetis/karabiner-shortcuts/search-shortcuts`, bound in `rules/tinycast.ts`). It reads the profile selected in Karabiner and lists one section per rule, in rule order: OmniWM › App management, Tinycast › Search, a section per simlayer ("Emoji layer · hold . (period)"), Function keys. A rule name with a separator (`area: topic`, `area - topic`) gives the area, cased like the installed app of that name; small rules without one share a General section. First comes a section for the app Tinycast opened over, with the bindings that are that app or only work in it.
- Each row is a binding's description cut to its first clause, with the rest as subtitle and the whole text as tooltip and in the detail pane. A prefix that two or more descriptions share, such as "niri only:", is cut off the title and shown as grey text before the tags. At the right edge come the modifier tag and the key, written as on the German keyboard: `[Hyper ⌘] F`, `[right ⌥⌘] 0`, `[⌃⌥] K`, `[hold S] 1`. The tag's color says what is held on top of Hyper: none blue, ⌘ orange, ⌥ green, ⌃ magenta, ⇧ yellow, ⌥⌘ purple, ⇧⌘ red. A red ⚠ marks a binding Karabiner never runs because an earlier one takes the same press, a grey ⊘ one that can't be triggered, an orange tag one that only works in an app ("in UTM").
- Hyper is found, not assumed: a key whose only output is one modifier plus two or more others is Hyper-like (⌘⌥⌃⇧ "Hyper", ⌃⌥⇧ "Meh"), and a binding that holds all its modifiers shows its name. Layers are found from what karabiner.ts writes for `simlayer()`, `layer()`, `hyperLayer()` and `duoLayer()`. Labels follow the macOS keyboard layout: German labels for a German or Austrian layout, US otherwise (preference Key Labels).
- **Families.** Bindings of one rule whose descriptions are the same except for one value (which may occur several times) are one row, the value replaced by a placeholder named from the words around it ("workspace", "settings"), "app" when the values are installed apps, the rule's topic when the family is most of a rule named with a plural noun ("symbol", "emoji"), or "value": "Focus the ‹app› window focused last", `[Hyper] ‹key›`, "25 apps", with the values as subtitle ("A Activity Monitor · Ä Microsoft Excel · …", "1–9, 0, A–Z, Ä, Ö, Ü"). The shell commands confirm the family: a binding whose command differs from the members' only in its value, but whose description doesn't fit the template and names the value itself, joins as a variant, marked "differs" (the pinned workspaces 7, 8 and 9). It takes 3 bindings of one rule, layer and kind of condition to make a family. The grouping is cached per `karabiner.json`, apps, layout and build, so reopening is instant.
- **Search** matches as you type, ranked, every word required, accents and case ignored, one typo allowed in longer words:
  - What it does or names: `screenshot`, `firefox`, `heart`, `workspace 3`. A word that names one family member, such as an app or a workspace, lists that member as its own row ("Focus the Firefox window focused last"); a family's placeholder ("workspace", "app", "emoji") lists the families first.
  - A combo, written any way: `hyper f`, `⌃⌥k`, `ctrl alt k`, `cmd shift 4`, `rcmd 1`, `cmd hyper 1` (Hyper with left ⌘), the name of another Hyper-like key when the config has one (`meh f`), or a copied "Hyper ⌘ F". The answer is what Karabiner runs for that press, by its own rules (first match, optional modifiers, sides), then the bindings it never reaches, then the same key under other modifiers. A combo nothing uses gives "Hyper ⌘ 1 is free".
  - A layer press: `s 1`, `space w`, `. h`; `hold s` lists the layer.
  - Modifiers only: `hyper ctrl` lists that set and ends with its free keys.
  - One key: `f`, `ä`, `7`, `space`, `f6` lists everything on that key.
  - Modifiers and words: `hyper ⌘ firefox`.
- **Filter** (⌘P, the dropdown): one section, an area ("All OmniWM"), a modifier set or layer ("Hyper ⌥", "hold ␣"; this list doubles as the color legend), or a status (App-specific, Can't be triggered, Shadowed; each only when some binding has it). A section, set or status lists every family member as its own row, which makes it a cheat sheet ("Emoji layer" lists all 34). ⌃⌥K always opens on All Shortcuts. The filter narrows text results but never combo or key answers, since whether a key is free doesn't depend on it.
- **The detail pane** (⌘D, or ↵ on a row) shows the combo, the whole description, the shell command (with the `VAR='…'` prefix as chips, the executable as its base name, a line break before each top-level `||` and `&&`) and what it does ("Opens Firefox", "Pastes “❤️” through the clipboard (System Events ⌘V), then restores it", "Hold 500 ms: opens Mission Control"), the bindings on the same key, and the keys to press ("⇪ Caps Lock + left ⌘ + F"), its layer, the app it needs, whether it can be triggered and its rule. A family's pane lists its members.
- **The family picker**: ↵ on a family row lists its members, the one triggered last first. Typing a key or part of a value picks one (`f` Firefox, `ä` Excel, `joy` 😂), and ↵ triggers it.
- **Keyboard Map** (⌘G, also a command of its own): one row per modifier set and layer, with how many keys are used and free, and a text map of the key block in the detail pane: `[X]` used, `·` free, `(X)` used only under a condition (an app, a variable), `{X}` the layer's own hold key. A key counts as used when Karabiner would catch the press, optional modifiers included. ↵ lists that set's shortcuts in keyboard order.
- Search Shortcuts and the picker filter themselves (`filtering={false}`); the Keyboard Map's twenty-odd rows use Tinycast's filtering. In the two lists only the selected row and the first carry their whole action panel (the others only their ↵ and ⌘↵ actions), and only those and the rows next to the selection carry a detail pane, because Tinycast receives the whole tree as JSON after every update ([tinycast.md](tinycast.md#tinycasts-runtime)).

### Triggering

- ⌘↵ runs the binding's outputs; it can't press the binding's keys, because Karabiner only sees keys from the keyboards it grabs, not keys an app posts. The extension starts a detached `/bin/sh` script, then closes Tinycast's window. The script waits (up to 1.5 s) until the app Tinycast opened over is in front again, so bindings that act on the focused window act on that window, then runs each output:
  - a shell command with `/bin/sh -c` and Karabiner's environment: HOME, USER, LOGNAME, SHELL, TMPDIR and SSH_AUTH_SOCK, launchd's default PATH (with Homebrew in front only when the file is missing), then `karabiner_environment` applied, read on every trigger. Tinycast's own PATH is never used, since it depends on how Tinycast was started;
  - keys posted as CGEvents through `osascript -l JavaScript`, with their left and right modifiers, after the physical modifiers are released (so ⌘↵ itself doesn't add ⌘). It first checks that Tinycast may post keys (Accessibility);
  - `mission_control` as `open -b com.apple.exposelauncher`.
- Posted keys don't pass through Karabiner either, as Karabiner's own outputs don't: a binding that sends ⌘⌥⌃⇧F19 opens Tinycast's launcher, and one that sends ⇥ doesn't start the ⇥-hold rule.
- A tap/hold key runs one output on ⌘↵ and the other on ⌘⇧↵: the tap first, unless the tap only repeats the key, as on ⇥ (tap ⇥, hold for Mission Control), whose ⌘↵ is the hold. ⌃↵ runs a binding twice, 200 ms apart, for bindings that do something else when pressed again within 0.5 s; ⌥↵ runs it after 3 seconds, to focus another window first.
- A binding that only works in an app (`frontmost_application_if`, the UTM keys) runs only over that app, or after "Switch to UTM and Trigger" brought it to the front when the condition names an installed app's bundle ID literally (the first such app). Other conditions (variables, devices) aren't checked; the detail lists them under Not checked. `to_delayed_action` isn't run.
- Before running, it asks when the binding closes, quits, removes or rebuilds something (preference Ask Before Triggering): on this config Hyper ⌃ W, Hyper ⌃ ⌫, Hyper ⌃ ␣ and hold D + K. It always asks for a binding Karabiner never runs.
- A failure shows a notification with the command's last error line and a hint (Automation for System Events: -1743; Accessibility: 1002; a command not in Karabiner's PATH) and goes into the trigger log. A run that takes 5 seconds or more notifies when it ends (hold D + K). Otherwise the binding's own effect is the feedback.
- Can't be triggered, with the reason in the row's tooltip and the detail: the Hyper key (only modifiers), F6 (sleep, a `software_function`), brightness and playback keys (volume and mute do run), outputs that only set a variable.

### Keyboard shortcuts

Tinycast runs a row's first action on ↵ and on a click, so on every row but the picker's the first action is harmless (it shows the details, opens a screen or changes the filter) and triggering is ⌘↵; in the picker ↵ triggers ([tinycast.md](tinycast.md#tinycasts-runtime)).

| Where | Keys | Action |
|---|---|---|
| Binding row | ↵ (or a click) | Show the details |
| | ⌘↵ | Trigger ("Trigger Hold", "Switch to UTM and Trigger"; "Can't Trigger" says why) |
| | ⌘⇧↵ | Trigger the other output (tap or hold), or for a family member choose another value |
| | ⌃↵, ⌥↵ | Trigger twice, trigger in 3 seconds (not for bindings that only work in an app) |
| | ⌥⌘C, `⌘⇧.` | Copy the shortcut ("Hyper ⌃ W"), copy the command |
| | ⌘G, ⌘L | Keyboard Map of its modifier set, filter to its section |
| | ⌘D, ⌘R | Show or hide the details, read `karabiner.json` again |
| | ⌘K | Also: copy the description, copy the manipulator's JSON as written, open the trigger log (once a trigger has failed), the preferences |
| Family row | ↵ | Choose the value (opens the picker) |
| | ⌘↵ | Trigger with the value triggered last |
| | ⌘D, ⌥⌘C, `⌘⇧.`, ⌘G, ⌘L, ⌘R | As on a binding row, the shortcut and the command with ‹placeholder› |
| Picker | type, ↵ | Pick a member and trigger it |
| | ⌘↵, Esc | Its tap output, back |
| Free row | ↵, ⌥⌘C | Details, copy the shortcut |
| | `⌘⇧.` | Copy the Karabiner `from` JSON for that press |
| Free keys row | ↵, ⌥⌘C | Keyboard Map of that set, copy the free keys |
| Layer row | ↵ | Filter to the layer's section |
| More row | ↵ | Search all shortcuts |
| Keyboard Map | ↵, ⌥⌘C | The set's shortcuts, copy its free keys |
| Search Shortcuts | ⌘P | The filter (not in the picker, the Keyboard Map or a set's list) |

### Preferences

- Karabiner Config: the file to read (default `~/.config/karabiner/karabiner.json`).
- Profile: the profile to show; empty for the one selected in Karabiner.
- Key Labels: Automatic (from the macOS keyboard layout), German or US.
- Grouping: off shows every binding as its own row, if a family ever groups the wrong bindings.
- Ask Before Triggering: for shortcuts that close, quit, remove or rebuild something (default), always, or never.

### The extension's code

- `@raycast/api` 2 with React and TypeScript, bundled by `ray build`; no `@raycast/utils`. Everything in `src/lib/` is plain TypeScript without `@raycast/api`, so vitest tests it directly, except `trigger/run.ts`. vitest covers every `lib` module, the components through a stand-in for `@raycast/api`, and the panels' shortcuts. The tests with exact numbers run against the frozen fixture; `live-config.test.ts` and part of `shortcuts.test.ts` check the live `karabiner.json` for invariants only (every manipulator accounted for and every binding in exactly one row, trigger scripts pass `sh -n`, no action uses a chord an unconditional binding takes, a build and a search per row under 10 s), so a config change that breaks an assumption fails `dots check`.

```
src/
  search-shortcuts.tsx, keyboard-map.tsx   The two commands
  components/
    ShortcutList.tsx        The list: browse or search sections, the filter, empty and error views
    RowItem.tsx             A row of any kind: icon, title, accessories, panel, detail around the selection
    RowActions.tsx          The panels laid out in lib/actions.ts, guard(), copying, triggering
    MemberPicker.tsx        The family picker
    KeyboardMapView.tsx     The Keyboard Map
    FilterDropdown.tsx, icons.ts
  hooks/
    useLaunch.ts            App in front, installed apps and keyboard layout (cached, refreshed)
    useModel.ts             Reads karabiner.json and builds the model with the cached grouping; reload
    useStoredState.ts, store.ts, preferences.ts
  lib/
    types.ts                The shared data model
    config.ts, json.ts      Reading the file and the profile; guards for what the file holds
    events.ts, shell.ts     The one reader of a manipulator's outputs; shell syntax for commands
    bindings.ts             Every manipulator once: Hyper and layers, simlayer twins, merged copies,
                            fn keys and simple modifications, first-match shadowing, generated descriptions
    templates.ts, families.ts, hash.ts   Families, placeholders, variants, the cached grouping
    keys.ts, format.ts, text.ts          Key labels, combos, tag colors, titles, value previews
    sections.ts, model.ts   Sections and areas; the pipeline from the file to the model
    query.ts, press.ts, search.ts        Query parsing, Karabiner's press matching, ranked results
    view.ts, keymap.ts, detail.ts        Filters and browsing, the keyboard map, the detail pane
    describe.ts, icons.ts, apps.ts       Command summaries, the icon of each row, installed apps
    actions.ts              Every action's title and chord and each panel's layout
    trigger/                plan.ts (what to run), script.ts (the detached script), keycodes.ts,
                            environment.ts, safety.ts (app conditions, confirmation), run.ts
tests/                      A file per lib module (json.ts and shell.ts through the others, actions.ts in
                            shortcuts), components, shortcuts, live-config, fixtures/
```

Design decisions:

- Nothing knows this config. Sections come from rule names, families from descriptions and commands, placeholder names from the words around the value and the installed apps, Hyper and layers from what the manipulators do. A new app in `apps.json` or a new rule shows up in the right family or section without a change here; when a heuristic gets it wrong, the Grouping preference turns families off.
- Karabiner's semantics decide every "what does this press do" and "is this key free" answer, with one function (`press.ts`): the first manipulator in rule order whose key, modifiers (optional ones and `any` included, a side-less modifier on either side) and conditions match, the rules and each device's simple modifications apart.
- Triggering runs outputs, because posted keys never reach Karabiner's rules. Everything after the window closes happens in the detached script, since hiding Tinycast's window ends the extension's JavaScript; the script reports failures itself.
- The first action of every row but the picker's is harmless, because a click runs it; in the picker, picking is the point, so ↵ triggers.

## Changing it

- To change the extension, edit it in `.config/tinycast-extensions/karabiner-shortcuts`. `npm run check` there type-checks the code and the tests, runs ESLint, Prettier and vitest, all offline; `dots check` runs it. `npm run lint` (`ray lint`) also validates the manifest against the Raycast Store and needs the network.
- Descriptions are what the list shows and what makes families, so they are written in [karabiner.md](karabiner.md#changing-it): lower case, complete, and the same wording for bindings that differ in one value.
- A change to how bindings are grouped needs no cache bump: the cache key includes the build, so a new build regroups. Bump `groupingFormat` in `families.ts` when the serialized grouping's shape changes.
- To refresh the fixture after big config changes: `jq -c . ~/.config/karabiner/karabiner.json > tests/fixtures/karabiner.json`, then add any new app the bindings name to `fixtureApps` in `tests/fixtures/synthetic.ts` and update the exact counts the tests assert.
- Keep `"name": "karabiner-shortcuts"`, `"author": "lonetis"` and the command name `search-shortcuts` in `package.json`: the ⌃⌥K deeplink and the stored preferences and data depend on them.
- To try a change in Tinycast, run `~/.config/yadm/bootstrap.d/031-tinycast-extensions.sh karabiner-shortcuts`: it builds the work tree as it is into Tinycast and restarts Tinycast, so agents run it only when the user asks. Don't test by clicking rows of a build whose first action triggers.
- Stage changed files one by one (`yadm add -f -- <path>`), never `node_modules`.

## Per-machine setup

- Tinycast needs Accessibility (Privacy & Security) to post key outputs; it has it for its own window management. The first triggered paste binding asks to let Tinycast control System Events (Automation); allow it.

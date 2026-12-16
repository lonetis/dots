# Tinycast Scripts

The Tinycast Scripts extension lists the scripts in `.config/tinycast-scripts` and runs them: pick a script by typing, pick or type each of its named arguments, and watch its output as it runs, without touching the mouse. Each script stays a plain executable that also runs in a terminal: its title, icon and arguments live in a comment header at its top. The extension is a Raycast extension, built for and tested in Tinycast, and a local custom extension in `.config/tinycast-extensions/tinycast-scripts`, which bootstrap step `031` builds and installs ([tinycast.md](tinycast.md#custom-extensions)).

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/tinycast-scripts/*.sh` | yes | manual | The scripts, one self-contained executable each |
| `.config/tinycast-extensions/tinycast-scripts/src/`, `tests/` | yes | manual | The extension's code and its vitest tests, see the layout below |
| `.config/tinycast-extensions/tinycast-scripts/package.json`, `package-lock.json`, `tsconfig.json`, `eslint.config.mjs`, `.prettierrc` | yes | manual | The manifest (name, author, the Run Script command, the preferences), the npm scripts and the build setup; `npm install` rewrites the lock file |
| `.config/tinycast-extensions/tinycast-scripts/assets/icon.png` | yes | manual | The extension's icon |
| `.config/tinycast-extensions/tinycast-scripts/raycast-env.d.ts` | yes | build | Types of the manifest's preferences, which `ray build` regenerates from `package.json` |
| `.config/tinycast-extensions/tinycast-scripts/node_modules/` | no | npm | Dependencies, installed by step `031` or `npm ci`; `npm run check` needs them |
| `~/Library/Application Support/com.abueammar.tinycast/extension-data/tinycast-scripts.json` | no | Tinycast | The extension's preferences and LocalStorage: the recent argument values of each script (`history:<file name>`), typed ones included, never secrets |
| `~/.cache/burp-chrome/`, `~/.local/share/burp-chrome/profiles/` | no | `burp-chrome.sh` | Burp's CA, and the persistent Chrome profiles |
| `/tmp/burp-chrome-<channel>-*` | no | `burp-chrome.sh` | A `fresh` Chrome profile, wiped when its browser closes |
| `/tmp/pk-passkeys-tools-cache/`, `/tmp/pk-*` | no | `passkeys-tools.sh` | The Chrome for Testing download, and each run's profile, wiped when its browser closes |

## How it works

- ⌃⌥T opens Run Script (`tinycast://extensions/lonetis/tinycast-scripts/run-script`, bound in `rules/tinycast.ts`, see [karabiner.md](karabiner.md)). It lists every visible file in the scripts folder that is executable; a file with header tags but without the executable bit is listed with a warning. It reads the folder and the header of each script every time it opens, and ⌘R reads them again. Typing filters by title, file name or argument name. The detail pane shows the description, how to run the script in a terminal and its arguments. A script whose header it can't parse is flagged with the problem, and won't run.
- Running a script asks for each argument in turn, one list per argument that filters as you type: its listed values, the values its `@values-from` command prints, a typed value, Skip for an optional one, a password field for a secret one. The title at the top of each step shows the script and the values picked so far. The last used values come first, so ↵ on every step repeats the last run, and ⌘↵ in the script list reruns it at once.
- It then executes the file itself, so its shebang picks the interpreter, in `~` with stdin closed and the values as positional arguments. stdout and stderr stream into one view, in the order they arrive, with the status, the duration and the arguments beside them; only the last 100,000 characters stay. With `@output hud`, a successful run closes Tinycast and flashes its last output line instead; a failing run always shows its output.
- Stop (⌃C) works like ⌃C in a terminal: it sends SIGINT to the script and every process the script started, so a command it waits for (`git clone`, `sleep`) ends with it. Jobs a script starts with `&` ignore SIGINT, so a launcher's background watcher, such as the one that wipes `burp-chrome.sh`'s fresh profile, keeps running; such a job must not hold the output open (see [Changing it](#changing-it)). A script that still runs 2 seconds later gets SIGTERM, with the processes it still runs. Run Again (⌘R) stops the current run the same way and starts a new one.
- Leaving the output view doesn't stop the script: after Escape, it reports its end in a HUD. Hiding Tinycast doesn't stop it either, but Tinycast then ends the command, so the script's end goes unreported.
- Scripts run with launchd's PATH, which [bootstrap](bootstrap.md) step `002` sets to include Homebrew (bash 5, `http`, `wg`, `node`, `gh`).
- Tinycast's Settings → Commands → Import Raycast Scripts isn't used: it reads `@raycast.*` headers, which the scripts don't have, and copies them once into Tinycast's `customCommands`, so its commands never followed header changes.

### The header

The header is the comment block right after the shebang (`#` or `//` comments); the first line that isn't a comment ends it. Tags start with `@`, every other comment line is free text:

```bash
#!/usr/bin/env bash
# @title Burp Chrome
# @description Launch Google Chrome pre-wired for Burp Suite.
# @icon Bug orange
#
# @arg browser: Chrome channel to launch
# @value chrome Google Chrome
# @value canary Google Chrome Canary
# @arg profile (optional, custom): Chrome profile to launch with
# @value fresh A throwaway profile, wiped when the browser closes

set -euo pipefail
browser="$1"
profile="${2:-existing}"
```

| Tag | Meaning |
|---|---|
| `@title <text>` | The name in the list; the file name when left out |
| `@description <text>` | What the script does; several lines are joined |
| `@icon <icon> [color]` | A [Raycast icon](https://developers.raycast.com/api-reference/user-interface/icons-and-images#icon) name in any case (`bug`, `Globe`) or an emoji; the color is a Raycast color name (`red`, `orange`, `yellow`, `green`, `blue`, `purple`, `magenta`) or `#rrggbb` |
| `@output view\|hud` | `view` (default) shows the output; `hud` closes Tinycast when the script succeeds and shows its last output line |
| `@arg <name> [(flags)] [: description]` | The next positional argument. The description is the hint while you pick it |
| `@value <value> [description]` | A value of the `@arg` above it. Quote a value that contains spaces: `@value "Burp Suite" The free edition` |
| `@values-from <command>` | More values of the `@arg` above it, from a shell command run when its step opens; at most one per argument |

Flags of an argument, comma-separated:

- `optional`: adds Skip, which passes an empty string so the script uses its own default.
- `custom`: also accepts typed values. An argument without `@value` or `@values-from` lines always does; one with values accepts only those unless it is `custom`.
- `secret`: entered in a password field, never remembered and hidden in the output view; it can't have values.

`@values-from` runs its command with `sh -c` when the argument's step opens, in `~`, and lists each line of its output as a value: the value, optionally followed by a tab and its description. The values picked in the steps before are `$1`, `$2`, … in the command, as in the script, and `$0` is the script. The listed values stay until Tinycast closes; ⌘R in the step runs the command again. A command that takes longer than 30 seconds is stopped. While it runs, a row at the end of the step says so, and shows its error if it fails; recently used values are listed right away. For example, your GitHub repositories, then the branches and tags of the one you picked (`git-clone-copy.sh` does this, and also describes each ref as a branch or a tag):

```bash
# @arg repository (custom): Git URL of the repository to clone
# @values-from gh repo list --limit 1000 --json sshUrl,description --jq '.[] | [.sshUrl, .description // ""] | @tsv'
# @arg branch (optional, custom): Branch or tag to clone
# @values-from git ls-remote --heads --tags --refs "$1" | awk '{ ref = $2; sub("^refs/(heads|tags)/", "", ref); print ref }'
```

### Keyboard shortcuts

| Where | Keys | Action |
|---|---|---|
| Script list | ↵ | Run the script, asking for its arguments |
| | ⌘↵ | Run with the arguments of the last run |
| | ⌘R | Read the scripts folder again |
| | ⌘E | Edit the script |
| | ⌘D | Show or hide the details |
| | ⌘⇧F, `⌘⇧,` | Show in Finder, copy its path |
| Argument step | type, ↵ | Filter the values or type your own, then pick |
| | ⌘R | Run the `@values-from` command again |
| | Esc | Back to the previous argument |
| Output | ↵ | Copy the output |
| | ⌘R, ⌃C | Run again, stop the script |
| | `⌘⇧.` | Copy the terminal command of this run |
| | ⌘E | Edit the script |

### Preferences

- Scripts Folder: the folder whose scripts are listed (default `~/.config/tinycast-scripts`).
- Editor: the app that Edit Script (⌘E) opens scripts in, by name or path as `open -a` takes it, such as `Visual Studio Code`. Empty uses the default text editor (`open -t`), never plain `open`, which can hand a `.sh` file to Terminal and run it.

### The extension's code

- `@raycast/api` 2 with React and TypeScript, bundled by `ray build` (esbuild); no `@raycast/utils`. Tinycast runs it in its own runtime, not in Node ([tinycast.md](tinycast.md#tinycasts-runtime)). The code relies on what that runtime shims: `fs` sync calls, `child_process.spawn` and `execFile`, `util.promisify`, `path`, `os`, `string_decoder` and the `Buffer` global.
- vitest covers `header.ts`, `options.ts`, `values.ts`, `output.ts`, `describe.ts` and `runner.ts`, whose tests start real processes. `catalog.ts`'s folder scan has no tests.

```
src/
  run-script.tsx            The command: script list, detail pane, list actions
  components/
    ArgumentSteps.tsx       nextStep() (picks the view after each value), ArgumentStep (list picker),
                            SecretStep (password form)
    OutputView.tsx          Runs the script on mount and on Run Again, streams output, HUD mode
  hooks/
    useScripts.ts           Scans the folder when the command opens; reload() for ⌘R
    useHistory.ts           Recent values per script in LocalStorage, loaded once on open
    useArgumentValues.ts    Runs a step's @values-from command, cached for the command's lifetime
  lib/
    header.ts               Header parser: the single source of truth for the header grammar
    catalog.ts              Folder scan: which files are scripts, read errors
    options.ts              Picker options, last-run values, history updates
    values.ts               @values-from output parsing (value<TAB>description) and merging
    output.ts               Output cleanup (ANSI, \r), truncation, code fences, shell quoting
    describe.ts             Detail markdown, usage line, step titles
    icons.ts                @icon → Raycast image, with problems for unknown names and colors
    runner.ts               runScript: spawns the file (shebang, cwd ~, stdin closed); Stop signals
                            its process tree (ps, kill). runValuesCommand: sh -c, 30 s timeout
    editor.ts               Edit Script: open -a <editor> or open -t
tests/                      header, options, values, runner, output (which also covers describe.ts)
assets/icon.png             The icon the manifest names
raycast-env.d.ts            Preference types, generated by ray build
```

Design decisions:

- Arguments are positional. Header names are labels; the values reach the script as `$1`, `$2`, … in `@arg` order, a skipped optional one as `""`. Scripts stay plain executables that need no parser.
- Strict unless `custom`: an argument with `@value` or `@values-from` lines accepts only those values. When a strict argument's command lists nothing, its step says so and offers ⌘R instead of asking for a value it would refuse.
- `@values-from` runs on demand, when its step mounts, as `sh -c '<command>' <script> <earlier values…>`, so `$1`, `$2`, … mean what they mean in the script and a list can depend on an earlier pick. Its output is cached by script, argument, command and earlier values until the command ends (a module-level `Map`), so Escape and back doesn't run it again; ⌘R does. Remembered values of such an argument are trusted (shown before the command finishes, and good for ⌘↵), as they can't be checked without running it.
- The folder is scanned when the command opens, not polled: Tinycast ends the command whenever its window hides, so every launch scans afresh.
- Any header problem blocks running, icon problems included, so a typo is noticed instead of silently changing behavior. `Script.errors` holds the parser's and the scan's problems; the list adds the icon's.
- Every argument step is a pushed view, so Escape goes back one argument. The output view is pushed too. Tinycast doesn't display `navigationTitle`, so the step title (`stepTitle`) goes on the first section of the list, or on the empty view when the list has no rows, and the search placeholder holds the argument's description, or its name. A later section keeps its own title (Recent, Values); the Values section ends with the state of the `@values-from` command.
- Leaving the output view never stops the script; only Stop and Run Again do. Scripts are often launchers (Chrome, Burp), which must not end because Tinycast hid. For the same reason, Stop sends SIGINT rather than SIGTERM to the whole process tree: background jobs ignore it, as they do ⌃C.
- History keeps the last five values per argument (`""` for Skip), never secrets. Recent values are listed first (only the last one for a strict argument, to keep the order of its values stable), which makes ↵ on every step repeat the last run.
- A `@values-from` command that runs `ssh`, such as `git ls-remote` over SSH, can hang while 1Password authorizes Tinycast ([tinycast.md](tinycast.md#tinycasts-runtime)). The 30-second timeout then ends the shell but not the `ssh` it started.

## Changing it

- New scripts follow the existing ones:
  - A header as above. Use `@output hud` for quick scripts whose last output line says it all.
  - `set -euo pipefail`, required commands checked up front, clear errors on stderr.
  - Configuration only from environment variables, each with an inline default and a short comment, e.g. `proxy="${BURP_PROXY:-127.0.0.1:8080}"  # Burp proxy listener`. Caches go to `~/.cache/<name>`, persistent data to `~/.local/share/<name>`, never into the scripts folder. A large download that is cheap to fetch again may go to `/tmp`, which macOS clears at reboot, like the ~170 MB Chrome for Testing of `passkeys-tools.sh`.
  - Read arguments by position. A required one fails with its usage (`username="${1:?Usage: entra-user-lookup.sh <username>}"`); a skipped optional one arrives as an empty string (`"${2:-default}"`). Validate a choice with the script's own `choose` function too, since a terminal bypasses the header: it also takes any unique prefix in any case, and exits on anything else, so a `case` on its result needs no `*)` branch.
  - Stay executable: the extension runs the file itself, so its shebang picks the interpreter.
  - Start background jobs with `>/dev/null 2>&1 &`, as `burp-chrome.sh` and `passkeys-tools.sh` do: a job that keeps stdout or stderr open keeps the run Running after the script ends, and Stop can't reach the job once the script is gone.
  - One self-contained script each: no shared libraries or helper files; embedded helper code (JavaScript, …) stays in a heredoc.
  - Pass `dots check`, which lints them with shellcheck and checks that they're executable ([bin.md](bin.md)).
- To change the extension, edit it in `.config/tinycast-extensions/tinycast-scripts`. `npm run check` there type-checks the code and the tests, runs ESLint, Prettier and vitest, all offline; `dots check` runs it. `npm run lint` (`ray lint`) also validates the manifest against the Raycast Store and needs the network, as does `npm run fix-lint` (`ray lint --fix`), which also fixes what ESLint and Prettier can. There is no build script: without `-o`, `ray build` writes into Raycast's extensions folder, which Tinycast doesn't read, so step `031` does the build (see below).
- A change to the header grammar goes into `header.ts` and the header section above together.
- Keep `"name": "tinycast-scripts"`, `"author": "lonetis"` and the command name `run-script` in `package.json`: Karabiner's deeplink and the stored history and preferences depend on them.
- To try a change in Tinycast, run `~/.config/yadm/bootstrap.d/031-tinycast-extensions.sh tinycast-scripts`: it builds the work tree as it is into Tinycast and restarts Tinycast, so agents run it only when the user asks. To check a single view in the real runtime, see [tinycast.md](tinycast.md#tinycasts-runtime).
- Stage changed files one by one (`yadm add -f -- <path>`), never `node_modules`.

## Per-machine setup

None.

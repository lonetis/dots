# Personal scripts (`~/.bin`)

Small commands of my own, on PATH in shells (`.zprofile`) and for GUI apps and Karabiner ([bootstrap](bootstrap.md) step `002`).

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.bin/dots` | yes | manual | My yadm workflow |
| `.bin/model` | yes | manual | Sends a prompt to a language model through a macOS Shortcut |
| `.bin/model-chatgpt`, `model-local`, `model-pcc` | yes | manual | Pipe stdin to the Shortcut of the same name, without `model`'s preamble |

## How it works

- `dots` subcommands: `status`, `diff` (the interactive `hunk` TUI), `check` (below), `edit` (opens `~` in VS Code with the yadm repo, see [vscode.md](vscode.md); the `d` simlayer's `e` runs it, see [karabiner.md](karabiner.md)), `add` (`yadm add -f`), `commit` (message `update`), `push`, `save` (`add -u`, commit, push) and `init` (re-runs `.init.sh` from GitHub, see [bootstrap.md](bootstrap.md)).
- Agents run `dots check` after every change and use plain `yadm` for the rest. They never run the interactive subcommands, `commit` and `push` only when the user asks, and never `save` or `init`.
- `dots check` reads, never writes, and exits 1 when a check fails, printing that check's output:
  - shell scripts: `shellcheck --severity=warning` on every tracked file with a bash or sh shebang;
  - executable bits: every tracked file with a shebang is executable, in git and on disk, because bootstrap, the Tinycast Scripts extension and Karabiner run these files directly;
  - the Karabiner config's `npm run check`: type checking, `go vet` on the OmniWM helper, and whether `karabiner.json` and `settings.luau` hold what the sources generate ([karabiner.md](karabiner.md));
  - git-crypt: no file that `.gitattributes` marks for encryption is committed or staged in plaintext ([yadm.md](yadm.md#secrets-git-crypt)).
- `model -m chatgpt|pcc|local` takes the prompt from `-p`, the remaining arguments or stdin, prepends a preamble that stops the model from treating it as a follow-up, pipes it into the Shortcut `model-<model>` and converts the rich-text answer to plain text with `textutil`.

## Changing it

- New scripts start with `#!/usr/bin/env bash` and `set -euo pipefail`, are executable, and print errors to stderr.
- Add a check to `dots check` as a `check_<name>` function that prints what's wrong and returns non-zero, and register it in `cmd_check`. Keep checks read-only and fast.

## Per-machine setup

- The Shortcuts `model-chatgpt`, `model-pcc` and `model-local` in the Shortcuts app. They aren't in the repo.

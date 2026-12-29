# Personal scripts (`~/.bin`)

Small commands of my own, on PATH in shells (`.zprofile`) and for GUI apps and Karabiner ([bootstrap](bootstrap.md) step `002`).

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.bin/dots` | yes | manual | My yadm workflow |
| `.bin/model` | yes | manual | Sends a prompt to a language model through a macOS Shortcut |
| `.bin/model-chatgpt`, `model-cloud`, `model-cloudpro`, `model-local` | yes | manual | Commands I run by hand: pipe stdin to the Shortcut of the same name, without `model`'s preamble |

## How it works

- `dots` subcommands: `status`, `diff` (the interactive `hunk` TUI), `check` (below), `edit` (opens the VS Code workspace `projects/dots/dots.code-workspace`, which shows `~`, with the yadm repo, see [vscode.md](vscode.md); the `d` simlayer's `e` runs it, see [karabiner.md](karabiner.md)), `add` (`yadm add -f`), `commit` (message `update`), `push`, `save` (`add -u`, commit, push) and `init` (re-runs `.init.sh` from GitHub, see [bootstrap.md](bootstrap.md)).
- Agents run `dots check` after every change and use plain `yadm` for the rest. They never run the interactive subcommands, `commit` and `push` only when the user asks, and never `save` or `init`.
- `dots check` reads, never writes, and exits 1 when a check fails, printing that check's output:
  - shell scripts: `shellcheck --severity=warning` on every tracked file with a bash or sh shebang, with or without arguments after the interpreter;
  - zsh files: `zsh -n` (syntax only; shellcheck doesn't support zsh) on `.zprofile`, `.zshrc` and every tracked file with a zsh shebang, such as OmniWM's AI usage provider;
  - executable bits: every tracked file with a shebang is executable, in git and on disk, because bootstrap, the Tinycast Scripts extension and Karabiner run these files directly;
  - [Codex](codex.md) config and status line tests run offline with Python's `unittest` and bytecode writes disabled.
  - the Karabiner config's `npm run check`, which fails with a request to run `npm ci` when `karabiner-config` has no `node_modules`: type checking, `go vet` and `go test` on the OmniWM helper, that every binding has a description, that `karabiner.json`, `settings.luau` and the shortcuts sheet's `bindings.luau` hold what the sources generate, that the helper program isn't older than its Go sources, and that the helper speaks the running OmniWM's IPC protocol version (only a warning when `omniwmctl` is missing or OmniWM isn't running) ([karabiner.md](karabiner.md));
  - local Tinycast extensions: for every folder in `.config/tinycast-extensions` with a `package.json`, its own `npm run check` when it defines one; a folder without `node_modules` fails with a request to run `npm ci` in it ([tinycast.md](tinycast.md));
  - git-crypt: no file that `.gitattributes` marks for encryption is committed or staged in plaintext ([yadm.md](yadm.md#secrets-git-crypt)).
- A passing check prints only its warning lines, those that start with `- `, indented under its ✓ line. The Karabiner check warns this way when it can't compare the IPC protocol, so a part that wasn't checked doesn't look like one that passed.
- `model -m chatgpt|cloud|cloudpro|local` (`cloud` and `cloudpro` are Private Cloud Compute models) takes the prompt from `-p`, the remaining arguments or stdin, prepends a preamble that stops the model from treating it as a follow-up, pipes it into the Shortcut `model-<model>` and converts the rich-text answer to plain text with `textutil`.
- `model-chatgpt`, `model-cloud`, `model-cloudpro` and `model-local` send stdin as is, without the preamble, and convert the answer the same way. Nothing in the repo calls them: I run them by hand, so they stay.

## Changing it

- New scripts start with `#!/usr/bin/env bash` and `set -euo pipefail`, are executable, and print errors to stderr.
- Add a check to `dots check` as a `check_<name>` function that prints what's wrong and returns non-zero, register it in `cmd_check`, and name it in `dots`' usage text, the list above and [yadm.md](yadm.md)'s command table. To warn without failing, print a line that starts with `- ` and return 0. Keep checks read-only and fast.

## Per-machine setup

- The Shortcuts `model-chatgpt`, `model-cloud`, `model-cloudpro` and `model-local` in the Shortcuts app. They aren't in the repo.

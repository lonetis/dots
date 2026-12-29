# CLAUDE.md — dots

Personal macOS dotfiles (Apple Silicon, Homebrew in `/opt/homebrew`, German keyboard), managed with yadm: `~` is the work tree, so edits take effect immediately (reload the affected tool; the Karabiner config needs a build, and bootstrap step `031` builds the local Tinycast extensions). **The repo is public** (`github.com/lonetis/dots`); only the git-crypt files are private.

This folder, `~/projects/dots`, is where the dotfiles are edited from: it holds only this file and the VS Code workspace. It isn't a git repo and everything else is in `~`, so every path in this file and in the docs is relative to `~` unless it says otherwise.

## Rules

- Use `yadm`, never plain `git`, for this repo. yadm runs git in the current folder, so git resolves relative paths against this folder, not `~`: pass paths as `~/…`, or `cd ~` in the same command.
- **Stage every change; commit or push only when asked.** Stage explicit file paths (`yadm add -f -- ~/<path>`), never directories or globs. Only when the user asks for a commit, run `dots commit` (the message is always `update`), and only when they ask for a push, `dots push`.
- Never write secrets, private hostnames or private repo names into a plaintext file ([yadm.md](../../.docs/yadm.md#secrets-git-crypt)). The one exception: private repos of custom Tinycast extensions go in `.config/tinycast-extensions/repos.txt`.
- Don't hand-edit files that an app or a build writes (`app`, `build` and the generated parts of `hybrid` below). Change them in the app or in the sources.
- Don't run `yadm bootstrap`, `dots init`, `brew bundle install` (or a bare `brew bundle`) or `brew bundle cleanup --force`, nor a single `bootstrap.d` step unless the user asks: they prompt for sudo (`002`), uninstall software (`012`), rebuild the Dock (`020`) and restart Tinycast (`031`). The read-only `brew bundle` commands in [homebrew.md](../../.docs/homebrew.md) are fine.
- Before you change a component, read its doc. After the change, run `dots check` and fix what it reports, then update the doc and stage it with the change.
- Of the `code` plugin's skills, only `code:conventions` applies here.

## Docs

The docs are in `~/.docs`.

| Doc | Covers |
|---|---|
| [yadm.md](../../.docs/yadm.md) | The repo, this folder: staging, commands, git-crypt secrets |
| [bootstrap.md](../../.docs/bootstrap.md) | `.init.sh`, `yadm bootstrap` and its steps, macOS defaults, Dock, PATH for GUI apps |
| [homebrew.md](../../.docs/homebrew.md) | `.Brewfile`: all installed software; `.Appsfile`: apps to install by hand |
| [zsh.md](../../.docs/zsh.md) | `.zprofile`, `.zshrc` |
| [bin.md](../../.docs/bin.md) | `~/.bin`: `dots` (including `dots check`), `model` |
| [git.md](../../.docs/git.md) | `.gitconfig`, commit signing, git-get and `.git-repos` |
| [ssh.md](../../.docs/ssh.md) | `.ssh/config`, 1Password SSH agent |
| [karabiner.md](../../.docs/karabiner.md) | Karabiner-Elements: every keybinding, written in TypeScript |
| [omniwm.md](../../.docs/omniwm.md) | OmniWM window manager, workspaces and the app mapping, the Go helper |
| [tinycast.md](../../.docs/tinycast.md) | Tinycast launcher: settings, store and custom extensions, `.config/tinycast-extensions` |
| [tinycast-scripts.md](../../.docs/tinycast-scripts.md) | The Tinycast Scripts extension and the scripts it runs, `.config/tinycast-scripts` |
| [karabiner-shortcuts.md](../../.docs/karabiner-shortcuts.md) | The Karabiner Shortcuts extension: every Karabiner binding searchable, grouped and triggerable in Tinycast |
| [claude-code.md](../../.docs/claude-code.md) | Claude Code settings and the ccstatusline status line |
| [codex.md](../../.docs/codex.md) | Codex defaults, local settings and terminal status line |
| [vscode.md](../../.docs/vscode.md) | The VS Code workspace for editing `~` (`dots edit`) |

## Doc structure

Every doc in `~/.docs` covers one component and has the same sections. New docs follow it, and the table above lists them.

```markdown
# <Component>

<What it is and its role, in one paragraph.>

## Files
| Path | Tracked | Managed by | Purpose |   ← every file and folder the component uses, tracked or not

## How it works
## Changing it
## Per-machine setup                         ← what isn't in the repo; "None." if nothing
```

- **Path**: relative to `~`, like every path in the docs.
- **Tracked**: `yes`, `no` or `🔒` (tracked and encrypted with git-crypt).
- **Managed by**: `manual` (written by hand: edit it), `app` (the app writes it from its settings window or TUI and rewrites it on every change: change it there, then review and stage the rewrite), `build` (generated from sources in this repo: edit the sources and rebuild) or `hybrid` (several of these; the Purpose column says which part comes from where). An untracked file names the program that writes it instead (`npm`, `zsh`, `bootstrap`, `Karabiner-Elements`, `VS Code`, …), never `app`; one you create by hand is `manual`.

To add a tool: put its config under `~/.config/<tool>/` when the tool supports that, add the tool to `.Brewfile`, stage only config files (no caches or state), add a `bootstrap.d` step when setup needs more than files, and write its doc. A new check belongs in `dots check` ([bin.md](../../.docs/bin.md)). `README.md` stays user-facing and covers bootstrap only.

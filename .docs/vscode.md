# VS Code (`dots edit`)

The VS Code workspace for editing the dotfiles: it opens `~` with the settings that make that practical, while a window opened on `~` itself stays a plain VS Code window. Editor settings and extensions are elsewhere: the extensions are in `.Brewfile` ([homebrew.md](homebrew.md)), the user settings aren't tracked.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `projects/dots/dots.code-workspace` | yes | manual | The workspace: `~` as its only folder, and the settings for it |
| `~/Library/Application Support/Code/User/` | no | VS Code | User settings, keybindings, state |

## How it works

- `dots edit` opens the workspace. Its one folder is `~` (`../..`, relative to the workspace file), so the explorer shows `~` itself. The settings are in the workspace file, not in `.vscode/settings.json`, so they apply only in this workspace.
- VS Code's git extension finds no `~/.git`, so `dots edit` starts VS Code with `GIT_DIR` and `GIT_WORK_TREE` pointing at the yadm repo. VS Code passes them only to the window `dots edit` opens. A window that opens the workspace another way (Open Recent, the "Open Workspace" prompt when VS Code opens `projects/dots` as a folder, a restore after a restart) has the settings but no Source Control.
- Because `.gitignore` is `*`, the explorer greys out every untracked file and every folder without tracked files. The settings keep untracked files out of Source Control (`git status -uno`, so git never scans `$HOME`), hide and skip non-dot entries in the explorer and search, and remove both variables from the integrated terminal, so plain `git` there still works on other repos.
- `files.watcherExclude` excludes non-dot entries and busy dot folders without tracked files (caches, `.claude/*/`, `.vscode/extensions`, `.local/share` except `yadm`, OmniWM's `shell/default`). The git extension refreshes from a watcher on the yadm repo, so `.local/share/yadm` must stay watched.

## Changing it

- Put settings in the workspace file's `settings`. A `.vscode/settings.json` in `~` would apply to every window opened on `~`.
- When a new dot folder churns, add it to `files.watcherExclude`; when a folder gains tracked files, narrow its exclusion.

## Per-machine setup

- When the workspace window has no Source Control, close it and run `dots edit` again.

# Homebrew

`.Brewfile` is the single source of truth for installed software. Bootstrap installs it and then **removes everything not listed**, so anything installed by hand has to be added here or it disappears on the next bootstrap.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.Brewfile` | yes | manual | Taps, formulae, casks, Mac App Store apps, VS Code extensions, Go, uv and npm packages |

## How it works

- Bootstrap step `012` runs `brew bundle install --global` (which reads `~/.Brewfile`) and then `brew bundle cleanup --global --force`, which uninstalls and untaps what isn't listed.
- Sections, in this order: `tap`, `brew`, tap-qualified `brew`, `cask`, `mas`, `vscode`, `go`, `uv`, `npm`. Entries are alphabetical inside each section; the Python formulae keep `brew bundle dump`'s dependency order.
- Every `brew` and `cask` line has a `# description` comment above it, the one `brew bundle dump` writes: `brew desc <name>`, or for a cask `brew desc --cask <name>` without its "(Name) " prefix.
- `brew "bash"` makes `/usr/bin/env bash` resolve to bash 5 in shells and GUI apps (PATH from [bootstrap](bootstrap.md) step `002`).

## Changing it

- Add or remove entries in the format above. `brew bundle dump --file=<tmp>` writes the `# description` comment above every `brew` and `cask` entry; copy new entries from it.
- An entry you add is installed by the next bootstrap. When it's needed sooner, install just that package (`brew install <name>`, `brew install --cask <name>`, …), so the Brewfile and the machine agree.
- These are read-only and safe to run: `brew bundle dump --file=<tmp>`, to compare with `.Brewfile` and find what's missing, and `brew bundle cleanup --global` without `--force`, which lists what bootstrap would remove. `brew bundle check --global` also fails when an npm package is merely outdated, so it doesn't show drift.
- Don't run `brew bundle install` (or a bare `brew bundle`) or bootstrap unless the user asks; agents never run `brew bundle cleanup --force`.

## Per-machine setup

- Sign in to the App Store for the `mas` entries.

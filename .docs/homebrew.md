# Homebrew

`.Brewfile` is the single source of truth for installed software. Bootstrap installs it and then **removes everything not listed**, so anything installed by hand has to be added here or it disappears on the next bootstrap. Apps that neither Homebrew nor mas can install are listed in `.Appsfile`; bootstrap neither installs nor removes them.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.Brewfile` | yes | manual | Taps, formulae, casks, Mac App Store apps, VS Code extensions, Go, uv and npm packages |
| `.Appsfile` | yes | manual | Apps that neither Homebrew nor mas can install, with their download pages; a plain list that nothing reads |

## How it works

- Bootstrap step `012` runs `brew bundle install --global` (which reads `~/.Brewfile`) and then `brew bundle cleanup --global --force`, which uninstalls and untaps what isn't listed.
- Sections, in this order: `tap`, `brew`, tap-qualified `brew`, `cask`, `mas`, `vscode`, `go`, `uv`, `npm`. Entries are alphabetical inside each section; the Python formulae keep `brew bundle dump`'s dependency order.
- Every `brew` and `cask` line has a `# description` comment above it, the one `brew bundle dump` writes: `brew desc <name>`, or for a cask `brew desc --cask <name>` without its "(Name) " prefix.
- `brew "bash"` makes `/usr/bin/env bash` resolve to bash 5 in shells and GUI apps (PATH from [bootstrap](bootstrap.md) step `002`).

## Changing it

- Add or remove entries in the format above. `brew bundle dump --file=<tmp>` writes the `# description` comment above every `brew` and `cask` entry; copy new entries from it.
- An entry you add is installed by the next bootstrap. When it's needed sooner, install just that package (`brew install <name>`, `brew install --cask <name>`, …), so the Brewfile and the machine agree.
- An app goes in `.Appsfile` only when it has no cask (`brew search --cask <name>`; the token can differ from the app's name, like `rex-app` for Rex) and `mas lookup <id>` doesn't find it. Entries have the `.Brewfile` format, `app "<name>", "<download page>"` with a `# description` above, in alphabetical order. When an app gets a cask, move it to `.Brewfile`.
- To bring an app that's already in `/Applications` under Homebrew, run `brew install --cask --adopt <name>`, which keeps the installed copy, or `--force` instead of `--adopt`, which replaces it with the cask's version. `--adopt` fails when the versions differ, unless the cask is marked `auto_updates`.
- These are read-only and safe to run: `brew bundle dump --file=<tmp>`, to compare with `.Brewfile` and find what's missing, and `brew bundle cleanup --global` without `--force`, which lists what bootstrap would remove. `brew bundle check --global` also fails when an npm package is merely outdated, so it doesn't show drift.
- Don't run `brew bundle install` (or a bare `brew bundle`) or bootstrap unless the user asks; agents never run `brew bundle cleanup --force`.

## Per-machine setup

- Sign in to the App Store for the `mas` entries.
- Install the apps in `.Appsfile` by hand.

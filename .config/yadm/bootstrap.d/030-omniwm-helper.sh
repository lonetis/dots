#!/usr/bin/env bash
set -euo pipefail

# Installs the Karabiner config's packages, which `dots check` and the Karabiner build need,
# then builds the OmniWM helper that Karabiner's OmniWM bindings run (see .docs/omniwm.md).
# Only the helper's Go sources are tracked; the Karabiner build rebuilds it after every change.
# Runs before the Tinycast extensions step (031), which fails on a fresh machine until
# 1Password's SSH agent is set up; this step doesn't need the agent.
npm --prefix "$HOME/.config/karabiner-config" ci --no-audit --no-fund
npm --prefix "$HOME/.config/karabiner-config" run helper

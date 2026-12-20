# Codex

Personal [Codex defaults](https://developers.openai.com/codex/config-basic/) and a terminal status line matching [Claude Code's ccstatusline](claude-code.md). The repo holds the settings that travel between Macs. Codex also stores private paths, trust decisions and app settings in its live config, so that file stays local.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.config/codex/config.toml` | yes | manual | Model, effort, permissions, native status items and custom provider |
| `.config/codex/apply.py` | yes | manual | Merges the defaults through the Codex app server |
| `.config/yadm/bootstrap.d/021-codex.sh` | yes | manual | Applies the defaults after Homebrew installs Codex and Python |
| `.config/codex/statusline.py` | yes | manual | Local Python status line provider using MCP over stdio |
| `.config/codex/test_statusline.py` | yes | manual | Offline checks run by [dots check](bin.md) |
| `~/.codex/config.toml` | no | Codex | Live user config, including local projects, hooks, plugins and other MCP servers |
| Everything else under `~/.codex/` | no | Codex | Credentials, sessions, caches, memories and app state. Never stage these files |

## How it works

- [Bootstrap](bootstrap.md) step `021` runs `apply.py`. It expands the provider path and asks `codex app-server` to merge the tracked keys with `config/batchWrite`. Reapplying restores those defaults and leaves unrelated settings alone.
- New sessions default to GPT-6.3 Astra with `xhigh` reasoning. **YOLO mode** combines `approval_policy = "never"` with `default_permissions = ":danger-full-access"`. Commands can modify files outside the project and access the network without asking. For a read-only session with approval prompts, run `codex -s read-only -a on-request`.
- The [status line provider](https://github.com/openai/codex/tree/rust-v0.179.0/codex-rs/skills/src/assets/samples/create-statusline) renders the active thread's snapshot. It shows a named CLI profile when selected, otherwise 💼 for a reported workspace or 🏠 by default. These icons don't identify the signed-in account.
- The row shows model, effort, processing tier, permission mode, context used, session cost (or credits or tokens), usage limits and resets, folder, branch and line changes. YOLO appears only when the thread has both settings. Codex reports its own context percentage. The tier takes the place of Ultracode. There is no Fable quota in Codex.
- Limits show **used** percentages. Window lengths determine the labels because some accounts only have a weekly limit. The five-hour reset counts down and the weekly reset uses the local weekday and time. Fields without data stay hidden. The provider reads no credentials or transcripts.
- Git information is cached for five seconds. Counts compare tracked files to `HEAD`, including staged and unstaged edits. In `~/projects/dots` the provider uses `yadm` for the home work tree.

## Changing it

- Edit `.config/codex/config.toml`, run `python3 -I ~/.config/codex/apply.py` and start a fresh CLI session. Settings changed in Codex stay local unless copied into the tracked file. Never copy the whole live file.
- Edit `statusline.py` for layout or colors and restart Codex. Use `/statusline` → **Choose a status line provider** to switch between **Dots status line** and **Default status line**. The built-in layout uses `tui.status_line`.
- Run `dots check` and compare the live footer with `/status`. Usage and cost fields may need a turn to appear.

## Per-machine setup

Sign in with `codex login`. Project trust, plugins and other machine-specific settings stay local.

# Claude Code

Settings of Claude Code and its status line, [ccstatusline](https://github.com/sirmalloc/ccstatusline). This doc is named `claude-code.md` because a `claude.md` would be loaded as a nested CLAUDE.md on a case-insensitive file system.

## Files

| Path | Tracked | Managed by | Purpose |
|---|---|---|---|
| `.claude/settings.json` | yes | app | User settings; Claude Code rewrites it when settings change |
| `.config/ccstatusline/settings.json` | yes | app | Status line layout; ccstatusline's TUI rewrites it |
| everything else under `~/.claude/` | no | Claude Code | Transcripts, memory, plugins, projects. Never add any of it |
| `~/.claude.json` | no | Claude Code | Account and project state. Never add it |
| `~/.cache/ccstatusline/` | no | ccstatusline | Usage cache and locks, also read by OmniWM's AI usage provider ([omniwm.md](omniwm.md#ai-usage)) |

## How it works

- There is no global `~/.claude/CLAUDE.md`. Coding conventions come from the skills of the `code` plugin, which load when they apply; of those, only `code:conventions` applies to this repo.
- The dots instructions are in `projects/dots/CLAUDE.md`. Claude Code loads every `CLAUDE.md` from the session's directory upward, so they load only in sessions started in `~/projects/dots` (or below it), and a session in `~` is an ordinary one. `claudeMdExcludes` (`/Users/*/CLAUDE.md`) keeps a stray `~/CLAUDE.md` from loading in every project under `~`. `pluginConfigs["cc-plugin-agents-md@builtin"].options.instructionFiles = "claude-md-and-agents-md"` also loads `AGENTS.md` files, so don't add one to `~`.
- `permissions.defaultMode` is `bypassPermissions`, with no deny rules. What agents may not run in this repo (commit or push unless asked, bootstrap or a single bootstrap step, `dots init`, `brew bundle cleanup --force`) is a rule in `projects/dots/CLAUDE.md`, not a permission.
- `preferredNotifChannel` is `ghostty` (OSC 777), which both Ghostty and Rex show. The default `auto` doesn't recognize Rex (`TERM_PROGRAM=rex`) and sends nothing there.
- The `code-review` and `code-simplifier` plugins are off because they duplicate the built-in `/code-review` and `/simplify` and the `pr-review-toolkit:code-simplifier` agent. The three browser plugins (Playwright, Chrome DevTools, Claude in Chrome) overlap, but all three are in use.
- The `typescript-lsp` plugin runs `typescript-language-server`, which needs a TypeScript that ships `tsserver`: version 6 or older in the project's `node_modules`. The global `brew "typescript"` is 7, which dropped `tsserver`.
- ccstatusline is installed globally through `npm "ccstatusline"` (faster than `npx` on every render) and set as the `statusLine` command. Its one row shows the profile (🏠 private or 💼 work), model, effort, ultracode (`on` or `off`), permission mode, context (against the auto-compaction point), session cost, the 5h and weekly limits with reset times, the weekly Fable limit, the folder (`~`-abbreviated) and git.
- The profile widget is a `custom-command` that prints 💼 when `NDS_CLAUDE_CODE_OAUTH_TOKEN` is set, which only `claude-nds` sets ([zsh.md](zsh.md)), and 🏠 otherwise. It can't test `CLAUDE_CODE_OAUTH_TOKEN`: Claude Code strips that from the status line command's environment.
- The usage widgets (5h, weekly, Fable) take their values from `rate_limits` in the statusLine JSON, which belongs to the session's account, so a `claude-nds` session shows the work limits. ccstatusline calls the usage API with the Keychain login only for values the JSON lacks.
- ccstatusline has no widget for ultracode or permission mode, and the statusLine JSON carries neither. Two `custom-command` widgets read them from the transcript (`transcript_path`): the last `ultra_effort_enter`/`ultra_effort_exit` attachment and the last `permissionMode`. Both update with the next prompt; until the transcript exists, ultracode shows `off` and the mode widget prints nothing.

## Changing it

- Change settings through Claude Code (`/config`, `/permissions`, `/plugin`, …) or ask the user; review and stage the rewritten file.
- Change the status line in ccstatusline's TUI (`ccstatusline` without stdin). Test a layout by piping in a captured statusLine JSON: `ccstatusline --config <file> < input.json`. Update it with `npm update -g ccstatusline` or `brew bundle`.

## Per-machine setup

- Log in to Claude Code and install the plugins listed in `enabledPlugins`.

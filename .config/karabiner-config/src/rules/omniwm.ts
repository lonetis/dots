import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwm } from '../commands.ts'
import { deKey, hyper, lCmdHyper } from '../keys.ts'

// OmniWM itself.
// Every OmniWM binding lives in Karabiner; OmniWM's own hotkeys are off (hotkeysEnabled = false in ~/.config/omniwm/settings.luau).

export const omniwmRules: RuleBuilder[] = [
  rule('omniwm: search').manipulators([
    map(deKey('␣'), hyper)
      .to$(omniwm('open-command-palette windows'))
      .description("search all windows in OmniWM's command palette, or close the palette when it already shows that search"),
    map(deKey('⏎'), lCmdHyper)
      .to$(omniwm('toggle-overview'))
      .description("show or hide OmniWM's overview of all workspaces"),
  ]),

  rule('omniwm: quake terminal').manipulators([
    // OmniWM sets the terminal up from quakeTerminal in settings.luau.
    map(deKey('⏎'), hyper)
      .to$(omniwm('toggle-quake-terminal'))
      .description("show or hide OmniWM's Ghostty quake terminal"),
  ]),
]

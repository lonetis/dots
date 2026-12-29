import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwm, omniwmHelper, omniwmShell } from '../commands.ts'
import { fallbackLabel } from '../helper.ts'
import { deKey, lCmd, lCtrlHyper } from '../keys.ts'

// Left ⌃ + Hyper runs one-off actions: on the focused window, on floating windows, on the layout of the workspace and on every window at once.
// It also opens the shortcuts sheet.
// Unlike the other OmniWM layers (rules/index.ts) they don't reuse the focus keys, so most of them sit on a key named after them.

export const actionRules: RuleBuilder[] = [
  rule('omniwm: actions').manipulators([
    map(deKey('f'), lCtrlHyper)
      .to$(omniwm('toggle-fullscreen'))
      .description("toggle OmniWM's own fullscreen for the focused window, which fills the display without a macOS fullscreen space"),
    map(deKey('m'), lCtrlHyper)
      .to(deKey('m'), lCmd)
      .description('minimize the focused window (sends ⌘m)'),
    map(deKey('w'), lCtrlHyper)
      .to$(omniwm('close-focused-window'))
      .description('close the focused window through its close button'),
    map(deKey('⌫'), lCtrlHyper)
      .to$(omniwmHelper('close-others'))
      .description("close every other window on the focused window's workspace, minimized ones and those of hidden apps included; hidden scratchpad windows stay"),

    map(deKey('t'), lCtrlHyper)
      .to$(omniwm('toggle-focused-window-floating'))
      .description('toggle the focused window between tiled and floating'),
    map(deKey('r'), lCtrlHyper)
      .to$(omniwm('raise-all-floating-windows'))
      .description('raise every visible floating window above the tiled ones'),

    map(deKey('l'), lCtrlHyper)
      .to$(omniwm('toggle-workspace-layout'))
      .description('switch the current workspace between the niri layout (scrolling columns) and dwindle (binary splits)'),
    map(deKey('c'), lCtrlHyper)
      .to$(omniwm('toggle-column-tabbed'))
      .description('niri only: toggle tabbed mode for the focused column'),
    map(deKey('b'), lCtrlHyper)
      .to$(omniwm('balance-sizes'))
      .description('balance the window sizes on the current workspace'),

    map(deKey('␣'), lCtrlHyper)
      .to$(omniwmHelper('move-all-to-default'))
      .description(
        `move every window to its app's workspace from apps.json (${fallbackLabel} for unlisted apps), on every workspace and display, except scratchpad windows; ` +
          'focus stays on this workspace',
      ),

    map(deKey('k'), lCtrlHyper)
      .to$(omniwmShell('toggle shortcuts'))
      .description('show or hide this sheet of all shortcuts, an OmniWM drawer generated from these descriptions'),
  ]),
]

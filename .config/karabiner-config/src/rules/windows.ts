import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwm, omniwmHelper, orElse } from '../commands.ts'
import { deKey, hyper, lCmd, lCmdHyper, lCmdShiftHyper, lCtrlHyper } from '../keys.ts'

// The focused window and the layout of its workspace: Hyper moves focus, left ⌘ + Hyper
// moves and resizes the window, left ⌃ + Hyper switches one-off controls such as
// fullscreen and floating. Workspaces use either OmniWM's niri layout (scrolling columns)
// or dwindle (binary splits). Where a command exists for one layout only, the binding
// falls back to the other's equivalent.

export const windowRules: RuleBuilder[] = [
  rule('omniwm: window management').manipulators([
    map(deKey('↑'), hyper).to$(omniwm('focus up')).description('focus up'),
    map(deKey('↓'), hyper).to$(omniwm('focus down')).description('focus down'),
    map(deKey('←'), hyper).to$(omniwm('focus left')).description('focus left'),
    map(deKey('→'), hyper).to$(omniwm('focus right')).description('focus right'),
    // niri: swap columns left / right, reorder within the column up / down
    map(deKey('↑'), lCmdHyper).to$(omniwm('move up')).description('move up'),
    map(deKey('↓'), lCmdHyper).to$(omniwm('move down')).description('move down'),
    map(deKey('←'), lCmdHyper).to$(omniwm('move left')).description('move left'),
    map(deKey('→'), lCmdHyper).to$(omniwm('move right')).description('move right'),
    // niri only, no fallback: moving is ⌘ + Hyper + arrow
    map(deKey('↑'), lCmdShiftHyper).to$(omniwm('consume-window-into-column')).description('join the column'),
    map(deKey('↓'), lCmdShiftHyper).to$(omniwm('expel-window-from-column')).description('leave the column'),
    map(deKey('←'), lCmdShiftHyper).to$(omniwm('consume-or-expel-window-left')).description('join or leave the column to the left'),
    map(deKey('→'), lCmdShiftHyper).to$(omniwm('consume-or-expel-window-right')).description('join or leave the column to the right'),

    // niri: column width; dwindle: focused window
    map(deKey('+'), lCmdHyper).to$(orElse(omniwm('set-container-primary-span +10%'), omniwm('resize-focused grow'))).description('grow'),
    map(deKey('-'), lCmdHyper).to$(orElse(omniwm('set-container-primary-span -10%'), omniwm('resize-focused shrink'))).description('shrink'),
    map(deKey('b'), lCtrlHyper).to$(omniwm('balance-sizes')).description('balance sizes'),
    map(deKey('#'), lCmdHyper).to$(omniwm('cycle-size forward')).description('cycle size presets (1/3, 1/2, 2/3)'),

    map(deKey('f'), lCtrlHyper).to$(omniwm('toggle-fullscreen')).description('fullscreen within omniwm'),
    map(deKey('m'), lCtrlHyper).to(deKey('m'), lCmd).description('minimize'),

    map(deKey('w'), lCtrlHyper).to$(omniwm('close-focused-window')).description('close the window'),
    map(deKey('⌫'), lCtrlHyper).to$(omniwmHelper('close-others')).description('close every other window on the workspace'),
  ]),

  rule('omniwm: layout management').manipulators([
    map(deKey('t'), lCtrlHyper).to$(omniwm('toggle-focused-window-floating')).description('tiling / floating'),
    map(deKey('r'), lCtrlHyper).to$(omniwm('raise-all-floating-windows')).description('raise every floating window above the tiled ones'),
    map(deKey('l'), lCtrlHyper).to$(omniwm('toggle-workspace-layout')).description('niri / dwindle'),
    map(deKey('c'), lCtrlHyper).to$(omniwm('toggle-column-tabbed')).description('niri: tabbed column'),
  ]),
]

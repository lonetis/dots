import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwm, omniwmHelper, orElse } from '../commands.ts'
import { deKey, hyper, lCmd, lCmdHyper, lCmdShiftHyper, lCtrlHyper } from '../keys.ts'

// The focused window and the layout of its workspace: Hyper moves focus, left ⌘ + Hyper moves and resizes the window, left ⌃ + Hyper switches one-off controls such as fullscreen and floating.
// Workspaces use either OmniWM's niri layout (scrolling columns) or dwindle (binary splits).
// Where a command exists for one layout only, the binding falls back to the other's equivalent.
// Focus stays on its display (focus.crossesMonitorAtEdge is off) and in niri wraps around at the ends of the columns (niri.infiniteLoop).

export const windowRules: RuleBuilder[] = [
  rule('omniwm: window management').manipulators([
    map(deKey('↑'), hyper)
      .to$(omniwm('focus up'))
      .description('focus the window above on this display, in dwindle through a tab group first'),
    map(deKey('↓'), hyper)
      .to$(omniwm('focus down'))
      .description('focus the window below on this display, in dwindle through a tab group first'),
    map(deKey('←'), hyper)
      .to$(omniwm('focus left'))
      .description('focus the window on the left on this display, in niri wrapping around from the first column to the last'),
    map(deKey('→'), hyper)
      .to$(omniwm('focus right'))
      .description('focus the window on the right on this display, in niri wrapping around from the last column to the first'),
    // niri.moveWindowStacksIntoColumn is off, so a window alone in its column swaps columns instead of joining the next one.
    map(deKey('↑'), lCmdHyper)
      .to$(omniwm('move up'))
      .description('move the focused window up: niri reorders it in its column, dwindle joins or extracts it'),
    map(deKey('↓'), lCmdHyper)
      .to$(omniwm('move down'))
      .description('move the focused window down: niri reorders it in its column, dwindle joins or extracts it'),
    map(deKey('←'), lCmdHyper)
      .to$(omniwm('move left'))
      .description('move the focused window left: niri swaps a window alone in its column with the column on the left and moves one out of a stacked column to the left, dwindle joins or extracts it'),
    map(deKey('→'), lCmdHyper)
      .to$(omniwm('move right'))
      .description('move the focused window right: niri swaps a window alone in its column with the column on the right and moves one out of a stacked column to the right, dwindle joins or extracts it'),
    // niri only, no fallback: moving is ⌘ + Hyper + arrow.
    map(deKey('↑'), lCmdShiftHyper)
      .to$(omniwm('consume-window-into-column'))
      .description('niri only: pull the top window of the next column into the focused column, or swap the two columns when minimum window sizes leave too little room for it there'),
    map(deKey('↓'), lCmdShiftHyper)
      .to$(omniwm('expel-window-from-column'))
      .description('niri only: move the bottom window of the focused column out into a new column after it'),
    map(deKey('←'), lCmdShiftHyper)
      .to$(omniwm('consume-or-expel-window-left'))
      .description('niri only: when the focused window is alone in its column, move it into the column on the left, or swap the two columns when minimum window sizes leave too little room for it there; otherwise move it out of its column to the left'),
    map(deKey('→'), lCmdShiftHyper)
      .to$(omniwm('consume-or-expel-window-right'))
      .description('niri only: when the focused window is alone in its column, move it into the column on the right, or swap the two columns when minimum window sizes leave too little room for it there; otherwise move it out of its column to the right'),

    map(deKey('+'), lCmdHyper)
      .to$(orElse(omniwm('set-container-primary-span +10%'), omniwm('resize-focused grow')))
      .description('niri: widen the focused column by 10 %; dwindle, where that fails: grow the focused window'),
    map(deKey('-'), lCmdHyper)
      .to$(orElse(omniwm('set-container-primary-span -10%'), omniwm('resize-focused shrink')))
      .description('niri: narrow the focused column by 10 %; dwindle, where that fails: shrink the focused window'),
    map(deKey('b'), lCtrlHyper)
      .to$(omniwm('balance-sizes'))
      .description('balance the window sizes on the current workspace'),
    map(deKey('#'), lCmdHyper)
      .to$(omniwm('cycle-size forward'))
      .description("cycle the focused window through the layout's size presets (niri: its column at 1/3, 1/2 and 2/3 of the display)"),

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
  ]),

  rule('omniwm: layout management').manipulators([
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
  ]),
]

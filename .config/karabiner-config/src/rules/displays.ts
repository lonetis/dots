import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwmHelper } from '../commands.ts'
import { deKey, lAltHyper, lCmdHyper } from '../keys.ts'

// Windows and workspaces between displays: left ⌘ + Hyper sends the window without following
// it (pressing the key again right away follows it), left ⌥ + Hyper moves the workspace.
// The helper steps along the rows of the monitor grid from OmniWM's Monitor Setup (left to
// right without one), wrap around at the last display and route over the grid, because
// OmniWM itself only moves a workspace to an adjacent display.

export const displayRules: RuleBuilder[] = [
  rule('omniwm: display management').manipulators([
    map(deKey(','), lCmdHyper).to$(omniwmHelper('move-window-to-display', 'prev')).description('send the focused window to the display on the left'),
    map(deKey('.'), lCmdHyper).to$(omniwmHelper('move-window-to-display', 'next')).description('send the focused window to the display on the right'),
    map(deKey(','), lAltHyper).to$(omniwmHelper('move-workspace', 'prev')).description('move the focused workspace to the display on the left'),
    map(deKey('.'), lAltHyper).to$(omniwmHelper('move-workspace', 'next')).description('move the focused workspace to the display on the right'),
  ]),
]

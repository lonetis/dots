import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { omniwmHelper } from '../commands.ts'
import { listOf } from '../descriptions.ts'
import { followSeconds } from '../helper.ts'
import { deKey, lAltHyper, lCmdHyper } from '../keys.ts'
import { pinnedKeys, workspaceLabel } from '../workspaces.ts'

// Windows and workspaces between displays: left ⌘ + Hyper sends the window, left ⌥ + Hyper moves the workspace.
// The helper orders the displays left to right by the centers of their frames (top to bottom where two are level) and wraps around at either end.
// OmniWM only moves a workspace to an adjacent display, so the helper hops along a route of adjacent displays, picked from the frames the way OmniWM's macOS routing mode does.

const order = 'displays ordered left to right, wrapping around'
const pinned = `pinned workspaces ${listOf(pinnedKeys.map(workspaceLabel))} don't move`

function sendDescription(side: 'previous' | 'next'): string {
  return (
    `send the focused window to the workspace shown on the ${side} display (${order}) without following it; ` +
    `pressing again within ${followSeconds} s follows the window`
  )
}

function moveDescription(side: 'previous' | 'next'): string {
  return `move the focused workspace to the ${side} display (${order}) and focus it there; the display it leaves shows its last focused workspace; ${pinned}`
}

export const displayRules: RuleBuilder[] = [
  rule('omniwm: display management').manipulators([
    map(deKey(','), lCmdHyper)
      .to$(omniwmHelper('move-window-to-display', 'prev'))
      .description(sendDescription('previous')),
    map(deKey('.'), lCmdHyper)
      .to$(omniwmHelper('move-window-to-display', 'next'))
      .description(sendDescription('next')),
    map(deKey(','), lAltHyper)
      .to$(omniwmHelper('move-workspace', 'prev'))
      .description(moveDescription('previous')),
    map(deKey('.'), lAltHyper)
      .to$(omniwmHelper('move-workspace', 'next'))
      .description(moveDescription('next')),
  ]),
]

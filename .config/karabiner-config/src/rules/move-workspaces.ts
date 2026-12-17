import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { omniwmHelper } from '../commands.ts'
import { listOf } from '../descriptions.ts'
import { displayOrder, swapSeconds } from '../helper.ts'
import { deKey, lAltHyper } from '../keys.ts'
import { pinnedKeys, pinnedMonitor, workspaceKeys, workspaceLabel, type WorkspaceKey } from '../workspaces.ts'

// Left ⌥ + Hyper moves a workspace as left ⌘ + Hyper moves a window (rules/move-windows.ts): a workspace key pulls the workspace to the display under the pointer (a summon), , and . move the focused workspace to another display.

const pinned = `pinned workspaces ${listOf(pinnedKeys.map(workspaceLabel))} don't move`

function summonDescription(key: WorkspaceKey): string {
  const label = workspaceLabel(key)
  const monitor = pinnedMonitor(key)
  if (monitor !== undefined) {
    return `switch to workspace ${label} where it is and focus it; pinned to the ${monitor} display, it never moves to the display under the pointer`
  }
  return (
    `show workspace ${label} on the display under the pointer and focus it, or switch to it when it is there already; ` +
    `if ${label} was visible on another display, that display shows its last focused workspace, and pressing again within ${swapSeconds} s ` +
    `sends the workspace that ${label} replaced to that display instead, so the two swap displays (not when the replaced one is pinned)`
  )
}

function moveDescription(side: 'previous' | 'next'): string {
  return `move the focused workspace to the ${side} display (${displayOrder}) and focus it there; the display it leaves shows its last focused workspace; ${pinned}`
}

export const moveWorkspaceRules: RuleBuilder[] = [
  rule('omniwm: move workspaces').manipulators([
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lAltHyper)
        .to$(omniwmHelper('summon', key))
        .description(summonDescription(key)),
    ),

    // OmniWM only moves a workspace to an adjacent display, so the helper hops along a route of adjacent displays, picked from the frames the way OmniWM's macOS routing mode does.
    map(deKey(','), lAltHyper)
      .to$(omniwmHelper('move-workspace', 'prev'))
      .description(moveDescription('previous')),
    map(deKey('.'), lAltHyper)
      .to$(omniwmHelper('move-workspace', 'next'))
      .description(moveDescription('next')),
  ]),
]

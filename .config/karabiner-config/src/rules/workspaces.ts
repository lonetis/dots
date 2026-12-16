import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { omniwm, omniwmHelper, orElse } from '../commands.ts'
import { fallbackKey, followSeconds, swapSeconds } from '../helper.ts'
import { deKey, hyper, lAltHyper, lCmdAltHyper, lCmdHyper, lCtrlHyper } from '../keys.ts'
import { pinnedMonitor, workspaceKeys, workspaceLabel, type WorkspaceKey } from '../workspaces.ts'

// Hyper plus a workspace key goes to the key's app or, without one, to its workspace (rules/apps.ts).
// Left ⌥ + Hyper and left ⌘⌥ + Hyper reach every workspace.

const fallback = workspaceLabel(fallbackKey)
const follow = `pressing again within ${followSeconds} s follows the window`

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

export const workspaceRules: RuleBuilder[] = [
  rule('omniwm: workspace management').manipulators([
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lAltHyper)
        .to$(omniwmHelper('summon', key))
        .description(summonDescription(key)),
    ),
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lCmdAltHyper)
        .to$(omniwmHelper('send-window', key))
        .description(`send the focused window to workspace ${workspaceLabel(key)} without following it, also when ${workspaceLabel(key)} is shown on another display; ${follow}`),
    ),
    map(deKey('^'), hyper)
      .to$(omniwm('switch-workspace back-and-forth'))
      .description('switch the focused display back to the workspace it showed before'),
    map(deKey('⇥'), hyper)
      .to$(orElse(omniwm('focus previous'), omniwm('switch-workspace back-and-forth')))
      .description('focus the window focused before, or when that fails (e.g. it was closed) switch the focused display back to the workspace it showed before'),
    map(deKey('␣'), lCmdHyper)
      .to$(omniwmHelper('send-window', 'default'))
      .description(
        `send the focused window to its app's workspace from apps.json without following it, ` +
          `or to ${fallback} when the app isn't listed or the window is there already; ${follow}`,
      ),
    map(deKey('␣'), lCtrlHyper)
      .to$(omniwmHelper('move-all-to-default'))
      .description(
        `move every window except scratchpad windows, on every workspace and display, to its app's workspace from apps.json (${fallback} for unlisted apps); ` +
          'focus stays on this workspace',
      ),
  ]),
]

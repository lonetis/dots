import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { omniwmHelper } from '../commands.ts'
import { followAgain } from '../helper.ts'
import { deKey, lCmdAltHyper } from '../keys.ts'
import { workspaceKeys, workspaceLabel } from '../workspaces.ts'

// Left ⌘⌥ + Hyper pushes the focused window to any workspace and leaves focus where it is: the counterpart of the pulls on left ⌘ + Hyper (rules/move-windows.ts), which bring a window to you.

export const pushWindowRules: RuleBuilder[] = [
  rule('omniwm: push windows').manipulators([
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lCmdAltHyper)
        .to$(omniwmHelper('send-window', key))
        .description(`send the focused window to workspace ${workspaceLabel(key)} without following it, also when ${workspaceLabel(key)} is shown on another display; ${followAgain}`),
    ),
  ]),
]

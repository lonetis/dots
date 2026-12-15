import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { omniwm, omniwmHelper, orElse } from '../commands.ts'
import { deKey, hyper, lAltHyper, lCmdAltHyper, lCmdHyper, lCtrlHyper } from '../keys.ts'
import { workspaceKeys, workspaceLabel } from '../workspaces.ts'

// Hyper plus a workspace key goes to the key's app or, without one, to its workspace
// (rules/apps.ts). Left ⌥ + Hyper and left ⌘⌥ + Hyper reach every workspace.

export const workspaceRules: RuleBuilder[] = [
  rule('omniwm: workspace management').manipulators([
    // leaving the workspace it replaces on that display; pressing the key again right away
    // swaps the two instead
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lAltHyper)
        .to$(omniwmHelper('summon', key))
        .description(`pull workspace ${workspaceLabel(key)} to the display under the pointer`),
    ),
    // also to a workspace in the background, and stay on the source workspace; pressing the
    // key again right away follows the window
    withMapper(workspaceKeys)((key) =>
      map(deKey(key), lCmdAltHyper)
        .to$(omniwmHelper('send-window', key))
        .description(`send the focused window to workspace ${workspaceLabel(key)}`),
    ),
    map(deKey('^'), hyper).to$(omniwm('switch-workspace back-and-forth')).description('previous workspace'),
    map(deKey('⇥'), hyper)
      .to$(orElse(omniwm('focus previous'), omniwm('switch-workspace back-and-forth')))
      .description('previous window, or previous workspace when that window is gone'),
    // or to Q when it is already there, and stay on the source workspace; pressing the key
    // again right away follows the window
    map(deKey('␣'), lCmdHyper).to$(omniwmHelper('send-window', 'default')).description("send the focused window to its app's workspace"),
    map(deKey('␣'), lCtrlHyper).to$(omniwmHelper('move-all-to-default')).description("move every window to its app's workspace"),
  ]),
]

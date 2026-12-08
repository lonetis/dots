import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { hotkeys } from '../apps.ts'
import { omniwm, omniwmHelper, openApp, orElse } from '../commands.ts'
import { deKey, hyper, lCmdHyper } from '../keys.ts'
import { workspaceKeys, workspaceLabel, workspaceName } from '../workspaces.ts'

// Hyper plus a workspace key, digits and letters alike: the key's app from apps.json, or
// the key's workspace when no app has the key. p toggles 1Password instead, so workspace P
// has no Hyper binding, and an app on p in apps.json fails the build as a conflict.
const onePasswordKey = 'p'
const keysWithoutApp = workspaceKeys.filter((key) => hotkeys[key] === undefined && key !== onePasswordKey)

export const appRules: RuleBuilder[] = [
  rule('omniwm: app management').manipulators([
    // return to the last focused window of the key's apps, then step through the windows of
    // those that have one, as one list, or launch the first app when none has a window (see
    // cycle.go); open the first app when the helper fails, e.g. while OmniWM isn't running
    withMapper(hotkeys)((key, bundleIds) =>
      map(deKey(key), hyper)
        .to$(orElse(omniwmHelper('cycle', ...bundleIds), openApp(bundleIds[0]!)))
        .description(`cycle through the windows of ${bundleIds.join(', ')}`),
    ),
    withMapper(keysWithoutApp)((key) =>
      map(deKey(key), hyper).to$(omniwm(`switch-workspace ${workspaceName(key)}`)).description(`switch to workspace ${workspaceLabel(key)}`),
    ),
    withMapper(hotkeys)((key, bundleIds) =>
      map(deKey(key), lCmdHyper)
        .to$(omniwmHelper('pull', ...bundleIds))
        .description(`pull a window of ${bundleIds.join(', ')} to the workspace under the pointer`),
    ),
    map(deKey(onePasswordKey), hyper).to$(omniwmHelper('toggle', 'com.1password.1password')).description('show or hide 1password on top of the current workspace'),
  ]),
]

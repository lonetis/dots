import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { hotkeys, type App } from '../apps.ts'
import { omniwm, omniwmHelper, openApp, orElse } from '../commands.ts'
import { listOf } from '../descriptions.ts'
import { pullRestoreSeconds } from '../helper.ts'
import { deKey, hyper, lCmdHyper } from '../keys.ts'
import { pinnedMonitor, workspaceKeys, workspaceLabel, workspaceName, type WorkspaceKey } from '../workspaces.ts'

// Hyper plus a workspace key, digits and letters alike: the key's apps from apps.json, or the key's workspace when no app has the key.
// p toggles 1Password instead, so workspace P has no Hyper binding, and an app on p in apps.json fails the build as a conflict.

const onePassword = { name: '1Password', bundleId: 'com.1password.1password' }
const onePasswordKey = 'p'
const keysWithoutApp = workspaceKeys.filter((key) => hotkeys[key] === undefined && key !== onePasswordKey)

function bundleIds(apps: App[]): string[] {
  return apps.map((app) => app.bundleId)
}

function names(apps: App[], conjunction = 'and'): string {
  return listOf(apps.map((app) => app.name), conjunction)
}

function cycleDescription(apps: App[]): string {
  const first = apps[0]!.name
  const steps =
    apps.length === 1
      ? 'the one before it (by workspace, then window id, wrapping around)'
      : "the one before it: back through that app's windows (by workspace, then window id), then on to the next app's last window (apps.json order, wrapping around)"
  return (
    `focus the ${names(apps, 'or')} window focused last, or while one has focus ${steps}; ` +
    `open ${first} when ${apps.length === 1 ? 'it has no window' : 'none of them has a window'} or the helper fails; skips hidden scratchpad windows`
  )
}

function pullDescription(apps: App[]): string {
  return (
    `pull a window of ${names(apps, 'or')} to the workspace on the display under the pointer and focus it: ` +
    'the one focused last, or while one has focus the one before it by window id, wrapping around; ' +
    `pressing again within ${pullRestoreSeconds} s sends it back and pulls the one before it (with a single window, only sends it back); ` +
    'skips hidden scratchpad windows, does nothing without a window'
  )
}

function switchDescription(key: WorkspaceKey): string {
  const monitor = pinnedMonitor(key)
  const pinned = monitor === undefined ? '' : `, pinned to the ${monitor} display`
  return `switch to workspace ${workspaceLabel(key)} where it is${pinned}, and focus it`
}

export const appRules: RuleBuilder[] = [
  rule('omniwm: app management').manipulators([
    withMapper(hotkeys)((key, apps) =>
      map(deKey(key), hyper)
        // `open -b` still brings the app up when the helper can't, e.g. while OmniWM isn't running.
        .to$(orElse(omniwmHelper('cycle', ...bundleIds(apps)), openApp(apps[0]!.bundleId)))
        .description(cycleDescription(apps)),
    ),
    withMapper(keysWithoutApp)((key) =>
      map(deKey(key), hyper)
        .to$(omniwm(`switch-workspace ${workspaceName(key)}`))
        .description(switchDescription(key)),
    ),
    withMapper(hotkeys)((key, apps) =>
      map(deKey(key), lCmdHyper)
        .to$(omniwmHelper('pull', ...bundleIds(apps)))
        .description(pullDescription(apps)),
    ),
    map(deKey(onePasswordKey), hyper)
      .to$(omniwmHelper('toggle', onePassword.bundleId))
      .description(
        `bring the ${onePassword.name} window focused last to the current workspace and focus it, ` +
          `close it when it has focus there, or open ${onePassword.name} when it has no window; skips hidden scratchpad windows`,
      ),
  ]),
]

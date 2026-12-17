import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { appNames, bundleIds, hotkeys, type App } from '../apps.ts'
import { omniwm, omniwmHelper, openApp, orElse } from '../commands.ts'
import { deKey, hyper } from '../keys.ts'
import { pinnedMonitor, workspaceKeys, workspaceLabel, workspaceName, type WorkspaceKey } from '../workspaces.ts'

// Hyper alone focuses: an app's windows, a workspace, the window next to the focused one, the window or workspace before.
// The other OmniWM layers add a left modifier to Hyper and reuse its keys where they can (rules/index.ts).
// Every OmniWM binding lives in Karabiner; OmniWM's own hotkeys are off (hotkeysEnabled = false in ~/.config/omniwm/settings.luau).

const onePassword = { name: '1Password', bundleId: 'com.1password.1password' }
const onePasswordKey = 'p'
const keysWithoutApp = workspaceKeys.filter((key) => hotkeys[key] === undefined && key !== onePasswordKey)

function cycleDescription(apps: App[]): string {
  const first = apps[0]!.name
  const steps =
    apps.length === 1
      ? 'the one before it (by workspace, then window id, wrapping around)'
      : "the one before it: back through that app's windows (by workspace, then window id), then on to the next app's last window (apps.json order, wrapping around)"
  return (
    `focus the ${appNames(apps)} window focused last, or while one has focus ${steps}; ` +
    `open ${first} when ${apps.length === 1 ? 'it has no window' : 'none of them has a window'} or the helper fails; skips hidden scratchpad windows`
  )
}

function switchDescription(key: WorkspaceKey): string {
  const monitor = pinnedMonitor(key)
  const pinned = monitor === undefined ? '' : `, pinned to the ${monitor} display`
  return `switch to workspace ${workspaceLabel(key)} where it is${pinned}, and focus it`
}

export const focusRules: RuleBuilder[] = [
  rule('omniwm: focus').manipulators([
    // A workspace key, digits and letters alike, focuses the key's apps from apps.json, or the key's workspace when no app has the key.
    // p toggles 1Password instead, so workspace P has no Hyper binding, and an app on p in apps.json fails the build as a conflict.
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
    map(deKey(onePasswordKey), hyper)
      .to$(omniwmHelper('toggle', onePassword.bundleId))
      .description(
        `bring the ${onePassword.name} window focused last to the current workspace and focus it, ` +
          `close it when it has focus there, or open ${onePassword.name} when it has no window; skips hidden scratchpad windows`,
      ),

    // Focus stays on its display (focus.crossesMonitorAtEdge is off) and in niri wraps around at the ends of the columns (niri.infiniteLoop).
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

    map(deKey('^'), hyper)
      .to$(omniwm('switch-workspace back-and-forth'))
      .description('switch the focused display back to the workspace it showed before'),
    map(deKey('⇥'), hyper)
      .to$(orElse(omniwm('focus previous'), omniwm('switch-workspace back-and-forth')))
      .description('focus the window focused before, or when that fails (e.g. it was closed) switch the focused display back to the workspace it showed before'),

    map(deKey('␣'), hyper)
      .to$(omniwm('open-command-palette windows'))
      .description("search all windows in OmniWM's command palette, or close the palette when it already shows that search"),
    // OmniWM sets the terminal up from quakeTerminal in settings.luau.
    map(deKey('⏎'), hyper)
      .to$(omniwm('toggle-quake-terminal'))
      .description("show or hide OmniWM's Ghostty quake terminal"),
  ]),
]

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { apps } from './apps.ts'
import { config } from './config.ts'
import { readTableList, replaceField, type LuauTable } from './luau.ts'
import type { Output } from './output.ts'
import { pinnedMonitor, workspaceKeys, workspaceLabel, workspaceName } from './workspaces.ts'

// Generates two lists in OmniWM's settings.luau and leaves every other setting alone:
// - workspaces: one per workspace key (see workspaces.ts).
// - appRules: one assignToWorkspace rule per bundle ID in apps.json.
//   OmniWM applies it only while the app has no windows, so an app's first window lands on its workspace and later ones open on the active workspace.
// Settings that OmniWM's Settings window stores in these entries survive the build: a workspace keeps its id, layout and home monitor (unless it is pinned to a monitor in workspaces.ts), and app rules the build didn't generate are kept as they are.

/** The local that holds the settings table: OmniWM writes `local settings: OmniWMSettings = { … }`. */
const settingsVariable = 'settings'

/** A UUID derived from the seed, so generated entries stay stable across builds and machines. */
function stableUUID(seed: string): string {
  const hash = createHash('sha1').update(`dots/omniwm/${seed}`).digest()
  hash[6] = (hash[6]! & 0x0f) | 0x50 // version 5 (name-based, SHA-1)
  hash[8] = (hash[8]! & 0x3f) | 0x80 // RFC 4122 variant
  const hex = hash.subarray(0, 16).toString('hex').toUpperCase()
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** The id by which the build recognizes the app rules it generated. */
function appRuleId(bundleId: string): string {
  return stableUUID(`app-rule/${bundleId}`)
}

function generateWorkspaces(existing: LuauTable[]): LuauTable[] {
  return workspaceKeys.map((key) => {
    const displayName = workspaceLabel(key)
    const pinned = pinnedMonitor(key)
    const previous = existing.find((workspace) => workspace.displayName === displayName)
    return {
      ...previous,
      id: previous?.id ?? stableUUID(`workspace/${key}`),
      name: workspaceName(key),
      displayName,
      layoutType: previous?.layoutType ?? 'default',
      monitorAssignment: pinned ? { type: pinned } : (previous?.monitorAssignment ?? { type: 'main' }),
    }
  })
}

function generateAppRules(existing: LuauTable[]): LuauTable[] {
  const manualRules = existing.filter((rule) => rule.id !== appRuleId(String(rule.bundleId)))
  const generatedRules = apps.map(({ bundleId, workspace }) => ({
    assignToWorkspace: workspaceName(workspace),
    bundleId,
    id: appRuleId(bundleId),
  }))
  return [...manualRules, ...generatedRules]
}

/** OmniWM's settings.luau with the generated workspaces and app rules replaced. */
export function omniwmSettingsOutput(): Output {
  const path = config.omniwmSettings
  const text = readFileSync(path, 'utf-8')
  let updated: string
  try {
    const workspaces = generateWorkspaces(readTableList(text, settingsVariable, 'workspaces'))
    const appRules = generateAppRules(readTableList(text, settingsVariable, 'appRules'))
    updated = replaceField(text, settingsVariable, 'appRules', appRules)
    updated = replaceField(updated, settingsVariable, 'workspaces', workspaces)
  } catch (error) {
    throw new Error(`${path}: ${(error as Error).message}`, { cause: error })
  }

  // Every write makes OmniWM reload, which drops runtime workspace-to-monitor moves.
  return { label: 'OmniWM settings', path, text, updated }
}

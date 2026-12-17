import appsJson from './apps.json' with { type: 'json' }
import { listOf } from './descriptions.ts'
import { isWorkspaceKey, workspaceKeys, type WorkspaceKey } from './workspaces.ts'

// apps.json lists the apps with their name, their workspace and, optionally, their key:
//   { "name": "Rex", "workspace": "d", "key": "d", "bundleId": "com.superlogical.rex" }
// An app's workspace and key are independent of each other and of other apps: several apps can share a workspace, a key, or both.
// Look the name and bundle ID up with:
//   mdls -name kMDItemDisplayName -name kMDItemCFBundleIdentifier /Applications/<App>.app
//
// The OmniWM helper reads apps.json at runtime too (OMNIWM_APPS_JSON); it ignores the name.

export type App = {
  /** The app's name as Finder shows it, without .app; the binding descriptions use it. */
  name: string
  bundleId: string
  /** The app's default workspace: its first window opens there. */
  workspace: WorkspaceKey
  /** Hyper plus this key cycles through the windows of the key's apps, or launches the first of them. */
  key?: WorkspaceKey
}

const appFields = new Set(['name', 'workspace', 'key', 'bundleId'])

function parseApp(value: unknown, index: number): App {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`apps.json: entry ${index + 1} must be { "name": …, "workspace": …, "key": …, "bundleId": … }`)
  }
  const fields = value as Record<string, unknown>
  const { name, workspace, key, bundleId } = fields
  if (typeof bundleId !== 'string' || bundleId === '') throw new Error(`apps.json: entry ${index + 1} needs a bundleId`)
  const unknownField = Object.keys(fields).find((field) => !appFields.has(field))
  if (unknownField !== undefined) throw new Error(`apps.json: ${bundleId} has unknown field "${unknownField}"`)
  if (typeof name !== 'string' || name.trim() === '') throw new Error(`apps.json: ${bundleId} needs a name, the one Finder shows`)
  if (typeof workspace !== 'string' || !isWorkspaceKey(workspace)) {
    throw new Error(`apps.json: ${bundleId} needs a workspace, one of ${workspaceKeys.join(' ')}`)
  }
  if (key === undefined) return { name, bundleId, workspace }
  if (typeof key !== 'string' || !isWorkspaceKey(key)) {
    throw new Error(`apps.json: key of ${bundleId} must be one of ${workspaceKeys.join(' ')}`)
  }
  return { name, bundleId, workspace, key }
}

function parseApps(raw: unknown[]): App[] {
  const apps = raw.map(parseApp)
  const seen = new Set<string>()
  for (const { bundleId } of apps) {
    if (seen.has(bundleId)) throw new Error(`apps.json: ${bundleId} is listed twice`)
    seen.add(bundleId)
  }
  return apps
}

/** Maps each key to its apps, in the order of apps.json. */
function hotkeysOf(apps: App[]): Partial<Record<WorkspaceKey, App[]>> {
  const hotkeys: Partial<Record<WorkspaceKey, App[]>> = {}
  for (const app of apps) {
    if (app.key !== undefined) hotkeys[app.key] = [...(hotkeys[app.key] ?? []), app]
  }
  return hotkeys
}

export const apps = parseApps(appsJson)

export const hotkeys = hotkeysOf(apps)

/** The apps' bundle IDs, which the helper's actions take. */
export function bundleIds(apps: App[]): string[] {
  return apps.map((app) => app.bundleId)
}

/** The apps' names as alternatives for a description: "Safari", "Safari or Firefox". */
export function appNames(apps: App[]): string {
  return listOf(apps.map((app) => app.name), 'or')
}

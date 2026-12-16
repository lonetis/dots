/**
 * OmniWM workspaces, one per key, in workspace bar order.
 * OmniWM only accepts positive integers as workspace names, so the key at index i becomes workspace `i + 1` and shows the upper-case key as its display name (1 → 1, 0 → 10, a → 11 "A", ü → 39 "Ü").
 *
 * Only append keys.
 * Inserting one renumbers every workspace after it, and OmniWM keeps open windows on their workspace number across a reload, so they would all show up under a different key.
 */
export const workspaceKeys = [
  '1', '2', '3', '4', '5', '6', '7', '8', '9', '0',
  'a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm',
  'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z',
  'ä', 'ö', 'ü',
] as const

export type WorkspaceKey = (typeof workspaceKeys)[number]

export type MonitorAssignment = 'main' | 'secondary' | 'tertiary'

/**
 * Workspaces pinned to a monitor: the build always makes it their home, and the OmniWM helper never moves them to another display.
 * Every other workspace starts on the main monitor, and a home changed later in OmniWM's Settings window survives the build.
 */
const pinnedMonitors: Partial<Record<WorkspaceKey, MonitorAssignment>> = {
  '7': 'main',
  '8': 'secondary',
  '9': 'tertiary',
}

export function isWorkspaceKey(key: string): key is WorkspaceKey {
  return (workspaceKeys as readonly string[]).includes(key)
}

/** The workspace's name in OmniWM, which omniwmctl commands take. */
export function workspaceName(key: WorkspaceKey): string {
  return String(workspaceKeys.indexOf(key) + 1)
}

/** The label OmniWM shows in the workspace bar, which the OmniWM helper looks workspaces up by. */
export function workspaceLabel(key: WorkspaceKey): string {
  return key.toUpperCase()
}

/** The monitor the workspace is pinned to, if it is pinned. */
export function pinnedMonitor(key: WorkspaceKey): MonitorAssignment | undefined {
  return pinnedMonitors[key]
}

/** The keys of the pinned workspaces, in workspace bar order. */
export const pinnedKeys = workspaceKeys.filter((key) => pinnedMonitors[key] !== undefined)

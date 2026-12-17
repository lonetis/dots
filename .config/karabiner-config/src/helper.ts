import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pinnedKeys, workspaceLabel, type WorkspaceKey } from './workspaces.ts'

// The OmniWM helper (~/.config/omniwm/helper), which runs the OmniWM bindings that need state or several requests.
// Its settings live here: every helper command passes them (commands.ts) and the binding descriptions quote them, so the two always agree.
// config.go has the same values as defaults, for running the helper by hand.

/** Pressing a send binding again within this time follows the window. */
export const followSeconds = 0.5
/** Pressing a summon key again within this time swaps the two workspaces' displays. */
export const swapSeconds = 0.5
/** Pulling the same apps again within this time sends the window pulled last back first. */
export const pullRestoreSeconds = 5
/** The workspace of apps missing from apps.json. */
export const fallbackKey: WorkspaceKey = 'q'

// How the descriptions word the settings and what the helper does, for the rules that share them.

/** The fallback workspace as the descriptions name it. */
export const fallbackLabel = workspaceLabel(fallbackKey)
/** What a second press of a send binding does. */
export const followAgain = `pressing again within ${followSeconds} s follows the window`
/**
 * The order the helper goes through the displays in, for previous and next.
 * It orders them left to right by the centers of their frames (top to bottom where two are level) and wraps around at either end.
 */
export const displayOrder = 'displays ordered left to right, wrapping around'

/** The settings as the environment variables the helper reads. */
export const helperEnvironment = {
  OMNIWM_PINNED_WORKSPACES: pinnedKeys.join(','),
  OMNIWM_FALLBACK_WORKSPACE: fallbackKey,
  OMNIWM_FOLLOW_SECONDS: String(followSeconds),
  OMNIWM_SWAP_SECONDS: String(swapSeconds),
  OMNIWM_PULL_RESTORE_SECONDS: String(pullRestoreSeconds),
}

const helperDir = fileURLToPath(new URL('../../omniwm/helper/', import.meta.url))
const label = 'OmniWM helper'

/**
 * Reports whether the helper program was built after its last source change.
 * Bindings run the program, so after a change that arrived without a build (e.g. with a pull of the dotfiles) they still run the old one.
 */
export function checkHelperBuild(): boolean {
  const program = join(helperDir, 'omniwm-helper')
  const sources = readdirSync(helperDir).filter((name) => (name.endsWith('.go') && !name.endsWith('_test.go')) || name === 'go.mod')
  const newestSource = Math.max(...sources.map((name) => statSync(join(helperDir, name)).mtimeMs))
  const built = statSync(program, { throwIfNoEntry: false })?.mtimeMs
  if (built !== undefined && built >= newestSource) {
    console.log(`✓ ${label}: built from the current sources.`)
    return true
  }
  console.error(`✗ ${label}: ${built === undefined ? 'not built' : 'older than its sources'}; npm run helper builds ${program}.`)
  return false
}

/**
 * Reports whether the helper speaks the IPC protocol version of the running OmniWM, which refuses every request of another version.
 * It can't tell while omniwmctl is missing or OmniWM isn't running, and then only warns.
 */
export function checkHelperProtocol(): boolean {
  const ipcGo = readFileSync(join(helperDir, 'ipc.go'), 'utf-8')
  const helperProtocol = Number(/^const protocolVersion = (\d+)$/m.exec(ipcGo)?.[1])
  if (!Number.isInteger(helperProtocol)) throw new Error(`${join(helperDir, 'ipc.go')}: no "const protocolVersion = <number>"`)

  let output: string
  try {
    // OmniWM answers a version request of any protocol version.
    output = execFileSync('omniwmctl', ['version', '--json'], { encoding: 'utf-8', timeout: 5000, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    const reason = (error as NodeJS.ErrnoException).code === 'ENOENT' ? "omniwmctl isn't installed" : "OmniWM isn't running or its IPC is off"
    console.warn(`- ${label}: IPC protocol not checked, ${reason}.`)
    return true
  }
  let omniwm: { appVersion?: string; protocolVersion?: number } | undefined
  try {
    omniwm = (JSON.parse(output) as { result?: { payload?: typeof omniwm } }).result?.payload
  } catch (error) {
    console.warn(`- ${label}: IPC protocol not checked, omniwmctl version --json printed no JSON: ${(error as Error).message}`)
    return true
  }
  if (omniwm?.protocolVersion === undefined) {
    console.warn(`- ${label}: IPC protocol not checked, omniwmctl version --json gave no protocol version.`)
    return true
  }
  if (omniwm.protocolVersion === helperProtocol) {
    console.log(`✓ ${label}: speaks OmniWM's IPC protocol ${helperProtocol}.`)
    return true
  }
  console.error(
    `✗ ${label}: speaks IPC protocol ${helperProtocol}, but OmniWM ${omniwm.appVersion ?? ''} speaks ${omniwm.protocolVersion}; ` +
      `update the helper's requests and protocolVersion in ipc.go to it (see omniwm.md).`,
  )
  return false
}

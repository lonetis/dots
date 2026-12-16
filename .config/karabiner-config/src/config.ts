import { homedir } from 'node:os'
import { join } from 'node:path'

/**
 * Where the build writes.
 * The defaults are the live configs.
 * Point the variables at copies to try a build without touching Karabiner or OmniWM.
 */
export const config = {
  /** Receives the rules. */
  karabinerJson: process.env.KARABINER_JSON || join(homedir(), '.config/karabiner/karabiner.json'),
  /** The profile in karabiner.json whose rules are replaced. */
  karabinerProfile: process.env.KARABINER_PROFILE || 'Default profile',
  /** Receives the workspaces and generated app rules. */
  omniwmSettings: process.env.OMNIWM_SETTINGS || join(homedir(), '.config/omniwm/settings.luau'),
  /** KARABINER_CHECK=1 writes nothing and fails when an output differs from what the sources generate (npm run check). */
  checkOnly: process.env.KARABINER_CHECK === '1',
}

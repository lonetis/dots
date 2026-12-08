import { homedir } from 'node:os'
import { join } from 'node:path'

// Where the build writes. The defaults are the live configs. Point the variables at
// copies to try a build without touching Karabiner or OmniWM.
export const config = {
  karabinerJson: process.env.KARABINER_JSON || join(homedir(), '.config/karabiner/karabiner.json'), // receives the rules
  karabinerProfile: process.env.KARABINER_PROFILE || 'Default profile', // profile in karabiner.json whose rules are replaced
  omniwmSettings: process.env.OMNIWM_SETTINGS || join(homedir(), '.config/omniwm/settings.luau'), // receives the workspaces and generated app rules
  checkOnly: process.env.KARABINER_CHECK === '1', // 1 = write nothing and fail when an output differs from what the sources generate (npm run check)
}

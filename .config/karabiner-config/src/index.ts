// Builds the Karabiner-Elements rules and the OmniWM workspaces and app rules they rely
// on. Run `npm run build`. karabiner.ts docs: https://karabiner.ts.evanliu.dev
//
// src/
//   rules/          bindings with modifiers, one file per area
//   layers/         simlayers, one file per trigger key
//   apps.json       apps with their workspace and key, read by the rules, the OmniWM settings and helper
//   workspaces.ts   workspace keys and their OmniWM names
//   keys.ts         German key labels and the modifier constants
//   commands.ts     shell commands the bindings run
//   conflicts.ts    build-time check for duplicate bindings
//   karabiner-json.ts             puts the rules into karabiner.json
//   omniwm-settings.ts, luau.ts   generates the workspaces and app rules in OmniWM's settings.luau
//   output.ts       writes each output when it changed, or only checks it
//   config.ts       output paths and check mode, set through the environment

import { complexModifications } from 'karabiner.ts'
import { config } from './config.ts'
import { assertNoConflicts } from './conflicts.ts'
import { karabinerJsonOutput } from './karabiner-json.ts'
import { layers } from './layers/index.ts'
import { omniwmSettingsOutput } from './omniwm-settings.ts'
import { checkOutput, writeOutput } from './output.ts'
import { rules } from './rules/index.ts'

const parameters = {
  'simlayer.threshold_milliseconds': 300, // time to press the second key of a simlayer (default 200)
}

// Build and check everything before writing anything, so a broken config leaves both
// Karabiner and OmniWM as they were.
const karabinerRules = complexModifications([...rules, ...layers], parameters)
assertNoConflicts(karabinerRules.rules)

const outputs = [omniwmSettingsOutput(), karabinerJsonOutput(config.karabinerJson, config.karabinerProfile, karabinerRules)]
if (config.checkOnly) {
  // Every output is checked, so one run reports all that are out of date.
  const results = outputs.map(checkOutput)
  if (results.includes(false)) process.exitCode = 1
} else {
  outputs.forEach(writeOutput)
}

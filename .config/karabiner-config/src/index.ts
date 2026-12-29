import { complexModifications } from 'karabiner.ts'
import { config } from './config.ts'
import { assertNoConflicts } from './conflicts.ts'
import { assertDescribed, describeSimlayerTriggers } from './descriptions.ts'
import { checkHelperBuild, checkHelperProtocol } from './helper.ts'
import { karabinerJsonOutput } from './karabiner-json.ts'
import { layers } from './layers/index.ts'
import { omniwmSettingsOutput } from './omniwm-settings.ts'
import { checkOutput, writeOutput } from './output.ts'
import { rules } from './rules/index.ts'
import { shortcutsOutput } from './shortcuts.ts'

// Builds the Karabiner-Elements rules and the OmniWM workspaces and app rules they rely on.
// Run `npm run build`.
// karabiner.ts docs: https://karabiner.ts.evanliu.dev
//
// src/
//   rules/              bindings outside simlayers, one file per layer
//   layers/             simlayers, one file per trigger key
//   apps.json           apps with their workspace and key, read by the rules, the OmniWM settings and helper
//   workspaces.ts       workspace keys and their OmniWM names
//   keys.ts             German key labels and the modifier constants
//   commands.ts         shell commands the bindings run
//   helper.ts           the OmniWM helper's settings, the description wording several rules share, and the checks of its build and protocol
//   descriptions.ts     description wording, and the build-time check that every binding has one
//   conflicts.ts        build-time check for duplicate bindings
//   karabiner-json.ts   puts the rules into karabiner.json
//   omniwm-settings.ts  generates the workspaces and app rules in OmniWM's settings.luau
//   shortcuts.ts        generates the data of the shortcuts sheet, OmniWM's drawer that lists every binding
//   luau.ts             reads and writes Luau table literals
//   output.ts           writes each output when it changed, or only checks it
//   config.ts           output paths and check mode, set through the environment

const parameters = {
  'simlayer.threshold_milliseconds': 300, // time to press the second key of a simlayer (default 200)
}

// Build and check everything before writing anything, so a broken config leaves both Karabiner and OmniWM as they were.
const karabinerRules = complexModifications([...rules, ...layers], parameters)
describeSimlayerTriggers(karabinerRules.rules)
assertNoConflicts(karabinerRules.rules)
assertDescribed(karabinerRules.rules)

const outputs = [
  omniwmSettingsOutput(),
  karabinerJsonOutput(config.karabinerJson, config.karabinerProfile, karabinerRules),
  shortcutsOutput(karabinerRules.rules),
]
if (config.checkOnly) {
  // Every check runs, so one run reports everything that is out of date.
  const results = [...outputs.map(checkOutput), checkHelperBuild(), checkHelperProtocol()]
  if (results.includes(false)) process.exitCode = 1
} else {
  outputs.forEach(writeOutput)
}

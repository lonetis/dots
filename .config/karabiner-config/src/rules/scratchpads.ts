import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { omniwm } from '../commands.ts'
import { deKey, rCmd, rCmdAlt } from '../keys.ts'

// OmniWM's scratchpads on right ⌘ plus a digit, a layer apart from Hyper's.
// OmniWM numbers them 1–10, so the digits pick them in keyboard order and 0 is scratchpad 10, like workspace 10.

const scratchpadKeys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'] as const

export const scratchpadRules: RuleBuilder[] = [
  rule('omniwm: scratchpads').manipulators([
    withMapper(scratchpadKeys)((key, index) =>
      map(deKey(key), rCmd)
        .to$(omniwm(`scratchpad toggle ${index + 1}`))
        .description(
          `show the windows of scratchpad ${index + 1} over the current workspace, the one used last on top with focus, or hide them when they are shown there; ` +
            'while they are shown but another window has focus, bring them to the front and focus the one used last instead, and the next press hides them',
        ),
    ),
    withMapper(scratchpadKeys)((key, index) =>
      map(deKey(key), rCmdAlt)
        .to$(omniwm(`scratchpad assign ${index + 1}`))
        .description(`assign the focused window to scratchpad ${index + 1}, or take it out when it is in there already`),
    ),
  ]),
]

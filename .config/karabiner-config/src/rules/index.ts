import type { RuleBuilder } from 'karabiner.ts'
import { actionRules } from './actions.ts'
import { focusRules } from './focus.ts'
import { moveWindowRules } from './move-windows.ts'
import { moveWorkspaceRules } from './move-workspaces.ts'
import { pushWindowRules } from './push-windows.ts'
import { scratchpadRules } from './scratchpads.ts'
import { systemRules } from './system.ts'
import { tinycastRules } from './tinycast.ts'
import { utmRules } from './utm.ts'

// Bindings outside simlayers, one file per layer or area, each one rule, so the shortcuts sheet (left ⌃ + Hyper + K) shows each as one section: an OmniWM layer is a set of modifiers and what its keys do, Tinycast and UTM are areas.
// The OmniWM layers build on Hyper: Hyper alone focuses, left ⌘ + Hyper moves the window (pulling an app's window included), left ⌥ + Hyper moves the workspace (summoning one included), left ⌘⌥ + Hyper pushes the window to a workspace and left ⌃ + Hyper runs one-off actions; the scratchpads sit apart on right ⌘.
// They come in that order, after the macOS-wide keys and before UTM's and Tinycast's.
// Karabiner tries the rules in this order and applies the first match.
// The build rejects exact duplicates (conflicts.ts), so the order only matters for bindings that overlap through optional modifiers.

export const rules: RuleBuilder[] = [
  ...systemRules,
  ...focusRules,
  ...moveWindowRules,
  ...moveWorkspaceRules,
  ...pushWindowRules,
  ...actionRules,
  ...scratchpadRules,
  ...utmRules,
  ...tinycastRules,
]

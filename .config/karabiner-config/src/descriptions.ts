import type { Rule } from 'karabiner.ts'

// Every binding says what it does in its description, which karabiner.json keeps next to
// it, so the descriptions are the reference for all shortcuts. The build fails when one
// is missing.

/** Joins words into a list: "a", "a and b", "a, b and c". */
export function listOf(words: readonly string[], conjunction = 'and'): string {
  return words.length < 2 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} ${conjunction} ${words.at(-1)}`
}

/**
 * Gives each simlayer trigger the description of its binding. A simlayer binding fires
 * through two manipulators: one while the layer is on, and one karabiner.ts adds for the
 * press that turns it on (trigger key and second key together), which it leaves without
 * a description. The second key identifies the binding: two bindings on one key would
 * share a trigger, which assertNoConflicts rejects.
 */
export function describeSimlayerTriggers(rules: Rule[]): void {
  for (const rule of rules) {
    const descriptions = new Map<unknown, string>()
    for (const manipulator of rule.manipulators) {
      if (manipulator.type === 'basic' && 'key_code' in manipulator.from && manipulator.description) {
        descriptions.set(manipulator.from.key_code, manipulator.description)
      }
    }
    for (const manipulator of rule.manipulators) {
      if (manipulator.type !== 'basic' || manipulator.description || !('simultaneous' in manipulator.from)) continue
      const secondKey = manipulator.from.simultaneous.at(-1)
      const description = secondKey && 'key_code' in secondKey ? descriptions.get(secondKey.key_code) : undefined
      if (description !== undefined) manipulator.description = description
    }
  }
}

/** Throws when a binding has no description, listing every one that lacks it. */
export function assertDescribed(rules: Rule[]): void {
  const undescribed: string[] = []
  for (const rule of rules) {
    for (const manipulator of rule.manipulators) {
      if (manipulator.type === 'basic' && !manipulator.description?.trim()) {
        undescribed.push(`- "${rule.description}": ${JSON.stringify(manipulator.from)}`)
      }
    }
  }
  if (undescribed.length > 0) {
    throw new Error(`${undescribed.length} bindings without a description; add .description() to each:\n${undescribed.join('\n')}`)
  }
}

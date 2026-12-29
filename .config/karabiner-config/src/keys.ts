import type { FromKeyParam, ModifierParam } from 'karabiner.ts'

// Karabiner names keys after their position on a US keyboard, but this config is written for a German Mac keyboard: keys are given by the label printed on them and translated here.
// Wrap every key in deKey(), also the ones whose label matches, because some labels are karabiner.ts aliases for a different key (its '-' is the US hyphen key, the German ß).
// Only key codes that no key sends, such as mission_control, are written as they are.

const germanKeyCodes = {
  '^': 'non_us_backslash', // Apple ISO keyboards swap the key left of 1 ...
  '<': 'grave_accent_and_tilde', // ... with the key right of left ⇧
  'ß': 'hyphen',
  '´': 'equal_sign',
  'ü': 'open_bracket',
  '+': 'close_bracket',
  'ö': 'semicolon',
  'ä': 'quote',
  '#': 'backslash',
  'y': 'z',
  'z': 'y',
  ',': 'comma',
  '.': 'period',
  '-': 'slash',
} as const satisfies Record<string, FromKeyParam>

type GermanKey = keyof typeof germanKeyCodes

/** A key label on the German keyboard, or a karabiner.ts key that has no German label. */
export type Key = GermanKey | FromKeyParam

/** Translates a German key label to the key code Karabiner expects. */
export function deKey<K extends Key>(key: K): K extends GermanKey ? (typeof germanKeyCodes)[K] : K {
  const keyCode = Object.hasOwn(germanKeyCodes, key) ? germanKeyCodes[key as GermanKey] : key
  return keyCode as K extends GermanKey ? (typeof germanKeyCodes)[K] : K
}

const keyLabels: Record<string, string> = {
  ...Object.fromEntries(Object.entries(germanKeyCodes).map(([label, keyCode]) => [keyCode, label.length === 1 && label !== 'ß' ? label.toUpperCase() : label])),
  spacebar: '␣',
  return_or_enter: '⏎',
  tab: '⇥',
  escape: '⎋',
  delete_or_backspace: '⌫',
  delete_forward: '⌦',
  caps_lock: '⇪',
  left_arrow: '←',
  up_arrow: '↑',
  down_arrow: '↓',
  right_arrow: '→',
}

/** The label of a key code on the German keyboard, letters in upper case: the way back from deKey(). */
export function keyLabel(keyCode: string | number): string {
  return keyLabels[keyCode] ?? String(keyCode).toUpperCase().replaceAll('_', ' ')
}

/** The modifiers in Apple's order, right ones after a > and Hyper as ✦: "⌘✦", ">⌥⌘". */
export function modifierLabel(modifiers: readonly string[] | undefined): string {
  const symbols = { control: '⌃', option: '⌥', shift: '⇧', command: '⌘' }
  const held = (...prefixes: string[]) =>
    Object.entries(symbols).flatMap(([kind, symbol]) => (prefixes.some((prefix) => modifiers?.includes(prefix + kind)) ? [symbol] : []))
  const [left, right] = [held('', 'left_'), held('right_')]
  if (right.length === 0) return left.join('')
  return left.join('') + (right.length === 4 ? '✦' : `>${right.join('')}`)
}

// Rules tell left and right modifiers apart: Hyper holds all four right modifiers, so a left modifier on top of it gives a separate set of bindings.
// Reuse these constants instead of writing modifiers inline.

/** Caps Lock, see the hyper key rule in rules/system.ts. */
export const hyper: ModifierParam = { right: '⌘⌥⌃⇧' }

export const lCmd: ModifierParam = { left: '⌘' }
export const lAlt: ModifierParam = { left: '⌥' }
export const lShift: ModifierParam = { left: '⇧' }
export const lCmdShift: ModifierParam = { left: '⌘⇧' }
export const lAltShift: ModifierParam = { left: '⌥⇧' }
export const lCmdAlt: ModifierParam = { left: '⌘⌥' }
export const lCtrlAlt: ModifierParam = { left: '⌥⌃' }

export const lCmdHyper: ModifierParam = { left: '⌘', right: '⌘⌥⌃⇧' }
export const lAltHyper: ModifierParam = { left: '⌥', right: '⌘⌥⌃⇧' }
export const lCtrlHyper: ModifierParam = { left: '⌃', right: '⌘⌥⌃⇧' }
export const lCmdShiftHyper: ModifierParam = { left: '⌘⇧', right: '⌘⌥⌃⇧' }
export const lCmdAltHyper: ModifierParam = { left: '⌘⌥', right: '⌘⌥⌃⇧' }

export const rCmd: ModifierParam = { right: '⌘' }
export const rCmdAlt: ModifierParam = { right: '⌘⌥' }

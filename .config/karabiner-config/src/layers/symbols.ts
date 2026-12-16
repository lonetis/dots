import { map, simlayer, withMapper, type NumberKeyValue } from 'karabiner.ts'
import { deKey } from '../keys.ts'

// Types the symbols of modifier and special keys, e.g. for writing about shortcuts.

export const symbolsLayer = simlayer(deKey('s'), 'symbols').manipulators([
  withMapper(['⌘', '⌥', '⌃', '⇧', '⇪'] as const)((symbol, index) =>
    map(deKey((index + 1) as NumberKeyValue))
      .toPaste(symbol)
      .description(`paste ${symbol}`),
  ),
  withMapper(['←', '→', '↑', '↓', '␣', '⏎', '⇥', '⎋', '⌫', '⌦'] as const)((key) =>
    map(deKey(key))
      .toPaste(key)
      .description(`paste ${key}`),
  ),
])

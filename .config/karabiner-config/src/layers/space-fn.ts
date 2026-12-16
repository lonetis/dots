import { map, simlayer } from 'karabiner.ts'
import { deKey, lAlt, lAltShift, lShift } from '../keys.ts'

// Programming symbols and navigation under the right hand and WASD.
// The targets are the key combinations that type each symbol on the German layout.

export const spaceFnLayer = simlayer(deKey('␣'), 'space fn').manipulators([
  map(deKey(','))
    .to(deKey('5'), lAlt)
    .description('type ['),
  map(deKey('.'))
    .to(deKey('6'), lAlt)
    .description('type ]'),
  map(deKey('-'))
    .to(deKey('7'), lAlt)
    .description('type |'),
  map(deKey('ö'))
    .to(deKey('8'), lAlt)
    .description('type {'),
  map(deKey('ä'))
    .to(deKey('9'), lAlt)
    .description('type }'),
  map(deKey('ü'))
    .to(deKey('8'), lShift)
    .description('type ('),
  map(deKey('+'))
    .to(deKey('9'), lShift)
    .description('type )'),
  map(deKey('ß'))
    .to(deKey('7'), lAltShift)
    .description('type \\'),

  map(deKey('w'))
    .to(deKey('↑'))
    .description('press ↑'),
  map(deKey('a'))
    .to(deKey('←'))
    .description('press ←'),
  map(deKey('s'))
    .to(deKey('↓'))
    .description('press ↓'),
  map(deKey('d'))
    .to(deKey('→'))
    .description('press →'),

  map(deKey('q'))
    .to(deKey('home'))
    .description('press home'),
  map(deKey('e'))
    .to(deKey('end'))
    .description('press end'),
  map(deKey('↑'))
    .to(deKey('page_up'))
    .description('press page up'),
  map(deKey('↓'))
    .to(deKey('page_down'))
    .description('press page down'),

  // ⏎ and b still type ⏎ and space when they follow space within the simlayer threshold.
  map(deKey('⏎'))
    .to(deKey('⏎'))
    .description('type ⏎; the space held for the layer types nothing'),
  map(deKey('b'))
    .to(deKey('␣'))
    .description('type a space; the space held for the layer types nothing'),
  map(deKey('t'))
    .toPaste(' → ')
    .description('paste " → "'),
  map(deKey('c'))
    .toPaste('```\n```')
    .description('paste an empty markdown code block'),
])

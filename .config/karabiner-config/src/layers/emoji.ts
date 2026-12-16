import { map, simlayer } from 'karabiner.ts'
import { deKey } from '../keys.ts'

// Letters are mnemonics for the emoji's name.

export const emojiLayer = simlayer(deKey('.'), 'emoji').manipulators([
  map(deKey('0'))
    .toPaste('0️⃣')
    .description('paste 0️⃣'),
  map(deKey('1'))
    .toPaste('1️⃣')
    .description('paste 1️⃣'),
  map(deKey('2'))
    .toPaste('2️⃣')
    .description('paste 2️⃣'),
  map(deKey('3'))
    .toPaste('3️⃣')
    .description('paste 3️⃣'),
  map(deKey('4'))
    .toPaste('4️⃣')
    .description('paste 4️⃣'),
  map(deKey('5'))
    .toPaste('5️⃣')
    .description('paste 5️⃣'),
  map(deKey('6'))
    .toPaste('6️⃣')
    .description('paste 6️⃣'),
  map(deKey('7'))
    .toPaste('7️⃣')
    .description('paste 7️⃣'),
  map(deKey('8'))
    .toPaste('8️⃣')
    .description('paste 8️⃣'),
  map(deKey('9'))
    .toPaste('9️⃣')
    .description('paste 9️⃣'),

  map(deKey('→'))
    .toPaste('➡️')
    .description('paste ➡️'),
  map(deKey('←'))
    .toPaste('⬅️')
    .description('paste ⬅️'),
  map(deKey('↑'))
    .toPaste('⬆️')
    .description('paste ⬆️'),
  map(deKey('↓'))
    .toPaste('⬇️')
    .description('paste ⬇️'),

  map(deKey('a'))
    .toPaste('⚠️')
    .description('paste ⚠️ (alert)'),
  map(deKey('b'))
    .toPaste('😁')
    .description('paste 😁 (beaming)'),
  map(deKey('c'))
    .toPaste('✅')
    .description('paste ✅ (check)'),
  map(deKey('d'))
    .toPaste('🤷‍♂️')
    .description("paste 🤷‍♂️ (don't know)"),
  map(deKey('e'))
    .toPaste('🤯')
    .description('paste 🤯 (exploding)'),
  map(deKey('g'))
    .toPaste('😃')
    .description('paste 😃 (grinning)'),
  map(deKey('h'))
    .toPaste('❤️')
    .description('paste ❤️ (heart)'),
  map(deKey('i'))
    .toPaste('ℹ️')
    .description('paste ℹ️ (info)'),
  map(deKey('j'))
    .toPaste('😂')
    .description('paste 😂 (joy)'),
  map(deKey('k'))
    .toPaste('👌')
    .description('paste 👌 (ok hand)'),
  map(deKey('m'))
    .toPaste('🫠')
    .description('paste 🫠 (melting)'),
  map(deKey('n'))
    .toPaste('👎')
    .description('paste 👎 (no)'),
  map(deKey('o'))
    .toPaste('🆗')
    .description('paste 🆗 (ok button)'),
  map(deKey('q'))
    .toPaste('❓')
    .description('paste ❓ (question mark)'),
  map(deKey('r'))
    .toPaste('🤣')
    .description('paste 🤣 (rolling)'),
  map(deKey('s'))
    .toPaste('🙂')
    .description('paste 🙂 (smile)'),
  map(deKey('u'))
    .toPaste('🙃')
    .description('paste 🙃 (upside down)'),
  map(deKey('w'))
    .toPaste('😉')
    .description('paste 😉 (wink)'),
  map(deKey('x'))
    .toPaste('❌')
    .description('paste ❌ (cross)'),
  map(deKey('y'))
    .toPaste('👍')
    .description('paste 👍 (yes)'),
])

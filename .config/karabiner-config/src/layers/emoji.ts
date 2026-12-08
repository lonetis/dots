import { map, simlayer } from 'karabiner.ts'
import { deKey } from '../keys.ts'

// Letters are mnemonics for the emoji's name.
export const emojiLayer = simlayer(deKey('.'), 'emoji').manipulators([
  map(deKey('0')).toPaste('0️⃣'),
  map(deKey('1')).toPaste('1️⃣'),
  map(deKey('2')).toPaste('2️⃣'),
  map(deKey('3')).toPaste('3️⃣'),
  map(deKey('4')).toPaste('4️⃣'),
  map(deKey('5')).toPaste('5️⃣'),
  map(deKey('6')).toPaste('6️⃣'),
  map(deKey('7')).toPaste('7️⃣'),
  map(deKey('8')).toPaste('8️⃣'),
  map(deKey('9')).toPaste('9️⃣'),

  map(deKey('→')).toPaste('➡️'),
  map(deKey('←')).toPaste('⬅️'),
  map(deKey('↑')).toPaste('⬆️'),
  map(deKey('↓')).toPaste('⬇️'),

  map(deKey('a')).toPaste('⚠️').description('alert'),
  map(deKey('b')).toPaste('😁').description('beaming'),
  map(deKey('c')).toPaste('✅').description('check'),
  map(deKey('d')).toPaste('🤷‍♂️').description("don't know"),
  map(deKey('e')).toPaste('🤯').description('exploding'),
  map(deKey('g')).toPaste('😃').description('grinning'),
  map(deKey('h')).toPaste('❤️').description('heart'),
  map(deKey('i')).toPaste('ℹ️').description('info'),
  map(deKey('j')).toPaste('😂').description('joy'),
  map(deKey('k')).toPaste('👌').description('ok'),
  map(deKey('m')).toPaste('🫠').description('melting'),
  map(deKey('n')).toPaste('👎').description('no'),
  map(deKey('o')).toPaste('🆗').description('ok'),
  map(deKey('q')).toPaste('❓').description('question mark'),
  map(deKey('r')).toPaste('🤣').description('rolling'),
  map(deKey('s')).toPaste('🙂').description('smile'),
  map(deKey('u')).toPaste('🙃').description('upside down'),
  map(deKey('w')).toPaste('😉').description('wink'),
  map(deKey('x')).toPaste('❌').description('cross'),
  map(deKey('y')).toPaste('👍').description('yes'),
])

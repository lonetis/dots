import { ifDevice, map, rule, type RuleBuilder } from 'karabiner.ts'
import { openApp } from '../commands.ts'
import { deKey, lCmd, lCmdShift } from '../keys.ts'

// macOS-wide keys that have nothing to do with window management.

/** Logitech (vendor 1133) MX Master 3, through the Unifying receiver (0xC52B) and over Bluetooth (0xB023). */
const mxMaster3 = ifDevice([
  { vendor_id: 1133, product_id: 50475 },
  { vendor_id: 1133, product_id: 45091 },
])

export const systemRules: RuleBuilder[] = [
  rule('hyper key').manipulators([
    // Right modifiers, so left modifiers can add to it (see keys.ts).
    map(deKey('caps_lock'), '?<⌘⌥⌃⇧')
      .to('>⌘', '>⌥⌃⇧')
      .description('caps lock becomes hyper, right ⌘⌥⌃⇧; left modifiers held with it add to it'),
  ]),

  rule('mission control').manipulators([
    map(deKey('⇥'))
      .toAfterKeyUp(deKey('⇥'))
      .toIfHeldDown({ key_code: 'mission_control', halt: true })
      .description('tap for ⇥, typed when the key comes up; hold it for half a second for mission control instead'),
  ]),

  rule('logitech mx master 3: thumb button', mxMaster3).manipulators([
    map(deKey('⇥'), lCmd)
      .to('mission_control')
      .description('the thumb button sends ⌘⇥: mission control instead of the app switcher'),
  ]),

  rule('macos shortcuts').manipulators([
    map(deKey('4'), lCmdShift)
      .to$(openApp('com.apple.screenshot.launcher'))
      .description('open the Screenshot app, the ⌘⇧5 toolbar, instead of the area capture'),
  ]),
]

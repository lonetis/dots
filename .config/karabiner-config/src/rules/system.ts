import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { openApp } from '../commands.ts'
import { deKey, lCmdShift } from '../keys.ts'

// macOS-wide keys that have nothing to do with window management.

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

  rule('macos shortcuts').manipulators([
    map(deKey('4'), lCmdShift)
      .to$(openApp('com.apple.screenshot.launcher'))
      .description('open the Screenshot app, the ⌘⇧5 toolbar, instead of the area capture'),
  ]),
]

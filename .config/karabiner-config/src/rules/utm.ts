import { ifApp, map, rule, type RuleBuilder } from 'karabiner.ts'
import { deKey } from '../keys.ts'

// QEMU passes key codes to the guest, which uses a German PC layout.
// The targets are therefore raw key codes as the guest reads them, not German labels.
// A mandatory ⇧ in from is consumed, so targets that need it add it back.

export const utmRules: RuleBuilder[] = [
  rule('utm: qemu keyboard fix', ifApp('^com\\.utmapp\\.UTM$')).manipulators([
    // Apple's ISO keyboards swap ^ and < (see keys.ts), PC keyboards don't.
    map(deKey('^'))
      .to([{ key_code: 'grave_accent_and_tilde' }, { key_code: 'spacebar' }])
      .description('type ^ in the guest; the space completes the dead key'),
    map(deKey('^'), '⇧')
      .to({ key_code: 'grave_accent_and_tilde', modifiers: ['left_shift'] })
      .description('type ° in the guest'),
    map(deKey('<'), '?⇧')
      .to('non_us_backslash')
      .description('type < in the guest, > with ⇧'),
    map(deKey('´'))
      .to([{ key_code: 'equal_sign' }, { key_code: 'spacebar' }])
      .description('type ´ in the guest; the space completes the dead key'),
    map(deKey('´'), '⇧')
      .to([{ key_code: 'equal_sign', modifiers: ['left_shift'] }, { key_code: 'spacebar' }])
      .description('type ` in the guest; the space completes the dead key'),
  ]),
]

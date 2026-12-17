// Karabiner key_code names → macOS virtual key codes (kVK_* in HIToolbox Events.h) and CGEventFlags.
// Both kinds of key code are positional: Karabiner names a key after its place on a US keyboard, and so
// does kVK_ANSI_*, so the table doesn't depend on the keyboard layout (on the German layout kVK_ANSI_Z
// types y). The values were checked against MacOSX27.2.sdk HIToolbox.framework/Headers/Events.h, lines
// 197–328. Keys without a kVK constant (print_screen, scroll_lock, pause, insert, application) use the
// code macOS itself gives their HID usage.

/** Karabiner key_code → virtual key code. f21–f24 have none, so they can't be triggered. */
export const virtualKeyCodes: Readonly<Record<string, number>> = {
  // Letters (kVK_ANSI_*).
  a: 0x00,
  s: 0x01,
  d: 0x02,
  f: 0x03,
  h: 0x04,
  g: 0x05,
  z: 0x06,
  x: 0x07,
  c: 0x08,
  v: 0x09,
  b: 0x0b,
  q: 0x0c,
  w: 0x0d,
  e: 0x0e,
  r: 0x0f,
  y: 0x10,
  t: 0x11,
  o: 0x1f,
  u: 0x20,
  i: 0x22,
  p: 0x23,
  l: 0x25,
  j: 0x26,
  k: 0x28,
  n: 0x2d,
  m: 0x2e,
  // Digits (kVK_ANSI_0 to kVK_ANSI_9).
  "1": 0x12,
  "2": 0x13,
  "3": 0x14,
  "4": 0x15,
  "5": 0x17,
  "6": 0x16,
  "7": 0x1a,
  "8": 0x1c,
  "9": 0x19,
  "0": 0x1d,
  // Punctuation, with the German label of the key.
  hyphen: 0x1b, // kVK_ANSI_Minus (ß)
  equal_sign: 0x18, // kVK_ANSI_Equal (´)
  open_bracket: 0x21, // kVK_ANSI_LeftBracket (ü)
  close_bracket: 0x1e, // kVK_ANSI_RightBracket (+)
  backslash: 0x2a, // kVK_ANSI_Backslash (#)
  non_us_pound: 0x2a, // The same position as backslash on ISO keyboards; macOS gives it kVK_ANSI_Backslash.
  semicolon: 0x29, // kVK_ANSI_Semicolon (ö)
  quote: 0x27, // kVK_ANSI_Quote (ä)
  grave_accent_and_tilde: 0x32, // kVK_ANSI_Grave (< on Apple ISO keyboards, see keys.ts)
  comma: 0x2b, // kVK_ANSI_Comma
  period: 0x2f, // kVK_ANSI_Period
  slash: 0x2c, // kVK_ANSI_Slash (-)
  non_us_backslash: 0x0a, // kVK_ISO_Section (^ on Apple ISO keyboards, see keys.ts)
  // Whitespace and editing.
  return_or_enter: 0x24, // kVK_Return
  tab: 0x30, // kVK_Tab
  spacebar: 0x31, // kVK_Space
  delete_or_backspace: 0x33, // kVK_Delete
  delete_forward: 0x75, // kVK_ForwardDelete
  escape: 0x35, // kVK_Escape
  // Navigation.
  left_arrow: 0x7b,
  right_arrow: 0x7c,
  down_arrow: 0x7d,
  up_arrow: 0x7e,
  home: 0x73,
  end: 0x77,
  page_up: 0x74,
  page_down: 0x79,
  help: 0x72, // kVK_Help
  insert: 0x72, // A PC's Insert arrives as kVK_Help on macOS.
  // Function keys (kVK_F1 to kVK_F20).
  f1: 0x7a,
  f2: 0x78,
  f3: 0x63,
  f4: 0x76,
  f5: 0x60,
  f6: 0x61,
  f7: 0x62,
  f8: 0x64,
  f9: 0x65,
  f10: 0x6d,
  f11: 0x67,
  f12: 0x6f,
  f13: 0x69,
  f14: 0x6b,
  f15: 0x71,
  f16: 0x6a,
  f17: 0x40,
  f18: 0x4f,
  f19: 0x50,
  f20: 0x5a,
  print_screen: 0x69, // macOS maps a PC's Print Screen to F13,
  scroll_lock: 0x6b, // Scroll Lock to F14
  pause: 0x71, // and Pause to F15.
  application: 0x6e, // kVK_ContextualMenu, a PC's menu key
  // Keypad (kVK_ANSI_Keypad*).
  keypad_0: 0x52,
  keypad_1: 0x53,
  keypad_2: 0x54,
  keypad_3: 0x55,
  keypad_4: 0x56,
  keypad_5: 0x57,
  keypad_6: 0x58,
  keypad_7: 0x59,
  keypad_8: 0x5b,
  keypad_9: 0x5c,
  keypad_period: 0x41,
  keypad_asterisk: 0x43,
  keypad_plus: 0x45,
  keypad_num_lock: 0x47, // kVK_ANSI_KeypadClear
  keypad_slash: 0x4b,
  keypad_enter: 0x4c,
  keypad_hyphen: 0x4e,
  keypad_equal_sign: 0x51,
  keypad_comma: 0x5f, // kVK_JIS_KeypadComma
  // JIS.
  international1: 0x5e, // kVK_JIS_Underscore (ro)
  international3: 0x5d, // kVK_JIS_Yen
  lang1: 0x68, // kVK_JIS_Kana
  japanese_kana: 0x68,
  lang2: 0x66, // kVK_JIS_Eisu
  japanese_eisuu: 0x66,
  // Modifiers as keys: only meaningful as a lone press, see modifierKeys.
  left_command: 0x37,
  right_command: 0x36,
  left_shift: 0x38,
  right_shift: 0x3c,
  left_option: 0x3a,
  right_option: 0x3d,
  left_control: 0x3b,
  right_control: 0x3e,
  left_gui: 0x37,
  right_gui: 0x36,
  left_alt: 0x3a,
  right_alt: 0x3d,
  caps_lock: 0x39,
  fn: 0x3f,
};

/** Key codes of modifier keys: a manipulator whose only output is these is a modifier remap, not triggerable. */
export const modifierKeys: ReadonlySet<string> = new Set([
  "left_command",
  "right_command",
  "left_shift",
  "right_shift",
  "left_option",
  "right_option",
  "left_control",
  "right_control",
  "left_gui",
  "right_gui",
  "left_alt",
  "right_alt",
  "caps_lock",
  "fn",
]);

// CGEventFlags, from CGEventTypes.h lines 84–98 and IOLLEvent.h lines 241–268.
/** kCGEventFlagMaskShift. */
export const shift = 0x00020000;
/** kCGEventFlagMaskControl. */
export const control = 0x00040000;
/** kCGEventFlagMaskAlternate. */
export const option = 0x00080000;
/** kCGEventFlagMaskCommand. */
export const command = 0x00100000;

/** kCGEventFlagMaskSecondaryFn: real presses of arrows, F-keys and the navigation block carry it. */
export const secondaryFn = 0x00800000;

/** kCGEventFlagMaskNumericPad: real presses of arrows and keypad keys carry it. */
export const numericPad = 0x00200000;

/** kCGEventFlagMaskNonCoalesced: set on every real key event, so it goes on every synthetic press too. */
export const nonCoalesced = 0x00000100;

/** The device-independent bits of ⇧⌃⌥⌘: a press with none of them set is a bare key. */
export const modifierMask = shift | control | option | command;

/**
 * Karabiner `to` modifier names → CGEventFlags: the device-independent bit plus the device-dependent
 * left or right bit (NX_DEVICE*KEYMASK), so apps that tell the sides apart see the right one. A
 * modifier without a side (command, shift, …) gets the left bit, like a press of the left key.
 */
export const modifierFlags: Readonly<Record<string, number>> = {
  left_command: command | 0x08,
  right_command: command | 0x10,
  command: command | 0x08,
  left_gui: command | 0x08,
  right_gui: command | 0x10,
  left_shift: shift | 0x02,
  right_shift: shift | 0x04,
  shift: shift | 0x02,
  left_option: option | 0x20,
  right_option: option | 0x40,
  option: option | 0x20,
  left_alt: option | 0x20,
  right_alt: option | 0x40,
  left_control: control | 0x01,
  right_control: control | 0x2000,
  control: control | 0x01,
  fn: secondaryFn,
  caps_lock: 0x00010000, // kCGEventFlagMaskAlphaShift
};

/**
 * The flags macOS adds to real presses of a key. Adding them makes a synthetic press look the same as a
 * real one to apps and hotkey matchers.
 */
export function implicitFlags(keyCode: string): number {
  if (/^(up|down|left|right)_arrow$/.test(keyCode)) return secondaryFn | numericPad;
  if (
    /^(f([1-9]|1[0-9]|20)|home|end|page_up|page_down|delete_forward|help|insert|print_screen|scroll_lock|pause)$/.test(
      keyCode,
    )
  ) {
    return secondaryFn;
  }
  if (keyCode.startsWith("keypad_")) return numericPad;
  return 0;
}

/** What stands in for a key that isn't a keyboard key: an app to open, a command, or why there is nothing. */
export type SpecialKey = { open: string } | { shell: string } | { unsupported: string };

const volumeUp = "osascript -e 'set volume output volume ((output volume of (get volume settings)) + 6.25)'";
const volumeDown = "osascript -e 'set volume output volume ((output volume of (get volume settings)) - 6.25)'";
const noDashboard = "Dashboard no longer exists in macOS";

/**
 * Key codes that aren't keyboard keys (Karabiner's aliases of apple_vendor and consumer usages). They
 * can't be posted as CGEvent key presses, so each gets a replacement action or the reason it can't be
 * triggered. The `open` targets exist on macOS 27.2: Mission Control.app, and Apps.app, which replaced
 * Launchpad.app.
 */
export const specialKeys: Readonly<Record<string, SpecialKey>> = {
  mission_control: { open: "com.apple.exposelauncher" },
  vk_mission_control: { open: "com.apple.exposelauncher" },
  launchpad: { open: "com.apple.apps.launcher" },
  vk_launchpad: { open: "com.apple.apps.launcher" },
  volume_increment: { shell: volumeUp },
  volume_up: { shell: volumeUp },
  volume_decrement: { shell: volumeDown },
  volume_down: { shell: volumeDown },
  mute: { shell: "osascript -e 'set volume output muted (not (output muted of (get volume settings)))'" },
  dashboard: { unsupported: noDashboard },
  vk_dashboard: { unsupported: noDashboard },
  vk_none: { unsupported: "vk_none sends nothing" },
};

/**
 * Media, brightness and backlight keys. They would need NX_SYSDEFINED events, which JXA can't post (its
 * bridge returns NSEvent.CGEvent as an uncallable function), so they are shown as not triggerable.
 */
export const mediaKeys: ReadonlySet<string> = new Set([
  "display_brightness_increment",
  "display_brightness_decrement",
  "vk_consumer_brightness_up",
  "vk_consumer_brightness_down",
  "apple_display_brightness_increment",
  "apple_display_brightness_decrement",
  "apple_top_case_display_brightness_increment",
  "apple_top_case_display_brightness_decrement",
  "play_or_pause",
  "vk_consumer_play",
  "fastforward",
  "vk_consumer_next",
  "rewind",
  "vk_consumer_previous",
  "illumination_increment",
  "illumination_decrement",
  "vk_consumer_illumination_up",
  "vk_consumer_illumination_down",
  "eject",
]);

/**
 * Looks a name up in one of the tables above. Only the table's own keys count, so a key_code such as
 * "constructor" doesn't find Object.prototype's.
 */
export function lookup<T>(table: Readonly<Record<string, T>>, name: string): T | undefined {
  return Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;
}

import type { Hyper, Layout, Modifier, ModifierKind } from "./types";

// Karabiner key codes name US key positions. These tables give the label printed on the key for a
// layout, so a German user sees the key they actually press (Ä, ß, Y and Z swapped).

const layoutLabels: Record<Layout, Record<string, string>> = {
  us: {
    hyphen: "-",
    equal_sign: "=",
    open_bracket: "[",
    close_bracket: "]",
    backslash: "\\",
    non_us_pound: "#",
    semicolon: ";",
    quote: "'",
    grave_accent_and_tilde: "`",
    comma: ",",
    period: ".",
    slash: "/",
    non_us_backslash: "§",
  },
  // German Mac (ISO), as in ~/.config/karabiner-config/src/keys.ts. Apple ISO keyboards swap the key
  // left of 1 (non_us_backslash) with the key right of left shift (grave_accent_and_tilde).
  de: {
    y: "Z",
    z: "Y",
    hyphen: "ß",
    equal_sign: "´",
    open_bracket: "Ü",
    close_bracket: "+",
    backslash: "#",
    non_us_pound: "#",
    semicolon: "Ö",
    quote: "Ä",
    grave_accent_and_tilde: "<",
    comma: ",",
    period: ".",
    slash: "-",
    non_us_backslash: "^",
  },
};

/** Labels that don't depend on the layout: the symbols printed on Mac keyboards and in menus. */
const specialLabels: Record<string, string> = {
  spacebar: "␣",
  return_or_enter: "⏎",
  tab: "⇥",
  escape: "⎋",
  delete_or_backspace: "⌫",
  delete_forward: "⌦",
  caps_lock: "⇪",
  left_arrow: "←",
  right_arrow: "→",
  up_arrow: "↑",
  down_arrow: "↓",
  page_up: "⇞",
  page_down: "⇟",
  home: "↖",
  end: "↘",
  fn: "fn",
  keypad_enter: "⌤",
  keypad_plus: "Num +",
  keypad_hyphen: "Num -",
  keypad_asterisk: "Num *",
  keypad_slash: "Num /",
  keypad_period: "Num .",
  keypad_equal_sign: "Num =",
  keypad_comma: "Num ,",
  keypad_num_lock: "⌧",
  mission_control: "Mission Control",
  launchpad: "Launchpad",
  spotlight: "Spotlight",
  dictation: "Dictation",
  display_brightness_decrement: "🔅",
  display_brightness_increment: "🔆",
  apple_display_brightness_decrement: "🔅",
  apple_display_brightness_increment: "🔆",
  rewind: "⏪",
  play_or_pause: "⏯",
  fastforward: "⏩",
  fast_forward: "⏩",
  mute: "🔇",
  volume_decrement: "🔉",
  volume_increment: "🔊",
  scan_previous_track: "⏮",
  scan_next_track: "⏭",
  eject: "⏏",
  power: "⏻",
  left_command: "⌘",
  right_command: "R⌘",
  left_option: "⌥",
  right_option: "R⌥",
  left_control: "⌃",
  right_control: "R⌃",
  left_shift: "⇧",
  right_shift: "R⇧",
};

const pointingLabels: Record<string, string> = {
  button1: "left click",
  button2: "right click",
  button3: "middle click",
};

/** Spoken names of the keys whose label is a symbol, for search and the detail pane. */
const specialNames: Record<string, string> = {
  spacebar: "space",
  return_or_enter: "return",
  tab: "tab",
  escape: "escape",
  delete_or_backspace: "backspace",
  delete_forward: "forward delete",
  caps_lock: "caps lock",
  left_arrow: "left arrow",
  right_arrow: "right arrow",
  up_arrow: "up arrow",
  down_arrow: "down arrow",
  page_up: "page up",
  page_down: "page down",
  home: "home",
  end: "end",
  fn: "fn",
  keypad_enter: "keypad enter",
  keypad_num_lock: "keypad clear",
  left_command: "left command",
  right_command: "right command",
  left_option: "left option",
  right_option: "right option",
  left_control: "left control",
  right_control: "right control",
  left_shift: "left shift",
  right_shift: "right shift",
};

/** Names of the punctuation labels, by the character on the key. */
const punctuationNames: Record<string, string> = {
  ",": "comma",
  ".": "period",
  "-": "hyphen",
  "=": "equals",
  "[": "left bracket",
  "]": "right bracket",
  "\\": "backslash",
  ";": "semicolon",
  "'": "quote",
  "`": "backtick",
  "/": "slash",
  "§": "section sign",
  "#": "hash",
  "<": "less than",
  "^": "caret",
  "´": "acute accent",
  "+": "plus",
  "*": "asterisk",
};

/**
 * The label printed on a key: German or US labels, symbols for special keys, F-keys and keypad
 * digits. Unknown codes fall back to the code with spaces, so a new key still reads sensibly.
 */
export function keyLabel(code: string, layout: Layout): string {
  const table = layoutLabels[layout] ?? layoutLabels.us;
  if (Object.hasOwn(table, code)) return table[code];
  if (Object.hasOwn(specialLabels, code)) return specialLabels[code];
  if (/^[a-z]$/.test(code)) return code.toUpperCase();
  if (/^[0-9]$/.test(code)) return code;
  if (/^f\d{1,2}$/.test(code)) return code.toUpperCase();
  const keypad = /^keypad_(\d)$/.exec(code);
  if (keypad) return `Num ${keypad[1]}`;
  if (Object.hasOwn(pointingLabels, code)) return pointingLabels[code];
  const button = /^button(\d+)$/.exec(code);
  if (button) return `mouse button ${button[1]}`;
  return code.replaceAll("_", " ");
}

/**
 * The key's name in words, lower case: "space", "return", "comma", "f6", and the letter itself for
 * letter keys ("ä" for quote on German). Search matches it and section titles add it to a
 * punctuation key, whose symbol alone is easy to miss: "hold , (comma)".
 */
export function keyName(code: string, layout: Layout): string {
  if (Object.hasOwn(specialNames, code)) return specialNames[code];
  if (/^f\d{1,2}$/.test(code)) return code;
  const keypad = /^keypad_(.+)$/.exec(code);
  if (keypad) {
    const label = keyLabel(code, layout).replace(/^Num /, "");
    return `keypad ${punctuationNames[label] ?? label.toLowerCase()}`;
  }
  const label = keyLabel(code, layout);
  if (Object.hasOwn(punctuationNames, label)) return punctuationNames[label];
  if ([...label].length === 1 && /^[\p{L}\p{N}]$/u.test(label)) return label.toLowerCase();
  return code.replaceAll("_", " ");
}

/**
 * The label layout of a macOS input source ID, as `defaults read com.apple.HIToolbox
 * AppleCurrentKeyboardLayoutInputSourceID` prints it. German and Austrian layouts share the German
 * labels; every other layout gets US labels, the positions Karabiner's key codes are named after.
 */
export function layoutFromInputSource(id: string): Layout {
  return /\.(German|Austrian)(-DIN-2137|-Standard)?$/i.test(id.trim()) ? "de" : "us";
}

const isoRows = [
  ["non_us_backslash", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "hyphen", "equal_sign"],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "open_bracket", "close_bracket"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", "semicolon", "quote", "backslash"],
  ["grave_accent_and_tilde", "z", "x", "c", "v", "b", "n", "m", "comma", "period", "slash"],
];

const ansiRows = [
  ["grave_accent_and_tilde", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "hyphen", "equal_sign"],
  ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p", "open_bracket", "close_bracket", "backslash"],
  ["a", "s", "d", "f", "g", "h", "j", "k", "l", "semicolon", "quote"],
  ["z", "x", "c", "v", "b", "n", "m", "comma", "period", "slash"],
];

/**
 * The key codes of the main block, row by row from the number row down. German is an ISO board
 * (13/12/12/11 keys, with the extra key next to left shift), US an ANSI one (13/13/11/10).
 */
export function keyboardRows(layout: Layout): string[][] {
  return (layout === "de" ? isoRows : ansiRows).map((row) => [...row]);
}

const modifierAliases: Record<string, ModifierKind> = {
  command: "command",
  gui: "command",
  option: "option",
  alt: "option",
  control: "control",
  shift: "shift",
  fn: "fn",
  caps_lock: "caps_lock",
};

/**
 * Reads a Karabiner modifier name such as `left_command`, `right_alt` or the side-less `shift`.
 * Returns undefined for `any` and for names that aren't modifiers, which also tells whether a key
 * code is a modifier key.
 */
export function parseModifier(name: string): Modifier | undefined {
  const match = /^(?:(left|right)_)?([a-z_]+)$/.exec(name);
  if (!match) return undefined;
  const kind = modifierAliases[match[2]];
  if (!kind) return undefined;
  // caps_lock and fn have no sides; "left_caps_lock" isn't a Karabiner name.
  if (match[1] && (kind === "caps_lock" || kind === "fn")) return undefined;
  return { kind, side: (match[1] as "left" | "right" | undefined) ?? "any" };
}

/**
 * The side a modifier pressed along with Hyper is on: its own side when it names one. A side-less one
 * is on the side Hyper leaves free when Hyper holds its kind on one side ("⌘" with a right-⌘ Hyper is
 * left ⌘), "held" when Hyper holds the kind on both sides, so it adds nothing, and "any" otherwise.
 * Search's presses and the combo a query stands for both read it, so they agree on every side.
 */
export function sideBesideHyper(modifier: Modifier, hyper?: Hyper): Modifier["side"] | "held" {
  if (modifier.side !== "any") return modifier.side;
  const sides = new Set(
    (hyper?.modifiers ?? []).flatMap((name) => {
      const held = parseModifier(name);
      return held?.kind === modifier.kind ? [held.side] : [];
    }),
  );
  if (sides.size === 0) return "any";
  if (sides.has("any") || sides.size > 1) return "held";
  return sides.has("right") ? "left" : "right";
}

/** Apple's order for modifiers: fn ⌃ ⌥ ⇧ ⌘, with caps lock after fn. */
export const modifierOrder: readonly ModifierKind[] = ["fn", "caps_lock", "control", "option", "shift", "command"];

const modifierGlyphs: Record<ModifierKind, string> = {
  command: "⌘",
  option: "⌥",
  control: "⌃",
  shift: "⇧",
  fn: "fn",
  caps_lock: "⇪",
};

/** The symbol of a modifier kind: ⌘ ⌥ ⌃ ⇧ ⇪, and "fn". */
export function modifierGlyph(kind: ModifierKind): string {
  return modifierGlyphs[kind];
}

// ---------------------------------------------------------------------------------------------
// Reading keys and modifiers back from a query
// ---------------------------------------------------------------------------------------------

/** Words people type for keys, beside the labels and the key code names. */
const keyWords: Record<string, string> = {
  space: "spacebar",
  spacebar: "spacebar",
  return: "return_or_enter",
  enter: "return_or_enter",
  tab: "tab",
  esc: "escape",
  escape: "escape",
  backspace: "delete_or_backspace",
  // The Mac's ⌫ key is labeled "delete"; "del" is the PC habit for ⌦.
  delete: "delete_or_backspace",
  del: "delete_forward",
  up: "up_arrow",
  down: "down_arrow",
  left: "left_arrow",
  right: "right_arrow",
  home: "home",
  end: "end",
  pgup: "page_up",
  pageup: "page_up",
  pgdn: "page_down",
  pgdown: "page_down",
  pagedown: "page_down",
  caps: "caps_lock",
  capslock: "caps_lock",
};

/** ASCII spellings of the German letters, for a keyboard without them. */
const germanSpellings: Record<string, string> = {
  ae: "quote",
  oe: "semicolon",
  ue: "open_bracket",
  ss: "hyphen",
};

/** Key code names a query may name directly, beyond letters, digits, F-keys and the label tables. */
const namedKeyCodes = new Set([
  ...Object.keys(layoutLabels.us),
  ...Object.keys(specialLabels),
  "keypad_0",
  "keypad_1",
  "keypad_2",
  "keypad_3",
  "keypad_4",
  "keypad_5",
  "keypad_6",
  "keypad_7",
  "keypad_8",
  "keypad_9",
  "insert",
  "help",
  "print_screen",
  "scroll_lock",
  "pause",
  "application",
]);

/**
 * The key code a query token names, or undefined: any label of the layout (ä is quote and z is y
 * on German), a Karabiner key code name, a word such as space, enter, esc, pgup or left, a key
 * symbol, f1–f24, or ae/oe/ue/ss on German. Case doesn't matter, but diacritics do, so pass the
 * token before accents are folded away: "ä" is a key of its own, not "a".
 */
export function queryKey(token: string, layout: Layout): string | undefined {
  const text = token
    .normalize("NFC")
    .replace(/\u{FE0F}/gu, "")
    .trim();
  if (!text) return undefined;
  const lower = text.toLowerCase();

  if (/^[a-z0-9]$/.test(lower)) {
    // Letters and digits are labels too, so the German Y/Z swap applies.
    return labelToCode(layout).get(lower) ?? lower;
  }
  const byLabel = labelToCode(layout).get(lower);
  if (byLabel) return byLabel;
  if (Object.hasOwn(keyWords, lower)) return keyWords[lower];
  if (layout === "de" && Object.hasOwn(germanSpellings, lower)) return germanSpellings[lower];
  const fKey = /^f([1-9]|1\d|2[0-4])$/.exec(lower);
  if (fKey) return lower;
  if (namedKeyCodes.has(lower)) return lower;
  return undefined;
}

const labelMaps = new Map<Layout, Map<string, string>>();

/** Lower-cased label → key code for a layout, built once: the layout's own labels win over the symbols. */
function labelToCode(layout: Layout): Map<string, string> {
  let map = labelMaps.get(layout);
  if (!map) {
    map = new Map();
    // The first code wins: backslash and non_us_pound share "#" on German, and backslash is the
    // key Apple's ISO boards report.
    for (const [code, label] of Object.entries(layoutLabels[layout])) {
      if (!map.has(label.toLowerCase())) map.set(label.toLowerCase(), code);
    }
    for (const [code, label] of Object.entries(specialLabels)) {
      // Only single symbols: "Mission Control" or "Num 1" are no keys to type.
      if ([...label].length === 1 && !map.has(label)) map.set(label, code);
    }
    labelMaps.set(layout, map);
  }
  return map;
}

const modifierWords: Record<string, ModifierKind> = {
  cmd: "command",
  command: "command",
  "⌘": "command",
  opt: "option",
  option: "option",
  alt: "option",
  "⌥": "option",
  ctrl: "control",
  control: "control",
  ctl: "control",
  "⌃": "control",
  shift: "shift",
  "⇧": "shift",
  fn: "fn",
};

/**
 * The modifier a query token names, with its side when the token carries one: cmd, ⌥, ctrl and
 * the like, glued to l/r or left/right ("rcmd", "r⌘", "lalt", "right_shift"). `^` isn't one: it
 * is a key on German keyboards. A bare "left" or "right" isn't a modifier either; the parser
 * decides whether it is a side or an arrow key.
 */
export function queryModifier(token: string): { kind: ModifierKind; side?: "left" | "right" } | undefined {
  const lower = token.normalize("NFC").trim().toLowerCase();
  if (Object.hasOwn(modifierWords, lower)) return { kind: modifierWords[lower] };
  const match = /^(left|right|l|r)[-_]?(.+)$/.exec(lower);
  if (match && Object.hasOwn(modifierWords, match[2])) {
    const kind = modifierWords[match[2]];
    // fn has no sides.
    if (kind === "fn") return undefined;
    return { kind, side: match[1].startsWith("l") ? "left" : "right" };
  }
  return undefined;
}

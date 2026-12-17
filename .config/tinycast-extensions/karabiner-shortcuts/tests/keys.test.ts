import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  keyboardRows,
  keyLabel,
  keyName,
  layoutFromInputSource,
  modifierGlyph,
  parseModifier,
  queryKey,
  queryModifier,
  sideBesideHyper,
} from "../src/lib/keys";
import type { Hyper, KarabinerConfig, ModifierKind } from "../src/lib/types";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;

describe("keyLabel", () => {
  it("swaps Y and Z on German and keeps them on US", () => {
    expect(keyLabel("y", "de")).toBe("Z");
    expect(keyLabel("z", "de")).toBe("Y");
    expect(keyLabel("y", "us")).toBe("Y");
    expect(keyLabel("z", "us")).toBe("Z");
  });

  it("labels the German punctuation and umlaut keys", () => {
    const codes = ["quote", "semicolon", "open_bracket", "hyphen", "equal_sign", "close_bracket", "backslash", "slash"];
    expect(codes.map((code) => keyLabel(code, "de"))).toEqual(["Ä", "Ö", "Ü", "ß", "´", "+", "#", "-"]);
    expect(codes.map((code) => keyLabel(code, "us"))).toEqual(["'", ";", "[", "-", "=", "]", "\\", "/"]);
  });

  it("follows Apple's ISO swap of the keys left of 1 and right of left shift", () => {
    expect(keyLabel("non_us_backslash", "de")).toBe("^");
    expect(keyLabel("grave_accent_and_tilde", "de")).toBe("<");
    expect(keyLabel("grave_accent_and_tilde", "us")).toBe("`");
    expect(keyLabel("non_us_backslash", "us")).toBe("§");
  });

  it("uses symbols for special keys on every layout", () => {
    const codes = [
      "spacebar",
      "return_or_enter",
      "tab",
      "escape",
      "delete_or_backspace",
      "delete_forward",
      "caps_lock",
      "left_arrow",
      "right_arrow",
      "up_arrow",
      "down_arrow",
      "page_up",
      "page_down",
      "home",
      "end",
    ];
    const symbols = ["␣", "⏎", "⇥", "⎋", "⌫", "⌦", "⇪", "←", "→", "↑", "↓", "⇞", "⇟", "↖", "↘"];
    expect(codes.map((code) => keyLabel(code, "de"))).toEqual(symbols);
    expect(codes.map((code) => keyLabel(code, "us"))).toEqual(symbols);
  });

  it("labels F-keys, keypad keys, letters and digits", () => {
    expect(keyLabel("f6", "de")).toBe("F6");
    expect(keyLabel("f19", "us")).toBe("F19");
    expect(keyLabel("f24", "us")).toBe("F24");
    expect(keyLabel("keypad_1", "de")).toBe("Num 1");
    expect(keyLabel("keypad_plus", "de")).toBe("Num +");
    expect(keyLabel("a", "de")).toBe("A");
    expect(keyLabel("7", "de")).toBe("7");
    expect(keyLabel("mission_control", "de")).toBe("Mission Control");
    expect(keyLabel("volume_increment", "de")).toBe("🔊");
  });

  it("labels pointing buttons", () => {
    expect(keyLabel("button1", "de")).toBe("left click");
    expect(keyLabel("button2", "us")).toBe("right click");
    expect(keyLabel("button3", "us")).toBe("middle click");
    expect(keyLabel("button5", "us")).toBe("mouse button 5");
  });

  it("falls back to the code with spaces for unknown keys", () => {
    expect(keyLabel("international3", "de")).toBe("international3");
    expect(keyLabel("japanese_eisuu", "us")).toBe("japanese eisuu");
  });

  it("labels every trigger key of the fixture without a fallback", () => {
    const codes = new Set<string>();
    for (const rule of fixture.profiles?.[0].complex_modifications?.rules ?? []) {
      for (const manipulator of rule.manipulators ?? []) {
        if (manipulator.from?.key_code) codes.add(manipulator.from.key_code);
      }
    }
    for (const code of codes) {
      expect(keyLabel(code, "de"), code).not.toContain("_");
    }
  });
});

describe("keyName", () => {
  it("names symbol keys in words", () => {
    expect(keyName("spacebar", "de")).toBe("space");
    expect(keyName("return_or_enter", "de")).toBe("return");
    expect(keyName("delete_or_backspace", "us")).toBe("backspace");
    expect(keyName("up_arrow", "us")).toBe("up arrow");
    expect(keyName("caps_lock", "de")).toBe("caps lock");
  });

  it("names punctuation by the character on the key", () => {
    expect(keyName("comma", "de")).toBe("comma");
    expect(keyName("period", "de")).toBe("period");
    expect(keyName("slash", "de")).toBe("hyphen");
    expect(keyName("slash", "us")).toBe("slash");
    expect(keyName("close_bracket", "de")).toBe("plus");
    expect(keyName("non_us_backslash", "de")).toBe("caret");
  });

  it("uses the letter itself for letter keys, and the F-key in lower case", () => {
    expect(keyName("quote", "de")).toBe("ä");
    expect(keyName("y", "de")).toBe("z");
    expect(keyName("a", "us")).toBe("a");
    expect(keyName("7", "us")).toBe("7");
    expect(keyName("f6", "de")).toBe("f6");
    expect(keyName("keypad_1", "de")).toBe("keypad 1");
  });
});

describe("layoutFromInputSource", () => {
  it("gives German labels to German and Austrian layouts", () => {
    expect(layoutFromInputSource("com.apple.keylayout.German")).toBe("de");
    expect(layoutFromInputSource("com.apple.keylayout.German-DIN-2137\n")).toBe("de");
    expect(layoutFromInputSource("com.apple.keylayout.Austrian")).toBe("de");
  });

  it("gives US labels to everything else", () => {
    expect(layoutFromInputSource("com.apple.keylayout.US")).toBe("us");
    expect(layoutFromInputSource("com.apple.keylayout.SwissGerman")).toBe("us");
    expect(layoutFromInputSource("com.apple.keylayout.ABC")).toBe("us");
    expect(layoutFromInputSource("")).toBe("us");
  });
});

describe("keyboardRows", () => {
  it("is an ISO main block on German", () => {
    const rows = keyboardRows("de");
    expect(rows.map((row) => row.length)).toEqual([13, 12, 12, 11]);
    expect(rows[0][0]).toBe("non_us_backslash");
    expect(rows[3][0]).toBe("grave_accent_and_tilde");
    expect(rows.map((row) => row.map((code) => keyLabel(code, "de")).join(""))).toEqual([
      "^1234567890ß´",
      "QWERTZUIOPÜ+",
      "ASDFGHJKLÖÄ#",
      "<YXCVBNM,.-",
    ]);
  });

  it("is an ANSI main block on US", () => {
    const rows = keyboardRows("us");
    expect(rows.map((row) => row.length)).toEqual([13, 13, 11, 10]);
    expect(rows.map((row) => row.map((code) => keyLabel(code, "us")).join(""))).toEqual([
      "`1234567890-=",
      "QWERTYUIOP[]\\",
      "ASDFGHJKL;'",
      "ZXCVBNM,./",
    ]);
  });

  it("lists every key once and returns a copy", () => {
    for (const layout of ["de", "us"] as const) {
      const codes = keyboardRows(layout).flat();
      expect(new Set(codes).size).toBe(codes.length);
    }
    keyboardRows("de")[0].pop();
    expect(keyboardRows("de")[0]).toHaveLength(13);
  });
});

describe("parseModifier", () => {
  it("reads sided and side-less Karabiner names", () => {
    expect(parseModifier("left_command")).toEqual({ kind: "command", side: "left" });
    expect(parseModifier("right_option")).toEqual({ kind: "option", side: "right" });
    expect(parseModifier("shift")).toEqual({ kind: "shift", side: "any" });
    expect(parseModifier("fn")).toEqual({ kind: "fn", side: "any" });
    expect(parseModifier("caps_lock")).toEqual({ kind: "caps_lock", side: "any" });
  });

  it("reads Karabiner's gui and alt aliases", () => {
    expect(parseModifier("left_gui")).toEqual({ kind: "command", side: "left" });
    expect(parseModifier("right_alt")).toEqual({ kind: "option", side: "right" });
  });

  it("rejects any and keys that aren't modifiers", () => {
    expect(parseModifier("any")).toBeUndefined();
    expect(parseModifier("f19")).toBeUndefined();
    expect(parseModifier("caps")).toBeUndefined();
    expect(parseModifier("left_fn")).toBeUndefined();
  });

  it("has a glyph for every kind", () => {
    const kinds: ModifierKind[] = ["command", "option", "control", "shift", "fn", "caps_lock"];
    expect(kinds.map(modifierGlyph)).toEqual(["⌘", "⌥", "⌃", "⇧", "fn", "⇪"]);
  });
});

describe("sideBesideHyper", () => {
  const rightHyper: Hyper = {
    key: "caps_lock",
    modifiers: ["right_command", "right_option", "right_control", "right_shift"],
    name: "Hyper",
    bindingId: "r0.m0",
  };
  const bothSides: Hyper = { ...rightHyper, modifiers: ["left_command", "right_command", "option"] };

  it("keeps a side the modifier names", () => {
    expect(sideBesideHyper({ kind: "command", side: "right" }, rightHyper)).toBe("right");
  });

  it("puts a side-less modifier on the side Hyper leaves free", () => {
    expect(sideBesideHyper({ kind: "command", side: "any" }, rightHyper)).toBe("left");
    expect(sideBesideHyper({ kind: "command", side: "any" }, { ...rightHyper, modifiers: ["left_command"] })).toBe(
      "right",
    );
  });

  it("is held when Hyper has the kind on both sides, and any when Hyper hasn't it or there is no Hyper", () => {
    expect(sideBesideHyper({ kind: "command", side: "any" }, bothSides)).toBe("held");
    expect(sideBesideHyper({ kind: "option", side: "any" }, bothSides)).toBe("held");
    expect(sideBesideHyper({ kind: "shift", side: "any" }, bothSides)).toBe("any");
    expect(sideBesideHyper({ kind: "shift", side: "any" })).toBe("any");
  });
});

describe("queryKey", () => {
  it("reads German labels: umlauts, ß, the swapped Y and Z", () => {
    expect(queryKey("ä", "de")).toBe("quote");
    expect(queryKey("Ä", "de")).toBe("quote");
    expect(queryKey("ö", "de")).toBe("semicolon");
    expect(queryKey("ü", "de")).toBe("open_bracket");
    expect(queryKey("ß", "de")).toBe("hyphen");
    expect(queryKey("z", "de")).toBe("y");
    expect(queryKey("y", "de")).toBe("z");
    expect(queryKey("z", "us")).toBe("z");
  });

  it("reads decomposed umlauts as the same key, but not a plain a", () => {
    expect(queryKey("a\u{308}", "de")).toBe("quote");
    expect(queryKey("a", "de")).toBe("a");
  });

  it("reads German punctuation labels", () => {
    expect(["´", "+", "#", "<", "^", "-", ".", ","].map((token) => queryKey(token, "de"))).toEqual([
      "equal_sign",
      "close_bracket",
      "backslash",
      "grave_accent_and_tilde",
      "non_us_backslash",
      "slash",
      "period",
      "comma",
    ]);
    expect(queryKey("-", "us")).toBe("hyphen");
    expect(queryKey("[", "us")).toBe("open_bracket");
  });

  it("reads key words and symbols", () => {
    expect(queryKey("space", "de")).toBe("spacebar");
    expect(queryKey("␣", "de")).toBe("spacebar");
    expect(queryKey("return", "de")).toBe("return_or_enter");
    expect(queryKey("Enter", "de")).toBe("return_or_enter");
    expect(queryKey("⏎", "de")).toBe("return_or_enter");
    expect(queryKey("tab", "de")).toBe("tab");
    expect(queryKey("⇥", "de")).toBe("tab");
    expect(queryKey("esc", "de")).toBe("escape");
    expect(queryKey("⎋", "de")).toBe("escape");
    expect(queryKey("backspace", "de")).toBe("delete_or_backspace");
    expect(queryKey("⌫", "de")).toBe("delete_or_backspace");
    expect(queryKey("del", "de")).toBe("delete_forward");
    expect(queryKey("⌦", "de")).toBe("delete_forward");
    expect(queryKey("left", "de")).toBe("left_arrow");
    expect(queryKey("→", "de")).toBe("right_arrow");
    expect(queryKey("up", "de")).toBe("up_arrow");
    expect(queryKey("home", "de")).toBe("home");
    expect(queryKey("end", "de")).toBe("end");
    expect(queryKey("pgup", "de")).toBe("page_up");
    expect(queryKey("pgdn", "de")).toBe("page_down");
    expect(queryKey("caps", "de")).toBe("caps_lock");
    expect(queryKey("⇪", "de")).toBe("caps_lock");
  });

  it("reads F-keys up to F24 and Karabiner key code names", () => {
    expect(queryKey("f6", "de")).toBe("f6");
    expect(queryKey("F24", "de")).toBe("f24");
    expect(queryKey("f25", "de")).toBeUndefined();
    expect(queryKey("open_bracket", "de")).toBe("open_bracket");
    expect(queryKey("spacebar", "us")).toBe("spacebar");
    expect(queryKey("keypad_1", "us")).toBe("keypad_1");
    expect(queryKey("non_us_pound", "de")).toBe("non_us_pound");
  });

  it("reads ae, oe, ue and ss on German only", () => {
    expect(["ae", "oe", "ue", "ss"].map((token) => queryKey(token, "de"))).toEqual([
      "quote",
      "semicolon",
      "open_bracket",
      "hyphen",
    ]);
    expect(queryKey("ae", "us")).toBeUndefined();
  });

  it("returns undefined for words that aren't keys", () => {
    expect(queryKey("firefox", "de")).toBeUndefined();
    expect(queryKey("workspace", "de")).toBeUndefined();
    expect(queryKey("", "de")).toBeUndefined();
    expect(queryKey("ä", "us")).toBeUndefined();
  });
});

describe("queryModifier", () => {
  it("reads modifier words and glyphs", () => {
    for (const token of ["cmd", "command", "⌘", "Cmd"]) expect(queryModifier(token)).toEqual({ kind: "command" });
    for (const token of ["opt", "option", "alt", "⌥"]) expect(queryModifier(token)).toEqual({ kind: "option" });
    for (const token of ["ctrl", "control", "ctl", "⌃"]) expect(queryModifier(token)).toEqual({ kind: "control" });
    for (const token of ["shift", "⇧"]) expect(queryModifier(token)).toEqual({ kind: "shift" });
    expect(queryModifier("fn")).toEqual({ kind: "fn" });
  });

  it("reads a glued side", () => {
    expect(queryModifier("rcmd")).toEqual({ kind: "command", side: "right" });
    expect(queryModifier("r⌘")).toEqual({ kind: "command", side: "right" });
    expect(queryModifier("R⌘")).toEqual({ kind: "command", side: "right" });
    expect(queryModifier("lalt")).toEqual({ kind: "option", side: "left" });
    expect(queryModifier("leftshift")).toEqual({ kind: "shift", side: "left" });
    expect(queryModifier("right_command")).toEqual({ kind: "command", side: "right" });
    expect(queryModifier("left-ctrl")).toEqual({ kind: "control", side: "left" });
  });

  it("doesn't read ^, sides alone, fn with a side or other words", () => {
    expect(queryModifier("^")).toBeUndefined();
    expect(queryModifier("left")).toBeUndefined();
    expect(queryModifier("r")).toBeUndefined();
    expect(queryModifier("rfn")).toBeUndefined();
    expect(queryModifier("hyper")).toBeUndefined();
    expect(queryModifier("caps")).toBeUndefined();
    expect(queryModifier("lock")).toBeUndefined();
  });
});

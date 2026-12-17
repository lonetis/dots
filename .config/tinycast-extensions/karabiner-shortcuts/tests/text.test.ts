import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  capitalize,
  clauses,
  compressValues,
  findQualifiers,
  glyphNames,
  graphemes,
  makeCaser,
  memberNote,
  pluralize,
  shortTitle,
  singularize,
  splitEmojiLabel,
} from "../src/lib/text";
import type { KarabinerConfig, Manipulator } from "../src/lib/types";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;
const rules = fixture.profiles?.[0].complex_modifications?.rules ?? [];

/** Every description of the fixture once, without the simlayer twins that copy them. */
const descriptions = [
  ...new Set(
    rules.flatMap((rule) =>
      (rule.manipulators ?? [])
        .filter((manipulator) => !manipulator.from?.simultaneous)
        .map((manipulator) => manipulator.description ?? ""),
    ),
  ),
];

function manipulator(ruleName: string, key: string, mandatory: string[]): Manipulator {
  const rule = rules.find((candidate) => candidate.description === ruleName);
  const found = rule?.manipulators?.find(
    (candidate) =>
      candidate.from?.key_code === key &&
      JSON.stringify(candidate.from.modifiers?.mandatory ?? []) === JSON.stringify(mandatory),
  );
  if (!found) throw new Error(`no ${key} in ${ruleName}`);
  return found;
}

function described(start: string): string {
  const found = descriptions.find((description) => description.startsWith(start));
  if (!found) throw new Error(`no description starts with ${start}`);
  return found;
}

const hyper = ["right_command", "right_option", "right_control", "right_shift"];
const qualifiers = findQualifiers(descriptions);

describe("findQualifiers", () => {
  it("finds exactly the prefixes the fixture shares", () => {
    expect(qualifiers).toEqual(new Set(["niri only", "niri"]));
  });

  it("ignores a prefix only one description has, and counts a repeated description once", () => {
    expect(findQualifiers(["open Safari: a", "open Mail: b", "open Mail: b", "niri: c", "niri: d"])).toEqual(
      new Set(["niri"]),
    );
  });

  it("allows at most three words before the colon", () => {
    expect(findQualifiers(["one two three four: a", "one two three four: b"])).toEqual(new Set());
    expect(findQualifiers(["one two three: a", "one two three: b"])).toEqual(new Set(["one two three"]));
  });
});

describe("shortTitle", () => {
  const cases: [string, string, string, string?][] = [
    // [description start, title, rest, qualifier]
    ["caps lock becomes hyper", "Caps lock becomes hyper, right ⌘⌥⌃⇧", "left modifiers held with it add to it"],
    ["tap for ⇥", "Tap for ⇥, typed when the key comes up", "hold it for half a second for mission control instead"],
    ["open the Screenshot app", "Open the Screenshot app", "the ⌘⇧5 toolbar, instead of the area capture"],
    [
      "search all windows",
      "Search all windows in OmniWM's command palette",
      "or close the palette when it already shows that search",
    ],
    ["show or hide OmniWM's overview", "Show or hide OmniWM's overview of all workspaces", ""],
    [
      "bring the 1Password window",
      "Bring the 1Password window focused last to the current workspace and focus it",
      "close it when it has focus there, or open 1Password when it has no window; skips hidden scratchpad windows",
    ],
    ["switch the focused display back", "Switch the focused display back to the workspace it showed before", ""],
    [
      "send the focused window to its app's workspace",
      "Send the focused window to its app's workspace from apps.json without following it",
      "or to Q when the app isn't listed or the window is there already; pressing again within 0.5 s follows the window",
    ],
    [
      "move every window except",
      "Move every window except scratchpad windows",
      "on every workspace and display, to its app's workspace from apps.json (Q for unlisted apps); focus stays on this workspace",
    ],
    [
      "move the focused window up",
      "Move the focused window up",
      "niri reorders it in its column, dwindle joins or extracts it",
    ],
    [
      "niri only: pull the top window",
      "Pull the top window of the next column into the focused column",
      "or swap the two columns when minimum window sizes leave too little room for it there",
      "niri only",
    ],
    [
      "niri only: when the focused window is alone in its column, move it into the column on the left",
      "When the focused window is alone in its column, move it into the column on the left",
      "or swap the two columns when minimum window sizes leave too little room for it there; otherwise move it out of its column to the left",
      "niri only",
    ],
    ["niri: widen", "Widen the focused column by 10 %", "dwindle, where that fails: grow the focused window", "niri"],
    ["cycle the focused window", "Cycle the focused window through the layout's size presets", ""],
    [
      "toggle OmniWM's own fullscreen",
      "Toggle OmniWM's own fullscreen for the focused window",
      "which fills the display without a macOS fullscreen space",
    ],
    ["minimize the focused window", "Minimize the focused window (sends ⌘m)", ""],
    [
      "close every other window",
      "Close every other window on the focused window's workspace",
      "minimized ones and those of hidden apps included; hidden scratchpad windows stay",
    ],
    ["switch the current workspace", "Switch the current workspace between the niri layout and dwindle", ""],
    [
      "send the focused window to the workspace shown on the previous display",
      "Send the focused window to the workspace shown on the previous display without following it",
      "pressing again within 0.5 s follows the window",
    ],
    ["type < in the guest", "Type < in the guest, > with ⇧", ""],
    ["type ⏎", "Type ⏎", "the space held for the layer types nothing"],
    [
      "update the Karabiner config's npm packages",
      "Update the Karabiner config's npm packages within their version ranges",
      "rebuild karabiner.json, OmniWM's settings.luau and the OmniWM helper, and notify whether it worked",
    ],
    ["open ~ in Visual Studio Code", "Open ~ in Visual Studio Code with git pointed at the yadm repo", ""],
    [
      "show or hide Tinycast's launcher",
      "Show or hide Tinycast's launcher instead of Spotlight",
      "through its Show Launcher hotkey ⌘⌥⌃⇧F19",
    ],
  ];

  it.each(cases)("cuts “%s…”", (start, title, rest, qualifier) => {
    const description = described(start);
    const parts = shortTitle(description, qualifiers);
    expect(parts.title).toBe(title);
    expect(parts.rest).toBe(rest);
    expect(parts.qualifier).toBe(qualifier);
    expect(parts.full).toBe(capitalize(description));
  });

  it("cuts rendered templates with a placeholder", () => {
    const render = (ruleName: string, key: string, mandatory: string[], value: string, name: string) =>
      shortTitle(manipulator(ruleName, key, mandatory).description!.replaceAll(value, name), qualifiers).title;
    expect(render("omniwm: app management", "f", hyper, "Firefox", "‹app›")).toBe(
      "Focus the ‹app› window focused last",
    );
    expect(render("omniwm: app management", "f", ["left_command", ...hyper], "Firefox", "‹app›")).toBe(
      "Pull a window of ‹app› to the workspace on the display under the pointer and focus it",
    );
    expect(render("omniwm: app management", "3", hyper, "3", "‹workspace›")).toBe(
      "Switch to workspace ‹workspace› where it is, and focus it",
    );
    expect(
      render("omniwm: workspace management", "3", ["left_command", "left_option", ...hyper], "3", "‹workspace›"),
    ).toBe("Send the focused window to workspace ‹workspace› without following it");
    expect(render("omniwm: workspace management", "3", ["left_option", ...hyper], "3", "‹workspace›")).toBe(
      "Show workspace ‹workspace› on the display under the pointer and focus it",
    );
  });

  it("keeps a one-off prefix in the title", () => {
    const parts = shortTitle("open Safari: the browser", qualifiers);
    expect(parts).toEqual({ title: "Open Safari: the browser", rest: "", full: "Open Safari: the browser" });
  });

  it("doesn't cut inside parentheses or quotes", () => {
    expect(shortTitle('paste "a; b" (c; d) and more', new Set()).title).toBe('Paste "a; b" (c; d) and more');
    expect(shortTitle("x; y", new Set())).toEqual({ title: "X", rest: "y", full: "X; y" });
  });

  it("needs three words before a comma", () => {
    const text = "first, second third fourth fifth sixth seventh eighth ninth, tenth eleventh twelfth thirteenth";
    expect(shortTitle(text, new Set()).title).toBe("First, second third fourth fifth sixth seventh eighth ninth");
  });

  it("honors a custom maximum length", () => {
    expect(shortTitle("show or hide OmniWM's overview of all workspaces, quickly", new Set(), 20).title).toBe(
      "Show or hide OmniWM's overview of all workspaces",
    );
  });
});

describe("clauses", () => {
  it("splits top-level clauses only", () => {
    expect(clauses("a; b (c; d); “e; f”; g")).toEqual(["a", "b (c; d)", "“e; f”", "g"]);
    expect(clauses("one clause")).toEqual(["one clause"]);
  });
});

describe("makeCaser", () => {
  const caser = makeCaser(descriptions, ["OmniWM", "UTM", "Tinycast", "Visual Studio Code", "Safari"]);

  it("takes the installed app's spelling", () => {
    expect(caser("omniwm")).toBe("OmniWM");
    expect(caser("utm")).toBe("UTM");
    expect(caser("tinycast")).toBe("Tinycast");
    expect(caser("visual studio code")).toBe("Visual Studio Code");
  });

  it("takes the descriptions' spelling without the apps", () => {
    const fromText = makeCaser(descriptions, []);
    expect(fromText("omniwm")).toBe("OmniWM");
    expect(fromText("utm")).toBe("UTM");
    expect(fromText("macos")).toBe("macOS");
  });

  it("falls back to a small table, then to the first letter", () => {
    const bare = makeCaser([], []);
    expect(bare("macos")).toBe("macOS");
    expect(bare("github")).toBe("GitHub");
    expect(bare("qemu keyboard fix")).toBe("Qemu keyboard fix");
    expect(bare("hyper key")).toBe("Hyper key");
  });

  it("ignores capitals at the start of a sentence", () => {
    expect(makeCaser(["Window stuff. Window again", "move the window"], [])("general window")).toBe("General window");
  });
});

describe("capitalize", () => {
  it("upper-cases the first letter only", () => {
    expect(capitalize("caps lock becomes hyper")).toBe("Caps lock becomes hyper");
    expect(capitalize("iOS apps")).toBe("iOS apps");
    expect(capitalize("‹app› window")).toBe("‹app› window");
    expect(capitalize("")).toBe("");
  });
});

describe("pluralize and singularize", () => {
  it("pluralizes nouns for counts", () => {
    expect(pluralize("app", 25)).toBe("apps");
    expect(pluralize("app", 1)).toBe("app");
    expect(pluralize("workspace", 39)).toBe("workspaces");
    expect(pluralize("settings", 5)).toBe("settings");
    expect(pluralize("emoji", 34)).toBe("emojis");
    expect(pluralize("category", 2)).toBe("categories");
    expect(pluralize("key", 2)).toBe("keys");
    expect(pluralize("box", 2)).toBe("boxes");
    expect(pluralize("value", 0)).toBe("values");
  });

  it("singularizes topics", () => {
    expect(singularize("symbols")).toBe("symbol");
    expect(singularize("emoji")).toBe("emoji");
    expect(singularize("emojis")).toBe("emoji");
    expect(singularize("categories")).toBe("category");
    expect(singularize("settings")).toBe("setting");
    expect(singularize("boxes")).toBe("box");
    expect(singularize("status")).toBe("status");
  });
});

describe("compressValues", () => {
  it("writes runs of three or more as ranges", () => {
    const workspaces = [..."1234567890", ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "Ä", "Ö", "Ü"];
    expect(compressValues(workspaces)).toBe("1–9, 0, A–Z, Ä, Ö, Ü");
    expect(compressValues(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"])).toBe("1–10");
    expect(compressValues(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "H", "J", "Q"])).toBe("1–9, 0, H, J, Q");
  });

  it("lists runs of two and other values as they are", () => {
    expect(compressValues(["1", "2", "a", "b", "c", "D", "Firefox"])).toBe("1, 2, a–c, D, Firefox");
    expect(compressValues(["a", "B", "c"])).toBe("a, B, c");
    expect(compressValues([])).toBe("");
  });
});

describe("memberNote", () => {
  it("gives the inserted words for the switch family's pinned workspaces", () => {
    for (const [key, display] of [
      ["7", "main"],
      ["8", "secondary"],
      ["9", "tertiary"],
    ]) {
      const filled = `switch to workspace ${key} where it is, and focus it`;
      const description = manipulator("omniwm: app management", key, hyper).description!;
      expect(memberNote(filled, description)).toEqual({ kind: "inserted", text: `pinned to the ${display} display` });
    }
  });

  it("says the summon family's pinned workspaces differ", () => {
    const template = manipulator("omniwm: workspace management", "1", ["left_option", ...hyper]).description!;
    for (const key of ["7", "8", "9"]) {
      const description = manipulator("omniwm: workspace management", key, ["left_option", ...hyper]).description!;
      expect(memberNote(template.replace(/\b1\b/g, key), description)).toEqual({ kind: "differs", description });
    }
  });

  it("allows two deleted words but not three, and needs an inserted one", () => {
    expect(memberNote("a b c d", "a x c")).toEqual({ kind: "inserted", text: "x" });
    expect(memberNote("a b c d e", "a x")).toEqual({ kind: "differs", description: "a x" });
    expect(memberNote("a b c", "a b")).toEqual({ kind: "differs", description: "a b" });
  });

  it("joins inserted words from several places", () => {
    expect(memberNote("open the window", "open the big window now")).toEqual({
      kind: "inserted",
      text: "big … now",
    });
  });
});

describe("glyphNames", () => {
  it("names the symbols search should find", () => {
    expect(glyphNames("{")).toContain("left curly brace");
    expect(glyphNames("|")).toEqual(["pipe", "vertical bar"]);
    expect(glyphNames("\\")).toEqual(["backslash"]);
    expect(glyphNames("⌘")).toContain("command");
    expect(glyphNames("←")).toEqual(["left arrow"]);
    expect(glyphNames("⏎")).toEqual(["return", "enter"]);
    expect(glyphNames("⬅️")).toEqual(["left arrow"]);
    expect(glyphNames("[")[0]).toBe("left square bracket");
  });

  it("names each glyph of a short value and nothing in words", () => {
    expect(glyphNames("⇧´")).toEqual(["shift", "acute accent"]);
    expect(glyphNames("page up")).toEqual([]);
    expect(glyphNames("Firefox")).toEqual([]);
    expect(glyphNames("")).toEqual([]);
  });

  it("covers every symbol and space fn value of the fixture", () => {
    const values = descriptions
      .filter((description) => /^(paste|type) \S$/u.test(description))
      .map((description) => description.split(" ")[1]);
    expect(values.length).toBeGreaterThan(15);
    for (const value of values) expect(glyphNames(value), value).not.toEqual([]);
  });
});

describe("splitEmojiLabel", () => {
  it("splits an emoji from its label", () => {
    expect(splitEmojiLabel("❤️ (heart)")).toEqual({ glyph: "❤️", label: "heart" });
    expect(splitEmojiLabel("🤷‍♂️ (don't know)")).toEqual({ glyph: "🤷‍♂️", label: "don't know" });
  });

  it("keeps other values whole", () => {
    expect(splitEmojiLabel("0️⃣")).toEqual({ glyph: "0️⃣" });
    expect(splitEmojiLabel("Firefox (beta)")).toEqual({ glyph: "Firefox (beta)" });
    expect(splitEmojiLabel("Privacy & Security")).toEqual({ glyph: "Privacy & Security" });
  });
});

describe("graphemes", () => {
  const samples: [string, number][] = [
    ["🤷‍♂️", 1],
    ["0️⃣", 1],
    ["🇩🇪", 1],
    ["👍🏽", 1],
    ["abc", 3],
    ["Ä", 1],
    ["a\u{308}", 1],
  ];

  it("counts what a reader sees as characters", () => {
    for (const [text, count] of samples) expect(graphemes(text), text).toHaveLength(count);
  });
});

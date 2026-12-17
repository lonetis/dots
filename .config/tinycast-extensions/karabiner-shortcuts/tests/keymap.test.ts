import { describe, expect, it } from "vitest";
import {
  keyboardRank,
  keymapBody,
  keymapMarkdown,
  keyRank,
  renderMap,
  setTitle,
  setUsage,
  triggerCodes,
  usageBySet,
  usageCounts,
} from "../src/lib/keymap";
import type { Binding, Model, SetUsage } from "../src/lib/types";
import {
  config,
  fixtureText,
  frontmostApp,
  hyperRule,
  layerRule,
  profile,
  rule,
  simlayerRule,
  modelOf,
} from "./fixtures/synthetic";

const de = modelOf(fixtureText(), { layout: "de" });
const us = modelOf(fixtureText(), { layout: "us" });

function usageOf(model: Model, setId: string): SetUsage {
  const set = model.sets.find((candidate) => candidate.id === setId);
  if (!set) throw new Error(`no set ${setId}`);
  return setUsage(model, set);
}

const lengths = (map: string) => map.split("\n").map((line) => [...line].length);

/** The map's lines with a bar at the end, so trailing spaces show in the expected values. */
const marked = (map: string) => map.split("\n").map((line) => `${line}|`);

describe("usageBySet on the fixture", () => {
  const usages = usageBySet(de);

  it("has one usage per set, in the order of the sets", () => {
    expect(usages.map((usage) => usage.set.id)).toEqual(de.sets.map((set) => set.id));
  });

  it("counts the free keys of the main block per set", () => {
    expect(Object.fromEntries(usages.map((usage) => [usage.set.label, usage.free.length]))).toEqual({
      Hyper: 8,
      "Hyper ⌃": 40,
      "Hyper ⌥": 7,
      "Hyper ⌘": 18,
      "Hyper ⌥⌘": 9,
      "Hyper ⇧⌘": 48,
      "⌃⌥": 37,
      "right ⌘": 38,
      "right ⌥⌘": 38,
      "⇧": 45,
      "⌘": 48,
      "⌥⌘": 48,
      "⇧⌘": 47,
      "hold D": 45,
      "hold S": 42,
      "hold ␣": 31,
      "hold ,": 42,
      "hold .": 17,
      "No modifier": 45,
    });
  });

  it("lists Hyper ⌘'s free keys in keyboard order and its used keys outside the block", () => {
    const usage = usageOf(de, "mods:left_command+hyper");
    expect(usage.free.join(" ")).toBe("^ 1 2 3 4 5 6 7 8 9 0 ß ´ Q P H J <");
    expect(usage.outsideBlock.join(" ")).toBe("⏎ ␣ ← → ↑ ↓ F6");
    expect(usageCounts(usage, "de")).toEqual({ used: 30, free: 18, total: 48 });
  });

  it("gives Hyper alone eight free keys", () => {
    expect(usageOf(de, "mods:hyper").free.join(" ")).toBe("ß ´ + # < , . -");
  });

  it("never calls a layer's hold key free", () => {
    for (const usage of usages.filter((candidate) => candidate.set.layer)) {
      const layer = usage.set.layer!;
      expect(usage.holdKey).toBe(layer.keys[0]);
      expect(usage.used.has(layer.keys[0])).toBe(false);
      const counts = usageCounts(usage, "de");
      expect(counts.used + counts.free).toBe(counts.total);
    }
    const symbols = usageOf(de, "layer:symbols");
    expect(symbols.free).not.toContain("S");
    expect(usageCounts(symbols, "de")).toEqual({ used: 5, free: 42, total: 47 });
    // The space bar is outside the block: the block keeps all 48 keys, and ␣ isn't listed as used.
    const spaceFn = usageOf(de, "layer:space fn");
    expect(usageCounts(spaceFn, "de").total).toBe(48);
    expect(spaceFn.outsideBlock).not.toContain("␣");
  });

  it("marks keys that are only bound under an app condition", () => {
    const shift = usageOf(de, "mods:left_shift");
    expect([...shift.conditionalOnly].sort()).toEqual(["equal_sign", "grave_accent_and_tilde", "non_us_backslash"]);
    // ⇧ < reaches the bare < binding, whose optional ⇧ lets it through.
    expect(shift.used.get("grave_accent_and_tilde")?.map((binding) => binding.id)).toEqual(["r11.m2"]);
    expect(usageOf(de, "mods:hyper").conditionalOnly.size).toBe(0);
  });

  it("counts a key another binding catches through `any` as used", () => {
    // F6 sleeps the Mac with any modifiers held, so it is used in every modifier set.
    for (const usage of usages.filter((candidate) => !candidate.set.layer)) {
      expect(usage.outsideBlock).toContain("F6");
    }
  });
});

describe("usage on synthetic configs", () => {
  const model = modelOf(
    config(
      profile([
        hyperRule(),
        rule("test: keys", [
          { key: "w", mods: ["hyper", "left_command"], shell: "echo w", description: "do w" },
          { key: "w", mods: ["hyper", "left_command"], shell: "echo w again", description: "do w again" },
          { key: "q", mods: ["left_command"], optional: ["any"], shell: "echo q", description: "do q" },
          { key: "e", mods: ["left_command"], optional: ["left_shift"], shell: "echo e", description: "do e" },
          { key: "j+k", shell: "echo jk", description: "press j and k together" },
        ]),
        simlayerRule("nav", "d", [{ key: "h", shell: "echo h", description: "go left" }]),
      ]),
    ),
  );
  const hyperCommand = usageOf(model, "mods:left_command+hyper");

  it("counts a key caught through optional `any` as used, but not one whose optional modifiers don't fit", () => {
    expect(hyperCommand.used.has("q")).toBe(true);
    expect(hyperCommand.used.has("e")).toBe(false);
    expect(hyperCommand.free).not.toContain("Q");
    expect(hyperCommand.free).toContain("E");
  });

  it("leaves shadowed bindings out", () => {
    const shadowed = model.bindings.filter((binding) => binding.shadowedBy).map((binding) => binding.id);
    expect(shadowed).toHaveLength(1);
    expect(hyperCommand.used.get("w")?.map((binding) => binding.id)).not.toContain(shadowed[0]);
  });

  it("puts a chord's keys under each key of its own set, without catching single presses elsewhere", () => {
    const none = usageOf(model, "none");
    expect(none.used.has("j") && none.used.has("k")).toBe(true);
    expect(hyperCommand.used.has("j")).toBe(false);
  });

  it("marks the hold key of a layer that binds nothing on it", () => {
    const nav = usageOf(model, "layer:nav");
    expect(nav.holdKey).toBe("d");
    expect(nav.free).not.toContain("D");
    expect(renderMap(nav, "us")).toContain("{D}");
  });
});

describe("usage by Karabiner's rules", () => {
  it("counts a side-less Hyper binding as used under Hyper and the other ⌘, which it also catches", () => {
    // karabiner.ts's Hyper is caps lock as left ⌘ with ⌃⌥⇧, and its bindings name the kinds without sides.
    const model = modelOf(
      config(
        profile([
          hyperRule("caps_lock", ["left_command", "left_control", "left_option", "left_shift"]),
          rule("apps", [
            { key: "f", mods: ["command", "control", "option", "shift"], shell: "echo f", description: "open Firefox" },
            {
              key: "m",
              mods: ["left_command", "left_control", "left_option", "left_shift", "right_command"],
              shell: "echo m",
              description: "open Mail",
            },
          ]),
        ]),
      ),
    );
    const mail = model.bindings.find((binding) => binding.description === "open Mail")!;
    const usage = usageOf(model, mail.setId);
    expect(usage.used.has("f")).toBe(true);
    expect(usage.free).not.toContain("F");
    expect(usage.free).not.toContain("M");
  });

  it("counts a layer trigger's press as used, though it is no binding", () => {
    // karabiner.ts hyperLayer("o"): Hyper O turns the layer on.
    const open = layerRule("open-app", "o", [
      { key: "f", mods: ["any"], shell: "echo f", description: "open Firefox" },
    ]);
    open.manipulators![0].from = { key_code: "o", modifiers: { mandatory: ["command", "option", "control", "shift"] } };
    const model = modelOf(
      config(
        profile([
          hyperRule(),
          open,
          rule("hyper", [{ key: "1", mods: ["hyper"], shell: "echo 1", description: "open Notes" }]),
          layerRule("nav", "q", [{ key: "h", send: ["left_arrow"], description: "go left" }]),
        ]),
      ),
    );
    const hyper = usageOf(model, model.bindings.find((binding) => binding.description === "open Notes")!.setId);
    expect(hyper.used.get("o")).toEqual([]);
    expect(hyper.free).not.toContain("O");
    expect(hyper.conditionalOnly.has("o")).toBe(false);
    // A plain layer() trigger takes its key with no modifier held.
    const none = usageOf(model, "none");
    expect(none.free).not.toContain("Q");
    expect(none.free).toContain("O");
  });

  it("counts the press of a trigger that works only in an app as used only under a condition", () => {
    // karabiner.ts layer("q", "nav").condition(ifApp("Safari")) copies the app condition onto the trigger.
    const nav = layerRule("nav", "q", [{ key: "h", send: ["left_arrow"], description: "go left" }]);
    nav.manipulators![0].conditions!.push(frontmostApp("com.apple.Safari"));
    const plain = rule("plain", [{ key: "w", shell: "echo w", description: "w" }]);
    const none = usageOf(modelOf(config(profile([nav, plain]))), "none");
    expect(none.used.get("q")).toEqual([]);
    expect(none.conditionalOnly.has("q")).toBe(true);
    expect(usageOf(modelOf(config(profile([layerRule("nav", "q", []), plain]))), "none").conditionalOnly.has("q")).toBe(
      false,
    );
  });

  it("counts a trigger's key as used with the modifiers it takes optionally", () => {
    // layerRule's trigger takes any modifiers, as a hand-written one with optional any does.
    const model = modelOf(
      config(
        profile([
          layerRule("nav", "q", [{ key: "h", send: ["left_arrow"], description: "go left" }]),
          rule("cmd", [{ key: "w", mods: ["left_command"], shell: "echo w", description: "close" }]),
        ]),
      ),
    );
    const command = usageOf(model, "mods:left_command");
    expect(command.free).not.toContain("Q");
    expect(command.used.get("q")).toEqual([]);
  });

  it("counts a key a binding outside layers takes while a held layer is on, but not in a simlayer", () => {
    const plain = rule("plain", [{ key: "k", optional: ["any"], shell: "echo k", description: "k anywhere" }]);
    const held = modelOf(
      config(profile([plain, layerRule("nav", "tab", [{ key: "j", shell: "echo j", description: "nav j" }])])),
    );
    const nav = usageOf(held, "layer:nav");
    expect(nav.free).not.toContain("K");
    expect(nav.used.get("k")?.map((binding) => binding.description)).toEqual(["k anywhere"]);

    const simlayer = modelOf(
      config(profile([plain, simlayerRule("symbols", "s", [{ key: "j", shell: "echo j", description: "s j" }])])),
    );
    expect(usageOf(simlayer, "layer:symbols").free).toContain("K");
  });
});

describe("triggerCodes and keyRank", () => {
  const binding = (key: Binding["combo"]["key"]): Binding => ({
    ...de.bindings[0],
    combo: { key, mandatory: [], optional: [] },
  });

  it("finds a binding under its key, each key of a chord once, and an any-key binding under key_code", () => {
    expect(triggerCodes(binding({ type: "key_code", code: "f" }))).toEqual(["f"]);
    expect(triggerCodes(binding({ type: "simultaneous", codes: ["j", "k", "j"] }))).toEqual(["j", "k"]);
    expect(triggerCodes(binding({ type: "any", code: "key_code" }))).toEqual(["key_code"]);
    expect(triggerCodes(binding({ type: "none", reason: "" }))).toEqual([]);
  });

  it("ranks a chord by its first key on the keyboard and a key-less binding last", () => {
    expect(keyRank(binding({ type: "simultaneous", codes: ["k", "q"] }), "de")).toBe(keyboardRank("q", "de"));
    expect(keyRank(binding({ type: "none", reason: "" }), "de")).toBe(Infinity);
  });
});

describe("renderMap", () => {
  it("draws the ISO block for German with staggered rows of equal length", () => {
    const map = renderMap(usageOf(de, "mods:left_command+hyper"), "de");
    expect(marked(map)).toEqual([
      " ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  · |",
      "   · [W][E][R][T][Z][U][I][O] · [Ü][+] |",
      "   [A][S][D][F][G] ·  · [K][L][Ö][Ä][#]|",
      "  · [Y][X][C][V][B][N][M][,][.][-]     |",
    ]);
    expect(lengths(map)).toEqual([39, 39, 39, 39]);
  });

  it("draws the ANSI block for US", () => {
    const map = renderMap(usageOf(us, "mods:left_command+hyper"), "us");
    expect(marked(map)).toEqual([
      " ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·  ·   |",
      "   · [W][E][R][T][Y][U][I][O] · [[][]][\\]|",
      "   [A][S][D][F][G] ·  · [K][L][;][']     |",
      "    [Z][X][C][V][B][N][M][,][.][/]       |",
    ]);
    expect(lengths(map)).toEqual([41, 41, 41, 41]);
  });

  it("keeps every line the same length and only ASCII or Latin-1 inside, for every set", () => {
    for (const [model, layout] of [
      [de, "de"],
      [us, "us"],
    ] as const) {
      for (const usage of usageBySet(model)) {
        const map = renderMap(usage, layout);
        expect(new Set(lengths(map)).size).toBe(1);
        expect(map.split("\n")).toHaveLength(4);
        expect(map).toMatch(/^[\x20-\xff\n]*$/);
      }
    }
  });

  it("draws conditional cells in parentheses and the hold key in braces", () => {
    const shift = renderMap(usageOf(de, "mods:left_shift"), "de").split("\n");
    expect(shift[0].startsWith("(^)")).toBe(true);
    expect(shift[0].trimEnd().endsWith("(´)")).toBe(true);
    expect(shift[3]).toContain("(<)");
    const symbols = renderMap(usageOf(de, "layer:symbols"), "de").split("\n");
    expect(symbols[0]).toBe(" · [1][2][3][4][5] ·  ·  ·  ·  ·  ·  · ");
    expect(symbols[2]).toContain(" · {S} · ");
  });

  it("highlights keys without changing the widths", () => {
    const usage = usageOf(de, "mods:left_command+hyper");
    const map = renderMap(usage, "de", new Set(["1", "w"]));
    expect(map.split("\n")[0]).toContain(" · «1» · ");
    expect(map.split("\n")[1]).toContain("«W»");
    expect(lengths(map)).toEqual(lengths(renderMap(usage, "de")));
  });
});

describe("keymapMarkdown", () => {
  it("gives the heading, the map, the free keys and the keys used outside the block", () => {
    const markdown = keymapMarkdown(usageOf(de, "mods:left_command+hyper"), de);
    expect(markdown.split("\n\n")[0]).toBe("## Hyper ⌘ · 30 of 48 keys used");
    expect(markdown).toContain("\n```\n · ");
    expect(markdown).toContain("**Free:** ^ 1 2 3 4 5 6 7 8 9 0 ß ´ Q P H J \\<");
    expect(markdown).toContain("**Also used:** ⏎ ␣ ← → ↑ ↓ F6");
    expect(markdown).not.toContain("_`(X)`");
  });

  it("names a layer after its section and explains the cells it uses", () => {
    const markdown = keymapMarkdown(usageOf(de, "layer:symbols"), de);
    expect(markdown.split("\n\n")[0]).toBe("## hold S · Symbols layer · 5 of 47 keys used");
    expect(markdown).toContain("_`{X}` the layer's hold key_");
    expect(keymapBody(usageOf(de, "mods:left_shift"), "de")).toContain("_`(X)` only under a condition_");
  });

  it("escapes key labels that mean something in markdown", () => {
    expect(keymapBody(usageOf(us, "mods:left_shift"), "us")).toContain("\\[ \\] \\\\ A");
  });

  it("says when no key is free", () => {
    const full = modelOf(
      config(
        profile([
          rule(
            "test: everything",
            [..."qwertyuiop"].map((key) => ({ key, mods: ["left_control"], shell: `echo ${key}`, description: key })),
          ),
          rule("test: any", [
            {
              key: "a",
              description: "catch every key",
              shell: "echo any",
              extra: { from: { any: "key_code", modifiers: { mandatory: ["left_control"] } } },
            },
          ]),
        ]),
      ),
    );
    const usage = usageOf(full, "mods:left_control");
    expect(usage.free).toEqual([]);
    expect(keymapBody(usage, "de")).toContain("**Free:** none");
  });
});

describe("setTitle and keyboardRank", () => {
  it("titles a layer with its section's name", () => {
    expect(
      setTitle(
        de.sets.find((set) => set.id === "layer:space fn")!,
        de,
      ),
    ).toBe("hold ␣ · Space fn layer");
    expect(setTitle(de.sets[0], de)).toBe("Hyper");
  });

  it("orders keys row by row, then the keys outside the block, then the rest", () => {
    const codes = ["keypad_1", "f1", "left_arrow", "spacebar", "return_or_enter", "z", "a", "q", "1"];
    const sorted = [...codes].sort((a, b) => keyboardRank(a, "de") - keyboardRank(b, "de"));
    expect(sorted).toEqual(["1", "q", "a", "z", "return_or_enter", "spacebar", "left_arrow", "f1", "keypad_1"]);
  });
});

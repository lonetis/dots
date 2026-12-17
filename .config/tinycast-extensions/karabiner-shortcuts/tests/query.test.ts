import { describe, expect, it } from "vitest";
import { comboParts } from "../src/lib/format";
import { matchCombo } from "../src/lib/press";
import { normalize, parseQuery, queryCombo, type QueryContext } from "../src/lib/query";
import type { Model, Modifier } from "../src/lib/types";
import {
  config,
  fixtureText,
  hyperModifiers,
  hyperRule,
  loadFixture,
  mehConfig,
  modelOf,
  profile,
  rule,
  withoutHyper,
} from "./fixtures/synthetic";

function contextOf(model: Model, overrides: Partial<QueryContext> = {}): QueryContext {
  return { layout: model.layout, hyper: model.hyper, layers: model.layers, hasChords: model.hasChords, ...overrides };
}

const fixture = modelOf(fixtureText());
const ctx = contextOf(fixture);
const parse = (raw: string, context = ctx) => parseQuery(raw, context);
/** The parsed query with its terms folded, as text search compares them. */
const folded = (raw: string) => {
  const q = parse(raw);
  return { ...q, terms: q.terms.map((term) => term.folded), textTerms: q.textTerms.map((term) => term.folded) };
};
const sided = (kind: Modifier["kind"], side: Modifier["side"] = "any"): Modifier => ({ kind, side });

describe("normalize", () => {
  it("folds case and accents, and drops emoji variation selectors and keycaps", () => {
    expect(normalize("Ärger Öl Über")).toBe("arger ol uber");
    expect(normalize("❤️ (heart)")).toBe("❤ (heart)");
    expect(normalize("0️⃣")).toBe("0");
  });

  it("keeps spacing accents, which are keys on German keyboards", () => {
    expect(normalize("´")).toBe("´");
    expect(normalize("type ´ in the guest")).toBe("type ´ in the guest");
  });
});

describe("parseQuery: combos", () => {
  it("reads hyper f", () => {
    const q = parse("hyper f");
    expect(q.kind).toBe("combo");
    expect(q.combo).toMatchObject({ hyper: true, modifiers: [], key: "f", canonical: "Hyper F" });
  });

  it("splits glued glyphs: ⌃⌥k", () => {
    const q = parse("⌃⌥k");
    expect(q.kind).toBe("combo");
    expect(q.combo).toMatchObject({ modifiers: [sided("control"), sided("option")], key: "k", canonical: "⌃⌥ K" });
  });

  it("reads modifier words: ctrl alt k", () => {
    expect(parse("ctrl alt k").combo).toMatchObject({ key: "k", canonical: "⌃⌥ K" });
  });

  it("puts a side-less ⌘ beside Hyper on the left: cmd hyper 1", () => {
    const q = parse("cmd hyper 1");
    expect(q.kind).toBe("combo");
    expect(q.combo).toMatchObject({ hyper: true, modifiers: [sided("command")], key: "1", canonical: "Hyper ⌘ 1" });
  });

  it("splits on + and on - after a modifier word: cmd+shift+4", () => {
    expect(parse("cmd+shift+4").combo).toMatchObject({ key: "4", canonical: "⇧⌘ 4" });
    expect(parse("cmd-shift-4").combo).toMatchObject({ key: "4", canonical: "⇧⌘ 4" });
    expect(parse("⇧⌘4").combo).toMatchObject({ key: "4", canonical: "⇧⌘ 4" });
  });

  it("reads a glued or spelled-out side: r⌘1, right cmd 1, rcmd", () => {
    for (const raw of ["r⌘1", "right cmd 1", "rcmd 1"]) {
      expect(parse(raw).combo, raw).toMatchObject({ modifiers: [sided("command", "right")], canonical: "right ⌘ 1" });
    }
  });

  it("lets a side cover a glued run, as comboParts writes it: right ⌥⌘ 0, ⌥R⌘ 0", () => {
    expect(parse("right ⌥⌘ 0").combo?.canonical).toBe("right ⌥⌘ 0");
    expect(parse("⌥R⌘ 0").combo).toMatchObject({
      modifiers: [sided("option"), sided("command", "right")],
      canonical: "⌥R⌘ 0",
    });
  });

  it("reads punctuation keys: hyper +, hyper ^, hyper -", () => {
    expect(parse("hyper +").combo).toMatchObject({ key: "close_bracket", canonical: "Hyper +" });
    expect(parse("hyper ^").combo).toMatchObject({ key: "non_us_backslash", canonical: "Hyper ^" });
    expect(parse("hyper -").combo).toMatchObject({ key: "slash", canonical: "Hyper -" });
  });

  it("reads the German letters typed or spelled out: hyper ä, hyper ae", () => {
    expect(parse("hyper ä").combo).toMatchObject({ key: "quote", canonical: "Hyper Ä" });
    expect(parse("hyper ae").combo).toMatchObject({ key: "quote", canonical: "Hyper Ä" });
  });

  it("reads the Hyper key's name as Hyper before another token: caps f", () => {
    const q = parse("caps f");
    expect(q.kind).toBe("combo");
    expect(q.combo).toMatchObject({ hyper: true, key: "f", canonical: "Hyper F" });
  });

  it("folds all four side-less modifier kinds into Hyper", () => {
    expect(parse("⌃⌥⇧⌘ f").combo).toMatchObject({ hyper: true, modifiers: [], canonical: "Hyper F" });
  });

  it("round-trips copied text: Hyper ⌘ F", () => {
    const q = parse("Hyper ⌘ F");
    expect(q.kind).toBe("combo");
    expect(q.combo?.canonical).toBe("Hyper ⌘ F");
    expect(matchCombo(q.combo!, fixture).map((binding) => binding.id)).toEqual(["r5.m44"]);
  });

  it("round-trips the shortcut text of every binding, all of which are on a single key", () => {
    const format = { layout: fixture.layout, hyper: fixture.hyper };
    let checked = 0;
    for (const binding of fixture.bindings) {
      if (binding.combo.key.type !== "key_code") continue;
      const text = comboParts(binding.combo, format).text;
      const q = parse(text);
      expect(q.combo?.canonical, text).toBe(text);
      expect(["combo", "key", "layer"], text).toContain(q.kind);
      if (q.kind !== "key") expect(matchCombo(q.combo!, fixture), text).toContain(binding);
      checked++;
    }
    expect(checked).toBe(fixture.bindings.length);
  });
});

describe("parseQuery: modifiers, keys and layers", () => {
  it("reads modifiers alone: hyper ctrl, rcmd", () => {
    expect(parse("hyper ctrl")).toMatchObject({ kind: "mods", combo: { hyper: true, canonical: "Hyper ⌃" } });
    expect(parse("rcmd")).toMatchObject({ kind: "mods", combo: { canonical: "right ⌘" } });
  });

  it("reads single keys: caps, left, f6, f, ä, space, ⇪", () => {
    expect(parse("caps")).toMatchObject({ kind: "key", combo: { key: "caps_lock", canonical: "⇪" } });
    expect(parse("⇪")).toMatchObject({ kind: "key", combo: { key: "caps_lock" } });
    expect(parse("left")).toMatchObject({ kind: "key", combo: { key: "left_arrow", canonical: "←" } });
    expect(parse("f6")).toMatchObject({ kind: "key", combo: { key: "f6", canonical: "F6" } });
    expect(parse("f")).toMatchObject({ kind: "key", combo: { key: "f", canonical: "F" } });
    expect(parse("ä")).toMatchObject({ kind: "key", combo: { key: "quote", canonical: "Ä" } });
    expect(parse("space")).toMatchObject({ kind: "key", combo: { key: "spacebar" } });
    expect(folded("caps lock")).toMatchObject({ kind: "key", combo: { key: "caps_lock" }, terms: ["caps", "lock"] });
  });

  it("swaps Y and Z on German and not on US", () => {
    expect(parse("z").combo?.key).toBe("y");
    const us = modelOf(fixtureText(), { layout: "us" });
    expect(parse("z", contextOf(us)).combo?.key).toBe("z");
  });

  it("reads a layer key and a key: space w, . h, s+1, hold s 1", () => {
    expect(parse("space w")).toMatchObject({
      kind: "layer",
      combo: { layerKey: "spacebar", key: "w", canonical: "hold ␣ W" },
    });
    expect(parse(". h")).toMatchObject({
      kind: "layer",
      combo: { layerKey: "period", key: "h", canonical: "hold . H" },
    });
    expect(parse("s+1")).toMatchObject({ kind: "layer", combo: { layerKey: "s", key: "1", canonical: "hold S 1" } });
    expect(parse("hold s 1")).toMatchObject({ kind: "layer", combo: { layerKey: "s", key: "1" } });
  });

  it("lists a layer with hold and its key alone: hold s", () => {
    const q = parse("hold s");
    expect(q).toMatchObject({ kind: "layer", combo: { layerKey: "s", canonical: "hold S" } });
    expect(q.combo?.key).toBeUndefined();
  });

  it("never reads a modifier word as the key of a layer press: space fn is text", () => {
    expect(parse("space fn")).toMatchObject({ kind: "text" });
    expect(parse("space fn").combo).toBeUndefined();
    expect(parse("space home")).toMatchObject({ kind: "layer", combo: { layerKey: "spacebar", key: "home" } });
  });

  it("reads two keys as a chord only when the config has chords: j k", () => {
    expect(parse("j k").kind).toBe("text");
    const q = parse("j k", { ...ctx, hasChords: true });
    expect(q).toMatchObject({ kind: "chord", combo: { chord: ["j", "k"], canonical: "J + K" } });
  });
});

describe("parseQuery: mixed and text", () => {
  it("reads modifiers before words as mixed: hyper ⌘ firefox", () => {
    const q = parse("hyper ⌘ firefox");
    expect(folded("hyper ⌘ firefox")).toMatchObject({
      kind: "mixed",
      combo: { hyper: true, modifiers: [sided("command")], canonical: "Hyper ⌘" },
      terms: ["hyper", "⌘", "firefox"],
      textTerms: ["firefox"],
      text: "firefox",
    });
    expect(q.textTerms[0]).toBe(q.terms[2]);
  });

  it("reads a modifier word in front of a word as mixed: command palette", () => {
    expect(folded("command palette")).toMatchObject({
      kind: "mixed",
      combo: { canonical: "⌘" },
      textTerms: ["palette"],
    });
  });

  it("reads hold, a layer key and words as mixed: hold s arrow", () => {
    expect(folded("hold s arrow")).toMatchObject({
      kind: "mixed",
      combo: { layerKey: "s", canonical: "hold S" },
      textTerms: ["arrow"],
    });
  });

  it("leaves text alone when it doesn't start with modifiers: workspace 3, mission control", () => {
    expect(folded("workspace 3")).toMatchObject({
      kind: "text",
      terms: ["workspace", "3"],
      textTerms: ["workspace", "3"],
    });
    expect(folded("mission control")).toMatchObject({ kind: "text", textTerms: ["mission", "control"] });
    expect(parse("mission control").combo).toBeUndefined();
  });

  it("keeps the unfolded form of every term", () => {
    const q = parse("Ärger ö");
    expect(q.terms).toEqual([
      { folded: "arger", raw: "ärger" },
      { folded: "o", raw: "ö" },
    ]);
  });

  it("reads a copied family shortcut's placeholder as a word: Hyper ⌥⌘ ‹workspace›", () => {
    expect(folded("Hyper ⌥⌘ ‹workspace›")).toMatchObject({
      kind: "mixed",
      combo: { canonical: "Hyper ⌥⌘" },
      textTerms: ["workspace"],
    });
  });

  it("gives an empty query for blanks and lone separators", () => {
    expect(parse("")).toMatchObject({ kind: "empty", terms: [], textTerms: [] });
    expect(parse("   ")).toMatchObject({ kind: "empty" });
  });

  it("reads a lone trailing + as the plus key and a dash after a modifier as a separator", () => {
    expect(parse("hyper++").combo).toMatchObject({ key: "close_bracket" });
    expect(parse("cmd-")).toMatchObject({ kind: "mods", combo: { canonical: "⌘" } });
    expect(parse("cmd--").combo).toMatchObject({ key: "slash", canonical: "⌘ -" });
  });
});

describe("parseQuery without the fixture's Hyper", () => {
  it("reads hyper as its four modifiers when no Hyper was detected", () => {
    const model = modelOf(withoutHyper(loadFixture()));
    const q = parse("hyper f", contextOf(model));
    expect(q.kind).toBe("combo");
    expect(q.combo).toMatchObject({ hyper: false, key: "f", canonical: "⌃⌥⇧⌘ F" });
    expect(q.combo?.modifiers).toHaveLength(4);
  });

  it("uses the detected name: meh f with a Meh key", () => {
    const model = modelOf(mehConfig());
    expect(model.hyper?.name).toBe("Meh");
    const q = parse("meh f", contextOf(model));
    expect(q.combo).toMatchObject({ hyper: true, canonical: "Meh F" });
    expect(matchCombo(q.combo!, model)).toHaveLength(1);
  });

  it("reads the name of every Hyper-like key, not only the primary one's", () => {
    const model = modelOf(
      config(
        profile([
          hyperRule(),
          hyperRule("right_option", ["left_control", "left_option", "left_shift"]),
          rule("apps", [
            { key: "f", mods: ["left_control", "left_option", "left_shift"], shell: "true", description: "meh f" },
          ]),
        ]),
      ),
    );
    expect(model.hypers.map((key) => key.name)).toEqual(["Hyper", "Meh"]);
    const q = parse("meh f", model);
    expect(q).toMatchObject({ kind: "combo", combo: { hyper: false, key: "f", canonical: "Meh F" } });
    expect(matchCombo(q.combo!, model).map((binding) => binding.description)).toEqual(["meh f"]);
    expect(parse("meh", model)).toMatchObject({ kind: "mods", combo: { canonical: "Meh" } });
    expect(parse("hyper f", model).combo).toMatchObject({ hyper: true, canonical: "Hyper F" });
  });

  it("reads a name of two words: super hyper f", () => {
    const model = modelOf(
      config(profile([hyperRule("caps_lock", [...hyperModifiers, "fn"]), rule("a", [{ key: "f", shell: "true" }])])),
    );
    expect(model.hyper?.name).toBe("Super Hyper");
    expect(parse("super hyper f", model).combo).toMatchObject({ hyper: true, key: "f", canonical: "Super Hyper F" });
  });
});

describe("queryCombo", () => {
  const comboOf = (raw: string, model = fixture) => queryCombo(parse(raw, contextOf(model)).combo!, model);

  it("gives a side-less modifier the side Hyper leaves free, as pressesFor does", () => {
    expect(comboOf("cmd hyper 1")).toEqual({
      key: { type: "key_code", code: "1" },
      mandatory: ["right_command", "right_option", "right_control", "right_shift", "left_command"],
      optional: [],
    });
  });

  it("keeps other side-less modifiers side-less, and named sides as they are", () => {
    expect(comboOf("cmd 1").mandatory).toEqual(["command"]);
    expect(comboOf("rcmd 1").mandatory).toEqual(["right_command"]);
  });

  it("holds the layer of a layer press and the keys of a chord", () => {
    const layered = comboOf("s 6");
    expect(layered.layer?.variable).toBe("symbols");
    expect(layered).toMatchObject({ key: { type: "key_code", code: "6" }, mandatory: [] });
    expect(queryCombo({ hyper: false, modifiers: [], chord: ["j", "k"] }, fixture).key).toEqual({
      type: "simultaneous",
      codes: ["j", "k"],
    });
  });

  it("has no key for a modifiers-only query", () => {
    expect(comboOf("hyper ctrl").key.type).toBe("none");
  });
});

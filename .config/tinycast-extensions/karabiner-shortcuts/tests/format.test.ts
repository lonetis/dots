import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import {
  bundleRegexApp,
  comboParts,
  conditionText,
  familyComboParts,
  foldHypers,
  formatContextOf,
  keyEventText,
  layerLabel,
  optionalText,
  setColor,
  setIdOf,
  setLabel,
  shadowedPress,
  shadowingTrigger,
  valuePreview,
} from "../src/lib/format";
import { keyLabel } from "../src/lib/keys";
import type {
  Binding,
  Combo,
  Condition,
  Family,
  FormatContext,
  Hyper,
  KarabinerConfig,
  KeyRelation,
  Layer,
  Manipulator,
  Member,
  Section,
} from "../src/lib/types";

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;
const rules = fixture.profiles?.[0].complex_modifications?.rules ?? [];

const hyperModifiers = ["right_command", "right_option", "right_control", "right_shift"];
const hyper: Hyper = { key: "caps_lock", modifiers: hyperModifiers, name: "Hyper", bindingId: "r0.m0" };
const ctx: FormatContext = { layout: "de", hyper };
const noHyper: FormatContext = { layout: "de" };

const layerKeys: Record<string, string> = {
  dotfiles: "d",
  symbols: "s",
  "space fn": "spacebar",
  settings: "comma",
  emoji: "period",
};
const layers: Layer[] = Object.entries(layerKeys).map(([variable, key], index) => ({
  variable,
  on: 1,
  kind: "simlayer",
  keys: [key],
  ruleIndex: 17 + index,
}));

function key(code: string, mandatory: string[] = [], layer?: string, optional: string[] = []): Combo {
  const combo: Combo = { key: { type: "key_code", code }, mandatory, optional };
  if (layer) combo.layer = layers.find((candidate) => candidate.variable === layer);
  return combo;
}

/** The combo of a fixture manipulator, with its simlayer as the layer. */
function comboOf(manipulator: Manipulator): Combo {
  const variable = manipulator.conditions?.find((condition) => condition.type === "variable_if")?.name;
  return key(
    manipulator.from?.key_code ?? "",
    manipulator.from?.modifiers?.mandatory ?? [],
    variable,
    manipulator.from?.modifiers?.optional ?? [],
  );
}

/** The bindings of a fixture rule without the simlayer twins, as combos with descriptions. */
function ruleCombos(ruleName: string): { combo: Combo; description: string }[] {
  const rule = rules.find((candidate) => candidate.description === ruleName);
  if (!rule) throw new Error(`no rule ${ruleName}`);
  return (rule.manipulators ?? [])
    .filter((manipulator) => !manipulator.from?.simultaneous)
    .map((manipulator) => ({ combo: comboOf(manipulator), description: manipulator.description ?? "" }));
}

function member(combo: Combo, value: string, variant = false): Member {
  return { binding: { combo } as Binding, value, variant };
}

function family(
  members: Member[],
  options: { placeholder?: string; keyRelation?: KeyRelation; table?: boolean } = {},
): Family {
  return {
    id: "f",
    sectionId: "s",
    ruleIndex: 0,
    template: { parts: ["", ""] },
    placeholder: options.placeholder ?? "value",
    plural: "values",
    keyRelation: options.keyRelation ?? "unrelated",
    table: options.table ?? false,
    members,
  };
}

/** A family from the fixture rule's bindings whose description passes `pick`; the value comes from it. */
function fixtureFamily(
  ruleName: string,
  pick: RegExp,
  options: { placeholder?: string; keyRelation?: KeyRelation; table?: boolean; variants?: RegExp } = {},
): Family {
  const members = ruleCombos(ruleName)
    .map(({ combo, description }) => {
      const match = pick.exec(description);
      const variant = options.variants?.test(description) ?? false;
      return match ? member(combo, match[1], variant) : undefined;
    })
    .filter((candidate) => candidate !== undefined);
  return family(members, options);
}

const apps = appIndex([
  { name: "UTM", path: "/Applications/UTM.app", bundleId: "com.utmapp.UTM" },
  { name: "Safari", path: "/Applications/Safari.app", bundleId: "com.apple.Safari" },
  { name: "Google Chrome", path: "/Applications/Google Chrome.app", bundleId: "com.google.Chrome" },
  { name: "Firefox", path: "/Applications/Firefox.app", bundleId: "org.mozilla.firefox" },
]);

function front(...bundleIds: string[]): Condition[] {
  return [{ type: "frontmost_application_if", bundle_identifiers: bundleIds }];
}

describe("setIdOf", () => {
  it("folds Hyper and sorts the other modifiers", () => {
    expect(setIdOf(key("f", hyperModifiers), hyper)).toBe("mods:hyper");
    expect(setIdOf(key("f", ["left_command", ...hyperModifiers]), hyper)).toBe("mods:left_command+hyper");
    expect(setIdOf(key("f", [...hyperModifiers, "left_option", "left_command"]), hyper)).toBe(
      "mods:left_command+left_option+hyper",
    );
  });

  it("keeps the modifiers without a Hyper", () => {
    expect(setIdOf(key("f", hyperModifiers))).toBe("mods:right_command+right_control+right_option+right_shift");
    expect(setIdOf(key("1", ["right_command"]), hyper)).toBe("mods:right_command");
  });

  it("names layers by their variable and bare keys none", () => {
    expect(setIdOf(key("1", [], "symbols"), hyper)).toBe("layer:symbols");
    expect(setIdOf(key("tab"), hyper)).toBe("none");
    expect(setIdOf(key("caps_lock", [], undefined, ["left_command"]), hyper)).toBe("none");
  });

  it("puts side-less names, left ones and aliases that mean the same press in one set", () => {
    expect(setIdOf(key("a", ["command"]), hyper)).toBe("mods:left_command");
    expect(setIdOf(key("a", ["left_command"]), hyper)).toBe("mods:left_command");
    expect(setIdOf(key("a", ["left_alt", "shift"]), hyper)).toBe("mods:left_option+left_shift");
    expect(setIdOf(key("a", [...hyperModifiers, "command"]), hyper)).toBe("mods:left_command+hyper");
    expect(setIdOf(key("a", [...hyperModifiers, "left_command"]), hyper)).toBe("mods:left_command+hyper");
    expect(setIdOf(key("a", ["fn", "right_command"]))).toBe("mods:fn+right_command");
  });
});

describe("Hyper folding by kind and side", () => {
  // karabiner.ts toHyper(): left_command with side-less ⌥⌃⇧, which Karabiner posts as the left keys.
  const leftHyper: Hyper = {
    key: "caps_lock",
    modifiers: ["left_command", "left_option", "left_control", "left_shift"],
    name: "Hyper",
    bindingId: "r0.m0",
  };
  const left: FormatContext = { layout: "us", hyper: leftHyper };
  const sideless = ["command", "option", "control", "shift"];

  it("folds a side-less ⌘⌥⌃⇧ binding (karabiner.ts withModifier('Hyper')) into a left-side Hyper", () => {
    expect(comboParts(key("f", sideless), left)).toMatchObject({ modifiers: "Hyper", color: "blue" });
    expect(setIdOf(key("f", sideless), leftHyper)).toBe("mods:hyper");
    expect(setIdOf(key("f", leftHyper.modifiers), leftHyper)).toBe("mods:hyper");
  });

  it("folds a side-less binding into a right-side Hyper too", () => {
    expect(comboParts(key("f", sideless), ctx)).toMatchObject({ modifiers: "Hyper", color: "blue" });
    expect(setIdOf(key("f", [...sideless, "left_command"]), hyper)).toBe("mods:left_command+hyper");
  });

  it("doesn't fold a right-side modifier into a left-side Hyper", () => {
    const names = ["left_command", "right_option", "left_control", "left_shift"];
    expect(foldHypers(names, [leftHyper])).toEqual({ folded: [], rest: names });
    expect(comboParts(key("f", names), left).modifiers).toBe("⌃R⌥⇧⌘");
  });

  it("folds several Hyper-like keys, the largest first (a Meh next to the Hyper)", () => {
    const meh: Hyper = {
      key: "right_command",
      modifiers: ["right_control", "right_option", "right_shift"],
      name: "Meh",
      bindingId: "r1.m0",
    };
    const both: FormatContext = { layout: "us", hyper, hypers: [hyper, meh] };
    expect(comboParts(key("f", meh.modifiers), both)).toMatchObject({ modifiers: "Meh", text: "Meh F" });
    expect(comboParts(key("f", meh.modifiers), both).physical).toBe("R⌘ Right Command + F");
    expect(comboParts(key("f", hyperModifiers), both).modifiers).toBe("Hyper");
    expect(setLabel(setIdOf(key("f", meh.modifiers), hyper), both)).toBe("Meh");
    // Without the list only the primary folds.
    expect(comboParts(key("f", meh.modifiers), ctx).modifiers).toBe("right ⌃⌥⇧");
    // A model's context carries the list.
    const fromModel = formatContextOf({ layout: "us", hyper, hypers: [hyper, meh] });
    expect(comboParts(key("f", meh.modifiers), fromModel).modifiers).toBe("Meh");
    expect(formatContextOf({ layout: "de", hypers: [] })).toEqual({ layout: "de", hypers: [] });
  });
});

describe("setLabel", () => {
  it("labels modifier sets, layers and bare keys", () => {
    expect(setLabel("mods:hyper", ctx)).toBe("Hyper");
    expect(setLabel("mods:left_option+hyper", ctx)).toBe("Hyper ⌥");
    expect(setLabel("mods:left_command+left_option+hyper", ctx)).toBe("Hyper ⌥⌘");
    expect(setLabel("mods:right_command", ctx)).toBe("right ⌘");
    expect(setLabel("mods:left_control+left_option", ctx)).toBe("⌃⌥");
    expect(setLabel("none", ctx)).toBe("No modifier");
    expect(setLabel("layer:symbols", ctx, layers)).toBe("hold S");
    expect(setLabel("layer:symbols", ctx)).toBe("symbols layer");
  });

  it("gives the fixture's modifier sets the labels and counts of the dropdown", () => {
    const counts = new Map<string, number>();
    for (const rule of rules) {
      for (const manipulator of rule.manipulators ?? []) {
        if (manipulator.from?.simultaneous) continue;
        const label = setLabel(setIdOf(comboOf(manipulator), hyper), ctx, layers);
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
    }
    expect(Object.fromEntries(counts)).toEqual({
      Hyper: 47,
      "Hyper ⌥": 41,
      "Hyper ⌥⌘": 39,
      "Hyper ⌘": 36,
      "Hyper ⌃": 10,
      "Hyper ⇧⌘": 4,
      "right ⌘": 10,
      "right ⌥⌘": 10,
      "⌃⌥": 11,
      "⇧": 2,
      "⌘": 1,
      "⌥⌘": 1,
      "⇧⌘": 1,
      "No modifier": 5,
      "hold D": 2,
      "hold S": 15,
      "hold ␣": 20,
      "hold ,": 6,
      "hold .": 34,
    });
  });
});

describe("setColor", () => {
  it("colors Hyper sets by the kinds they add", () => {
    const colors = [
      "mods:hyper",
      "mods:left_command+hyper",
      "mods:left_option+hyper",
      "mods:left_control+hyper",
      "mods:left_shift+hyper",
      "mods:left_command+left_option+hyper",
      "mods:left_command+left_shift+hyper",
      "mods:left_control+left_option+hyper",
    ].map((id) => setColor(id, ctx));
    expect(colors).toEqual(["blue", "orange", "green", "magenta", "yellow", "purple", "red", undefined]);
  });

  it("leaves other sets, layers and bare keys uncolored when there is a Hyper", () => {
    expect(setColor("mods:right_command", ctx)).toBeUndefined();
    expect(setColor("mods:left_command", ctx)).toBeUndefined();
    expect(setColor("layer:symbols", ctx)).toBeUndefined();
    expect(setColor("none", ctx)).toBeUndefined();
  });

  it("applies the table to a set's own kinds without a Hyper, sides ignored", () => {
    expect(setColor("mods:left_command", noHyper)).toBe("orange");
    expect(setColor("mods:right_option", noHyper)).toBe("green");
    expect(setColor("mods:left_control", noHyper)).toBe("magenta");
    expect(setColor("mods:shift", noHyper)).toBe("yellow");
    expect(setColor("mods:right_command+right_option", noHyper)).toBe("purple");
    expect(setColor("mods:left_command+left_shift", noHyper)).toBe("red");
    expect(setColor("mods:right_command+right_control+right_option+right_shift", noHyper)).toBeUndefined();
    expect(setColor("none", noHyper)).toBeUndefined();
  });
});

describe("comboParts", () => {
  function parts(combo: Combo, context = ctx) {
    const { modifiers, key: label, color } = comboParts(combo, context);
    return [modifiers, label, color];
  }

  it("writes every kind of combo the config has", () => {
    expect(
      parts(key("caps_lock", [], undefined, ["left_command", "left_option", "left_control", "left_shift"])),
    ).toEqual(["", "⇪", undefined]);
    expect(parts(key("tab"))).toEqual(["", "⇥", undefined]);
    expect(parts(key("4", ["left_command", "left_shift"]))).toEqual(["⇧⌘", "4", undefined]);
    expect(parts(key("return_or_enter", ["left_command", ...hyperModifiers]))).toEqual(["Hyper ⌘", "⏎", "orange"]);
    expect(parts(key("quote", hyperModifiers))).toEqual(["Hyper", "Ä", "blue"]);
    expect(parts(key("y", hyperModifiers))).toEqual(["Hyper", "Z", "blue"]);
    for (const [code, label] of [
      ["close_bracket", "+"],
      ["slash", "-"],
      ["backslash", "#"],
    ]) {
      expect(parts(key(code, ["left_command", ...hyperModifiers]))).toEqual(["Hyper ⌘", label, "orange"]);
    }
    expect(parts(key("up_arrow", ["left_command", "left_shift", ...hyperModifiers]))).toEqual(["Hyper ⇧⌘", "↑", "red"]);
    expect(parts(key("1", ["right_command"]))).toEqual(["right ⌘", "1", undefined]);
    expect(parts(key("0", ["right_command", "right_option"]))).toEqual(["right ⌥⌘", "0", undefined]);
    expect(parts(key("y", ["left_option", "left_control"]))).toEqual(["⌃⌥", "Z", undefined]);
    expect(parts(key("e", [], "dotfiles"))).toEqual(["hold D", "E", undefined]);
    expect(parts(key("comma", [], "space fn"))).toEqual(["hold ␣", ",", undefined]);
    expect(parts(key("h", [], "emoji"))).toEqual(["hold .", "H", undefined]);
  });

  it("joins modifiers and key into the text Copy Shortcut copies", () => {
    expect(comboParts(key("f", ["left_command", ...hyperModifiers]), ctx).text).toBe("Hyper ⌘ F");
    expect(comboParts(key("1", [], "symbols"), ctx).text).toBe("hold S 1");
    expect(comboParts(key("tab"), ctx).text).toBe("⇥");
  });

  it("spells out the physical keys", () => {
    expect(comboParts(key("3", ["left_option", "left_command", ...hyperModifiers]), ctx).physical).toBe(
      "⇪ Caps Lock + left ⌥ + left ⌘ + 3",
    );
    expect(comboParts(key("e", [], "dotfiles"), ctx).physical).toBe("hold D, then E (or press D and E together)");
    expect(comboParts(key("1", ["right_command"]), ctx).physical).toBe("right ⌘ + 1");
    expect(comboParts(key("4", ["shift"]), ctx).physical).toBe("⇧ + 4");
  });

  it("marks right modifiers one by one when sides are mixed", () => {
    expect(parts(key("1", ["left_option", "right_command"]), noHyper)).toEqual(["⌥R⌘", "1", "purple"]);
    expect(parts(key("1", ["left_shift", "right_shift"]), noHyper)).toEqual(["⇧R⇧", "1", "yellow"]);
    expect(parts(key("f", ["left_command", ...hyperModifiers]), ctx)[0]).toBe("Hyper ⌘");
  });

  it("writes Hyper's modifiers out without a Hyper", () => {
    const combo = key("f", hyperModifiers);
    expect(comboParts(combo, noHyper)).toEqual({
      modifiers: "right ⌃⌥⇧⌘",
      key: "F",
      text: "right ⌃⌥⇧⌘ F",
      physical: "right ⌃ + right ⌥ + right ⇧ + right ⌘ + F",
    });
  });

  it("folds a Meh key by its name", () => {
    const meh: Hyper = {
      key: "f13",
      modifiers: ["left_control", "left_option", "left_shift"],
      name: "Meh",
      bindingId: "x",
    };
    const parts = comboParts(key("a", ["left_control", "left_option", "left_shift", "left_command"]), {
      layout: "us",
      hyper: meh,
    });
    expect(parts.modifiers).toBe("Meh ⌘");
    expect(parts.physical).toBe("F13 + left ⌘ + A");
    expect(parts.color).toBe("orange");
  });

  it("writes chords, any keys, consumer keys, buttons and missing keys", () => {
    const chord: Combo = { key: { type: "simultaneous", codes: ["j", "k"] }, mandatory: [], optional: [] };
    expect(comboParts(chord, ctx)).toMatchObject({
      modifiers: "",
      key: "J + K",
      text: "J + K",
      physical: "J and K together",
    });
    expect(comboParts({ key: { type: "any", code: "key_code" }, mandatory: [], optional: [] }, ctx).key).toBe(
      "any key",
    );
    expect(
      comboParts({ key: { type: "consumer_key_code", code: "volume_increment" }, mandatory: [], optional: [] }, ctx)
        .key,
    ).toBe("🔊");
    expect(
      comboParts({ key: { type: "pointing_button", code: "button1" }, mandatory: [], optional: [] }, ctx).key,
    ).toBe("left click");
    expect(comboParts({ key: { type: "none", reason: "no key" }, mandatory: [], optional: [] }, ctx).key).toBe(
      "no key",
    );
  });

  it("writes several layer keys with a slash", () => {
    const layer: Layer = { variable: "nav", on: 1, kind: "layer", keys: ["a", "b"], ruleIndex: 0 };
    const combo: Combo = { key: { type: "key_code", code: "k" }, mandatory: [], optional: [], layer };
    expect(comboParts(combo, ctx)).toMatchObject({ modifiers: "hold A/B", physical: "hold A or B, then K" });
    expect(layerLabel(layer, ctx)).toBe("hold A/B");
  });

  it("writes a layer trigger's modifiers, keys held together and the parent layer", () => {
    const g = (layer: Layer): Combo => ({ key: { type: "key_code", code: "g" }, mandatory: [], optional: [], layer });
    const open: Layer = {
      variable: "open",
      on: 1,
      kind: "layer",
      keys: ["o"],
      modifiers: ["command", "option", "control", "shift"],
      ruleIndex: 1,
    };
    expect(comboParts(g(open), ctx)).toMatchObject({
      modifiers: "hold Hyper O",
      physical: "hold ⇪ Caps Lock + O, then G",
    });
    const nav: Layer = { variable: "nav", on: 1, kind: "together", keys: ["f", "d"], ruleIndex: 1 };
    expect(comboParts(g(nav), ctx)).toMatchObject({ modifiers: "hold F+D", physical: "hold F and D together, then G" });
    const hyperLayer: Layer = { variable: "hyper", on: 1, kind: "layer", keys: ["caps_lock"], ruleIndex: 0 };
    const sublayer: Layer = { variable: "o", on: 1, kind: "layer", keys: ["o"], parent: hyperLayer, ruleIndex: 1 };
    expect(comboParts(g(sublayer), ctx)).toMatchObject({ modifiers: "hold ⇪ O", physical: "hold ⇪ + O, then G" });
  });

  it("never shows optional modifiers", () => {
    expect(comboParts(key("grave_accent_and_tilde", [], undefined, ["shift"]), ctx).text).toBe("<");
    expect(comboParts(key("1", [], "symbols", ["any"]), ctx).text).toBe("hold S 1");
  });
});

describe("shadowedPress", () => {
  const mail: Layer = { variable: "mail", on: 1, kind: "layer", keys: ["m"], ruleIndex: 1, takenBy: "r0.m0" };

  it("names the layer's trigger when the binding that takes it shadows the layer's bindings", () => {
    expect(shadowedPress({ combo: { ...key("p"), layer: mail }, shadowedBy: "r0.m0" }, ctx)).toBe(
      "the layer's trigger",
    );
  });

  it("names the combo when another binding takes the press itself", () => {
    expect(shadowedPress({ combo: { ...key("p"), layer: mail }, shadowedBy: "r1.m3" }, ctx)).toBe("hold M P");
    expect(shadowedPress({ combo: key("x", ["right_command"]), shadowedBy: "r0.m0" }, ctx)).toBe("right ⌘ X");
  });
});

describe("shadowingTrigger", () => {
  const nav: Layer = {
    variable: "nav",
    on: 1,
    kind: "layer",
    keys: ["e"],
    ruleIndex: 0,
    triggers: [{ key: "e", ruleIndex: 0, manipulatorIndex: 0 }],
  };

  it("names the layer whose trigger, which is no binding, shadows a binding through its manipulator's id", () => {
    const model = { layers: [nav], sections: [] };
    expect(shadowingTrigger({ shadowedBy: "r0.m0" }, model)).toBe("the Nav layer's trigger");
    expect(shadowingTrigger({ shadowedBy: "r1.m0" }, model)).toBeUndefined();
    expect(shadowingTrigger({}, model)).toBeUndefined();
  });

  it("names the layer as the list titles it, not by its raw variable", () => {
    // karabiner.ts's default variable for hyperLayer("m") is "layer-m"; its rule "Layer - layer-m" names the section.
    const layerM: Layer = { ...nav, variable: "layer-m", keys: ["m"], triggers: [{ ...nav.triggers![0], key: "m" }] };
    const section: Section = {
      id: "rule:0",
      areaId: "layers",
      area: "Layers",
      title: "Layer-m layer · hold Hyper M",
      kind: "layer",
      ruleIndexes: [0],
      layer: layerM,
      bindingCount: 1,
    };
    expect(shadowingTrigger({ shadowedBy: "r0.m0" }, { layers: [layerM], sections: [section] })).toBe(
      "the Layer-m layer's trigger",
    );
    // Without a section of its own, as its Layer row titles it (sections.ts layerTitle).
    expect(shadowingTrigger({ shadowedBy: "r0.m0" }, { layers: [layerM], sections: [] })).toBe(
      "the Layer m layer's trigger",
    );
  });
});

describe("optionalText", () => {
  it("describes optional modifiers", () => {
    expect(
      optionalText(key("caps_lock", [], undefined, ["left_command", "left_option", "left_control", "left_shift"])),
    ).toBe("also with ⌃⌥⇧⌘");
    expect(optionalText(key("grave_accent_and_tilde", [], undefined, ["shift"]))).toBe("also with ⇧");
    expect(optionalText(key("1", [], "symbols", ["any"]))).toBe("any modifiers may be held");
    expect(optionalText(key("1"))).toBeUndefined();
  });
});

describe("familyComboParts", () => {
  const apps = fixtureFamily("omniwm: app management", /^focus the (.+?) window focused last/, { placeholder: "app" });
  const summon = fixtureFamily("omniwm: workspace management", /^show workspace (\S+) on/, {
    placeholder: "workspace",
    keyRelation: "identical",
  });
  const scratchpads = fixtureFamily("omniwm: scratchpad management", /^show the windows of scratchpad (\S+)/, {
    placeholder: "scratchpad",
    keyRelation: "mostly",
  });
  const utm = fixtureFamily("utm: qemu keyboard fix", /^type (\S) in the guest; the space completes/);

  it("uses the key placeholder unless the values are the keys", () => {
    expect(apps.members).toHaveLength(25);
    expect(familyComboParts(apps, ctx)).toEqual({
      modifiers: "Hyper",
      key: "‹key›",
      text: "Hyper ‹key›",
      color: "blue",
      physical: "⇪ Caps Lock + ‹key›",
    });
    expect(familyComboParts(summon, ctx)).toMatchObject({ modifiers: "Hyper ⌥", key: "‹workspace›", color: "green" });
    expect(familyComboParts(scratchpads, ctx)).toMatchObject({
      modifiers: "right ⌘",
      key: "‹key›",
      text: "right ⌘ ‹key›",
    });
  });

  it("lists the shapes of a family whose members use several, without a tag", () => {
    expect(utm.members.map((entry) => entry.value)).toEqual(["^", "´", "`"]);
    expect(familyComboParts(utm, ctx)).toEqual({
      modifiers: "",
      key: "‹key› / ⇧ ‹key›",
      text: "‹key› / ⇧ ‹key›",
      physical: "‹key› / ⇧ + ‹key›",
    });
    const three = family([
      member(key("a"), "a"),
      member(key("b", ["shift"]), "b"),
      member(key("c", ["left_command"]), "c"),
    ]);
    expect(familyComboParts(three, ctx).key).toBe("‹key› / ⇧ ‹key› / …");
  });

  it("writes a layer family as hold plus the placeholder", () => {
    const symbols = fixtureFamily("Simlayer - symbols", /^paste (.+)$/, { table: true });
    expect(familyComboParts(symbols, ctx)).toMatchObject({ modifiers: "hold S", key: "‹key›", text: "hold S ‹key›" });
  });
});

describe("valuePreview", () => {
  it("compresses values that are the keys, with the variants", () => {
    const summon = fixtureFamily("omniwm: workspace management", /^(?:show|switch to) workspace (\S+) /, {
      keyRelation: "identical",
      variants: /^switch to/,
    });
    expect(summon.members).toHaveLength(39);
    expect(valuePreview(summon, ctx)).toBe("1–9, 0, A–Z, Ä, Ö, Ü · 7, 8, 9 differ");

    const send = fixtureFamily("omniwm: workspace management", /^send the focused window to workspace (\S+) /, {
      keyRelation: "identical",
    });
    expect(valuePreview(send, ctx)).toBe("1–9, 0, A–Z, Ä, Ö, Ü");

    const switches = fixtureFamily("omniwm: app management", /^switch to workspace (\S+) /, {
      keyRelation: "identical",
      variants: /pinned/,
    });
    expect(valuePreview(switches, ctx)).toBe("1–9, 0, H, J, Q · 7, 8, 9 differ");
  });

  it("adds the exceptions when most values are the keys", () => {
    const scratchpads = fixtureFamily(
      "omniwm: scratchpad management",
      /^assign the focused window to scratchpad (\S+?),/,
      {
        keyRelation: "mostly",
      },
    );
    expect(valuePreview(scratchpads, ctx)).toBe("1–10 (10 on 0)");
  });

  it("pairs keys and values otherwise, cut at 160 characters", () => {
    const apps = fixtureFamily("omniwm: app management", /^focus the (.+?) window focused last/);
    const preview = valuePreview(apps, ctx);
    expect(preview.startsWith("A Activity Monitor · Ä Microsoft Excel · B Burp Suite · C Visual Studio Code · ")).toBe(
      true,
    );
    expect(preview.endsWith(" · …")).toBe(true);
    expect([...preview].length).toBeLessThanOrEqual(160);

    const settings = fixtureFamily("Simlayer - settings", /^open the (.+) settings$/);
    expect(valuePreview(settings, ctx)).toBe("A Sound · B Bluetooth · D Displays · N Network · S Privacy & Security");
  });

  it("shows only the glyphs of a large one-glyph table", () => {
    const symbols = fixtureFamily("Simlayer - symbols", /^paste (.+)$/, { table: true });
    expect(valuePreview(symbols, ctx)).toBe("⌘ ⌥ ⌃ ⇧ ⇪ ← → ↑ ↓ ␣ ⏎ ⇥ ⎋ ⌫ ⌦");

    const emoji = family(
      [
        ...["0️⃣", "1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "➡️", "⬅️"].map((value, index) =>
          member(key(String(index % 10), [], "emoji"), value),
        ),
        member(key("h", [], "emoji"), "❤️ (heart)"),
        member(key("d", [], "emoji"), "🤷‍♂️ (don't know)"),
      ],
      { table: true },
    );
    expect(valuePreview(emoji, ctx)).toBe("0️⃣ 1️⃣ 2️⃣ 3️⃣ 4️⃣ 5️⃣ 6️⃣ 7️⃣ 8️⃣ 9️⃣ ➡️ ⬅️ ❤️ 🤷‍♂️");
  });

  it("pairs the keys of a small table, and shows only the value where it is the key", () => {
    const type = fixtureFamily("Simlayer - space fn", /^type (\S)$/, { table: true });
    expect(valuePreview(type, ctx)).toBe(", [ · . ] · - | · Ö { · Ä } · Ü ( · + ) · ß \\");

    const press = fixtureFamily("Simlayer - space fn", /^press (.+)$/, { table: true });
    expect(valuePreview(press, ctx)).toBe("W ↑ · A ← · S ↓ · D → · Q home · E end · ↑ page up · ↓ page down");

    const utm = fixtureFamily("utm: qemu keyboard fix", /^type (\S) in the guest; the space completes/);
    expect(valuePreview(utm, ctx)).toBe("^ · ´ · ⇧´ `");
  });
});

describe("conditionText", () => {
  it("names the app of a literal bundle ID", () => {
    const utm = rules.find((rule) => rule.description === "utm: qemu keyboard fix")?.manipulators?.[0].conditions ?? [];
    expect(conditionText([utm], apps)).toBe("in UTM");
    // The same literal as the trigger and the icon read it: unescaped dots too, but both anchors needed.
    expect(conditionText([front("^com.utmapp.UTM$")], apps)).toBe("in UTM");
    expect(conditionText([front("^com\\.utmapp\\.UTM")], apps)).toBe("in com.utmapp.UTM");
  });

  it("lists two apps of the merged contexts, then how many more", () => {
    const contexts = [
      front("^com\\.apple\\.Safari$"),
      front("^com\\.google\\.Chrome$"),
      front("^org\\.mozilla\\.firefox$"),
    ];
    expect(conditionText(contexts, apps)).toBe("in Safari, Google Chrome +1");
    expect(conditionText([front("^com\\.apple\\.Safari$", "^com\\.google\\.Chrome$")], apps)).toBe(
      "in Safari, Google Chrome",
    );
  });

  it("shows the ID of an app that isn't installed and a regex without its anchors", () => {
    expect(conditionText([front("^com\\.example\\.Tool$")], apps)).toBe("in com.example.Tool");
    expect(conditionText([front("^com\\.google\\.Chrome(\\.canary)?$")], apps)).toBe("in com.google.Chrome(.canary)?");
  });

  it("writes unless conditions, file paths and other conditions", () => {
    expect(
      conditionText([[{ type: "frontmost_application_unless", bundle_identifiers: ["^com\\.apple\\.Safari$"] }]], apps),
    ).toBe("not in Safari");
    expect(
      conditionText([[{ type: "frontmost_application_if", file_paths: ["^/Applications/UTM\\.app/"] }]], apps),
    ).toBe("in UTM");
    expect(conditionText([[{ type: "variable_if", name: "mode", value: 1 }]], apps)).toBe("when mode = 1");
    expect(conditionText([[...front("^com\\.utmapp\\.UTM$"), { type: "device_if" }]], apps)).toBe(
      "in UTM · on some devices",
    );
  });

  it("is undefined without conditions", () => {
    expect(conditionText([], apps)).toBeUndefined();
    expect(conditionText([[]], apps)).toBeUndefined();
  });
});

describe("bundleRegexApp", () => {
  it("gives the installed app of a literal, else the bundle ID, else the regex without its anchors", () => {
    const utm = apps.byBundleId.get("com.utmapp.UTM")!;
    expect(bundleRegexApp("^com\\.utmapp\\.UTM$", apps)).toEqual({ name: "UTM", app: utm });
    expect(bundleRegexApp("^com.utmapp.UTM$", apps)).toEqual({ name: "UTM", app: utm });
    expect(bundleRegexApp("^com\\.example\\.Tool$", apps)).toEqual({ name: "com.example.Tool" });
    expect(bundleRegexApp("^com\\.apple\\.Safari", apps)).toEqual({ name: "com.apple.Safari" });
  });
});

describe("keyEventText", () => {
  it("writes output key events with glyphs in Apple's order", () => {
    expect(keyEventText("5", ["left_option"], "de")).toBe("⌥ 5");
    expect(keyEventText("8", ["left_shift"], "de")).toBe("⇧ 8");
    expect(keyEventText("f19", ["command", "option", "control", "shift"], "de")).toBe("⌃⌥⇧⌘ F19");
    expect(keyEventText("7", ["left_shift", "left_option"], "de")).toBe("⌥⇧ 7");
    expect(keyEventText("m", "left_command", "de")).toBe("⌘ M");
    expect(keyEventText("tab", undefined, "de")).toBe("⇥");
    expect(keyEventText("a", ["left_shift", "right_shift"], "de")).toBe("⇧ A");
  });

  it("writes a modifier key and the modifiers sent with it as one set, sides as tags write them", () => {
    expect(keyEventText("left_command", ["right_option"], "de")).toBe("R⌥⌘");
    expect(keyEventText("right_command", ["right_control", "right_option", "right_shift"], "de")).toBe("right ⌃⌥⇧⌘");
    expect(keyEventText("right_shift", undefined, "de")).toBe("right ⇧");
    expect(keyEventText("caps_lock", [], "de")).toBe("⇪");
  });

  it("uses the layout's labels", () => {
    expect(keyEventText("grave_accent_and_tilde", ["left_shift"], "de")).toBe("⇧ <");
    expect(keyEventText("grave_accent_and_tilde", ["left_shift"], "us")).toBe("⇧ `");
    expect(keyEventText("y", [], "de")).toBe(keyLabel("y", "de"));
  });
});

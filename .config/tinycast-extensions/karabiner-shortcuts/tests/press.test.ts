import { describe, expect, it } from "vitest";
import {
  comboMatches,
  layerTriggerCombo,
  matchCombo,
  matchLayers,
  matchSet,
  pressEquals,
  pressesFor,
  pressMatches,
  pressOfSet,
} from "../src/lib/press";
import type { Binding, Combo, ComboQuery, Hyper, Layer, Modifier, Rule } from "../src/lib/types";
import {
  config,
  fixtureText,
  frontmostApp,
  hyperModifiers,
  hyperRule,
  layerRule,
  loadFixture,
  profile,
  rule,
  simlayerRule,
  withDuplicate,
  modelOf,
} from "./fixtures/synthetic";

const hyper: Hyper = { key: "caps_lock", modifiers: hyperModifiers, name: "Hyper", bindingId: "r0.m0" };
const symbols: Layer = { variable: "symbols", on: 1, kind: "simlayer", keys: ["s"], ruleIndex: 18 };

/** A combo query without the canonical text, which press.ts never reads. */
function query(parts: Partial<ComboQuery>): ComboQuery {
  return { hyper: false, modifiers: [], canonical: "", ...parts };
}

const any = (kind: Modifier["kind"]): Modifier => ({ kind, side: "any" });

function combo(parts: Partial<Combo> & { code?: string }): Combo {
  const { code = "f", ...rest } = parts;
  return { key: { type: "key_code", code }, mandatory: [], optional: [], ...rest };
}

const fixture = modelOf(fixtureText());

const descriptions = (bindings: Binding[]) => bindings.map((binding) => binding.description);

/** karabiner.ts `hyperLayer("o")`: Hyper O turns the layer on, and the trigger is no binding of its own. */
function hyperLayerRule(key = "o", variable = "open-app"): Rule {
  const layer = layerRule(variable, key, [
    { key: "f", mods: ["any"], shell: "open -a Firefox", description: "open Firefox" },
  ]);
  layer.manipulators![0].from = { key_code: key, modifiers: { mandatory: ["command", "option", "control", "shift"] } };
  return layer;
}

describe("pressesFor", () => {
  it("expands Hyper to its four right-side modifiers", () => {
    expect(pressesFor(query({ hyper: true, key: "f" }), hyper)).toEqual([hyperModifiers]);
  });

  it("puts a side-less modifier that Hyper holds on the right on the left", () => {
    expect(pressesFor(query({ hyper: true, modifiers: [any("command")] }), hyper)).toEqual([
      [...hyperModifiers, "left_command"],
    ]);
  });

  it("gives one press per side for each side-less modifier without Hyper", () => {
    const presses = pressesFor(query({ modifiers: [any("control"), any("option")] }), hyper);
    expect(presses).toHaveLength(4);
    expect(presses).toContainEqual(["left_control", "left_option"]);
    expect(presses).toContainEqual(["right_control", "right_option"]);
    expect(presses).toContainEqual(["left_control", "right_option"]);
  });

  it("keeps a side that was typed, and fn without one", () => {
    expect(pressesFor(query({ modifiers: [{ kind: "command", side: "right" }] }))).toEqual([["right_command"]]);
    expect(pressesFor(query({ modifiers: [any("fn")] }))).toEqual([["fn"]]);
  });

  it("drops a modifier Hyper already holds on both sides", () => {
    const both: Hyper = { ...hyper, modifiers: ["left_shift", "right_shift", "right_command"] };
    expect(pressesFor(query({ hyper: true, modifiers: [any("shift")] }), both)).toEqual([both.modifiers]);
  });

  it("ignores the Hyper flag when no Hyper was detected", () => {
    expect(pressesFor(query({ hyper: true, modifiers: [any("shift")] }))).toEqual([["left_shift"], ["right_shift"]]);
  });
});

describe("pressMatches", () => {
  it("needs every mandatory modifier on its side", () => {
    const leftCommand = combo({ mandatory: ["left_command"] });
    expect(pressMatches(["left_command"], leftCommand, "f")).toBe(true);
    expect(pressMatches(["right_command"], leftCommand, "f")).toBe(false);
    expect(pressMatches([], leftCommand, "f")).toBe(false);
  });

  it("lets a side-less mandatory modifier be held on either side", () => {
    const shift = combo({ mandatory: ["shift"] });
    expect(pressMatches(["left_shift"], shift, "f")).toBe(true);
    expect(pressMatches(["right_shift"], shift, "f")).toBe(true);
  });

  it("allows extra modifiers only when optional, and any modifier with optional any", () => {
    const press = ["left_command", "left_shift"];
    expect(pressMatches(press, combo({ mandatory: ["left_command"] }), "f")).toBe(false);
    expect(pressMatches(press, combo({ mandatory: ["left_command"], optional: ["shift"] }), "f")).toBe(true);
    expect(pressMatches(press, combo({ mandatory: ["left_command"], optional: ["right_shift"] }), "f")).toBe(false);
    expect(pressMatches(press, combo({ optional: ["any"] }), "f")).toBe(true);
  });

  it("checks the key only when one is given", () => {
    const f = combo({ mandatory: ["left_command"] });
    expect(pressMatches(["left_command"], f, "g")).toBe(false);
    expect(pressMatches(["left_command"], f)).toBe(true);
  });

  it("reaches layer bindings only through a key of their layer", () => {
    const layered = combo({ code: "1", optional: ["any"], layer: symbols });
    expect(pressMatches([], layered, "1")).toBe(false);
    expect(pressMatches([], layered, "1", "s")).toBe(true);
    expect(pressMatches([], layered, "1", "d")).toBe(false);
    expect(pressMatches([], combo({ code: "1" }), "1", "s")).toBe(false);
  });

  it("lets an any-key binding catch every key, but not a media-key one", () => {
    const anyKey: Combo = { key: { type: "any", code: "key_code" }, mandatory: [], optional: [] };
    const anyMedia: Combo = { key: { type: "any", code: "consumer_key_code" }, mandatory: [], optional: [] };
    expect(pressMatches([], anyKey, "q")).toBe(true);
    expect(pressMatches([], anyMedia, "q")).toBe(false);
  });

  it("never matches a chord or a key-less binding by key, or an unknown mandatory name", () => {
    const chord: Combo = { key: { type: "simultaneous", codes: ["j", "k"] }, mandatory: [], optional: [] };
    expect(pressMatches([], chord, "j")).toBe(false);
    expect(pressMatches([], { key: { type: "none", reason: "" }, mandatory: [], optional: [] }, "j")).toBe(false);
    expect(pressMatches(["left_command"], combo({ mandatory: ["hyperdrive"] }), "f")).toBe(false);
  });

  it("lets a side-less modifier cover both sides at once, as Karabiner clears both", () => {
    const command = combo({ mandatory: ["command"] });
    expect(pressMatches(["left_command", "right_command"], command, "f")).toBe(true);
    expect(pressMatches(["left_command", "right_command"], combo({ optional: ["command"] }), "f")).toBe(true);
    // One held ⌘ still counts for one mandatory modifier only.
    expect(pressMatches(["command"], combo({ mandatory: ["left_command", "right_command"] }), "f")).toBe(false);
    // A modifiers-only answer still wants exactly the set.
    expect(pressEquals(["left_command", "right_command"], command)).toBe(false);
  });

  it("accepts whatever is held with mandatory any", () => {
    const anything = combo({ mandatory: ["any"] });
    expect(pressMatches([], anything, "f")).toBe(true);
    expect(pressMatches(["left_command"], anything, "f")).toBe(true);
    expect(pressMatches(["left_shift", "right_option"], anything, "f")).toBe(true);
    expect(pressEquals(["left_command"], anything)).toBe(false);
  });

  it("follows the fixture's Hyper semantics: Hyper F isn't reached by Hyper ⌘ F", () => {
    const hyperF = fixture.bindings.find((binding) => binding.id === "r5.m6")!;
    expect(pressMatches(hyperModifiers, hyperF.combo, "f")).toBe(true);
    expect(pressMatches([...hyperModifiers, "left_command"], hyperF.combo, "f")).toBe(false);
  });
});

describe("pressEquals", () => {
  it("needs the mandatory modifiers to be exactly the press, optional ones ignored", () => {
    const withOptional = combo({ mandatory: ["left_command"], optional: ["any"] });
    expect(pressEquals(["left_command"], withOptional)).toBe(true);
    expect(pressEquals(["left_command", "left_shift"], withOptional)).toBe(false);
    expect(pressEquals([], combo({ optional: ["any"] }))).toBe(true);
  });

  it("keeps layer bindings to layer presses", () => {
    const layered = combo({ code: "1", optional: ["any"], layer: symbols });
    expect(pressEquals([], layered)).toBe(false);
    expect(pressEquals([], layered, "s")).toBe(true);
  });
});

describe("matchCombo on the fixture", () => {
  const ids = (q: ComboQuery, model = fixture) => matchCombo(q, model).map((binding) => binding.id);

  it("finds Hyper F, ⌃⌥ K and right ⌘ 1", () => {
    expect(ids(query({ hyper: true, key: "f" }))).toEqual(["r5.m6"]);
    expect(ids(query({ modifiers: [any("control"), any("option")], key: "k" }))).toEqual(["r16.m0"]);
    expect(ids(query({ modifiers: [{ kind: "command", side: "right" }], key: "1" }))).toEqual(["r7.m0"]);
  });

  it("finds nothing for the free Hyper ⌘ 1", () => {
    expect(ids(query({ hyper: true, modifiers: [any("command")], key: "1" }))).toEqual([]);
  });

  it("matches layer presses through the layer's key", () => {
    expect(ids(query({ layerKey: "spacebar", key: "w" }))).toEqual(["r19.m8"]);
    expect(ids(query({ layerKey: "s", key: "6" }))).toEqual([]);
  });

  it("reaches a binding through its optional modifiers: ⇧ < in UTM", () => {
    expect(ids(query({ modifiers: [any("shift")], key: "grave_accent_and_tilde" }))).toEqual(["r11.m2"]);
  });

  it("leaves shadowed bindings out", () => {
    const model = modelOf(withDuplicate(loadFixture()));
    const shadowed = model.bindings.filter((binding) => binding.shadowedBy !== undefined);
    expect(shadowed.length).toBeGreaterThan(0);
    expect(ids(query({ hyper: true, key: "f" }), model)).toEqual(["r5.m6"]);
  });

  it("matches a chord by its keys in any order", () => {
    const model = modelOf(
      config(
        profile([hyperRule(), rule("chords", [{ key: "j+k", shell: "echo chord", description: "run the chord" }])]),
      ),
    );
    expect(ids(query({ chord: ["k", "j"] }), model)).toEqual([model.bindings[1].id]);
    expect(ids(query({ chord: ["j", "l"] }), model)).toEqual([]);
  });
});

describe("matchCombo by Karabiner's rules", () => {
  it("reaches a side-less Hyper binding with Hyper and the other ⌘, and both ⌘ for a side-less ⌘", () => {
    // karabiner.ts's Hyper: caps lock is left ⌘ with ⌃⌥⇧, and its bindings name the four kinds without sides.
    const model = modelOf(
      config(
        profile([
          hyperRule("caps_lock", ["left_command", "left_control", "left_option", "left_shift"]),
          rule("apps", [
            { key: "f", mods: ["command", "control", "option", "shift"], shell: "echo f", description: "open Firefox" },
            { key: "c", mods: ["command"], shell: "echo c", description: "copy the line" },
          ]),
        ]),
      ),
    );
    expect(descriptions(matchCombo(query({ hyper: true, modifiers: [any("command")], key: "f" }), model))).toEqual([
      "open Firefox",
    ]);
    const both: Modifier[] = [
      { kind: "command", side: "left" },
      { kind: "command", side: "right" },
    ];
    expect(descriptions(matchCombo(query({ modifiers: both, key: "c" }), model))).toEqual(["copy the line"]);
  });

  it("reaches a mandatory-any binding with any modifiers held", () => {
    const model = modelOf(
      config(profile([rule("any", [{ key: "a", mods: ["any"], shell: "echo a", description: "do a" }])])),
    );
    for (const modifiers of [[], [any("command")], [any("shift")]]) {
      expect(descriptions(matchCombo(query({ modifiers, key: "a" }), model))).toEqual(["do a"]);
    }
  });

  describe("only the first match in rule order runs", () => {
    const model = modelOf(
      config(
        profile([
          rule("specific", [{ key: "n", mods: ["control", "shift"], shell: "echo n", description: "open a new note" }]),
          rule("catch-all", [
            { key: "n", mods: ["control"], optional: ["any"], shell: "echo notes", description: "open Notes" },
            { key: "h", optional: ["any"], send: ["escape"], description: "escape on h" },
            { key: "h", mods: ["command"], shell: "echo help", description: "help on ⌘ h" },
            { key: "u", mods: ["command"], app: "com.utmapp.UTM", shell: "echo utm", description: "in UTM" },
            { key: "u", mods: ["command"], shell: "echo else", description: "everywhere else" },
          ]),
        ]),
      ),
    );
    const matches = (modifiers: Modifier[], key: string) => {
      const { applied, overridden } = comboMatches(query({ modifiers, key }), model);
      return { applied: descriptions(applied), overridden: descriptions(overridden) };
    };

    it("gives the earlier binding, and overrides a later one whose optional modifiers also take the press", () => {
      expect(matches([any("control"), any("shift")], "n")).toEqual({
        applied: ["open a new note"],
        overridden: ["open Notes"],
      });
      expect(matches([any("command")], "h")).toEqual({ applied: ["escape on h"], overridden: ["help on ⌘ h"] });
      expect(matches([any("control")], "n")).toEqual({ applied: ["open Notes"], overridden: [] });
    });

    it("goes on past a binding under a condition, which runs only where it holds", () => {
      expect(matches([any("command")], "u")).toEqual({ applied: ["in UTM", "everywhere else"], overridden: [] });
    });

    it("reaches nothing without a key or chord", () => {
      expect(comboMatches(query({ modifiers: [any("command")] }), model)).toEqual({
        applied: [],
        overridden: [],
        layers: [],
      });
    });
  });

  describe("a press made while a layer is held", () => {
    const plain = rule("plain", [{ key: "k", optional: ["any"], shell: "echo plain", description: "plain k" }]);
    const layers = (held: Rule) => modelOf(config(profile([plain, held])));
    const matches = (model: ReturnType<typeof modelOf>, layerKey: string, key: string) => {
      const { applied, overridden } = comboMatches(query({ layerKey, key }), model);
      return { applied: descriptions(applied), overridden: descriptions(overridden) };
    };

    it("runs an earlier binding outside layers before a held layer's own, as the shadowing does", () => {
      const nav = layerRule("nav", "tab", [
        { key: "k", shell: "echo k", description: "nav k" },
        { key: "j", shell: "echo j", description: "nav j" },
      ]);
      const model = layers(nav);
      expect(model.bindings.find((binding) => binding.description === "nav k")?.shadowedBy).toBe("r0.m0");
      expect(matches(model, "tab", "k")).toEqual({ applied: ["plain k"], overridden: ["nav k"] });
      expect(matches(model, "tab", "j")).toEqual({ applied: ["nav j"], overridden: [] });
    });

    it("leaves a simlayer's press to the layer, whose own manipulator catches its keys together", () => {
      const symbols = simlayerRule("symbols", "s", [{ key: "k", shell: "echo k", description: "symbols k" }]);
      expect(matches(layers(symbols), "s", "k")).toEqual({ applied: ["symbols k"], overridden: [] });
    });
  });

  it("lets a device's simple modification apply on its device although a rule takes the press", () => {
    const model = modelOf(
      config(
        profile([rule("caps", [{ key: "caps_lock", optional: ["any"], send: ["escape"], description: "escape" }])], {
          devices: [
            {
              identifiers: { vendor_id: 1452, product_id: 832, is_keyboard: true },
              simple_modifications: [{ from: { key_code: "caps_lock" }, to: [{ key_code: "left_control" }] }],
            },
          ],
        }),
      ),
    );
    const { applied, overridden } = comboMatches(query({ modifiers: [any("command")], key: "caps_lock" }), model);
    expect(applied.map((binding) => binding.id)).toEqual(["r0.m0", "dev0.simple.0"]);
    expect(overridden).toEqual([]);
  });
});

describe("layer triggers", () => {
  const model = modelOf(config(profile([hyperRule(), hyperLayerRule()])));
  const open = model.layers.find((layer) => layer.variable === "open-app")!;

  it("presses Hyper O, the trigger of a hyperLayer, with Hyper held", () => {
    expect(layerTriggerCombo(open, "o")).toMatchObject({
      key: { type: "key_code", code: "o" },
      mandatory: open.modifiers,
    });
    expect(matchLayers(query({ hyper: true, key: "o" }), model)).toEqual([open]);
    expect(matchLayers(query({ key: "o" }), model)).toEqual([]);
    expect(matchLayers(query({ hyper: true, key: "p" }), model)).toEqual([]);
  });

  it("lists the layer for its exact modifiers in a modifiers-only query", () => {
    expect(matchLayers(query({ hyper: true }), model)).toEqual([open]);
    expect(matchLayers(query({ hyper: true, modifiers: [any("command")] }), model)).toEqual([]);
  });

  it("presses a trigger with the modifiers it takes optionally, as a hand-written one may", () => {
    // layerRule's trigger takes any modifiers, like a gallery-style trigger with optional any.
    const nav = modelOf(config(profile([layerRule("nav", "q", [{ key: "h", shell: "echo h", description: "left" }])])));
    const [layer] = nav.layers;
    expect(layerTriggerCombo(layer, "q")?.optional).toEqual(["any"]);
    expect(matchLayers(query({ modifiers: [any("command")], key: "q" }), nav)).toEqual([layer]);
  });

  it("never reaches a trigger whose press an earlier unconditional binding takes", () => {
    const mail = rule("mail", [
      { key: "m", mods: ["command", "option", "control", "shift"], shell: "open -a Mail", description: "Mail" },
    ]);
    const taken = modelOf(config(profile([hyperRule(), mail, hyperLayerRule("m", "mail-layer")])));
    expect(matchLayers(query({ hyper: true, key: "m" }), taken)).toEqual([]);
    expect(matchLayers(query({ hyper: true }), taken)).toEqual([]);
    const [mailBinding] = comboMatches(query({ hyper: true, key: "m" }), taken).applied;
    expect(mailBinding.description).toBe("Mail");

    const first = modelOf(config(profile([hyperRule(), hyperLayerRule("m", "mail-layer"), mail])));
    expect(matchLayers(query({ hyper: true, key: "m" }), first).map((layer) => layer.variable)).toEqual(["mail-layer"]);
  });

  it("takes the press of a trigger only where the earlier binding does: Hyper's right side, not the left", () => {
    // The fixture's Hyper is right-side, the hyperLayer trigger side-less: left ⌘⌥⌃⇧ M still turns it on.
    const mail = rule("mail", [{ key: "m", mods: ["hyper"], shell: "open -a Mail", description: "Mail" }]);
    const model = modelOf(config(profile([hyperRule(), mail, hyperLayerRule("m", "mail-layer")])));
    const left = ["command", "option", "control", "shift"].map(
      (kind): Modifier => ({ kind, side: "left" }) as Modifier,
    );
    expect(matchLayers(query({ hyper: true, key: "m" }), model)).toEqual([]);
    expect(matchLayers(query({ modifiers: left, key: "m" }), model)).toHaveLength(1);
  });

  it("lets a reached trigger take the press from every rule binding after it, as Karabiner tries it first", () => {
    // The trigger holds left ⌃ E and types nothing when tapped; the binding after it takes ⌃ E on either side.
    const nav = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
    nav.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
    const later = rule("later", [{ key: "e", mods: ["control"], shell: "echo later", description: "later" }]);
    const first = modelOf(config(profile([nav, later])));
    const left = comboMatches(query({ modifiers: [{ kind: "control", side: "left" }], key: "e" }), first);
    expect(descriptions(left.applied)).toEqual([]);
    expect(descriptions(left.overridden)).toEqual(["later"]);
    expect(left.layers.map((layer) => layer.variable)).toEqual(["nav"]);
    // Right ⌃ E doesn't reach the trigger, so the binding still runs for "ctrl e".
    expect(descriptions(comboMatches(query({ modifiers: [any("control")], key: "e" }), first).applied)).toEqual([
      "later",
    ]);
  });

  describe("triggers on ⌃ E with conditions of their own or after another", () => {
    /** karabiner.ts layer("e", variable) held with left ⌃, optionally only in Safari or typing a key when tapped. */
    const ctrlLayer = (variable: string, options: { app?: string; tap?: string } = {}) => {
      const layer = layerRule(
        variable,
        "e",
        [{ key: "k", shell: "echo k", description: `${variable} k` }],
        options.tap,
      );
      layer.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
      if (options.app) layer.manipulators![0].conditions!.push(frontmostApp(options.app));
      return layer;
    };
    const later = rule("later", [{ key: "e", mods: ["left_control"], shell: "echo later", description: "later" }]);
    const ctrlE = query({ modifiers: [{ kind: "control", side: "left" }], key: "e" });

    it("turns a layer on only where its trigger's conditions hold, so a later binding still runs elsewhere", () => {
      for (const tap of [undefined, "e"]) {
        const matches = comboMatches(
          ctrlE,
          modelOf(config(profile([ctrlLayer("nav", { app: "com.apple.Safari", tap }), later]))),
        );
        expect(descriptions(matches.applied).at(-1)).toBe("later");
        expect(matches.overridden).toEqual([]);
        expect(matches.layers.map((layer) => layer.variable)).toEqual(["nav"]);
      }
    });

    it("never reaches a later trigger on a press an earlier trigger takes, but one after a conditional trigger", () => {
      const taken = comboMatches(ctrlE, modelOf(config(profile([ctrlLayer("nav"), ctrlLayer("other"), later]))));
      expect(taken.layers.map((layer) => layer.variable)).toEqual(["nav"]);
      expect(descriptions(taken.overridden)).toEqual(["later"]);

      const model = modelOf(
        config(profile([ctrlLayer("nav", { app: "com.apple.Safari" }), ctrlLayer("other"), later])),
      );
      const reached = comboMatches(ctrlE, model);
      expect(reached.layers.map((layer) => layer.variable)).toEqual(["nav", "other"]);
      expect(descriptions(reached.overridden)).toEqual(["later"]);
    });
  });

  it("has no trigger press for a simlayer, whose key is caught only together with another", () => {
    const symbols = fixture.layers.find((layer) => layer.variable === "symbols")!;
    expect(layerTriggerCombo(symbols, "s")).toBeUndefined();
    expect(matchLayers(query({ key: "s" }), fixture)).toEqual([]);
  });
});

describe("matchSet on the fixture", () => {
  it("lists the 10 Hyper ⌃ bindings and the 15 of the symbols layer", () => {
    expect(matchSet(query({ hyper: true, modifiers: [any("control")] }), fixture)).toHaveLength(10);
    expect(matchSet(query({ layerKey: "s" }), fixture)).toHaveLength(15);
  });

  it("lists exactly the set, not the bindings optional modifiers reach", () => {
    const shift = matchSet(query({ modifiers: [any("shift")] }), fixture).map((binding) => binding.id);
    expect(shift).toEqual(["r11.m1", "r11.m4"]);
  });
});

describe("pressOfSet", () => {
  it("expands hyper in a set id and gives nothing for layers and No modifier", () => {
    expect(pressOfSet("mods:left_command+hyper", hyper)).toEqual(["left_command", ...hyperModifiers]);
    expect(pressOfSet("mods:right_command")).toEqual(["right_command"]);
    expect(pressOfSet("layer:symbols", hyper)).toEqual([]);
    expect(pressOfSet("none", hyper)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import {
  detectHypers,
  detectLayers,
  extractBindings,
  synthesizeDescription,
  type ExtractContext,
} from "../src/lib/bindings";
import { setIdOf } from "../src/lib/format";
import type { Binding, KarabinerConfig, Manipulator, Profile, Rule } from "../src/lib/types";
import {
  frontmostApp,
  hyperModifiers,
  hyperRule,
  layerRule,
  loadFixture,
  manipulator,
  mehConfig,
  mixedSidesRule,
  profile,
  rule,
  rulesOf,
  selectedProfile,
  simlayerRule,
  stressVariant,
  undescribedRule,
  unknownEventsRule,
  withDuplicate,
  withFnAndSimple,
  withoutHyper,
  withSimpleRemap,
} from "./fixtures/synthetic";

const apps = appIndex([
  { name: "Firefox", path: "/Applications/Firefox.app", bundleId: "org.mozilla.firefox" },
  { name: "UTM", path: "/Applications/UTM.app", bundleId: "com.utmapp.UTM" },
]);
const ctx: ExtractContext = { layout: "de", apps };

function extract(source: KarabinerConfig | Profile) {
  const isConfig = (value: KarabinerConfig | Profile): value is KarabinerConfig => "profiles" in value;
  return extractBindings(isConfig(source) ? selectedProfile(source) : source, ctx);
}

function byId(bindings: Binding[], id: string): Binding {
  const binding = bindings.find((b) => b.id === id);
  if (!binding) throw new Error(`no binding ${id}`);
  return binding;
}

describe("extractBindings on the fixture", () => {
  const extraction = extract(loadFixture());
  const { bindings, counts } = extraction;
  const ruleBindings = bindings.filter((b) => b.source === "rule");

  it("folds the 77 simlayer twins: 372 manipulators give 295 rule bindings, plus F6", () => {
    expect(counts).toEqual({
      manipulators: 372,
      twins: 77,
      layerTriggers: 0,
      merged: 0,
      malformed: 0,
      disabledRules: 0,
    });
    expect(ruleBindings).toHaveLength(295);
    expect(bindings).toHaveLength(296);
    const accounted = counts.twins + counts.layerTriggers + counts.merged + counts.malformed + ruleBindings.length;
    expect(accounted).toBe(counts.manipulators);
    expect(extraction.warnings).toEqual([]);
  });

  it("gives every binding a unique id from its rule and manipulator index", () => {
    expect(new Set(bindings.map((b) => b.id)).size).toBe(bindings.length);
    for (const b of ruleBindings) expect(b.id).toBe(`r${b.ruleIndex}.m${b.manipulatorIndex}`);
  });

  it("keeps the variable_if manipulator of each simlayer pair and points the twin at it", () => {
    // Simlayer - dotfiles: e and k, then their twins d+e and d+k.
    expect(extraction.aliases.get("r17.m2")).toBe("r17.m0");
    expect(extraction.aliases.get("r17.m3")).toBe("r17.m1");
    expect(extraction.aliases.size).toBe(77);
    const edit = byId(bindings, "r17.m0");
    expect(edit.manipulator.from?.simultaneous).toBeUndefined();
    expect(edit.manipulator.conditions).toEqual([{ type: "variable_if", name: "dotfiles", value: 1 }]);
    expect(edit.conditions).toEqual([]);
    expect(edit.combo.layer?.variable).toBe("dotfiles");
    expect(edit.combo.key).toEqual({ type: "key_code", code: "e" });
    expect(edit.action).toBe("dots edit");
    expect(bindings.some((b) => b.manipulator.from?.simultaneous)).toBe(false);
    for (const target of extraction.aliases.values()) expect(bindings.some((b) => b.id === target)).toBe(true);
  });

  it("detects the five simlayers and puts 77 bindings on them", () => {
    expect(extraction.layers.map((l) => [l.variable, l.kind, l.keys, l.ruleIndex, l.thresholdMs])).toEqual([
      ["dotfiles", "simlayer", ["d"], 17, 300],
      ["symbols", "simlayer", ["s"], 18, 300],
      ["space fn", "simlayer", ["spacebar"], 19, 300],
      ["settings", "simlayer", ["comma"], 20, 300],
      ["emoji", "simlayer", ["period"], 21, 300],
    ]);
    const perLayer = new Map<string, number>();
    for (const b of bindings)
      if (b.combo.layer) perLayer.set(b.combo.layer.variable, (perLayer.get(b.combo.layer.variable) ?? 0) + 1);
    expect(Object.fromEntries(perLayer)).toEqual({ dotfiles: 2, symbols: 15, "space fn": 20, settings: 6, emoji: 34 });
    // The layer's own condition is gone; the shared Layer object is referenced, not copied.
    for (const b of bindings.filter((b) => b.combo.layer)) {
      expect(b.conditions).toEqual([]);
      expect(extraction.layers).toContain(b.combo.layer);
    }
  });

  it("detects Hyper as caps lock with the four right-side modifiers", () => {
    expect(extraction.hyper).toEqual({
      key: "caps_lock",
      modifiers: hyperModifiers,
      name: "Hyper",
      bindingId: "r0.m0",
    });
  });

  it("adds F6 from fn_function_keys with a generated description", () => {
    const f6 = byId(bindings, "fn.0");
    expect(f6).toMatchObject({
      source: "fn_function_keys",
      ruleIndex: -1,
      manipulatorIndex: 0,
      ruleName: "Function keys",
      description: "sleep the Mac",
      synthesized: true,
      combo: { key: { type: "key_code", code: "f6" }, mandatory: [], optional: ["any"] },
      contexts: [[]],
    });
    expect(f6.device).toBeUndefined();
    expect(f6.manipulator).toEqual({
      type: "basic",
      from: { key_code: "f6", modifiers: { optional: ["any"] } },
      to: [{ software_function: { iokit_power_management_sleep_system: {} } }],
    });
    expect(f6.run.ok).toBe(false);
  });

  it("uses the descriptions of karabiner.json for every rule binding", () => {
    expect(ruleBindings.filter((b) => b.synthesized)).toEqual([]);
    expect(byId(bindings, "r3.m0").ruleName).toBe("omniwm: search");
  });

  it("keeps the UTM condition as the only condition and context", () => {
    const utm = bindings.filter((b) => b.conditions.length > 0);
    expect(utm.map((b) => b.id)).toEqual(["r11.m0", "r11.m1", "r11.m2", "r11.m3", "r11.m4"]);
    for (const b of utm) {
      expect(b.contexts).toEqual([b.conditions]);
      expect(b.conditions[0].type).toBe("frontmost_application_if");
    }
  });

  it("writes the outputs as action text and their kinds as the signature, without layer variables", () => {
    const tab = byId(bindings, "r1.m0");
    expect(tab.action).toBe("to_if_held_down: key mission_control\nto_after_key_up: key tab");
    expect(tab.actionSig).toBe("to_if_held_down:key,to_after_key_up:key");
    expect(byId(bindings, "r12.m0").action).toBe("key command+option+control+shift+f19");
    expect(byId(bindings, "r11.m0").actionSig).toBe("to:key,key");
    expect(byId(bindings, "r3.m0").actionSig).toBe("to:shell");
    for (const b of ruleBindings) {
      for (const layer of extraction.layers) expect(b.action).not.toContain(`set ${layer.variable}=`);
    }
  });

  it("computes the modifier set and the trigger plans of every binding", () => {
    for (const b of bindings) expect(b.setId).toBe(setIdOf(b.combo, extraction.hyper));
    const hyperSet = setIdOf(
      { key: { type: "key_code", code: "a" }, mandatory: hyperModifiers, optional: [] },
      extraction.hyper,
    );
    expect(bindings.filter((b) => b.setId === hyperSet)).toHaveLength(47);
    expect(bindings.filter((b) => !b.run.ok).map((b) => b.id)).toEqual(["r0.m0", "fn.0"]);
  });

  it("finds nothing shadowed and nothing merged", () => {
    expect(bindings.filter((b) => b.shadowedBy)).toEqual([]);
    expect(bindings.filter((b) => b.contexts.length > 1)).toEqual([]);
  });

  it("passes the profile's parameters on", () => {
    expect(extraction.parameters["basic.to_if_held_down_threshold_milliseconds"]).toBe(500);
    expect(extraction.parameters["basic.simultaneous_threshold_milliseconds"]).toBe(50);
  });
});

describe("detectHypers", () => {
  it("doesn't take F19 + ⌘⌥⌃⇧ for Hyper, since f19 is no modifier key", () => {
    const launcher = rulesOf(loadFixture())[12];
    expect(launcher.manipulators![0].to![0]).toEqual({
      key_code: "f19",
      modifiers: ["command", "option", "control", "shift"],
    });
    expect(detectHypers([launcher])).toEqual([]);
  });

  it("names ⌃⌥⇧ Meh", () => {
    expect(detectHypers(rulesOf(mehConfig()))).toEqual([
      {
        key: "caps_lock",
        modifiers: ["right_control", "right_option", "right_shift"],
        name: "Meh",
        ruleIndex: 0,
        manipulatorIndex: 0,
      },
    ]);
  });

  it("finds none without a Hyper rule", () => {
    expect(detectHypers(rulesOf(withoutHyper(loadFixture())))).toEqual([]);
    expect(extract(withoutHyper(loadFixture())).hyper).toBeUndefined();
  });

  it("lists every Hyper-like key, most modifiers first, and makes the one named Hyper the primary", () => {
    const rules = [hyperRule("tab", ["right_control", "right_option", "right_shift"]), hyperRule("caps_lock")];
    expect(detectHypers(rules).map((h) => [h.key, h.name, h.ruleIndex])).toEqual([
      ["caps_lock", "Hyper", 1],
      ["tab", "Meh", 0],
    ]);
    const extraction = extract(profile(rules));
    expect(extraction.hyper?.key).toBe("caps_lock");
    expect(extraction.hypers.map((h) => h.bindingId)).toEqual(["r1.m0", "r0.m0"]);
  });

  it("names ⌘⌥⌃⇧ plus fn Super Hyper and keeps the plain Hyper as the primary", () => {
    const superHyper = hyperRule("right_command", ["left_command", "option", "control", "shift", "fn"]);
    const extraction = extract(profile([superHyper, hyperRule("caps_lock")]));
    expect(extraction.hypers.map((h) => h.name)).toEqual(["Super Hyper", "Hyper"]);
    expect(extraction.hyper?.key).toBe("caps_lock");
  });

  it("stores side-less output modifiers as the left ones, as Karabiner posts them (karabiner.ts toHyper)", () => {
    const rules = [hyperRule("caps_lock", ["left_command", "option", "control", "shift"])];
    expect(detectHypers(rules)[0]).toMatchObject({
      name: "Hyper",
      modifiers: ["left_command", "left_option", "left_control", "left_shift"],
    });
  });

  it("counts two keys that give the same modifiers once", () => {
    expect(detectHypers([hyperRule("caps_lock"), hyperRule("f18")]).map((h) => h.key)).toEqual(["caps_lock"]);
  });

  it("names any other set after its key, in the layout's labels", () => {
    const rules = [hyperRule("y", ["left_command", "left_option", "left_shift"])];
    expect(detectHypers(rules, "de")[0].name).toBe("Z");
    expect(detectHypers(rules, "us")[0].name).toBe("Y");
  });

  it("ignores disabled rules and outputs with two modifiers of one kind", () => {
    expect(detectHypers([{ ...hyperRule(), enabled: false }])).toEqual([]);
    expect(detectHypers([hyperRule("caps_lock", ["left_command", "right_command", "left_shift"])])).toEqual([]);
  });
});

describe("detectLayers", () => {
  it("collects every trigger key of a simlayer and its threshold", () => {
    const a = simlayerRule("nav", "a", [{ key: "h", send: ["left_arrow"], description: "left" }], 200);
    const b = simlayerRule("nav", "b", [{ key: "l", send: ["right_arrow"], description: "right" }]);
    expect(detectLayers([a, b])).toEqual([
      {
        variable: "nav",
        on: 1,
        kind: "simlayer",
        keys: ["a", "b"],
        optionalModifiers: ["any"],
        triggers: [
          { key: "a", ruleIndex: 0, manipulatorIndex: 1 },
          { key: "b", ruleIndex: 1, manipulatorIndex: 1 },
        ],
        ruleIndex: 0,
        thresholdMs: 200,
      },
    ]);
  });

  it("finds karabiner.ts layer() variables and ignores its __layer bookkeeping", () => {
    const layers = detectLayers([layerRule("nav", "tab", [{ key: "1", shell: "echo 1", description: "one" }])]);
    expect(layers).toEqual([
      {
        variable: "nav",
        on: 1,
        kind: "layer",
        keys: ["tab"],
        optionalModifiers: ["any"],
        triggers: [{ key: "tab", ruleIndex: 0, manipulatorIndex: 0 }],
        ruleIndex: 0,
      },
    ]);
  });

  it("doesn't count a variable that is set but never set back", () => {
    const sticky = rule("modes", [
      { key: "m", to: [{ set_variable: { name: "mode", value: 1 } }], description: "mode on" },
    ]);
    expect(detectLayers([sticky])).toEqual([]);
  });

  it("keeps the mandatory modifiers of a karabiner.ts hyperLayer() trigger", () => {
    const rule = layerRule("open", "o", [{ key: "g", shell: "open https://github.com", description: "github" }]);
    rule.manipulators![0].from!.modifiers = { mandatory: ["command", "option", "control", "shift"] };
    expect(detectLayers([rule])).toEqual([
      {
        variable: "open",
        on: 1,
        kind: "layer",
        keys: ["o"],
        modifiers: ["command", "option", "control", "shift"],
        triggers: [{ key: "o", ruleIndex: 0, manipulatorIndex: 0 }],
        ruleIndex: 0,
      },
    ]);
  });

  it("keeps the optional modifiers of a trigger, which turn the layer on with them held", () => {
    const rule = layerRule("nav", "q", [{ key: "h", shell: "echo h", description: "left" }]);
    rule.manipulators![0].from!.modifiers = { optional: ["shift", "command"] };
    expect(detectLayers([rule])[0].optionalModifiers).toEqual(["shift", "command"]);
    rule.manipulators![0].from!.modifiers = {};
    expect(detectLayers([rule])[0].optionalModifiers).toBeUndefined();
  });

  it("takes keys held together without a variable_if partner as one trigger (karabiner.ts duoLayer)", () => {
    expect(detectLayers([duoLayerRule()])).toEqual([
      {
        variable: "nav",
        on: 1,
        kind: "together",
        keys: ["f", "d"],
        optionalModifiers: ["any"],
        triggers: [
          { key: "f", ruleIndex: 0, manipulatorIndex: 0 },
          { key: "d", ruleIndex: 0, manipulatorIndex: 0 },
        ],
        ruleIndex: 0,
        thresholdMs: 200,
      },
    ]);
  });

  it("keeps a trigger's own conditions as the context it runs in, without the guards karabiner.ts adds", () => {
    // karabiner.ts layer("e", "nav").condition(ifApp("Safari")) copies the app condition onto the trigger.
    const nav = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
    const mode = { type: "variable_unless", name: "mode", value: 1 };
    nav.manipulators![0].conditions!.push(frontmostApp("com.apple.Safari"), mode);
    expect(detectLayers([nav])[0].triggers).toEqual([
      { key: "e", ruleIndex: 0, manipulatorIndex: 0, conditions: [frontmostApp("com.apple.Safari"), mode] },
    ]);
  });

  it("gives a layer whose trigger needs another layer on that layer as its parent (mxstbr's sublayers)", () => {
    const [hyper, sublayer] = detectLayers(sublayerRules());
    expect(hyper).toMatchObject({ variable: "hyper", keys: ["caps_lock"], kind: "layer" });
    expect(sublayer).toMatchObject({ variable: "hyper_sublayer_o", keys: ["o"], parent: hyper });
    expect(hyper.parent).toBeUndefined();
  });

  it("keeps the first value a variable turns on and leaves keys that set another value out", () => {
    const toggle = (key: string, value: number): Manipulator => ({
      type: "basic",
      from: { key_code: key },
      to: [{ set_variable: { name: "mode", value } }],
      to_after_key_up: [{ set_variable: { name: "mode", value: 0 } }],
    });
    const layers = detectLayers([rule("modes", [toggle("a", 1), toggle("b", 2)])]);
    expect(layers).toEqual([
      {
        variable: "mode",
        on: 1,
        kind: "layer",
        keys: ["a"],
        triggers: [{ key: "a", ruleIndex: 0, manipulatorIndex: 0 }],
        ruleIndex: 0,
      },
    ]);
  });
});

/** karabiner.ts duoLayer("f", "d", "nav") with one binding: F and D held together turn nav on. */
function duoLayerRule(): Rule {
  return rule("DuoLayer nav", [
    {
      type: "basic",
      from: {
        simultaneous: [{ key_code: "f" }, { key_code: "d" }],
        simultaneous_options: { to_after_key_up: [{ set_variable: { name: "nav", value: 0 } }] },
        modifiers: { optional: ["any"] },
      },
      parameters: { "basic.simultaneous_threshold_milliseconds": 200 },
      conditions: [{ type: "variable_unless", name: "nav", value: 1 }],
      to: [{ set_variable: { name: "nav", value: 1 } }],
    },
    { key: "h", send: ["left_arrow"], layer: "nav", description: "left" },
  ]);
}

/** mxstbr's Hyper sublayers: caps lock turns on `hyper`, and O within it turns on the O sublayer. */
function sublayerRules(): Rule[] {
  const hold = (key: string, variable: string, conditions: Manipulator["conditions"]): Manipulator => ({
    type: "basic",
    from: { key_code: key, modifiers: { optional: ["any"] } },
    to: [{ set_variable: { name: variable, value: 1 } }],
    to_after_key_up: [{ set_variable: { name: variable, value: 0 } }],
    ...(conditions ? { conditions } : {}),
  });
  return [
    rule("Hyper Key", [{ ...hold("caps_lock", "hyper", undefined), to_if_alone: [{ key_code: "escape" }] }]),
    rule("Hyper Key sublayer o", [
      hold("o", "hyper_sublayer_o", [
        { type: "variable_if", name: "hyper_sublayer_w", value: 0 },
        { type: "variable_if", name: "hyper", value: 1 },
      ]),
      { key: "s", optional: ["any"], shell: "open -a 'Safari.app'", layer: "hyper_sublayer_o", description: "Safari" },
    ]),
    rule("Hyper Key sublayer w", [
      hold("w", "hyper_sublayer_w", [
        { type: "variable_if", name: "hyper_sublayer_o", value: 0 },
        { type: "variable_if", name: "hyper", value: 1 },
      ]),
    ]),
  ];
}

describe("layers and chords", () => {
  it("drops a layer() trigger that only switches the layer (variant G without a tap key)", () => {
    const specs = ["1", "2", "3"].map((n) => ({
      key: n,
      shell: `open -u 'https://example.com/${n}'`,
      description: `open bookmark ${n}`,
    }));
    const { bindings, counts, layers } = extract(profile([layerRule("nav", "tab", specs)]));
    expect(counts.layerTriggers).toBe(1);
    expect(bindings.map((b) => b.id)).toEqual(["r0.m1", "r0.m2", "r0.m3"]);
    expect(bindings.every((b) => b.combo.layer === layers[0] && b.conditions.length === 0)).toBe(true);
  });

  it("keeps a layer() trigger that types a key when tapped (variant G)", () => {
    const { config, touched } = stressVariant("G");
    const extraction = extract(config);
    const ruleIndex = rulesOf(config).findIndex((r) => r.description === touched[0]);
    const trigger = byId(extraction.bindings, `r${ruleIndex}.m0`);
    expect(trigger).toMatchObject({
      description: "tap for ⇥, hold for the nav layer",
      synthesized: true,
      conditions: [],
      combo: { key: { type: "key_code", code: "tab" }, mandatory: [], optional: ["any"] },
      action: "to_if_alone: key tab",
      actionSig: "to_if_alone:key",
    });
    expect(trigger.combo.layer).toBeUndefined();
    expect(trigger.run.ok && trigger.run.plans.map((p) => p.title)).toEqual(["Trigger Tap"]);
    // The mission control rule takes a bare tab first, but the trigger also fires with modifiers held.
    expect(trigger.shadowedBy).toBeUndefined();
    const bookmarks = extraction.bindings.filter((b) => b.ruleIndex === ruleIndex && b.combo.layer);
    expect(bookmarks.map((b) => b.description)).toEqual(
      [1, 2, 3].map((n) => `open bookmark ${n} in the default browser`),
    );
    expect(bookmarks.every((b) => b.combo.layer?.kind === "layer" && b.combo.layer.keys[0] === "tab")).toBe(true);
  });

  it("keeps a simultaneous press without a partner as a chord", () => {
    const { bindings } = extract(profile([rule("chords", [{ key: "j+k", send: ["escape"], description: "escape" }])]));
    expect(bindings).toHaveLength(1);
    expect(bindings[0].combo).toEqual({
      key: { type: "simultaneous", codes: ["j", "k"] },
      mandatory: [],
      optional: [],
    });
  });

  it("keeps a simlayer twin whose key has no variable_if partner as a chord", () => {
    const layer = simlayerRule("nav", "a", [{ key: "h", send: ["left_arrow"], description: "left" }]);
    layer.manipulators!.shift();
    const { bindings, counts } = extract(profile([layer]));
    expect(counts.twins).toBe(0);
    expect(bindings[0].combo.key).toEqual({ type: "simultaneous", codes: ["a", "h"] });
    expect(bindings[0].action).toBe("key left_arrow");
  });

  it("finds a twin's partner in another rule", () => {
    const layer = simlayerRule("nav", "a", [{ key: "h", send: ["left_arrow"], description: "left" }]);
    const partner = layer.manipulators!.shift()!;
    const { bindings, counts } = extract(profile([layer, rule("elsewhere", [partner])]));
    expect(counts.twins).toBe(1);
    expect(bindings.map((b) => b.id)).toEqual(["r1.m0"]);
  });
});

describe("merging the same binding in several apps", () => {
  it("merges copies that differ only in their condition values (variant B)", () => {
    const { config, touched } = stressVariant("B");
    const extraction = extract(config);
    const ruleIndex = rulesOf(config).findIndex((r) => r.description === touched[0]);
    const tabs = extraction.bindings.filter((b) => b.ruleIndex === ruleIndex);
    expect(tabs.map((b) => b.description)).toEqual([
      ...[1, 2, 3, 4, 5].map((n) => `select tab ${n} in the browser in front`),
      "select the last tab in the browser in front",
      "close the tab",
    ]);
    const close = tabs[6];
    expect(close.contexts).toEqual([[frontmostApp("com.apple.Safari")], [frontmostApp("com.google.Chrome")]]);
    expect(close.conditions).toEqual(close.contexts[0]);
    expect(extraction.counts.merged).toBe(1);
    expect(extraction.aliases.get(`r${ruleIndex}.m7`)).toBe(close.id);
    expect(close.shadowedBy).toBeUndefined();
  });

  it("doesn't merge exact copies, so the later one is shadowed", () => {
    const copy = {
      key: "w",
      mods: ["left_command"],
      send: ["left_command+w"],
      description: "close",
      app: "com.apple.Safari",
    };
    const { bindings, counts } = extract(profile([rule("dups", [copy, copy])]));
    expect(counts.merged).toBe(0);
    expect(bindings.map((b) => [b.id, b.shadowedBy])).toEqual([
      ["r0.m0", undefined],
      ["r0.m1", "r0.m0"],
    ]);
  });

  it("keeps a copy in another app apart when a layer trigger between them takes its press", () => {
    // The trigger types nothing when tapped, so it is no binding, but Karabiner runs it for ⌃ E in Mail.
    const copy = (app: string) => ({
      key: "e",
      mods: ["left_control"],
      send: ["left_command+x"],
      description: "x",
      app,
    });
    const nav = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
    nav.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
    const [trigger, navK] = nav.manipulators!;
    const { bindings, counts } = extract(
      profile([rule("one rule", [copy("com.apple.Safari"), trigger, navK, copy("com.apple.mail")])]),
    );
    expect(counts.merged).toBe(0);
    expect(bindings.map((b) => [b.id, b.contexts.length, b.shadowedBy])).toEqual([
      ["r0.m0", 1, undefined],
      ["r0.m2", 1, undefined],
      ["r0.m3", 1, "r0.m1"],
    ]);
  });
});

describe("shadowedBy", () => {
  it("marks a later binding with the same press as shadowed by the first one", () => {
    const config = withDuplicate(loadFixture());
    const { bindings } = extract(config);
    const last = rulesOf(config).length - 1;
    expect(byId(bindings, `r${last}.m0`).shadowedBy).toBe("r5.m6");
    expect(byId(bindings, `r${last}.m1`).shadowedBy).toBe("r5.m6");
    expect(byId(bindings, "r5.m6").shadowedBy).toBeUndefined();
  });

  it("lets an earlier binding without conditions shadow a later one with conditions, not the other way round", () => {
    const { bindings } = extract(
      profile([
        rule("first", [{ key: "q", mods: ["left_command"], shell: "echo any", description: "anywhere" }]),
        rule("second", [
          { key: "q", mods: ["left_command"], shell: "echo utm", description: "in UTM", app: "com.utmapp.UTM" },
          { key: "x", mods: ["left_command"], shell: "echo utm", description: "x in UTM", app: "com.utmapp.UTM" },
          { key: "x", mods: ["left_command"], shell: "echo any", description: "x anywhere" },
          {
            key: "x",
            mods: ["left_command"],
            shell: "echo ff",
            description: "x in Firefox",
            app: "org.mozilla.firefox",
          },
        ]),
      ]),
    );
    expect(bindings.map((b) => [b.id, b.shadowedBy])).toEqual([
      ["r0.m0", undefined],
      ["r1.m0", "r0.m0"],
      ["r1.m1", undefined],
      ["r1.m2", undefined],
      ["r1.m3", "r1.m2"],
    ]);
  });

  it("shadows only when the earlier binding accepts every optional modifier of the later one", () => {
    const tab = (optional?: string[]) => ({ key: "tab", optional, send: ["escape"], description: "tab" });
    const shadowed = (first?: string[], second?: string[]) =>
      extract(profile([rule("r", [tab(first), tab(second)])])).bindings[1].shadowedBy;
    expect(shadowed(undefined, ["any"])).toBeUndefined();
    expect(shadowed(["any"], ["any"])).toBe("r0.m0");
    expect(shadowed(["any"], undefined)).toBe("r0.m0");
    expect(shadowed(["shift"], ["left_shift"])).toBe("r0.m0");
    expect(shadowed(["left_shift"], ["shift"])).toBeUndefined();
  });

  it("shadows a merged binding only when every one of its contexts is taken", () => {
    const safari = {
      key: "w",
      mods: ["left_command"],
      send: ["left_command+w"],
      description: "close",
      app: "com.apple.Safari",
    };
    const chrome = { ...safari, app: "com.google.Chrome" };
    const partly = extract(profile([rule("a", [safari]), rule("b", [safari, chrome])])).bindings;
    expect(partly.map((b) => [b.id, b.contexts.length, b.shadowedBy])).toEqual([
      ["r0.m0", 1, undefined],
      ["r1.m0", 2, undefined],
    ]);
    const fully = extract(profile([rule("a", [safari, chrome]), rule("b", [chrome, safari])])).bindings;
    expect(fully.map((b) => [b.id, b.shadowedBy])).toEqual([
      ["r0.m0", undefined],
      ["r1.m0", "r0.m0"],
    ]);
  });

  it("shadows the rule bindings on a key that a simple modification of the profile remaps", () => {
    const { bindings } = extract(withSimpleRemap(loadFixture(), "non_us_backslash", "escape"));
    const shadowed = bindings.filter((b) => b.shadowedBy).map((b) => [b.id, b.shadowedBy]);
    expect(shadowed).toEqual([
      ["r6.m78", "simple.0"],
      ["r11.m0", "simple.0"],
      ["r11.m1", "simple.0"],
    ]);
  });

  it("doesn't let a device's simple modification shadow anything", () => {
    const { bindings } = extract(withFnAndSimple(loadFixture()));
    expect(bindings.filter((b) => b.shadowedBy)).toEqual([]);
  });

  it("doesn't let bindings without a key shadow each other", () => {
    const odd = unknownEventsRule();
    odd.manipulators!.push(odd.manipulators![5]);
    const keyless = extract(profile([odd])).bindings.filter((b) => b.combo.key.type === "none");
    expect(keyless.map((b) => b.shadowedBy)).toEqual([undefined, undefined, undefined]);
  });

  it("lets an earlier any-key binding shadow the keys it catches", () => {
    const { bindings } = extract(profile([unknownEventsRule()]));
    // `any: key_code` without modifiers takes a bare F13 first, but neither a media key nor a mouse button.
    expect(bindings.filter((b) => b.shadowedBy).map((b) => [b.id, b.shadowedBy])).toEqual([["r0.m3", "r0.m0"]]);
  });
});

describe("shadowedBy follows Karabiner's first match", () => {
  const shadows = (...rules: Rule[]) =>
    extract(profile(rules))
      .bindings.filter((b) => b.shadowedBy)
      .map((b) => [b.id, b.shadowedBy]);

  it("lets an earlier binding with optional any take a press with more modifiers", () => {
    expect(
      shadows(
        rule("a", [{ key: "a", optional: ["any"], shell: "echo a", description: "a" }]),
        rule("b", [{ key: "a", mods: ["left_command"], shell: "echo b", description: "b" }]),
      ),
    ).toEqual([["r1.m0", "r0.m0"]]);
  });

  it("lets a side-less modifier take both sides, but not one side take the side-less one", () => {
    const one = (mods: string[], description: string) => ({ key: "a", mods, shell: "echo", description });
    expect(shadows(rule("a", [one(["command"], "any ⌘")]), rule("b", [one(["left_command"], "left ⌘")]))).toEqual([
      ["r1.m0", "r0.m0"],
    ]);
    expect(shadows(rule("a", [one(["left_command"], "left ⌘")]), rule("b", [one(["command"], "any ⌘")]))).toEqual([]);
    // Together, the left and the right binding take both presses of a later side-less one.
    expect(
      shadows(
        rule("a", [one(["left_command"], "left ⌘"), one(["right_command"], "right ⌘")]),
        rule("b", [one(["command"], "any ⌘")]),
      ),
    ).toEqual([["r1.m0", "r0.m0"]]);
  });

  it("lets an optional modifier of an earlier binding take a later binding that makes it mandatory", () => {
    expect(
      shadows(
        rule("a", [{ key: "a", mods: ["left_command"], optional: ["shift"], shell: "echo a", description: "a" }]),
        rule("b", [{ key: "a", mods: ["left_command", "left_shift"], shell: "echo b", description: "b" }]),
      ),
    ).toEqual([["r1.m0", "r0.m0"]]);
  });

  it("lets earlier conditions that are a subset of the later ones shadow it, in any order", () => {
    const mode = { type: "variable_if", name: "mode", value: 1 };
    expect(
      shadows(
        rule("a", [{ key: "a", conditions: [mode], shell: "echo a", description: "a" }]),
        rule("b", [
          {
            key: "a",
            conditions: [{ ...frontmostApp("com.apple.Safari"), description: "Safari" }, { ...mode }],
            shell: "echo b",
            description: "b",
          },
        ]),
      ),
    ).toEqual([["r1.m0", "r0.m0"]]);
  });

  it("lets an earlier binding outside layers shadow a layer binding on its key", () => {
    const plain = rule("plain", [{ key: "k", optional: ["any"], shell: "echo k", description: "k anywhere" }]);
    const nav = layerRule("nav", "tab", [{ key: "k", shell: "echo nav", description: "k in nav" }]);
    expect(shadows(plain, nav)).toEqual([["r1.m1", "r0.m0"]]);
    expect(shadows(nav, plain)).toEqual([]);
  });

  it("never lets a binding outside layers shadow a simlayer binding, whose keys its twin catches together", () => {
    const plain = rule("plain", [{ key: "k", optional: ["any"], shell: "echo k", description: "k anywhere" }]);
    const symbols = simlayerRule("symbols", "s", [{ key: "k", optional: [], shell: "echo s", description: "k in s" }]);
    expect(shadows(plain, symbols)).toEqual([]);
  });

  describe("a layer whose every trigger an earlier binding takes", () => {
    const hyper = ["command", "option", "control", "shift"];
    const mail = rule("mail", [{ key: "m", mods: hyper, shell: "open -a Mail", description: "Mail" }]);
    const mailLayer = () => {
      const layer = layerRule("mail", "m", [
        { key: "p", shell: "echo p", description: "previous" },
        { key: "n", shell: "echo n", description: "next" },
      ]);
      layer.manipulators![0].from = { key_code: "m", modifiers: { mandatory: hyper } };
      return layer;
    };

    it("never turns on: its bindings are shadowed by the binding that takes the trigger", () => {
      const { layers } = extract(profile([mail, mailLayer()]));
      expect(layers[0].takenBy).toBe("r0.m0");
      expect(shadows(mail, mailLayer())).toEqual([
        ["r1.m1", "r0.m0"],
        ["r1.m2", "r0.m0"],
      ]);
    });

    it("turns on when the trigger comes first, or the earlier binding needs a condition", () => {
      // Its bindings stay, but the trigger now takes Hyper M first, so Mail is the one that never runs.
      expect(shadows(mailLayer(), mail)).toEqual([["r1.m0", "r0.m0"]]);
      expect(extract(profile([mailLayer(), mail])).layers[0].takenBy).toBeUndefined();
      const inMail = rule("mail", [
        { key: "m", mods: hyper, app: "com.apple.mail", shell: "echo", description: "only in Mail" },
      ]);
      expect(shadows(inMail, mailLayer())).toEqual([]);
    });

    it("never turns on when a simple modification of the profile remaps its key", () => {
      const remap = { simple_modifications: [{ from: { key_code: "m" }, to: [{ key_code: "n" }] }] };
      const { layers, bindings } = extract(profile([mailLayer()], remap));
      expect(layers[0].takenBy).toBe("simple.0");
      expect(bindings.filter((b) => b.combo.layer).every((b) => b.shadowedBy === "simple.0")).toBe(true);
    });
  });

  describe("a layer trigger that types nothing when tapped", () => {
    // No binding of its own, but Karabiner runs it for ⌃ E before anything after it in rule order.
    const nav = () => {
      const layer = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
      layer.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
      return layer;
    };
    const later = rule("later", [{ key: "e", mods: ["left_control"], shell: "echo later", description: "later" }]);

    it("takes the press of a later binding, which names the trigger's manipulator", () => {
      expect(shadows(nav(), later)).toEqual([["r1.m0", "r0.m0"]]);
    });

    it("takes no press made under another layer, since karabiner.ts guards it against other layers", () => {
      const other = layerRule("other", "tab", [
        { key: "e", mods: ["left_control"], shell: "echo other", description: "other" },
      ]);
      expect(shadows(nav(), other)).toEqual([]);
    });

    it("takes a press only in the contexts its own conditions allow, ignoring karabiner.ts's guards", () => {
      const inSafari = nav();
      inSafari.manipulators![0].conditions!.push(frontmostApp("com.apple.Safari"));
      // Outside Safari the trigger never runs, so Karabiner runs the later binding there.
      expect(shadows(inSafari, later)).toEqual([]);
      const laterInSafari = rule("later", [
        { key: "e", mods: ["left_control"], app: "com.apple.Safari", shell: "echo later", description: "later" },
      ]);
      expect(shadows(inSafari, laterInSafari)).toEqual([["r1.m0", "r0.m0"]]);
    });

    it("never turns its layer on when an earlier binding takes its press wherever it runs", () => {
      const first = rule("first", [
        { key: "e", mods: ["left_control"], app: "com.apple.Safari", shell: "echo", description: "first" },
      ]);
      const inSafari = nav();
      inSafari.manipulators![0].conditions!.push(frontmostApp("com.apple.Safari"));
      const { layers, bindings } = extract(profile([first, inSafari]));
      expect(layers[0].takenBy).toBe("r0.m0");
      expect(byId(bindings, "r1.m1").shadowedBy).toBe("r0.m0");
      // A trigger that runs in every app still turns the layer on outside Safari.
      expect(extract(profile([first, nav()])).layers[0].takenBy).toBeUndefined();
    });

    it("keeps a later layer whose only trigger is on the same press from ever turning on", () => {
      const other = layerRule("other", "e", [{ key: "j", shell: "echo j", description: "other j" }]);
      other.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
      const { layers, bindings } = extract(profile([nav(), other, later]));
      expect(layers.map((layer) => [layer.variable, layer.takenBy])).toEqual([
        ["nav", undefined],
        ["other", "r0.m0"],
      ]);
      expect(bindings.filter((b) => b.shadowedBy).map((b) => [b.id, b.shadowedBy])).toEqual([
        ["r1.m1", "r0.m0"],
        ["r2.m0", "r0.m0"],
      ]);
    });

    it("takes nothing when a remap of its key takes its press first", () => {
      const remap = { simple_modifications: [{ from: { key_code: "e" }, to: [{ key_code: "f" }] }] };
      expect(byId(extract(profile([nav(), later], remap)).bindings, "r1.m0").shadowedBy).toBe("simple.0");
    });
  });

  it("shadows a later Hyper binding that an earlier one with optional any takes (right-side Hyper)", () => {
    expect(
      shadows(
        hyperRule(),
        rule("a", [{ key: "f", mods: ["hyper"], optional: ["any"], shell: "open -a Firefox", description: "f" }]),
        rule("b", [{ key: "f", mods: ["hyper", "left_command"], shell: "open -a Finder", description: "f" }]),
      ),
    ).toEqual([["r2.m0", "r1.m0"]]);
  });

  it("keeps a copy in another app apart when a binding between them takes its press", () => {
    const command1 = (app: string, shell: string, description: string) => ({
      key: "1",
      mods: ["left_command"],
      shell,
      description,
      app,
    });
    const { bindings } = extract(
      profile([
        rule("tabs", [
          command1("com.apple.Safari", "echo same", "do it"),
          command1("com.google.Chrome", "echo other", "chrome only thing"),
          command1("com.google.Chrome", "echo same", "do it"),
        ]),
      ]),
    );
    expect(bindings.map((b) => [b.id, b.contexts.length, b.shadowedBy])).toEqual([
      ["r0.m0", 1, undefined],
      ["r0.m1", 1, undefined],
      ["r0.m2", 1, "r0.m1"],
    ]);
  });
});

describe("function keys and simple modifications", () => {
  const { bindings } = extract(withFnAndSimple(loadFixture()));
  const extras = bindings.filter((b) => b.source !== "rule");

  it("adds those of the profile and of each device not ignored, function keys first", () => {
    expect(extras.map((b) => [b.id, b.source, b.ruleName, b.device, b.description])).toEqual([
      ["fn.0", "fn_function_keys", "Function keys", undefined, "sleep the Mac"],
      ["dev1.fn.0", "fn_function_keys", "Function keys", "1133:45091", "F1 acts as 🔅"],
      ["simple.0", "simple_modifications", "Simple modifications", undefined, "F13 acts as F14"],
      ["dev0.simple.0", "simple_modifications", "Simple modifications", "1133:50475", "⇪ acts as ⎋"],
    ]);
    expect(extras.every((b) => b.ruleIndex === -1 && b.synthesized && b.conditions.length === 0)).toBe(true);
  });

  it("gives each one a synthetic manipulator the trigger engine can plan, which is also its original", () => {
    const caps = byId(bindings, "dev0.simple.0");
    expect(caps.manipulator).toEqual({
      type: "basic",
      from: { key_code: "caps_lock", modifiers: { optional: ["any"] } },
      to: [{ key_code: "escape" }],
    });
    expect(caps.original).toBe(caps.manipulator);
    expect(caps.combo).toEqual({ key: { type: "key_code", code: "caps_lock" }, mandatory: [], optional: ["any"] });
    expect(caps.run.ok).toBe(true);
    expect(caps.action).toBe("key escape");
  });

  it("names a device without a product by its vendor", () => {
    const config = loadFixture();
    selectedProfile(config).devices![2].simple_modifications = [{ from: { key_code: "a" }, to: [{ key_code: "b" }] }];
    expect(byId(extract(config).bindings, "dev2.simple.0").device).toBe("2007:*");
  });

  it("reads the old object form of simple modifications and skips entries without a key", () => {
    const old = profile([], { simple_modifications: { caps_lock: "escape" } as never });
    expect(extract(old).bindings.map((b) => [b.id, b.description])).toEqual([["simple.0", "⇪ acts as ⎋"]]);
    const broken = extract(profile([], { fn_function_keys: [{ to: [{ key_code: "a" }] }] }));
    expect(broken.bindings).toEqual([]);
    expect(broken.warnings).toEqual(["Function keys: entry 1 has no key."]);
  });
});

describe("other keys and events", () => {
  it("makes a binding of every manipulator, whatever its from or output", () => {
    const { bindings, warnings } = extract(profile([unknownEventsRule()]));
    expect(warnings).toEqual([]);
    expect(bindings.map((b) => b.combo.key)).toEqual([
      { type: "any", code: "key_code" },
      { type: "consumer_key_code", code: "volume_increment" },
      { type: "pointing_button", code: "button4" },
      { type: "key_code", code: "f13" },
      { type: "none", reason: "a mouse_motion_to_scroll manipulator has no key" },
      { type: "none", reason: "it names no key to press" },
    ]);
    expect(bindings[3].actionSig).toBe("to:future_event");
    expect(bindings[3].run.ok).toBe(false);
    expect(bindings[4].actionSig).toBe("mouse_motion_to_scroll");
    expect(bindings[4].run.ok).toBe(false);
  });

  it("keeps mixed and right-only modifier sides as they are", () => {
    const { bindings } = extract(profile([mixedSidesRule()]));
    expect(bindings.map((b) => b.combo.mandatory)).toEqual([
      ["left_option", "right_command"],
      ["right_option", "right_command"],
    ]);
  });

  it("skips disabled rules but keeps the indexes of the others", () => {
    const config = loadFixture();
    rulesOf(config)[3].enabled = false;
    const { bindings, counts } = extract(config);
    expect(counts.disabledRules).toBe(1);
    expect(bindings.some((b) => b.ruleIndex === 3)).toBe(false);
    expect(byId(bindings, "r5.m0").ruleName).toBe("omniwm: app management");
    expect(bindings).toHaveLength(294);
  });

  it("skips entries that aren't manipulators, with a warning", () => {
    const broken = rule("broken", [{ key: "a", shell: "echo a", description: "a" }]);
    broken.manipulators!.unshift("nonsense" as never);
    const { bindings, counts, warnings } = extract(profile([broken]));
    expect(bindings.map((b) => b.id)).toEqual(["r0.m1"]);
    expect(counts.malformed).toBe(1);
    expect(warnings).toEqual(["“broken”: manipulator 1 isn't an object and was skipped."]);
  });

  it("names a rule without a description by its position, and one with blanks around its name by the name", () => {
    const one = manipulator({ key: "a", shell: "true", description: "a" });
    expect(extract(profile([{ manipulators: [one] }])).bindings[0].ruleName).toBe("Rule 1");
    expect(extract(profile([{ description: "  ", manipulators: [one] }])).bindings[0].ruleName).toBe("Rule 1");
    expect(extract(profile([{ description: " Tabs ", manipulators: [one] }])).bindings[0].ruleName).toBe("Tabs");
  });

  it("returns nothing for a profile without rules", () => {
    expect(extract({ name: "x" }).bindings).toEqual([]);
  });
});

describe("synthesizeDescription", () => {
  it("describes each output kind of an undescribed manipulator", () => {
    const { bindings } = extract(profile([undescribedRule()]));
    expect(bindings.map((b) => b.description)).toEqual([
      "run omniwmctl command focus left",
      "send ⌥ 5",
      "open Firefox",
      "open Firefox",
      "paste “❤️”",
      "open https://example.com/a",
      "turn on mode",
      "open Firefox",
      "tap for ⎋; hold for ⌃",
      "sleep the Mac",
    ]);
    expect(bindings.every((b) => b.synthesized)).toBe(true);
  });

  it("drops the variable prefix and the executable's folders, and cuts long or multi-line commands", () => {
    const describe = (shell: string) => synthesizeDescription(manipulator({ key: "a", shell }), ctx);
    expect(describe("OMNIWM_X='1' OMNIWM_Y='2' ~/.config/omniwm/helper/omniwm-helper summon 3")).toBe(
      "run omniwm-helper summon 3",
    );
    expect(describe("echo one\necho two")).toBe("run echo one …");
    const long = describe(`echo ${"x".repeat(100)}`);
    expect(long.endsWith("…")).toBe(true);
    expect(long.length).toBeLessThanOrEqual("run ".length + 80);
    expect(describe("open -g -u 'tinycast://extensions/lonetis/karabiner-shortcuts/search-shortcuts'")).toBe(
      "open tinycast://extensions/lonetis/karabiner-shortcuts/search-shortcuts",
    );
    expect(describe("open -b 'com.example.unknown'")).toBe("open com.example.unknown");
    expect(describe("open '/Applications/Visual Studio Code.app'")).toBe("open Visual Studio Code");
  });

  it("reads quoted pieces of one shell word as the shell does (karabiner.ts toApp)", () => {
    const describe = (shell: string) => synthesizeDescription(manipulator({ key: "a", shell }), ctx);
    expect(describe(`open -a "Firefox".app`)).toBe("open Firefox");
    expect(describe(`open -a "Visual Studio Code".app`)).toBe("open Visual Studio Code");
    expect(describe(`open -b "org.mozilla."'firefox'`)).toBe("open Firefox");
    expect(describe(`open "/Applications/Visual Studio Code".app`)).toBe("open Visual Studio Code");
  });

  it("treats karabiner.ts's internal __ descriptions as none (mapDoubleTap)", () => {
    const helper = manipulator({
      key: "q",
      mods: ["command"],
      send: ["command+q"],
      description: "__support__manipulator",
    });
    const described = { ...helper, description: "quit the app__support__manipulator" };
    const [binding, own] = extract(profile([rule("tap twice", [helper, described])])).bindings;
    expect(binding).toMatchObject({ description: "send ⌘ Q", synthesized: true });
    expect(own).toMatchObject({ description: "quit the app", synthesized: false });
  });

  it("describes key-up, variables and modifier-only outputs", () => {
    const tab = manipulator({ key: "tab", extra: { to_after_key_up: [{ key_code: "tab" }] } });
    expect(synthesizeDescription(tab, ctx)).toBe("send ⇥ when the key comes up");
    const off = manipulator({ key: "a", to: [{ set_variable: { name: "mode", value: 0 } }] });
    expect(synthesizeDescription(off, ctx)).toBe("turn off mode");
    const hyper = { ...hyperRule().manipulators![0], description: undefined };
    expect(synthesizeDescription(hyper, ctx)).toBe("send right ⌃⌥⇧⌘");
    // Mixed sides read as the tags write them.
    const mixed = manipulator({ key: "a", to: [{ key_code: "left_command", modifiers: ["right_option"] }] });
    expect(synthesizeDescription(mixed, ctx)).toBe("send R⌥⌘");
    expect(synthesizeDescription(manipulator({ key: "a" }), ctx)).toBe("do nothing");
    expect(synthesizeDescription({ type: "mouse_motion_to_scroll" }, ctx)).toBe("mouse motion to scroll manipulator");
  });

  it("describes simple modifications as the key they become", () => {
    expect(synthesizeDescription({ from: { key_code: "caps_lock" }, to: [{ key_code: "escape" }] }, ctx)).toBe(
      "⇪ acts as ⎋",
    );
    expect(synthesizeDescription({ from: { key_code: "caps_lock" }, to: [{ key_code: "vk_none" }] }, ctx)).toBe(
      "⇪ is disabled",
    );
    expect(
      synthesizeDescription(
        { from: { key_code: "f6" }, to: [{ software_function: { iokit_power_management_sleep_system: {} } }] },
        ctx,
      ),
    ).toBe("sleep the Mac");
  });
});

describe("malformed but parseable manipulators", () => {
  const good = manipulator({ key: "a", shell: "echo hi", description: "say hi" });
  const bindingsOf = (...manipulators: unknown[]) =>
    extract(profile([rule("r", manipulators as Manipulator[])])).bindings;

  it("reads an event list given as one object, as Karabiner does", () => {
    const [single] = bindingsOf({ type: "basic", from: { key_code: "b" }, to: { shell_command: "echo b" } }, good);
    expect(single).toMatchObject({ description: "run echo b", action: "echo b", actionSig: "to:shell" });
    expect(single.manipulator.to).toEqual([{ shell_command: "echo b" }]);
    const alone = bindingsOf({ type: "basic", from: { key_code: "b" }, to_if_alone: { key_code: "c" } })[0];
    expect(alone.manipulator.to_if_alone).toEqual([{ key_code: "c" }]);
  });

  it("hands every later stage event lists of objects, string modifiers and conditions with a type", () => {
    const [b] = bindingsOf({
      type: "basic",
      description: 7,
      from: { key_code: "b", modifiers: { mandatory: [1, "left_command"], optional: "any" } },
      to: [null, { shell_command: 5 }, { key_code: "c", modifiers: { x: 1 } }, { set_variable: { value: 1 } }],
      to_delayed_action: { to_if_invoked: { shell_command: "echo later" } },
      conditions: [null, { name: "x" }, { type: 5 }, { type: "frontmost_application_if", bundle_identifiers: [5] }],
    });
    expect(b.synthesized).toBe(true);
    expect(b.combo).toMatchObject({ mandatory: ["left_command"], optional: ["any"] });
    expect(b.manipulator.to).toEqual([{}, { key_code: "c", modifiers: [] }, {}]);
    expect(b.manipulator.to_delayed_action).toEqual({ to_if_invoked: [{ shell_command: "echo later" }] });
    expect(b.conditions).toEqual([{ type: "frontmost_application_if", bundle_identifiers: [] }]);
  });

  it("keeps every manipulator as karabiner.json has it for copying, however it was normalized", () => {
    const raw = {
      type: "basic",
      description: 7,
      from: { key_code: "b", modifiers: { optional: ["any"], mandatory: "left_command" } },
      to: { shell_command: "echo b" },
      extra: [null],
    };
    const [b, plain] = bindingsOf(raw, good);
    expect(b.original).toBe(raw);
    expect(JSON.stringify(b.original)).toBe(JSON.stringify(raw));
    expect(b.manipulator).not.toBe(raw);
    expect(plain.original).toBe(good);
  });

  it("keeps the first copy's original when copies in several apps merge", () => {
    const copy = (app: string) => manipulator({ key: "a", shell: "echo a", description: "a", app });
    const first = copy("com.apple.Safari");
    const [merged] = extract(profile([rule("r", [first, copy("org.mozilla.firefox")])])).bindings;
    expect(merged.contexts).toHaveLength(2);
    expect(merged.original).toBe(first);
  });

  it("finds no layer in a set_variable without a name", () => {
    const nameless = {
      type: "basic",
      from: { key_code: "b" },
      to: [{ set_variable: { value: 1 } }],
      to_after_key_up: [{ set_variable: { value: 0 } }],
    };
    expect(extract(profile([rule("r", [nameless as Manipulator])])).layers).toEqual([]);
  });

  it("keeps a rule whose description isn't a string, under its position", () => {
    const { bindings, rules } = extract(profile([{ description: 5, manipulators: [good] } as unknown as Rule]));
    expect(bindings[0].ruleName).toBe("Rule 1");
    expect(rules[0].description).toBeUndefined();
  });
});

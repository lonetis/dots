import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import { rowDetail } from "../src/lib/detail";
import { serializeGrouping } from "../src/lib/families";
import { comboParts, conditionText, formatContextOf, setLabel, valuePreview } from "../src/lib/format";
import { fnv1a } from "../src/lib/hash";
import { bindingIcon } from "../src/lib/icons";
import { buildModel, groupingCacheKey, modifierSets, type BuildInput } from "../src/lib/model";
import type { Binding, Entry, Model } from "../src/lib/types";
import { bindingRow } from "../src/lib/view";
import {
  buildOf,
  config,
  configFile,
  fixtureApps,
  fixtureText,
  loadFixture,
  multiProfileConfig,
  profile,
  rule,
  rulesOf,
  withDuplicate,
  withFnAndSimple,
  modelOf,
  testInput,
} from "./fixtures/synthetic";

const text = fixtureText();
/** The fixture's build input, with a build stamp shaped like the real one for the cache key tests. */
const input: BuildInput = { ...testInput, file: configFile(text), buildStamp: "1765900000000" };

function build(overrides: Partial<BuildInput> = {}) {
  return buildOf(text, { buildStamp: input.buildStamp, ...overrides });
}

/** Every binding id an entry shows: a single's binding or a family's members. */
function shownIds(entries: Entry[]): string[] {
  return entries.flatMap((entry) =>
    entry.kind === "single" ? [entry.binding.id] : entry.family.members.map((member) => member.binding.id),
  );
}

const families = (model: Model) => model.entries.filter((entry) => entry.kind === "family");
const singles = (model: Model) => model.entries.filter((entry) => entry.kind === "single");

describe("buildModel on the fixture", () => {
  const { model } = build();

  it("counts 296 bindings in 75 rows: 13 families and 62 singles, in 21 sections", () => {
    expect(model.bindings).toHaveLength(296);
    expect(model.entries).toHaveLength(75);
    expect(families(model)).toHaveLength(13);
    expect(singles(model)).toHaveLength(62);
    expect(model.sections).toHaveLength(21);
  });

  it("shows every binding in exactly one entry or family", () => {
    const ids = shownIds(model.entries);
    expect(ids).toHaveLength(model.bindings.length);
    expect(new Set(ids)).toEqual(new Set(model.bindings.map((binding) => binding.id)));
  });

  it("keeps the file's path and profile", () => {
    expect(model).toMatchObject({
      path: "/tmp/karabiner.json",
      profile: "Default profile",
      profileFallback: false,
      layout: "de",
      hasChords: false,
      warnings: [],
    });
    expect(model.hyper).toMatchObject({ key: "caps_lock", name: "Hyper", bindingId: "r0.m0" });
    expect(model.hypers).toEqual([model.hyper]);
    expect(model.layers.map((layer) => layer.variable)).toEqual([
      "dotfiles",
      "symbols",
      "space fn",
      "settings",
      "emoji",
    ]);
    expect(model.parameters).toEqual(selectedParameters());
    expect(model.qualifiers).toEqual(new Set(["niri only", "niri"]));
  });

  it("lists the entries in display order: by section, then source order", () => {
    expect(model.entries.map((entry) => entry.order)).toEqual(model.entries.map((_, index) => index));
    const sectionIndex = new Map(model.sections.map((section, index) => [section.id, index]));
    const indexes = model.entries.map((entry) => sectionIndex.get(entry.sectionId)!);
    expect(indexes.every((index) => index !== undefined)).toBe(true);
    expect([...indexes].sort((a, b) => a - b)).toEqual(indexes);
    const position = new Map(model.bindings.map((binding, index) => [binding.id, index]));
    const first = (entry: Entry) => Math.min(...shownIds([entry]).map((id) => position.get(id)!));
    for (const section of model.sections) {
      const firsts = model.entries.filter((entry) => entry.sectionId === section.id).map(first);
      expect(
        [...firsts].sort((a, b) => a - b),
        section.title,
      ).toEqual(firsts);
    }
  });

  it("titles families from their template with the placeholder", () => {
    expect(families(model).map((entry) => entry.text.title)).toEqual([
      "Focus the ‹app› window focused last",
      "Switch to workspace ‹workspace› where it is, and focus it",
      "Pull a window of ‹app› to the workspace on the display under the pointer and focus it",
      "Show workspace ‹workspace› on the display under the pointer and focus it",
      "Send the focused window to workspace ‹workspace› without following it",
      "Show the windows of scratchpad ‹scratchpad› over the current workspace",
      "Assign the focused window to scratchpad ‹scratchpad›",
      "Type ‹value› in the guest",
      "Paste ‹symbol›",
      "Type ‹value›",
      "Press ‹value›",
      "Open the ‹settings› settings",
      "Paste ‹emoji›",
    ]);
  });

  it("titles singles with shortTitle, qualifier and rest included", () => {
    const text = (id: string) => model.entries.find((entry) => entry.id === id)!.text;
    expect(text("r8.m8")).toMatchObject({
      title: "Pull the top window of the next column into the focused column",
      qualifier: "niri only",
    });
    expect(text("r8.m12")).toMatchObject({
      title: "Widen the focused column by 10 %",
      qualifier: "niri",
      rest: "dwindle, where that fails: grow the focused window",
    });
    expect(text("r5.m63")).toMatchObject({
      title: "Bring the 1Password window focused last to the current workspace and focus it",
    });
    expect(text("r5.m63").rest).toMatch(/^close it when it has focus there, or open 1Password/);
    expect(text("fn.0")).toMatchObject({ title: "Sleep the Mac", rest: "" });
  });

  it("gives each family its section and indexes its members", () => {
    for (const entry of families(model)) {
      expect(entry.family.sectionId).toBe(entry.sectionId);
      expect(entry.sectionId).toBe(`rule:${entry.family.ruleIndex}`);
      expect(entry.id).toBe(entry.family.id);
      for (const member of entry.family.members) expect(model.memberOf.get(member.binding.id)).toBe(entry.family);
    }
    expect(model.memberOf.size).toBe(296 - 62);
    for (const entry of singles(model)) expect(model.memberOf.has(entry.binding.id)).toBe(false);
  });

  it("gives the family sizes of the grouping", () => {
    expect(families(model).map((entry) => entry.family.members.length)).toEqual([
      25, 13, 25, 39, 39, 10, 10, 3, 15, 8, 8, 5, 34,
    ]);
  });

  it("looks bindings up by id and by trigger key code", () => {
    expect(model.byId.size).toBe(296);
    for (const binding of model.bindings) expect(model.byId.get(binding.id)).toBe(binding);
    const onF = model.byKey.get("f")!.map((binding) => binding.description);
    expect(onF.some((d) => d.startsWith("focus the Firefox window"))).toBe(true);
    expect(onF.some((d) => d.startsWith("pull a window of Firefox"))).toBe(true);
    expect(model.byKey.get("f6")!.map((binding) => binding.id)).toEqual(["fn.0"]);
    expect(model.byKey.get("caps_lock")!.map((binding) => binding.id)).toEqual(["r0.m0"]);
    const keyed = [...model.byKey.values()].flat();
    expect(keyed).toHaveLength(296);
  });

  it("lists the modifier sets with labels, colors and counts in keyboard map order", () => {
    expect(model.sets.map((set) => [set.label, set.color ?? null, set.count])).toEqual([
      ["Hyper", "blue", 47],
      ["Hyper ⌃", "magenta", 10],
      ["Hyper ⌥", "green", 41],
      ["Hyper ⌘", "orange", 36],
      ["Hyper ⌥⌘", "purple", 39],
      ["Hyper ⇧⌘", "red", 4],
      ["⌃⌥", null, 11],
      ["right ⌘", null, 10],
      ["right ⌥⌘", null, 10],
      ["⇧", null, 2],
      ["⌘", null, 1],
      ["⌥⌘", null, 1],
      ["⇧⌘", null, 1],
      ["hold D", null, 2],
      ["hold S", null, 15],
      ["hold ␣", null, 20],
      ["hold ,", null, 6],
      ["hold .", null, 34],
      ["No modifier", null, 6],
    ]);
    expect(model.sets.reduce((sum, set) => sum + set.count, 0)).toBe(296);
    expect(model.sets.find((set) => set.id === "layer:emoji")!.layer).toBe(model.layers[4]);
    expect(new Set(model.sets.map((set) => set.id))).toEqual(new Set(model.bindings.map((binding) => binding.setId)));
  });
});

describe("buildModel options", () => {
  it("shows every binding as its own row without grouping", () => {
    const { model, grouping } = build({ groupFamilies: false });
    expect(model.entries).toHaveLength(296);
    expect(families(model)).toHaveLength(0);
    expect(model.memberOf.size).toBe(0);
    expect(JSON.parse(grouping).families).toEqual([]);
    // The rules that were families are now big enough to keep their own sections.
    expect(model.sections.map((section) => section.id)).toEqual(build().model.sections.map((section) => section.id));
  });

  it("picks the profile named in the preference", () => {
    const model = modelOf(multiProfileConfig(), { profileName: "Work" });
    expect(model.profile).toBe("Work");
    expect(model.bindings.map((binding) => binding.description)).toEqual(["work"]);
  });

  it("falls back to the first profile with a warning when none is selected", () => {
    const fixture = loadFixture();
    fixture.profiles![0].selected = false;
    const model = modelOf(fixture);
    expect(model.profileFallback).toBe(true);
    expect(model.warnings).toEqual(["No profile is selected: showing “Default profile”."]);
  });

  it("labels keys and relates family values for US keyboards", () => {
    const { model } = build({ layout: "us" });
    expect(model.layout).toBe("us");
    expect(model.bindings).toHaveLength(296);
    const summon = families(model).find((entry) => entry.text.title.startsWith("Show workspace"))!;
    expect(summon.family.keyRelation).toBe("mostly");
    expect(model.sections.find((section) => section.id === "rule:19")!.title).toBe("Space fn layer · hold ␣");
  });

  it("names the app families after values only when apps are installed", () => {
    const { model } = build({ apps: appIndex([]) });
    expect(families(model)[0].family.placeholder).not.toBe("app");
    expect(model.sections.every((section) => section.areaAppPath === undefined)).toBe(true);
  });

  it("finds chords outside layers", () => {
    const chords = config(
      profile([
        rule("chords", [
          { key: "j+k", shell: "echo jk", description: "escape with j and k" },
          { key: "x", mods: ["left_control"], shell: "echo x", description: "something else" },
        ]),
      ]),
    );
    const model = modelOf(chords);
    expect(model.hasChords).toBe(true);
    expect(model.byKey.get("j")!.map((b) => b.description)).toEqual(["escape with j and k"]);
    expect(model.byKey.get("k")!.map((b) => b.description)).toEqual(["escape with j and k"]);
    expect(model.hyper).toBeUndefined();
  });

  it("puts function keys and simple modifications into their own sections and sets", () => {
    const model = modelOf(withFnAndSimple(loadFixture()));
    const extra = model.bindings.filter((binding) => binding.source !== "rule");
    expect(extra.length).toBeGreaterThan(1);
    for (const binding of extra) {
      const entry = model.entries.find((e) => shownIds([e]).includes(binding.id))!;
      expect(entry.sectionId).toBe(binding.source === "fn_function_keys" ? "fn" : "simple");
    }
    expect(model.entries.at(-1)!.sectionId).toBe("simple");
  });

  it("keeps shadowed bindings as rows", () => {
    const model = modelOf(withDuplicate(loadFixture()));
    const shadowed = model.bindings.filter((binding) => binding.shadowedBy);
    expect(shadowed).toHaveLength(2);
    expect(shownIds(model.entries)).toEqual(expect.arrayContaining(shadowed.map((binding) => binding.id)));
  });
});

describe("the grouping cache", () => {
  const fresh = build();

  it("gives an identical model from the cached grouping", () => {
    const cached = build({ cachedGrouping: fresh.grouping });
    expect(cached.grouping).toBe(fresh.grouping);
    expect(cached.model).toEqual(fresh.model);
    expect(cached.model.entries.map((entry) => entry.id)).toEqual(fresh.model.entries.map((entry) => entry.id));
  });

  it("serializes the grouping it used", () => {
    const grouping = JSON.parse(fresh.grouping) as { families: unknown[]; singles: string[] };
    expect(grouping.families).toHaveLength(13);
    expect(grouping.singles).toHaveLength(62);
  });

  it("groups again when the cached grouping is unreadable or belongs to other bindings", () => {
    const other = build({ file: configFile(multiProfileConfig()), profileName: "Work" });
    for (const stale of ["", "not json", '{"version":0}', other.grouping]) {
      const rebuilt = build({ cachedGrouping: stale });
      expect(rebuilt.grouping).toBe(fresh.grouping);
      expect(rebuilt.model).toEqual(fresh.model);
    }
  });

  it("reuses a cached grouping that differs, as long as it holds every binding once", () => {
    // The cache key decides whether a grouping fits; buildModel only guards against lost bindings.
    const ungrouped = serializeGrouping({ families: [], singles: fresh.model.bindings });
    const { model, grouping } = build({ cachedGrouping: ungrouped });
    expect(grouping).toBe(ungrouped);
    expect(families(model)).toHaveLength(0);
  });

  it("never shows cached families while grouping is off", () => {
    const { model, grouping } = build({ groupFamilies: false, cachedGrouping: fresh.grouping });
    expect(families(model)).toHaveLength(0);
    expect(JSON.parse(grouping).families).toEqual([]);
  });

  it("keys the grouping by the file text, the build, profile, layout, grouping preference and apps", () => {
    const key = groupingCacheKey(input);
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    expect(groupingCacheKey({ ...input, file: configFile(text, "/elsewhere.json") })).toBe(key);
    expect(groupingCacheKey({ ...input, profileName: " " })).toBe(key);
    const variants: Partial<BuildInput>[] = [
      { file: configFile(`${text}\n`) },
      { buildStamp: "1765900000001" },
      { profileName: "Work" },
      { layout: "us" },
      { groupFamilies: false },
      { apps: appIndex(fixtureApps.slice(1)) },
    ];
    const keys = variants.map((variant) => groupingCacheKey({ ...input, ...variant }));
    expect(new Set([key, ...keys]).size).toBe(variants.length + 1);
    expect(key.slice(0, 8)).toBe(fnv1a(text));
  });

  it("pins the fixture's grouping", () => {
    // A new build never reads an older build's cached grouping, so a changed heuristic needs no
    // version bump. This hash changes whenever the fixture's families, placeholders, values or
    // notes do: look at the new grouping, and pin its hash once it reads well. Bump groupingFormat
    // too when the serialized shape changed.
    expect(fnv1a(fresh.grouping)).toBe("599fcd9c");
  });
});

describe("config errors", () => {
  it.each([
    ["invalid JSON", "{ nope", "invalid-json"],
    ["no profiles", JSON.stringify({ profiles: [] }), "no-profiles"],
    ["an empty profile", JSON.stringify(config(profile([]))), "empty"],
  ])("passes %s on", (_, source, kind) => {
    const result = buildModel({ ...input, file: configFile(source) });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.kind).toBe(kind);
  });

  it("names the profiles when the preferred one doesn't exist", () => {
    const result = buildModel({ ...input, profileName: "Gaming" });
    expect(result).toEqual({
      ok: false,
      error: { kind: "no-such-profile", path: "/tmp/karabiner.json", name: "Gaming", available: ["Default profile"] },
    });
  });

  it("builds a profile whose rules are all disabled but that has function keys", () => {
    const fixture = loadFixture();
    for (const r of rulesOf(fixture)) r.enabled = false;
    const model = modelOf(fixture);
    expect(model.bindings.map((binding) => binding.id)).toEqual(["fn.0"]);
    expect(model.sections.map((section) => section.id)).toEqual(["fn"]);
    expect(model.hyper).toBeUndefined();
  });
});

describe("malformed but parseable configs", () => {
  const good = { type: "basic", from: { key_code: "a" }, to: [{ shell_command: "echo hi" }], description: "say hi" };
  const withRules = (rules: unknown, extra: Record<string, unknown> = {}) =>
    JSON.stringify({ profiles: [{ name: "P", selected: true, complex_modifications: { rules }, ...extra }] });
  const one = (manipulator: Record<string, unknown>) =>
    withRules([{ description: "r", manipulators: [manipulator, good] }]);
  const appFamily = ["Safari", "Mail", "Notes"].map((app, index) => ({
    type: "basic",
    from: { key_code: "abc"[index], modifiers: { mandatory: ["left_option"] } },
    to: [{ shell_command: `open -a ${app}` }],
    description: `open ${app}`,
  }));
  const layerOn = { set_variable: { name: "v", value: 1 } };
  const layerOff = { set_variable: { name: "v", value: 0 } };
  // One odd manipulator, rule or profile field each, mostly next to a good one: none may break the build.
  const cases: [string, string][] = [
    ["a rule without manipulators", withRules([{ description: "r" }, { description: "ok", manipulators: [good] }])],
    ["manipulators as an object", withRules([{ description: "r", manipulators: { a: 1 } }, { manipulators: [good] }])],
    ["a null manipulator", withRules([{ description: "r", manipulators: [null, good] }])],
    ["a manipulator without from", one({ type: "basic", to: [{ shell_command: "x" }] })],
    ["a manipulator without type", one({ from: { key_code: "b" }, to: [{ shell_command: "x" }] })],
    ["from as a string", one({ type: "basic", from: "a", to: [{ shell_command: "x" }] })],
    ["a numeric key_code", one({ type: "basic", from: { key_code: 4 }, to: [{ shell_command: "x" }] })],
    ["to as an object", one({ type: "basic", from: { key_code: "b" }, to: { shell_command: "x" } })],
    ["to as a string", one({ type: "basic", from: { key_code: "b" }, to: "x" })],
    ["null in to", one({ type: "basic", from: { key_code: "b" }, to: [null, { shell_command: "x" }] })],
    [
      "to_after_key_up as an object",
      one({ type: "basic", from: { key_code: "b" }, to: [layerOn], to_after_key_up: layerOff }),
    ],
    [
      "to_if_alone as an object",
      one({
        type: "basic",
        from: { key_code: "b" },
        to: [layerOn],
        to_after_key_up: [layerOff],
        to_if_alone: { key_code: "b" },
      }),
    ],
    [
      "simultaneous_options.to_after_key_up as an object",
      one({
        type: "basic",
        from: {
          simultaneous: [{ key_code: "f" }, { key_code: "d" }],
          simultaneous_options: { to_after_key_up: layerOff },
        },
        to: [layerOn],
      }),
    ],
    ["to_if_held_down as an object", one({ ...good, to_if_held_down: { shell_command: "echo held" } })],
    ["conditions as an object", one({ ...good, conditions: { type: "x" } })],
    ["a null condition", one({ ...good, conditions: [null] })],
    ["a condition without type", one({ ...good, conditions: [{ name: "x", value: 1 }] })],
    ["a numeric condition type", one({ ...good, conditions: [{ type: 5 }] })],
    [
      "bundle_identifiers as a string",
      one({ ...good, conditions: [{ type: "frontmost_application_if", bundle_identifiers: "^x$" }] }),
    ],
    [
      "a numeric bundle ID",
      one({ ...good, conditions: [{ type: "frontmost_application_if", bundle_identifiers: [5] }] }),
    ],
    ["file_paths as a string", one({ ...good, conditions: [{ type: "frontmost_application_if", file_paths: "x" }] })],
    ["modifiers as a string", one({ ...good, from: { key_code: "a", modifiers: "command" } })],
    ["mandatory as a string", one({ ...good, from: { key_code: "a", modifiers: { mandatory: "command" } } })],
    [
      "a number among the modifiers",
      one({ ...good, from: { key_code: "a", modifiers: { mandatory: [1, "command"] } } }),
    ],
    ["numeric descriptions", withRules([{ description: 5, manipulators: [{ ...good, description: 7 }] }])],
    ["a numeric rule description on a family", withRules([{ description: 5, manipulators: appFamily }])],
    ["a null rule description on a family", withRules([{ description: null, manipulators: appFamily }])],
    ["a numeric shell_command", one({ ...good, to: [{ shell_command: 5 }] })],
    ["a null shell_command", one({ ...good, to: [{ shell_command: null }] })],
    ["set_variable as a string", one({ ...good, to: [{ set_variable: "x" }] })],
    [
      "a set_variable without name that is set back",
      one({ ...good, to: [{ set_variable: { value: 1 } }], to_after_key_up: [{ set_variable: { value: 0 } }] }),
    ],
    ["simultaneous as an object", one({ ...good, from: { simultaneous: { key_code: "a" } } })],
    [
      "null among simultaneous keys",
      one({ ...good, from: { simultaneous: [null, { key_code: "b" }] }, to: [layerOn] }),
    ],
    [
      "simultaneous_options as a string",
      one({ ...good, from: { simultaneous: [{ key_code: "a" }, { key_code: "b" }], simultaneous_options: "x" } }),
    ],
    ["to_delayed_action as an array", one({ ...good, to_delayed_action: [1, 2] })],
    [
      "to_if_invoked as an object",
      one({ type: "basic", from: { key_code: "a" }, to_delayed_action: { to_if_invoked: { shell_command: "x" } } }),
    ],
    ["a null software_function", one({ type: "basic", from: { key_code: "a" }, to: [{ software_function: null }] })],
    ["a numeric key_code in to", one({ type: "basic", from: { key_code: "a" }, to: [{ key_code: 5 }] })],
    [
      "to modifiers as an object",
      one({ type: "basic", from: { key_code: "a" }, to: [{ key_code: "b", modifiers: { x: 1 } }] }),
    ],
    ["parameters as a string", one({ ...good, parameters: "x" })],
    [
      "profile parameters as a string",
      JSON.stringify({
        profiles: [{ selected: true, complex_modifications: { parameters: "x", rules: [{ manipulators: [good] }] } }],
      }),
    ],
    ["devices as an object", withRules([{ manipulators: [good] }], { devices: { a: 1 } })],
    ["a null device", withRules([{ manipulators: [good] }], { devices: [null] })],
    [
      "a simple modification to a string",
      withRules([{ manipulators: [good] }], { simple_modifications: [{ from: { key_code: "a" }, to: "b" }] }),
    ],
    [
      "null in a simple modification",
      withRules([{ manipulators: [good] }], { simple_modifications: [{ from: { key_code: "a" }, to: [null] }] }),
    ],
    [
      "a numeric layer variable",
      withRules([
        {
          description: "r",
          manipulators: [
            {
              type: "basic",
              from: { key_code: "tab" },
              to: [{ set_variable: { name: 5, value: 1 } }],
              to_after_key_up: [{ set_variable: { name: 5, value: 0 } }],
            },
            {
              type: "basic",
              from: { key_code: "k" },
              conditions: [{ type: "variable_if", name: 5, value: 1 }],
              to: [{ shell_command: "x" }],
            },
          ],
        },
      ]),
    ],
  ];

  it.each(cases)("builds with %s, and every binding, set and family can be written", (_, source) => {
    const result = buildModel({ ...input, file: configFile(source) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const { model } = result.value;
    const ctx = formatContextOf(model);
    const { apps } = testInput;
    for (const binding of model.bindings) {
      comboParts(binding.combo, ctx);
      conditionText(binding.contexts, apps);
      // What a row renders: its icon and its detail pane.
      bindingIcon(binding, binding.description, apps);
      rowDetail(bindingRow(model, binding), model, { apps }, { ...ctx, apps });
    }
    for (const set of model.sets) setLabel(set.id, ctx, model.layers);
    for (const entry of model.entries) if (entry.kind === "family") valuePreview(entry.family, ctx);
    expect(model.bindings.length).toBeGreaterThan(0);
    expect(shownIds(model.entries)).toHaveLength(model.bindings.length);
  });
});

describe("modifierSets", () => {
  it("orders sets by count without a Hyper, layers by rule and No modifier last", () => {
    const binding = (setId: string) => ({ setId }) as Binding;
    const layers = [
      { variable: "b", on: 1, kind: "simlayer" as const, keys: ["b"], ruleIndex: 3 },
      { variable: "a", on: 1, kind: "simlayer" as const, keys: ["a"], ruleIndex: 1 },
    ];
    const sets = modifierSets(
      [
        "none",
        "layer:b",
        "layer:a",
        "mods:left_command",
        "mods:left_option",
        "mods:left_option",
        "mods:left_command+left_shift",
        "mods:left_control",
      ].map(binding),
      layers,
      { layout: "us" },
    );
    expect(sets.map((set) => [set.label, set.color ?? null, set.count])).toEqual([
      ["⌥", "green", 2],
      ["⌃", "magenta", 1],
      ["⌘", "orange", 1],
      ["⇧⌘", "red", 1],
      ["hold A", null, 1],
      ["hold B", null, 1],
      ["No modifier", null, 1],
    ]);
  });
});

function selectedParameters(): Record<string, number> {
  const fixture = loadFixture();
  return fixture.profiles![0].complex_modifications!.parameters ?? {};
}

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import { extractBindings } from "../src/lib/bindings";
import {
  deserializeGrouping,
  familyId,
  groupBindings,
  keyRelation,
  placeholderName,
  serializeGrouping,
  type GroupOptions,
  type Grouping,
} from "../src/lib/families";
import { fnv1a } from "../src/lib/hash";
import { keyLabel } from "../src/lib/keys";
import { renderTemplate, templateKey } from "../src/lib/templates";
import type {
  Binding,
  Condition,
  Family,
  FromEvent,
  KarabinerConfig,
  Layer,
  Manipulator,
  Member,
  Profile,
  Rule,
} from "../src/lib/types";
import { fixtureApps } from "./fixtures/synthetic";

// ---------------------------------------------------------------------------------------------
// Builders
// ---------------------------------------------------------------------------------------------

/** The fixture's apps and Spotify, which stress test A adds to both app families. */
const apps = appIndex([
  ...fixtureApps,
  { name: "Spotify", bundleId: "com.spotify.client", path: "/Applications/Spotify.app" },
]);
const noApps = appIndex([]);

const options: GroupOptions = { layout: "de", apps, enabled: true, minSize: 3, skipCoveredAbove: 200 };

interface Spec {
  description: string;
  key?: string;
  mandatory?: string[];
  action?: string;
  actionSig?: string;
  rule?: number;
  ruleName?: string;
  layer?: Layer;
  conditions?: Condition[];
}

let counter = 0;

/** A binding with only what grouping reads filled in sensibly. */
function bind(spec: Spec): Binding {
  const rule = spec.rule ?? 0;
  const index = counter++;
  const key = spec.key ?? "a";
  const conditions = spec.conditions ?? [];
  return {
    id: `r${rule}.m${index}`,
    source: "rule",
    ruleIndex: rule,
    manipulatorIndex: index,
    ruleName: spec.ruleName ?? `rule ${rule}`,
    description: spec.description,
    synthesized: false,
    combo: { key: { type: "key_code", code: key }, mandatory: spec.mandatory ?? [], optional: [], layer: spec.layer },
    setId: (spec.mandatory ?? []).join(","),
    conditions,
    contexts: [conditions],
    manipulator: { type: "basic", description: spec.description },
    original: { type: "basic", description: spec.description },
    action: spec.action ?? `echo ${spec.description}`,
    actionSig: spec.actionSig ?? "to:shell",
    run: { ok: false, reason: "test" },
  };
}

function rulesFor(bindings: Binding[]): Rule[] {
  const rules: Rule[] = [];
  for (const binding of bindings) {
    rules[binding.ruleIndex] = { description: binding.ruleName, manipulators: [] };
  }
  return Array.from(rules, (rule) => rule ?? { manipulators: [] });
}

function group(bindings: Binding[], overrides: Partial<GroupOptions> = {}): Grouping {
  return groupBindings(bindings, rulesFor(bindings), { ...options, ...overrides });
}

/** Every binding is in exactly one family or among the singles. */
function expectPartition(bindings: Binding[], grouping: Grouping): void {
  const ids = [
    ...grouping.families.flatMap((family) => family.members.map((member) => member.binding.id)),
    ...grouping.singles.map((binding) => binding.id),
  ];
  expect(ids.sort()).toEqual(bindings.map((binding) => binding.id).sort());
}

const hyper = ["right_command", "right_option", "right_control", "right_shift"];

const focusApp = (name: string, bundleId: string, key: string) =>
  bind({
    description: `focus the ${name} window focused last; open ${name} when it has no window`,
    key,
    mandatory: hyper,
    action: `omniwm-helper cycle ${bundleId} || open -b '${bundleId}'`,
    ruleName: "omniwm: app management",
  });

const switchWorkspace = (n: string, pinned?: string) =>
  bind({
    description: pinned
      ? `switch to workspace ${n} where it is, pinned to the ${pinned} display, and focus it`
      : `switch to workspace ${n} where it is, and focus it`,
    key: n,
    mandatory: hyper,
    action: `omniwmctl command switch-workspace ${n}`,
    ruleName: "omniwm: app management",
  });

function layer(variable: string, key: string): Layer {
  return { variable, on: 1, kind: "simlayer", keys: [key], ruleIndex: 0 };
}

// ---------------------------------------------------------------------------------------------
// Unit tests
// ---------------------------------------------------------------------------------------------

describe("familyId", () => {
  it("hashes the rule name and the template key", () => {
    expect(familyId("omniwm: app management", "focus the \u0000 window")).toBe(
      fnv1a("omniwm: app management\u0000focus the \u0000 window"),
    );
    expect(familyId("a", "b")).not.toBe(familyId("b", "a"));
  });
});

describe("groupBindings", () => {
  it("groups an app family and names it after the installed apps", () => {
    const bindings = [
      focusApp("Firefox", "org.mozilla.firefox", "f"),
      focusApp("Safari", "com.apple.Safari", "w"),
      focusApp("Google Chrome", "com.google.Chrome", "g"),
      focusApp("Google Chrome Canary", "com.google.Chrome.canary", "y"),
    ];
    const grouping = group(bindings);
    expect(grouping.singles).toEqual([]);
    expect(grouping.families).toHaveLength(1);
    const [family] = grouping.families;
    expect(family.template.parts).toEqual(["focus the ", " window focused last; open ", " when it has no window"]);
    expect(family.actionTemplate?.parts).toEqual(["omniwm-helper cycle ", " || open -b '", "'"]);
    expect(family.members.map((m) => [m.value, m.actionValue, m.variant])).toEqual([
      ["Firefox", "org.mozilla.firefox", false],
      ["Safari", "com.apple.Safari", false],
      ["Google Chrome", "com.google.Chrome", false],
      ["Google Chrome Canary", "com.google.Chrome.canary", false],
    ]);
    expect(family.placeholder).toBe("app");
    expect(family.plural).toBe("apps");
    expect(family.keyRelation).toBe("unrelated");
    expect(family.table).toBe(false);
    expect(family.ruleIndex).toBe(0);
    expect(family.id).toBe(familyId("omniwm: app management", templateKey(family.template)));
  });

  it("names an app family from the bundle IDs in its actions when the names aren't apps", () => {
    const bindings = [
      focusApp("Browser", "org.mozilla.firefox", "f"),
      focusApp("Web View", "com.apple.Safari", "w"),
      focusApp("Editor", "com.microsoft.VSCode", "c"),
    ];
    const [family] = group(bindings).families;
    expect(family.members.map((m) => m.value)).toEqual(["Browser", "Web View", "Editor"]);
    expect(family.placeholder).toBe("app");
    // Without apps, the noun after "the ‹›" names it.
    expect(group(bindings, { apps: noApps }).families[0].placeholder).toBe("window");
  });

  it("pulls in exceptions whose action fits as variants with a note", () => {
    const bindings = [
      ...["1", "2", "3", "4", "5", "6"].map((n) => switchWorkspace(n)),
      switchWorkspace("7", "main"),
      switchWorkspace("8", "secondary"),
      switchWorkspace("0"),
    ];
    const grouping = group(bindings);
    expect(grouping.singles).toEqual([]);
    const [family] = grouping.families;
    expect(family.members.map((m) => `${m.value}${m.variant ? "*" : ""}`)).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "7*",
      "8*",
      "0",
    ]);
    expect(family.placeholder).toBe("workspace");
    expect(family.plural).toBe("workspaces");
    expect(family.keyRelation).toBe("identical");
    expect(family.members.every((m) => m.actionValue === undefined)).toBe(true);
    const variant = family.members[6];
    expect(variant.note).toBeDefined();
    expect(variant.note?.kind).toBe("inserted");
    expect(family.members.filter((m) => !m.variant).every((m) => m.note === undefined)).toBe(true);
  });

  it("drops the variants when there are more than half as many as members", () => {
    const bindings = [
      ...["1", "2", "3", "4"].map((n) => switchWorkspace(n)),
      switchWorkspace("7", "main"),
      switchWorkspace("8", "secondary"),
      switchWorkspace("9", "tertiary"),
    ];
    const grouping = group(bindings);
    expect(grouping.families).toHaveLength(1);
    expect(grouping.families[0].members.map((m) => m.value)).toEqual(["1", "2", "3", "4"]);
    expect(grouping.singles.map((b) => b.description)).toEqual([
      "switch to workspace 7 where it is, pinned to the main display, and focus it",
      "switch to workspace 8 where it is, pinned to the secondary display, and focus it",
      "switch to workspace 9 where it is, pinned to the tertiary display, and focus it",
    ]);
  });

  it("only takes variants under the family's modifiers and output kinds", () => {
    const bindings = [
      ...["1", "2", "3", "4"].map((n) => switchWorkspace(n)),
      {
        ...switchWorkspace("7", "main"),
        combo: { key: { type: "key_code" as const, code: "7" }, mandatory: [], optional: [] },
      },
      { ...switchWorkspace("8", "main"), actionSig: "to:key" },
    ];
    const grouping = group(bindings);
    expect(grouping.families[0].members).toHaveLength(4);
    expect(grouping.singles).toHaveLength(2);
  });

  it("needs a variant's description to name the value its action varies in", () => {
    const bindings = [
      ...["1", "2", "3", "4"].map((n) => switchWorkspace(n)),
      bind({
        description: "switch to the pinned workspace on the main display",
        key: "7",
        mandatory: hyper,
        action: "omniwmctl command switch-workspace 7",
        ruleName: "omniwm: app management",
      }),
    ];
    expect(group(bindings).singles.map((b) => b.combo.key)).toEqual([{ type: "key_code", code: "7" }]);
  });

  it("needs at least minSize members", () => {
    const bindings = [switchWorkspace("1"), switchWorkspace("2")];
    expect(group(bindings).families).toEqual([]);
    expect(group(bindings, { minSize: 2 }).families).toHaveLength(1);
  });

  it("keeps a family split across modifiers together", () => {
    const bindings = [
      ...["1", "2", "3", "4", "5", "6"].map((n) => switchWorkspace(n)),
      bind({
        description: "switch to workspace 11 where it is, and focus it",
        key: "1",
        mandatory: ["left_shift", ...hyper],
        action: "omniwmctl command switch-workspace 11",
        ruleName: "omniwm: app management",
      }),
    ];
    const [family] = group(bindings).families;
    expect(family.members.map((m) => m.value)).toEqual(["1", "2", "3", "4", "5", "6", "11"]);
    expect(family.keyRelation).toBe("mostly");
  });

  it("never groups across rules, layers or condition shapes", () => {
    const utm: Condition[] = [{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.utmapp\\.UTM$"] }];
    const bindings = [
      bind({ description: "paste A", rule: 0 }),
      bind({ description: "paste B", rule: 0 }),
      bind({ description: "paste C", rule: 1 }),
      bind({ description: "paste D", rule: 1, layer: layer("symbols", "s") }),
      bind({ description: "paste E", rule: 1, layer: layer("symbols", "s") }),
      bind({ description: "paste F", rule: 2, conditions: utm }),
      bind({ description: "paste G", rule: 2 }),
      bind({ description: "paste H", rule: 2 }),
    ];
    const grouping = group(bindings);
    expect(grouping.families).toEqual([]);
    expect(grouping.singles).toEqual(bindings);
  });

  it("groups frontmost-app conditions with different values in one bucket and calls them apps", () => {
    const inApp = (bundleId: string): Condition[] => [
      { type: "frontmost_application_if", bundle_identifiers: [bundleId] },
    ];
    const bindings = ["x", "y", "z"].map((value, i) =>
      bind({ description: `close tab ${value} here`, key: value, conditions: inApp(`^com\\.example\\.${i}$`) }),
    );
    const [family] = group(bindings).families;
    expect(family.members).toHaveLength(3);
    expect(family.placeholder).toBe("app");
  });

  it("gives every binding to exactly one family or the singles, in source order", () => {
    const bindings = [
      bind({ description: "open System Settings", key: "return_or_enter", rule: 3, ruleName: "Simlayer - settings" }),
      ...["Sound", "Bluetooth", "Displays", "Network", "Privacy & Security"].map((name) =>
        bind({ description: `open the ${name} settings`, rule: 3, ruleName: "Simlayer - settings" }),
      ),
      bind({ description: "something else entirely", rule: 3, ruleName: "Simlayer - settings" }),
    ];
    const grouping = group(bindings);
    expectPartition(bindings, grouping);
    expect(grouping.families[0].template.parts).toEqual(["open the ", " settings"]);
    expect(grouping.families[0].placeholder).toBe("settings");
    expect(grouping.families[0].plural).toBe("settings");
    expect(grouping.singles.map((b) => b.description)).toEqual(["open System Settings", "something else entirely"]);
  });

  it("orders families by the position of their first member", () => {
    const bindings = [
      bind({ description: "single", rule: 0 }),
      ...["1", "2", "3"].map((n) => bind({ description: `type ${n} twice`, rule: 1, key: n })),
      ...["1", "2", "3"].map((n) => bind({ description: `open workspace ${n}`, rule: 0, key: n })),
    ];
    const grouping = group(bindings);
    expect(grouping.families.map((f) => f.ruleIndex)).toEqual([1, 0]);
    expect(grouping.families.map((f) => f.template.parts[0])).toEqual(["type ", "open workspace "]);
  });

  it("gives two families of one rule with the same template different ids", () => {
    const bindings = [
      ...["A", "B", "C"].map((v) => bind({ description: `paste ${v}`, rule: 0, ruleName: "same" })),
      ...["D", "E", "F"].map((v) =>
        bind({ description: `paste ${v}`, rule: 0, ruleName: "same", layer: layer("l", "l") }),
      ),
    ];
    const grouping = group(bindings);
    expect(grouping.families).toHaveLength(2);
    expect(grouping.families[0].id).toBe(familyId("same", templateKey(grouping.families[0].template)));
    expect(grouping.families[1].id).not.toBe(grouping.families[0].id);
  });

  it("forms no families when disabled", () => {
    const bindings = ["1", "2", "3", "4"].map((n) => switchWorkspace(n));
    const grouping = group(bindings, { enabled: false });
    expect(grouping.families).toEqual([]);
    expect(grouping.singles).toEqual(bindings);
  });

  it("finds the same families when it skips covered pairs", () => {
    const bindings = [
      ...["1", "2", "3", "4", "5"].map((n) => switchWorkspace(n)),
      focusApp("Firefox", "org.mozilla.firefox", "f"),
      focusApp("Safari", "com.apple.Safari", "w"),
      focusApp("Zotero", "org.zotero.zotero", "z"),
    ];
    const keys = (g: Grouping) => g.families.map((f) => [templateKey(f.template), f.members.length]);
    expect(keys(group(bindings, { skipCoveredAbove: 0 }))).toEqual(keys(group(bindings)));
  });

  it("skips bindings without a description and rejects leading values with verbs", () => {
    const bindings = [
      bind({ description: "" }),
      bind({ description: "" }),
      bind({ description: "" }),
      bind({ description: "search the cloned repositories in Tinycast" }),
      bind({ description: "create a new repository in Tinycast" }),
      bind({ description: "browse every open project in Tinycast" }),
    ];
    const grouping = group(bindings);
    expect(grouping.families).toEqual([]);
    expectPartition(bindings, grouping);
  });
});

describe("table families and the topic rule", () => {
  const paste = (value: string, ruleName: string, rule = 5, layerVariable = "symbols") =>
    bind({ description: `paste ${value}`, rule, ruleName, layer: layer(layerVariable, "s"), key: "a" });

  it("names a table that covers its rule after the singular one-word topic", () => {
    const bindings = ["⌘", "⌥", "⌃", "⇧"].map((v) => paste(v, "Simlayer - symbols"));
    const [family] = group(bindings).families;
    expect(family.table).toBe(true);
    expect(family.placeholder).toBe("symbol");
    expect(family.plural).toBe("symbols");
  });

  it("keeps a topic that is already singular", () => {
    const bindings = ["0️⃣", "1️⃣", "😁 (beaming)", "❤️ (heart)"].map((v) => paste(v, "Simlayer - emoji", 5, "emoji"));
    const [family] = group(bindings).families;
    expect(family.placeholder).toBe("emoji");
  });

  it("keeps value for a topic of two words or a table below 80 % of its rule", () => {
    const twoWords = ["[", "]", "{"].map((v) => paste(v, "Simlayer - space fn"));
    expect(group(twoWords).families[0].placeholder).toBe("value");

    const partial = [
      ...["[", "]", "{"].map((v) => paste(v, "Simlayer - symbols")),
      bind({ description: "open something", rule: 5, ruleName: "Simlayer - symbols" }),
    ];
    expect(group(partial).families[0].placeholder).toBe("value");
  });

  it("keeps value for a one-word topic that doesn't name the values (vim: navigation, Layer - nav)", () => {
    for (const ruleName of ["vim: navigation", "Layer - nav", "windows: meh", "vim: selection"]) {
      const bindings = ["left", "down", "up", "right"].map((v) =>
        bind({ description: `move ${v}`, rule: 5, ruleName }),
      );
      const [family] = group(bindings).families;
      expect([ruleName, family.table, family.placeholder]).toEqual([ruleName, true, "value"]);
    }
  });

  it("uses the rule's description for the topic and the whole name when there is no head", () => {
    const bindings = ["a", "b", "c"].map((v) => paste(v, "ignored", 0));
    const grouping = groupBindings(bindings, [{ description: "letters" }], options);
    expect(grouping.families[0].placeholder).toBe("letter");
  });

  it("doesn't call a family with more fixed words a table", () => {
    const bindings = ["^", "´", "`"].map((v) => bind({ description: `type ${v} in the guest` }));
    const [family] = group(bindings).families;
    expect(family.table).toBe(false);
    expect(family.placeholder).toBe("value");
  });
});

describe("keyRelation", () => {
  const member = (code: string, value: string): Member => ({
    binding: bind({ description: value, key: code }),
    value,
    variant: false,
  });

  it("compares values with the key labels of the layout", () => {
    const members = [member("y", "Z"), member("z", "Y"), member("quote", "Ä"), member("a", "a"), member("1", "1")];
    expect(keyRelation(members, "de")).toBe("identical");
    expect(keyRelation(members, "us")).toBe("unrelated");
  });

  it("calls 80 % mostly", () => {
    const members = ["1", "2", "3", "4"].map((n) => member(n, n));
    expect(keyRelation([...members, member("0", "10")], "de")).toBe("mostly");
    expect(keyRelation([...members, member("0", "10"), member("9", "x")], "de")).toBe("unrelated");
  });

  it("never matches a key without a code", () => {
    const chord: Member = {
      binding: {
        ...bind({ description: "x" }),
        combo: { key: { type: "simultaneous", codes: ["j", "k"] }, mandatory: [], optional: [] },
      },
      value: "J",
      variant: false,
    };
    expect(keyRelation([chord], "de")).toBe("unrelated");
  });
});

describe("placeholderName", () => {
  const family = (template: string[], values: string[], extra: Partial<Family> = {}) => ({
    template: { parts: template },
    members: values.map((value, i) => ({
      binding: bind({ description: value, key: String(i) }),
      value,
      variant: false,
    })),
    keyRelation: "unrelated" as const,
    table: false,
    ...extra,
  });

  it("takes the noun before identifier-like values but never the verb", () => {
    expect(
      placeholderName(family(["select tab ", " in the browser"], ["1", "2", "3"]), { apps, ruleCoverage: 1 }),
    ).toBe("tab");
    expect(placeholderName(family(["scratchpad ", " on top"], ["1", "2", "3"]), { apps, ruleCoverage: 1 })).toBe(
      "value",
    );
    expect(placeholderName(family(["open the ", " now"], ["1", "2", "3"]), { apps, ruleCoverage: 1 })).toBe("value");
  });

  it("takes the noun after an article only for words", () => {
    expect(
      placeholderName(family(["open the ", " settings"], ["Sound", "Bluetooth", "Network"]), { apps, ruleCoverage: 1 }),
    ).toBe("settings");
    expect(
      placeholderName(family(["move to the ", ", dwindle"], ["left", "right", "top"]), { apps, ruleCoverage: 1 }),
    ).toBe("value");
  });

  it("falls back to key when the values are the keys", () => {
    expect(
      placeholderName(family(["press ", " again"], ["A", "B", "C"], { keyRelation: "identical" }), {
        apps,
        ruleCoverage: 1,
      }),
    ).toBe("key");
  });

  it("calls a family app when 60 % of its values are installed apps", () => {
    const values = ["Firefox", "Safari", "Zoom", "Mail", "Nothing"];
    expect(placeholderName(family(["focus ", " now"], values), { apps, ruleCoverage: 1 })).toBe("app");
    expect(placeholderName(family(["focus ", " now"], values.slice(2)), { apps, ruleCoverage: 1 })).toBe("value");
  });
});

describe("serializeGrouping and deserializeGrouping", () => {
  const bindings = [
    ...["1", "2", "3", "4", "5", "6"].map((n) => switchWorkspace(n)),
    switchWorkspace("7", "main"),
    focusApp("Firefox", "org.mozilla.firefox", "f"),
    focusApp("Safari", "com.apple.Safari", "w"),
    focusApp("Zotero", "org.zotero.zotero", "z"),
    bind({ description: "a single" }),
  ];
  const byId = new Map(bindings.map((binding) => [binding.id, binding]));
  const grouping = group(bindings);

  it("round-trips by binding id", () => {
    const text = serializeGrouping(grouping);
    const back = deserializeGrouping(text, byId);
    expect(back).toEqual(grouping);
    expect(back?.families[0].members[0].binding).toBe(bindings[0]);
    expect(serializeGrouping(back!)).toBe(text);
  });

  it("rejects a grouping that names a binding byId lacks", () => {
    const fewer = new Map(byId);
    fewer.delete(bindings[2].id);
    expect(deserializeGrouping(serializeGrouping(grouping), fewer)).toBeUndefined();
  });

  it("rejects a grouping that leaves out a binding of byId", () => {
    const more = new Map(byId);
    const extra = bind({ description: "new" });
    more.set(extra.id, extra);
    expect(deserializeGrouping(serializeGrouping(grouping), more)).toBeUndefined();
  });

  it("rejects malformed text, another version and doubled bindings", () => {
    expect(deserializeGrouping("", byId)).toBeUndefined();
    expect(deserializeGrouping("{", byId)).toBeUndefined();
    expect(deserializeGrouping("[]", byId)).toBeUndefined();
    const data = JSON.parse(serializeGrouping(grouping));
    expect(deserializeGrouping(JSON.stringify({ ...data, version: 0 }), byId)).toBeUndefined();
    expect(deserializeGrouping(JSON.stringify({ ...data, singles: [...data.singles, data.singles[0]] }), byId)).toBe(
      undefined,
    );
    const broken = structuredClone(data);
    broken.families[0].template = ["only one part"];
    expect(deserializeGrouping(JSON.stringify(broken), byId)).toBeUndefined();
    const badNote = structuredClone(data);
    badNote.families[0].members[6].note = { kind: "other" };
    expect(deserializeGrouping(JSON.stringify(badNote), byId)).toBeUndefined();
  });

  it("round-trips an ungrouped model", () => {
    const flat = group(bindings, { enabled: false });
    expect(deserializeGrouping(serializeGrouping(flat), byId)).toEqual(flat);
  });
});

// ---------------------------------------------------------------------------------------------
// The fixture: a frozen copy of the real config
// ---------------------------------------------------------------------------------------------

const fixture = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;

function profileOf(config: KarabinerConfig): Profile {
  const profiles = config.profiles ?? [];
  return profiles.find((profile) => profile.selected) ?? profiles[0];
}

function groupConfig(config: KarabinerConfig, overrides: Partial<GroupOptions> = {}) {
  const profile = profileOf(config);
  const layout = overrides.layout ?? options.layout;
  const { bindings } = extractBindings(profile, { layout, apps });
  const grouping = groupBindings(bindings, profile.complex_modifications?.rules ?? [], { ...options, ...overrides });
  return { bindings, grouping };
}

const live = groupConfig(fixture);

/** "‹key›=value" of every member, "*" after a variant's value. */
function memberList(family: Pick<Family, "members">, layout: "de" | "us" = "de"): string[] {
  return family.members.map((member) => {
    const key = member.binding.combo.key;
    return `${"code" in key ? keyLabel(key.code, layout) : "?"}=${member.value}${member.variant ? "*" : ""}`;
  });
}

describe("the fixture", () => {
  const { bindings, grouping } = live;
  const families = grouping.families;

  it("has 13 families of the expected sizes", () => {
    expect(families.map((family) => family.members.length)).toEqual([25, 13, 25, 39, 39, 10, 10, 3, 15, 8, 8, 5, 34]);
    expect(grouping.singles).toHaveLength(bindings.length - 234);
  });

  it("names the placeholders", () => {
    expect(families.map((family) => family.placeholder)).toEqual([
      "app",
      "workspace",
      "app",
      "workspace",
      "workspace",
      "scratchpad",
      "scratchpad",
      "value",
      "symbol",
      "value",
      "value",
      "settings",
      "emoji",
    ]);
    expect(families.map((family) => family.plural)).toEqual([
      "apps",
      "workspaces",
      "apps",
      "workspaces",
      "workspaces",
      "scratchpads",
      "scratchpads",
      "values",
      "symbols",
      "values",
      "values",
      "settings",
      "emojis",
    ]);
  });

  it("relates values to keys and flags the tables", () => {
    expect(families.map((family) => family.keyRelation)).toEqual([
      "unrelated",
      "identical",
      "unrelated",
      "identical",
      "identical",
      "mostly",
      "mostly",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
    ]);
    expect(families.map((family) => family.table)).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
      true,
      true,
      true,
      false,
      true,
    ]);
  });

  it("finds the templates", () => {
    const rendered = families.map((family) => renderTemplate(family.template, family.placeholder));
    expect(rendered[1]).toBe("switch to workspace ‹workspace› where it is, and focus it");
    expect(rendered[3]).toMatch(
      /^show workspace ‹workspace› on the display .* if ‹workspace› was visible .* that ‹workspace› replaced/,
    );
    expect(rendered[6]).toBe(
      "assign the focused window to scratchpad ‹scratchpad›, or take it out when it is in there already",
    );
    expect(rendered[7]).toBe("type ‹value› in the guest; the space completes the dead key");
    expect(rendered.slice(8)).toEqual([
      "paste ‹symbol›",
      "type ‹value›",
      "press ‹value›",
      "open the ‹settings› settings",
      "paste ‹emoji›",
    ]);
    expect(families[1].actionTemplate?.parts).toEqual(["omniwmctl command switch-workspace ", ""]);
    expect(families[0].actionTemplate?.parts.slice(1)).toEqual([" || open -b '", "'"]);
    expect(families[11].actionTemplate?.parts).toEqual(["open -u 'x-apple.systempreferences:", "'"]);
  });

  it("lists the members in source order with their values", () => {
    const apps =
      "A=Activity Monitor Ä=Microsoft Excel B=Burp Suite C=Visual Studio Code D=Rex E=Finder F=Firefox G=Google Chrome I=ChatGPT K=Calendar L=Claude M=Mail N=Notes O=Zoom Ö=Microsoft PowerPoint R=Reminders S=Slack T=Ghostty U=UTM Ü=Microsoft Word V=Preview W=Safari X=Xcode Y=Google Chrome Canary Z=Zotero";
    const pairs = (text: string) => text.split(/ (?=\S+=)/);
    expect(memberList(families[0])).toEqual(pairs(apps));
    expect(memberList(families[2])).toEqual(pairs(apps));
    expect(memberList(families[1]).join(" ")).toBe("1=1 2=2 3=3 4=4 5=5 6=6 7=7* 8=8* 9=9* 0=0 H=H J=J Q=Q");
    expect(memberList(families[5]).join(" ")).toBe("1=1 2=2 3=3 4=4 5=5 6=6 7=7 8=8 9=9 0=10");
    expect(memberList(families[7]).join(" ")).toBe("^=^ ´=´ ´=`");
    expect(memberList(families[9]).join(" ")).toBe(",=[ .=] -=| Ö={ Ä=} Ü=( +=) ß=\\");
    expect(memberList(families[10]).join(" ")).toBe("W=↑ A=← S=↓ D=→ Q=home E=end ↑=page up ↓=page down");
    expect(memberList(families[11]).join(" ")).toBe("A=Sound B=Bluetooth D=Displays N=Network S=Privacy & Security");
    expect(families[12].members.map((m) => m.value).slice(0, 4)).toEqual(["0️⃣", "1️⃣", "2️⃣", "3️⃣"]);
    expect(families[12].members.map((m) => m.value)).toContain("🤷‍♂️ (don't know)");
  });

  it("keeps the bundle IDs of the app families as action values", () => {
    expect(families[0].members.slice(0, 3).map((m) => m.actionValue)).toEqual([
      "com.apple.ActivityMonitor",
      "com.microsoft.Excel",
      "com.install4j.6592-1155-2163-3973.70",
    ]);
    expect(families[2].members[0].actionValue).toBe("com.apple.ActivityMonitor");
    // Only kept where it differs from the value: OmniWM numbers workspaces 0, H, J and Q 10, 18, 20 and 27.
    expect(families[1].members.filter((m) => m.actionValue).map((m) => `${m.value}→${m.actionValue}`)).toEqual([
      "0→10",
      "H→18",
      "J→20",
      "Q→27",
    ]);
    expect(families[11].members[0].actionValue).toBe("com.apple.Sound-Settings.extension");
  });

  it("has 6 variants, workspaces 7, 8 and 9 of the switch and summon families", () => {
    const variants = families.flatMap((family, index) =>
      family.members.filter((m) => m.variant).map((m) => [index, m.value, m.note?.kind]),
    );
    expect(variants).toEqual([
      [1, "7", "inserted"],
      [1, "8", "inserted"],
      [1, "9", "inserted"],
      [3, "7", "differs"],
      [3, "8", "differs"],
      [3, "9", "differs"],
    ]);
    const note = families[1].members.find((m) => m.variant)?.note;
    expect(note?.kind === "inserted" && note.text).toMatch(/pinned to the main display/);
  });

  it("gives every binding to exactly one family or the singles", () => {
    expectPartition(bindings, grouping);
    expect(new Set(families.map((family) => family.id)).size).toBe(families.length);
    for (const family of families) {
      expect(family.members.length).toBeGreaterThanOrEqual(3);
      expect(family.members.filter((m) => m.variant).length * 2).toBeLessThanOrEqual(family.members.length);
      expect(new Set(family.members.map((m) => m.binding.ruleIndex))).toEqual(new Set([family.ruleIndex]));
      const positions = family.members.map((m) => bindings.indexOf(m.binding));
      expect(positions).toEqual([...positions].sort((a, b) => a - b));
    }
  });

  it("keeps the singles in source order, the function key last", () => {
    const positions = grouping.singles.map((binding) => bindings.indexOf(binding));
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(grouping.singles.at(-1)?.source).toBe("fn_function_keys");
    expect(grouping.singles.map((b) => b.description)).toContain(
      "search the projects in ~/projects in Tinycast with Reponizer",
    );
  });

  it("round-trips through the cache format", () => {
    const byId = new Map(bindings.map((binding) => [binding.id, binding]));
    const back = deserializeGrouping(serializeGrouping(grouping), byId);
    expect(back).toEqual(grouping);
  });

  it("forms no families when disabled", () => {
    const off = groupBindings(bindings, profileOf(fixture).complex_modifications?.rules ?? [], {
      ...options,
      enabled: false,
    });
    expect(off.families).toEqual([]);
    expect(off.singles).toEqual(bindings);
  });

  it("drops the summon and send families to mostly with US labels", () => {
    const us = groupConfig(fixture, { layout: "us" }).grouping.families;
    expect(us.map((family) => family.keyRelation)).toEqual([
      "unrelated",
      "identical",
      "unrelated",
      "mostly",
      "mostly",
      "mostly",
      "mostly",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
      "unrelated",
    ]);
  });

  it("only adds pairs with a minimum size of 2", () => {
    const three = new Set(families.map((family) => templateKey(family.template)));
    const two = groupConfig(fixture, { minSize: 2 }).grouping.families.filter(
      (family) => !three.has(templateKey(family.template)),
    );
    expect(two.every((family) => family.members.length === 2)).toBe(true);
    expect(new Set(two.map((family) => family.members[0].binding.ruleName))).toEqual(
      // The two Reponizer searches form a pair of their own.
      new Set([
        "omniwm: window management",
        "omniwm: display management",
        "tinycast: reponizer",
        "Simlayer - space fn",
      ]),
    );
  });

  it("names the apps without the AppIndex from the bundle IDs or the template", () => {
    const profile = profileOf(fixture);
    const grouping = groupBindings(live.bindings, profile.complex_modifications?.rules ?? [], {
      ...options,
      apps: noApps,
    });
    expect(grouping.families.map((family) => family.placeholder).slice(0, 3)).toEqual(["window", "workspace", "value"]);
  });
});

// ---------------------------------------------------------------------------------------------
// Stress tests: synthetic variants of the real config, applied to the fixture
// ---------------------------------------------------------------------------------------------

const helper =
  "OMNIWM_PINNED_WORKSPACES='7,8,9' OMNIWM_FALLBACK_WORKSPACE='q' OMNIWM_FOLLOW_SECONDS='0.5' " +
  "OMNIWM_SWAP_SECONDS='0.5' OMNIWM_PULL_RESTORE_SECONDS='5' ~/.config/omniwm/helper/omniwm-helper";
const focusDescription = (app: string) =>
  `focus the ${app} window focused last, or while one has focus the one before it (by workspace, then window id, ` +
  `wrapping around); open ${app} when it has no window or the helper fails; skips hidden scratchpad windows`;
const pullDescription = (app: string) =>
  `pull a window of ${app} to the workspace on the display under the pointer and focus it: the one focused last, ` +
  `or while one has focus the one before it by window id, wrapping around; pressing again within 5 s sends it ` +
  `back and pulls the one before it (with a single window, only sends it back); skips hidden scratchpad windows, ` +
  `does nothing without a window`;

function stressConfig(mutate: (rules: Rule[]) => void): KarabinerConfig {
  const config = structuredClone(fixture);
  mutate(profileOf(config).complex_modifications?.rules ?? []);
  return config;
}

function ruleNamed(rules: Rule[], name: string): Rule & { manipulators: Manipulator[] } {
  const rule = rules.find((r) => r.description === name);
  if (!rule?.manipulators) throw new Error(`no rule ${name}`);
  return rule as Rule & { manipulators: Manipulator[] };
}

function key(code: string, mandatory?: string[]): FromEvent {
  return { key_code: code, ...(mandatory ? { modifiers: { mandatory } } : {}) };
}

function shell(from: FromEvent, command: string, description: string, conditions?: Condition[]): Manipulator {
  return { type: "basic", from, to: [{ shell_command: command }], description, ...(conditions ? { conditions } : {}) };
}

function familiesOf(config: KarabinerConfig, ruleName: string) {
  const { grouping } = groupConfig(config);
  return {
    families: grouping.families.filter((family) => family.members[0].binding.ruleName === ruleName),
    singles: grouping.singles.filter((binding) => binding.ruleName === ruleName),
    grouping,
  };
}

describe("stress tests", () => {
  it("A: a new app joins both app families", () => {
    const config = stressConfig((rules) => {
      const rule = ruleNamed(rules, "omniwm: app management");
      rule.manipulators.splice(
        rule.manipulators.findIndex((m) => m.description === "switch to workspace H where it is, and focus it"),
        1,
      );
      rule.manipulators.splice(
        8,
        0,
        shell(
          key("h", hyper),
          `${helper} cycle com.spotify.client || open -b 'com.spotify.client'`,
          focusDescription("Spotify"),
        ),
      );
      rule.manipulators.push(
        shell(key("h", ["left_command", ...hyper]), `${helper} pull com.spotify.client`, pullDescription("Spotify")),
      );
    });
    const { families, singles } = familiesOf(config, "omniwm: app management");
    expect(families.map((family) => [family.placeholder, family.members.length])).toEqual([
      ["app", 26],
      ["workspace", 12],
      ["app", 26],
    ]);
    expect(memberList(families[0])).toContain("H=Spotify");
    expect(families[0].members.find((m) => m.value === "Spotify")?.actionValue).toBe("com.spotify.client");
    expect(memberList(families[1]).join(" ")).toBe("1=1 2=2 3=3 4=4 5=5 6=6 7=7* 8=8* 9=9* 0=0 J=J Q=Q");
    expect(memberList(families[2]).at(-1)).toBe("H=Spotify");
    expect(singles).toHaveLength(1);
  });

  it("B: a new rule with a family in two browsers, a near miss and a duplicate", () => {
    const browsers: Condition[] = [
      { type: "frontmost_application_if", bundle_identifiers: ["^com\\.apple\\.Safari$", "^com\\.google\\.Chrome$"] },
    ];
    const tab = (n: string, description: string): Manipulator => ({
      type: "basic",
      from: key(n, ["left_command", "left_option"]),
      to: [{ key_code: n, modifiers: ["left_command"] }],
      description,
      conditions: browsers,
    });
    const close = (bundle: string): Manipulator => ({
      type: "basic",
      from: key("w", ["left_command", "left_shift"]),
      to: [{ key_code: "w", modifiers: ["left_command"] }],
      description: "close the tab",
      conditions: [{ type: "frontmost_application_if", bundle_identifiers: [bundle] }],
    });
    const config = stressConfig((rules) => {
      rules.splice(15, 0, {
        description: "browser: tabs",
        manipulators: [
          ...["1", "2", "3", "4", "5"].map((n) => tab(n, `select tab ${n} in the browser in front`)),
          tab("9", "select the last tab in the browser in front"),
          close("^com\\.apple\\.Safari$"),
          close("^com\\.google\\.Chrome$"),
        ],
      });
    });
    const { families, singles } = familiesOf(config, "browser: tabs");
    expect(families).toHaveLength(1);
    expect(families[0].placeholder).toBe("tab");
    expect(families[0].keyRelation).toBe("identical");
    expect(memberList(families[0]).join(" ")).toBe("1=1 2=2 3=3 4=4 5=5");
    expect(singles.map((b) => [b.description, b.contexts.length])).toEqual([
      ["select the last tab in the browser in front", 1],
      ["close the tab", 2],
    ]);
  });

  it("C: bindings that share a prefix with a family stay single", () => {
    const layerIf: Condition[] = [{ type: "variable_if", name: "emoji", value: 1 }];
    const config = stressConfig((rules) => {
      const apps = ruleNamed(rules, "omniwm: app management");
      apps.manipulators.push(
        shell(
          key("delete_or_backspace", hyper),
          `${helper} cycle com.apple.finder && osascript -e 'tell application "Finder" to empty trash'`,
          `${focusDescription("Finder")}, then empty the trash`,
        ),
        shell(
          key("spacebar", ["left_option", ...hyper]),
          `${helper} cycle com.google.Chrome; open -u 'chrome://newtab'`,
          "focus the Google Chrome window focused last and open a new tab in it",
        ),
      );
      const emoji = ruleNamed(rules, "Simlayer - emoji");
      emoji.manipulators.push(
        shell(
          { key_code: "p", modifiers: { optional: ["any"] } },
          "pbpaste | pbcopy",
          "paste the clipboard as plain text; strips formatting",
          layerIf,
        ),
        shell(
          { key_code: "l", modifiers: { optional: ["any"] } },
          "osascript -e paste",
          "paste 🔒 (lock) and press return twice",
          layerIf,
        ),
      );
    });
    const apps = familiesOf(config, "omniwm: app management");
    expect(apps.families.map((family) => family.members.length)).toEqual([25, 13, 25]);
    expect(apps.singles).toHaveLength(3);
    const emoji = familiesOf(config, "Simlayer - emoji");
    expect(emoji.families.map((family) => [family.placeholder, family.members.length])).toEqual([["emoji", 34]]);
    expect(emoji.singles.map((b) => b.description)).toEqual([
      "paste the clipboard as plain text; strips formatting",
      "paste 🔒 (lock) and press return twice",
    ]);
  });

  it("D: two members left are singles, three still a family", () => {
    const config = stressConfig((rules) => {
      const rule = ruleNamed(rules, "omniwm: scratchpad management");
      rule.manipulators = rule.manipulators.filter(
        (m) =>
          /scratchpad (1|2),/.test(m.description ?? "") ||
          /^show the windows of scratchpad (1|2|10) /.test(m.description ?? ""),
      );
    });
    const { families, singles } = familiesOf(config, "omniwm: scratchpad management");
    expect(families.map((family) => memberList(family).join(" "))).toEqual(["1=1 2=2 0=10"]);
    expect(families[0].keyRelation).toBe("unrelated");
    expect(singles.map((b) => b.description)).toEqual([
      "assign the focused window to scratchpad 1, or take it out when it is in there already",
      "assign the focused window to scratchpad 2, or take it out when it is in there already",
    ]);
  });

  it("E: a family split across modifiers stays one family", () => {
    const config = stressConfig((rules) => {
      const rule = ruleNamed(rules, "omniwm: app management");
      for (const [k, n] of [
        ["1", 11],
        ["2", 12],
        ["3", 13],
      ] as const) {
        rule.manipulators.push(
          shell(
            key(k, ["left_shift", ...hyper]),
            `omniwmctl command switch-workspace ${n}`,
            `switch to workspace ${n} where it is, and focus it`,
          ),
        );
      }
    });
    const { families } = familiesOf(config, "omniwm: app management");
    expect(families[1].members).toHaveLength(16);
    expect(families[1].members.filter((m) => m.variant)).toHaveLength(3);
    expect(families[1].members.slice(-3).map((m) => m.value)).toEqual(["11", "12", "13"]);
    expect(families[1].keyRelation).toBe("mostly");
  });

  it("F: a key that cycles two apps stays single", () => {
    const config = stressConfig((rules) => {
      const rule = ruleNamed(rules, "omniwm: app management");
      const index = rule.manipulators.findIndex((m) => m.description === focusDescription("Google Chrome"));
      rule.manipulators[index] = shell(
        key("g", hyper),
        `${helper} cycle com.google.Chrome com.google.Chrome.canary || open -b 'com.google.Chrome'`,
        "focus the Google Chrome or Google Chrome Canary window focused last, or while one has focus the one " +
          "before it: back through that app's windows (by workspace, then window id), then on to the next app's " +
          "last window (apps.json order, wrapping around); open Google Chrome when none of them has a window or " +
          "the helper fails; skips hidden scratchpad windows",
      );
    });
    const { families, singles } = familiesOf(config, "omniwm: app management");
    expect(families.map((family) => family.members.length)).toEqual([24, 13, 25]);
    expect(singles.some((b) => b.description.startsWith("focus the Google Chrome or Google Chrome Canary"))).toBe(true);
  });

  it("G: the bindings of a karabiner.ts layer() form a family", () => {
    const config = stressConfig((rules) => {
      rules.push({
        description: "Layer - nav",
        manipulators: [
          {
            type: "basic",
            from: { key_code: "tab", modifiers: { optional: ["any"] } },
            to: [{ set_variable: { name: "nav", value: 1 } }, { set_variable: { name: "__layer", value: 1 } }],
            to_after_key_up: [
              { set_variable: { name: "nav", value: 0 } },
              { set_variable: { name: "__layer", value: 0 } },
            ],
            to_if_alone: [{ key_code: "tab" }],
            conditions: [
              { type: "variable_unless", name: "nav", value: 1 },
              { type: "variable_unless", name: "__layer", value: 1 },
            ],
          },
          ...["1", "2", "3"].map((n) =>
            shell({ key_code: n }, `open -u 'https://example.com/${n}'`, `open bookmark ${n} in the default browser`, [
              { type: "variable_if", name: "nav", value: 1 },
            ]),
          ),
        ],
      });
    });
    const { families } = familiesOf(config, "Layer - nav");
    expect(families.map((family) => [family.placeholder, memberList(family).join(" ")])).toEqual([
      ["bookmark", "1=1 2=2 3=3"],
    ]);
    expect(families[0].members[0].binding.combo.layer?.variable).toBe("nav");
  });

  it("keeps every binding in exactly one place in every variant", () => {
    const config = stressConfig((rules) => {
      const rule = ruleNamed(rules, "omniwm: app management");
      rule.manipulators.push(rule.manipulators[0], rule.manipulators[30]);
    });
    const { bindings, grouping } = groupConfig(config);
    expectPartition(bindings, grouping);
  });

  it("groups a huge single bucket with skipped pairs in bounded time", () => {
    const config = stressConfig((rules) => {
      const merged = rules
        .filter((rule) => !/^Simlayer/.test(rule.description ?? ""))
        .flatMap((rule) => rule.manipulators ?? []);
      const again = merged.map((m) => ({ ...m, description: (m.description ?? "").replace(/^(\S+)/, "$1 again") }));
      rules.splice(0, rules.length, { description: "big", manipulators: [...merged, ...again] });
    });
    const start = Date.now();
    const { bindings, grouping } = groupConfig(config, { skipCoveredAbove: 200 });
    expect(Date.now() - start).toBeLessThan(10_000);
    expect(bindings.length).toBeGreaterThan(400);
    expectPartition(bindings, grouping);
    const apps = grouping.families.filter((family) => family.placeholder === "app");
    expect(apps.length).toBeGreaterThanOrEqual(4);
    expect(apps.every((family) => family.members.length === 25)).toBe(true);
  });
});

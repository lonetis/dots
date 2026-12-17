import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  actions,
  chooseAnotherTitle,
  chooseTitle,
  chordText,
  detailTitle,
  minimalLayout,
  panelKinds,
  panelLayout,
  shortcutOf,
  triggerWithTitle,
  type ActionId,
  type ActionShortcut,
  type PanelKind,
  type PanelLayout,
} from "../src/lib/actions";
import { readConfigFile } from "../src/lib/config";
import { formatContextOf } from "../src/lib/format";
import { parseModifier } from "../src/lib/keys";
import { parseQuery } from "../src/lib/query";
import { buildIndex, search } from "../src/lib/search";
import { shortTitle } from "../src/lib/text";
import type { Binding, ConfigFile, Family, Model, ModifierKind, Row } from "../src/lib/types";
import { browseSections, dropdownModel, parseFilter, setSections } from "../src/lib/view";
import { RowActions, type ViewContext } from "../src/components/RowActions";
import type { StoredState } from "../src/hooks/useStoredState";
import { hostElements } from "./fixtures/raycast";
import { configFile, fixtureIndex, fixtureText, modelOf } from "./fixtures/synthetic";

vi.mock("@raycast/api", () => import("./fixtures/raycast"));

// The action shortcuts of every panel: none may be a chord Tinycast keeps for itself, none may be
// used twice in one panel, and none may be the trigger of a binding Karabiner applies everywhere,
// because Karabiner would turn the key press into that binding's output before Tinycast saw it.
// Tinycast runs a row's first action on ↵ and on any click, so it must be declared on ↵ and, except
// in the picker, be harmless.

/**
 * Chords Tinycast handles itself (its shortcuts doc and pull-window's notes), ⌘⇧C for its Copy
 * Deeplink, and ⌘Q ⌘F ⌘N, which macOS and most apps own.
 */
const taken: ActionShortcut[] = [
  { modifiers: ["cmd"], key: "m" },
  { modifiers: ["cmd"], key: "h" },
  { modifiers: ["cmd"], key: "z" },
  { modifiers: ["cmd"], key: "x" },
  { modifiers: ["cmd"], key: "c" },
  { modifiers: ["cmd"], key: "v" },
  { modifiers: ["cmd"], key: "a" },
  { modifiers: ["ctrl", "cmd"], key: "f" },
  { modifiers: ["cmd"], key: "w" },
  { modifiers: ["cmd"], key: "." },
  { modifiers: ["cmd"], key: "k" },
  { modifiers: ["cmd"], key: "p" },
  { modifiers: ["cmd"], key: "," },
  { modifiers: ["cmd"], key: "escape" },
  { modifiers: ["cmd", "shift"], key: "c" },
  { modifiers: ["cmd"], key: "q" },
  { modifiers: ["cmd"], key: "f" },
  { modifiers: ["cmd"], key: "n" },
];

const takenChords = new Set(taken.map(chordText));
const allIds = Object.keys(actions) as ActionId[];
const enter = "↵";
const cmdEnter = "⌘↵";

/** The empty views have no rows to click, so their first action keeps its own chord. */
const emptyViews: readonly PanelKind[] = ["noMatch", "configError"];

/** First actions that are harmless to run on a mere click: they show, push a screen or set the filter. */
const harmless: readonly ActionId[] = ["showDetails", "choose", "showKeyboardMap", "showLayer", "searchAll", "showSet"];

/** A panel as it is when its row offers every action. */
function fullLayout(panel: PanelKind): PanelLayout {
  return panelLayout(panel, () => true);
}

/** Every shortcut any panel uses, with where. */
function allShortcuts(): { shortcut: ActionShortcut; chord: string; where: string }[] {
  return panelKinds.flatMap((panel) =>
    fullLayout(panel)
      .flat()
      .flatMap(({ id, shortcut }) =>
        shortcut ? [{ shortcut, chord: chordText(shortcut), where: `${panel}.${id}` }] : [],
      ),
  );
}

describe("the action registry", () => {
  it("gives every action its own id and a title", () => {
    for (const id of allIds) {
      expect(actions[id].id).toBe(id);
      expect(actions[id].title.trim()).not.toBe("");
    }
  });

  it("puts Copy Shortcut on ⌥⌘C and Copy Command on ⌘⇧.", () => {
    expect(chordText(shortcutOf("copyShortcut")!)).toBe("⌥⌘C");
    expect(chordText(shortcutOf("copyCommand")!)).toBe("⇧⌘.");
  });

  it("puts the trigger variants and the view actions on their chords", () => {
    const chords = Object.fromEntries(
      (["triggerTwice", "triggerDelayed", "toggleDetail", "keyboardMap", "showInSection", "reload"] as const).map(
        (id) => [id, chordText(shortcutOf(id)!)],
      ),
    );
    expect(chords).toEqual({
      triggerTwice: "⌃↵",
      triggerDelayed: "⌥↵",
      toggleDetail: "⌘D",
      keyboardMap: "⌘G",
      showInSection: "⌘L",
      reload: "⌘R",
    });
  });

  it("writes chords in Apple's order whatever the order of the modifiers", () => {
    expect(chordText({ modifiers: ["cmd", "opt"], key: "c" })).toBe("⌥⌘C");
    expect(chordText({ modifiers: ["shift", "ctrl"], key: "return" })).toBe("⌃⇧↵");
    expect(chordText({ modifiers: [], key: "return" })).toBe("↵");
  });

  it("titles the actions that name a placeholder or a value", () => {
    expect(chooseTitle("workspace")).toBe("Choose Workspace…");
    expect(chooseAnotherTitle("app")).toBe("Choose Another App…");
    expect(triggerWithTitle("Firefox")).toBe("Trigger with Firefox");
    expect([detailTitle(false), detailTitle(true)]).toEqual(["Show Details", "Hide Details"]);
  });
});

describe("panelLayout", () => {
  it("uses no chord Tinycast takes", () => {
    expect(allShortcuts().filter(({ chord }) => takenChords.has(chord))).toEqual([]);
  });

  it("never repeats a chord or an action within a panel", () => {
    for (const panel of panelKinds) {
      const layout = fullLayout(panel).flat();
      const chords = layout.flatMap((action) => (action.shortcut ? [chordText(action.shortcut)] : []));
      expect(new Set(chords).size, `${panel}: ${chords.join(" ")}`).toBe(chords.length);
      expect(new Set(layout.map((action) => action.id)).size, panel).toBe(layout.length);
    }
  });

  it("declares ↵ on the first action of every row's panel, and only there", () => {
    for (const panel of panelKinds.filter((kind) => !emptyViews.includes(kind))) {
      const onEnter = fullLayout(panel)
        .flat()
        .filter((action) => action.shortcut && chordText(action.shortcut) === enter);
      expect(onEnter, panel).toEqual([fullLayout(panel)[0][0]]);
    }
  });

  it("keeps the first action harmless everywhere but in the picker, where ↵ triggers", () => {
    const firsts = Object.fromEntries(panelKinds.map((panel) => [panel, fullLayout(panel)[0][0].id]));
    expect(firsts).toEqual({
      concrete: "showDetails",
      picker: "trigger",
      family: "choose",
      free: "showDetails",
      freeKeys: "showKeyboardMap",
      layer: "showLayer",
      more: "searchAll",
      keymap: "showSet",
      noMatch: "reload",
      configError: "reload",
    });
    for (const panel of panelKinds.filter((kind) => kind !== "picker" && !emptyViews.includes(kind))) {
      expect(harmless, panel).toContain(firsts[panel]);
    }
  });

  it("puts a row's trigger on ⌘↵ and its second plan on ⌘⇧↵, and the picker's one step earlier", () => {
    const chordsOf = (panel: PanelKind, offered: ActionId[]) =>
      Object.fromEntries(
        panelLayout(panel, (id) => offered.includes(id))
          .flat()
          .map((action) => [action.id, action.shortcut && chordText(action.shortcut)]),
      );
    expect(chordsOf("concrete", ["showDetails", "trigger", "second", "chooseAnother"])).toEqual({
      showDetails: enter,
      trigger: cmdEnter,
      second: "⇧⌘↵",
    });
    // A member without a second plan offers its family's picker on the same chord instead.
    expect(chordsOf("concrete", ["showDetails", "trigger", "chooseAnother"])).toEqual({
      showDetails: enter,
      trigger: cmdEnter,
      chooseAnother: "⇧⌘↵",
    });
    expect(chordsOf("picker", ["trigger", "second", "chooseAnother", "showInSection"])).toEqual({
      trigger: enter,
      second: cmdEnter,
    });
    expect(chordsOf("family", ["choose", "triggerLast"])).toEqual({ choose: enter, triggerLast: cmdEnter });
  });

  it("lays out the shortcut panels with the actions that work on a shortcut, none on raw karabiner.json", () => {
    const ids = (panel: PanelKind) => fullLayout(panel).map((section) => section.map((action) => action.id));
    expect(ids("concrete")).toEqual([
      ["showDetails", "trigger", "second", "triggerTwice", "triggerDelayed"],
      ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "showInSection", "reload"],
      ["openTriggerLog", "openPreferences"],
    ]);
    expect(ids("picker")).toEqual([
      ["trigger", "second", "triggerTwice", "triggerDelayed"],
      ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "reload"],
      ["openTriggerLog", "openPreferences"],
    ]);
    expect(ids("family")).toEqual([
      ["choose", "triggerLast"],
      ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "showInSection", "reload"],
      ["openPreferences"],
    ]);
    expect(ids("free")).toEqual([["showDetails", "copyShortcut", "keyboardMap", "toggleDetail", "reload"]]);
  });

  it("leaves out what the row doesn't offer, and the sections that end up empty", () => {
    expect(panelLayout("concrete", (id) => id === "showDetails" || id === "reload")).toEqual([
      [{ id: "showDetails", shortcut: { modifiers: [], key: "return" } }],
      [{ id: "reload", shortcut: { modifiers: ["cmd"], key: "r" } }],
    ]);
  });

  it("cuts a panel to its first and ⌘↵ actions for rows that aren't selected", () => {
    for (const panel of panelKinds) {
      const full = fullLayout(panel).flat();
      const kept = minimalLayout(fullLayout(panel)).flat();
      expect(kept[0], panel).toEqual(full[0]);
      expect(kept.slice(1), panel).toEqual(
        full.slice(1).filter((action) => action.shortcut && chordText(action.shortcut) === cmdEnter),
      );
    }
    expect(minimalLayout([])).toEqual([]);
  });
});

/** An action as a rendered panel holds it. */
interface RenderedAction {
  kind: string;
  title: string;
  chord?: string;
}

/** The actions of a rendered panel in order. */
function renderedActions(node: unknown): RenderedAction[] {
  return hostElements(node, ["Action", "Action.Push"]).map(({ name, props }) => {
    const shortcut = props.shortcut as ActionShortcut | undefined;
    return { kind: name, title: String(props.title), ...(shortcut ? { chord: chordText(shortcut) } : {}) };
  });
}

describe("the panels as rendered", () => {
  const apps = fixtureIndex;
  let model: Model;
  const rows: { row: Row; place: "list" | "picker" }[] = [];
  let view: ViewContext;

  beforeAll(() => {
    model = modelOf(fixtureText());
    const ctx = formatContextOf(model);
    const families = model.entries.flatMap((entry) => (entry.kind === "family" ? [entry.family] : []));
    const stored: StoredState = {
      showingDetail: false,
      toggleDetail: () => undefined,
      showDetail: () => undefined,
      // A last value for every family, so the family rows offer ⌘↵ too.
      lastValues: new Map(families.map((family) => [family.id, family.members[0].value])),
      rememberValue: async () => undefined,
    };
    view = {
      model,
      launch: { apps },
      ctx,
      stored,
      reload: () => undefined,
      confirm: "risky",
      query: "",
      filter: { current: { kind: "all" }, apply: () => undefined },
    };
    const index = buildIndex(model, apps);
    const lists = [
      ...dropdownModel(model, ctx).flatMap((section) =>
        section.items.map((item) => browseSections(model, parseFilter(item.value, model), { apps })),
      ),
      ...model.sets.map((set) => setSections(model, set.id)),
      ...["hyper cmd 1", "hyper ctrl", "s", "f", "firefox", "workspace", "zzz"].flatMap((query) =>
        ["all", `section:${model.sections[0].id}`].map((filter) =>
          search(model, index, parseQuery(query, model), parseFilter(filter, model), { apps }),
        ),
      ),
    ];
    const seen = new Set<string>();
    for (const row of lists.flat().flatMap((section) => section.rows)) {
      if (seen.has(`${row.kind}:${row.id}`)) continue;
      seen.add(`${row.kind}:${row.id}`);
      rows.push({ row, place: "list" });
    }
    rows.push(
      ...families.flatMap((family) =>
        family.members.map((member) => ({ row: pickerRow(family, member), place: "picker" as const })),
      ),
    );
  });

  function pickerRow(family: Family, member: Family["members"][number]): Row {
    return {
      kind: "member",
      id: `member:${member.binding.id}`,
      family,
      member,
      text: shortTitle(member.binding.description, model.qualifiers),
    };
  }

  function rendered(row: Row, place: "list" | "picker", full = true): RenderedAction[] {
    const context = place === "picker" ? { ...view, filter: undefined } : view;
    return renderedActions(RowActions({ row, view: context, place, full }));
  }

  it("covers every kind of row", () => {
    expect(new Set(rows.map(({ row }) => row.kind))).toEqual(
      new Set(["single", "family", "member", "free", "free-keys", "layer", "more"]),
    );
  });

  it("puts the first action on ↵ and never repeats or takes a chord", () => {
    for (const { row, place } of rows) {
      const panel = rendered(row, place);
      const where = `${place} ${row.id}: ${panel.map((action) => `${action.title} ${action.chord ?? ""}`).join(", ")}`;
      expect(panel[0]?.chord, where).toBe(enter);
      expect(
        panel.filter((action) => action.chord === enter),
        where,
      ).toHaveLength(1);
      const chords = panel.flatMap((action) => (action.chord ? [action.chord] : []));
      expect(new Set(chords).size, where).toBe(chords.length);
      expect(
        chords.filter((chord) => takenChords.has(chord)),
        where,
      ).toEqual([]);
      expect(
        panel.every((action) => action.title.trim() !== "" && action.title !== "undefined"),
        where,
      ).toBe(true);
    }
  });

  it("only triggers on ↵ in the picker; elsewhere ↵ shows the details or opens something", () => {
    for (const { row, place } of rows) {
      const first = rendered(row, place)[0];
      const where = `${place} ${row.id}`;
      if (place === "picker") {
        expect(first.title, where).toMatch(/Trigger/);
        continue;
      }
      const expected: Record<Row["kind"], string> = {
        single: "Show Details",
        member: "Show Details",
        family: row.kind === "family" ? chooseTitle(row.entry.family.placeholder) : "",
        free: "Show Details",
        "free-keys": "Show Keyboard Map",
        layer: "Show Layer",
        more: "Search All Shortcuts",
      };
      expect(first.title, where).toBe(expected[row.kind]);
    }
  });

  it("shows the details on ↵ for the row of a layer without bindings, which has no section to show", () => {
    const layer = model.layers[0];
    const panel = rendered({ kind: "layer", id: `layer-trigger:${layer.variable}`, layer }, "list");
    expect(panel[0]).toMatchObject({ title: "Show Details", chord: enter });
    expect(panel.map((action) => action.title)).not.toContain("Show Layer");
  });

  it("triggers a single or member row on ⌘↵ and a family row's last value too", () => {
    for (const { row, place } of rows) {
      if (place !== "list" || (row.kind !== "single" && row.kind !== "member" && row.kind !== "family")) continue;
      const onCmdEnter = rendered(row, place).find((action) => action.chord === cmdEnter);
      expect(onCmdEnter?.title, row.id).toMatch(/Trigger/);
    }
  });

  it("copies the shortcut and the command, never the manipulator, the description or a free combo's JSON", () => {
    const copies = new Set(
      rows.flatMap(({ row, place }) =>
        rendered(row, place).flatMap((action) => (action.title.startsWith("Copy") ? [action.title] : [])),
      ),
    );
    expect([...copies].sort()).toEqual(["Copy Command", "Copy Free Keys", "Copy Shortcut"]);
  });

  it("gives a row that isn't selected only its first and ⌘↵ actions, on the same chords", () => {
    for (const { row, place } of rows) {
      const full = rendered(row, place);
      expect(rendered(row, place, false), `${place} ${row.id}`).toEqual(
        full.filter((action, index) => index === 0 || action.chord === cmdEnter),
      );
    }
  });
});

/** Raycast's modifier names as Karabiner's modifier kinds. */
const modifierKinds: Record<ActionShortcut["modifiers"][number], ModifierKind> = {
  cmd: "command",
  ctrl: "control",
  opt: "option",
  shift: "shift",
};

/**
 * The Karabiner key code of a shortcut key. Tinycast resolves shortcuts through the ASCII-capable
 * layout, and Karabiner names keys by their US position, so letters and "." map one to one.
 */
const namedKeys: Record<string, string> = {
  return: "return_or_enter",
  enter: "return_or_enter",
  escape: "escape",
  delete: "delete_or_backspace",
  tab: "tab",
  space: "spacebar",
  ".": "period",
  ",": "comma",
};

function keyCodeOf(shortcut: ActionShortcut): string {
  return namedKeys[shortcut.key] ?? shortcut.key.toLowerCase();
}

/**
 * Whether Karabiner would catch the chord as this binding: same key, every mandatory modifier held,
 * and every other held modifier allowed as optional. Sides are ignored, which errs on the safe side:
 * a binding on right ⌘ still counts against ⌘ chords.
 */
function swallows(binding: Binding, shortcut: ActionShortcut): boolean {
  const { key, mandatory, optional } = binding.combo;
  if (key.type !== "key_code" || key.code !== keyCodeOf(shortcut)) return false;
  const held = new Set(shortcut.modifiers.map((modifier) => modifierKinds[modifier]));
  const kindsOf = (names: string[]) =>
    new Set(names.map((name) => parseModifier(name)?.kind).filter((kind) => kind !== undefined));
  const required = kindsOf(mandatory);
  const allowed = kindsOf(optional);
  const anyAllowed = optional.includes("any");
  return (
    [...required].every((kind) => held.has(kind)) &&
    [...held].every((kind) => required.has(kind) || anyAllowed || allowed.has(kind))
  );
}

/** Bindings Karabiner applies in every app and without a layer: the ones that would take an action's chord. */
function unconditional(bindings: Binding[]): Binding[] {
  return bindings.filter((binding) => binding.conditions.length === 0 && !binding.combo.layer);
}

function collisions(bindings: Binding[]): string[] {
  const found: string[] = [];
  for (const { shortcut, chord, where } of allShortcuts()) {
    for (const binding of unconditional(bindings)) {
      if (swallows(binding, shortcut)) found.push(`${where} (${chord}) = ${binding.id} ${binding.description}`);
    }
  }
  return found;
}

describe("swallows", () => {
  const binding = (mandatory: string[], optional: string[] = [], code = "d") =>
    ({ combo: { key: { type: "key_code", code }, mandatory, optional }, conditions: [] }) as unknown as Binding;

  it("matches the same key and modifier kinds, whatever their side", () => {
    expect(swallows(binding(["left_command"]), { modifiers: ["cmd"], key: "d" })).toBe(true);
    expect(swallows(binding(["right_command"]), { modifiers: ["cmd"], key: "d" })).toBe(true);
    expect(swallows(binding(["command", "option"]), { modifiers: ["cmd"], key: "d" })).toBe(false);
    expect(swallows(binding(["command"]), { modifiers: ["cmd"], key: "g" })).toBe(false);
  });

  it("lets optional modifiers and `any` take extra held modifiers", () => {
    expect(swallows(binding([], ["any"], "return_or_enter"), { modifiers: ["ctrl"], key: "return" })).toBe(true);
    expect(swallows(binding(["control"], ["shift"]), { modifiers: ["ctrl", "shift"], key: "d" })).toBe(true);
    expect(swallows(binding(["control"]), { modifiers: ["ctrl", "shift"], key: "d" })).toBe(false);
  });

  it("reads `.` and return as their key codes", () => {
    expect(swallows(binding(["command", "shift"], [], "period"), { modifiers: ["cmd", "shift"], key: "." })).toBe(true);
  });
});

const livePath = join(homedir(), ".config", "karabiner", "karabiner.json");

function checkConfig(name: string, load: () => ConfigFile) {
  describe(name, () => {
    let bindings: Binding[] = [];

    beforeAll(() => {
      bindings = modelOf(load().text).bindings;
    });

    it("has unconditional bindings to check against", () => {
      expect(unconditional(bindings).length).toBeGreaterThan(0);
    });

    it("uses no chord an unconditional, non-layer binding takes", () => {
      expect(collisions(bindings)).toEqual([]);
    });
  });
}

checkConfig("the frozen fixture", () => configFile(fixtureText()));

describe.skipIf(!existsSync(livePath))("the live config", () => {
  checkConfig(livePath, () => {
    const read = readConfigFile(livePath);
    if (!read.ok) throw new Error(`can't read ${livePath}: ${JSON.stringify(read.error)}`);
    return read.value;
  });
});

import { describe, expect, it, vi } from "vitest";
import { formatContextOf } from "../src/lib/format";
import { parseQuery } from "../src/lib/query";
import { shortTitle } from "../src/lib/text";
import { buildIndex, search } from "../src/lib/search";
import type { Binding, Entry, Manipulator, Model, ModifierSet, Row, ViewSection } from "../src/lib/types";
import { bindingRow, browseSections, dropdownModel, entryRow, parseFilter, setSections } from "../src/lib/view";
import { setKeywords } from "../src/components/KeyboardMapView";
import { StatusEmptyView } from "../src/components/ShortcutList";
import { commandText, familyCommandText, RowActions, type ViewContext } from "../src/components/RowActions";
import { detailRowIds, newRowCache, RowItem, type RowPanel } from "../src/components/RowItem";
import { isOnTop } from "../src/hooks/store";
import { errorDescription, errorTitle } from "../src/hooks/useModel";
import type { StoredState } from "../src/hooks/useStoredState";
import { hostElements } from "./fixtures/raycast";
import {
  fixtureApps,
  fixtureText,
  loadFixture,
  withDuplicate,
  withFnAndSimple,
  fixtureIndex as apps,
  modelOf,
} from "./fixtures/synthetic";

vi.mock("@raycast/api", async () => ({
  ...(await import("./fixtures/raycast")),
  // The native call fails, as it might for a folder that doesn't exist.
  showInFinder: async () => {
    throw new Error("no such folder");
  },
}));

// What the components add on top of lib/: the row accessories and texts, the Keyboard Map's
// keywords, the error view, and the item ids Tinycast needs unique.

function viewOf(model: Model): ViewContext {
  const ctx = formatContextOf(model);
  const stored: StoredState = {
    showingDetail: false,
    toggleDetail: () => undefined,
    showDetail: () => undefined,
    lastValues: new Map(),
    rememberValue: async () => undefined,
  };
  return { model, launch: { apps }, ctx, stored, reload: () => undefined, confirm: "risky", query: "" };
}

/** The props Tinycast gets for a row while browsing. */
function itemOf(model: Model, row: Row) {
  return RowItem({ row, view: viewOf(model), cache: newRowCache(), searching: false, panel: "minimal", detail: false })
    .props as { title: string; subtitle?: string; accessories?: Record<string, unknown>[] };
}

/** A row's accessories, left to right: "[Hyper]" for a tag, "P" for a text, "icon Warning" for an icon. */
function accessoriesOf(model: Model, row: Row): string[] {
  const text = (value: unknown) => (typeof value === "string" ? value : String((value as { value: unknown }).value));
  return (itemOf(model, row).accessories ?? []).map((accessory) => {
    if (accessory.tag !== undefined) return `[${text(accessory.tag)}]`;
    if (accessory.text !== undefined) return text(accessory.text);
    return `icon ${String((accessory.icon as { source: unknown }).source)}`;
  });
}

function familyRow(model: Model, id: string): Row {
  const entry = model.entries.find((candidate): candidate is Extract<Entry, { kind: "family" }> => candidate.id === id);
  if (!entry) throw new Error(`no family ${id}`);
  return entryRow(entry);
}

describe("row accessories", () => {
  const model = modelOf(loadFixture());
  const row = (id: string) => bindingRow(model, model.byId.get(id)!);

  it("are the colored modifier tag and the key for a plain binding", () => {
    expect(accessoriesOf(model, row("r5.m63"))).toEqual(["[Hyper]", "P"]);
  });

  it("say nothing about tapping, holding or triggering: a tap/hold key and the Hyper key show their key alone", () => {
    expect(accessoriesOf(model, row("r1.m0"))).toEqual(["⇥"]);
    expect(model.byId.get("r0.m0")!.run.ok).toBe(false);
    expect(accessoriesOf(model, row("r0.m0"))).toEqual(["⇪"]);
  });

  it("put the grey qualifier and the condition tag before the shortcut", () => {
    expect(accessoriesOf(model, row("r11.m1"))).toEqual(["[in UTM]", "[⇧]", "^"]);
    expect(accessoriesOf(model, row("r8.m8"))[0]).toBe("niri only");
  });

  it("mark a binding Karabiner never runs with the red ⚠ before its shortcut", () => {
    const duplicated = modelOf(withDuplicate(loadFixture()));
    const shadowed = duplicated.bindings.find((binding) => binding.shadowedBy)!;
    expect(accessoriesOf(duplicated, bindingRow(duplicated, shadowed))).toEqual(["icon Warning", "[Hyper]", "F"]);
    // The winner by its short title, as its row titles it, not by its whole description.
    const [warning] = itemOf(duplicated, bindingRow(duplicated, shadowed)).accessories!;
    expect(warning.tooltip).toBe(
      "Karabiner never runs this: “Focus the Firefox window focused last” takes Hyper F first",
    );
  });

  it("give a family row its shortcut without a member count, and a member that differs no tag of its own", () => {
    expect(accessoriesOf(model, familyRow(model, "e144cf38"))).toEqual(["[Hyper]", "‹key›"]);
    const members = model.entries.flatMap((entry) => (entry.kind === "family" ? entry.family.members : []));
    const differing = members.filter((member) => member.note?.kind === "differs");
    expect(differing.length).toBeGreaterThan(0);
    for (const member of differing) {
      const texts = accessoriesOf(model, bindingRow(model, member.binding));
      expect(texts, member.value).not.toContain("[differs]");
    }
  });

  it("tags a device's own function keys and simple modifications with the device", () => {
    const withDevices = modelOf(withFnAndSimple(loadFixture()));
    const device = withDevices.bindings.filter((binding) => binding.device);
    expect(device.length).toBeGreaterThan(0);
    for (const binding of device) {
      expect(accessoriesOf(withDevices, bindingRow(withDevices, binding))).toContain(`[device ${binding.device}]`);
    }
    const profileWide = withDevices.bindings.find(
      (binding) => binding.source === "simple_modifications" && !binding.device,
    );
    expect(profileWide).toBeDefined();
    const texts = accessoriesOf(withDevices, bindingRow(withDevices, profileWide!));
    expect(texts.some((text) => text.startsWith("[device "))).toBe(false);
  });
});

describe("row texts", () => {
  const model = modelOf(loadFixture());

  it("give a binding the rest of its description as subtitle, and a generated one none", () => {
    expect(itemOf(model, bindingRow(model, model.byId.get("r5.m63")!)).subtitle).toBe(
      "close it when it has focus there, or open 1Password when it has no window; skips hidden scratchpad windows",
    );
    expect(model.byId.get("fn.0")!.synthesized).toBe(true);
    expect(itemOf(model, bindingRow(model, model.byId.get("fn.0")!)).subtitle).toBeUndefined();
  });

  it("preview a family's values without saying which differ", () => {
    expect(itemOf(model, familyRow(model, "876aa382")).subtitle).toBe("1–9, 0, H, J, Q");
  });

  it("list what a search matched in a family without counting it", () => {
    const row = familyRow(model, "e144cf38") as Extract<Row, { kind: "family" }>;
    const members = row.entry.family.members;
    expect(itemOf(model, { ...row, matches: members.slice(0, 4) }).subtitle).toBe(
      "Matches: Activity Monitor, Microsoft Excel, Burp Suite, …",
    );
    expect(itemOf(model, { ...row, matches: members.slice(0, 2) }).subtitle).toBe(
      "Matches: Activity Monitor, Microsoft Excel",
    );
  });

  it("title a layer row as its section and count nothing on it or on a free-keys row", () => {
    const symbols = model.layers.find((layer) => layer.variable === "symbols")!;
    const empty = itemOf(model, { kind: "layer", id: "layer-trigger:symbols", layer: symbols });
    expect(empty).toMatchObject({ title: "Symbols layer · hold S" });
    expect(empty.subtitle).toBeUndefined();
    const section = model.sections.find((candidate) => candidate.layer)!;
    expect(itemOf(model, { kind: "layer", id: "layer", layer: section.layer!, section }).subtitle).toBeUndefined();
    const keys = itemOf(model, { kind: "free-keys", id: "keys", setId: "none", keys: ["Q"] });
    expect(keys).toMatchObject({ title: "Free with No modifier", subtitle: "Q" });
    expect(keys.accessories).toBeUndefined();
  });

  it("counts the More row's matches in the singular for one and in the plural for more", () => {
    expect(itemOf(model, { kind: "more", id: "more", count: 1, filterTitle: "Browser" }).title).toBe(
      "1 more match outside Browser",
    );
    expect(itemOf(model, { kind: "more", id: "more", count: 2, filterTitle: "Browser" }).title).toBe(
      "2 more matches outside Browser",
    );
  });
});

describe("member rows", () => {
  const model = modelOf(loadFixture());

  it("give every member an icon, its binding's when its value has none", () => {
    // Without one, a workspace member's title started further left than every other row's.
    const families = model.entries.flatMap((entry) => (entry.kind === "family" ? [entry.family] : []));
    const workspaces = families.find((family) => family.placeholder === "workspace");
    expect(workspaces).toBeDefined();
    for (const family of families) {
      for (const member of family.members) {
        const text = shortTitle(member.binding.description, model.qualifiers);
        const row: Row = { kind: "member", id: `member:${member.binding.id}`, family, member, text };
        const props = RowItem({
          row,
          view: viewOf(model),
          cache: newRowCache(),
          searching: true,
          panel: "minimal",
          detail: false,
        }).props as { icon?: unknown };
        expect(props.icon, member.binding.description).toBeDefined();
      }
    }
  });
});

describe("rows around the selection", () => {
  const ids = ["a", "b", "c", "d", "e"];

  it("pass their detail: the selected row, its neighbours and the first row", () => {
    expect([...detailRowIds(ids, "c")].sort()).toEqual(["a", "b", "c", "d"]);
    expect([...detailRowIds(ids, "e")].sort()).toEqual(["a", "d", "e"]);
    expect([...detailRowIds(ids, "a")].sort()).toEqual(["a", "b"]);
  });

  it("start from the first row while no selection is reported or the selected row is gone", () => {
    expect([...detailRowIds(ids, null)].sort()).toEqual(["a", "b"]);
    expect([...detailRowIds(ids, "gone")].sort()).toEqual(["a", "b"]);
    expect([...detailRowIds([], "a")]).toEqual([]);
  });

  it("get a detail only when picked and the pane shows, and no actions on a covered screen", () => {
    const model = modelOf(loadFixture());
    const row = bindingRow(model, model.bindings[0]);
    const showing: ViewContext = { ...viewOf(model), stored: { ...viewOf(model).stored, showingDetail: true } };
    const props = (view: ViewContext, panel: RowPanel, detail: boolean) =>
      RowItem({ row, view, cache: newRowCache(), searching: false, panel, detail }).props as {
        detail?: unknown;
        actions?: unknown;
      };
    expect(props(showing, "minimal", true).detail).toBeDefined();
    expect(props(showing, "minimal", false).detail).toBeUndefined();
    expect(props(viewOf(model), "full", true).detail).toBeUndefined();
    expect(props(showing, "minimal", false).actions).toBeDefined();
    expect(props(showing, "none", false).actions).toBeUndefined();
  });
});

describe("the navigation stack", () => {
  it("has one screen on top: the last that joined, or one being pushed that hasn't joined yet", () => {
    const root = {};
    const pushed = {};
    expect(isOnTop([], root)).toBe(true);
    expect(isOnTop([root], root)).toBe(true);
    expect(isOnTop([root], pushed)).toBe(true);
    expect(isOnTop([root, pushed], root)).toBe(false);
    expect(isOnTop([root, pushed], pushed)).toBe(true);
  });
});

describe("Copy Command", () => {
  const model = modelOf(loadFixture());
  const binding = model.bindings[0];
  const withOutputs = (fields: Record<string, unknown>): Binding => ({
    ...binding,
    manipulator: { type: "basic", from: { key_code: "a" }, ...fields } as Manipulator,
  });
  const titles = (row: Row) =>
    hostElements(RowActions({ row, view: viewOf(model), place: "list", full: true }), ["Action", "Action.Push"]).map(
      ({ props }) => String(props.title),
    );
  const familyOf = (id: string) => (familyRow(model, id) as Extract<Row, { kind: "family" }>).entry.family;

  it("copies the shell commands of every output list, whatever shape the lists have", () => {
    const odd = withOutputs({
      to: [null, { shell_command: "echo hi" }],
      to_if_alone: { key_code: "b" },
      to_after_key_up: { shell_command: "echo up" },
    });
    expect(commandText(odd)).toBe("echo hi\necho up");
  });

  it("isn't offered on a binding that runs no command, rather than copying its outputs as JSON", () => {
    expect(commandText(withOutputs({ to: [{ key_code: "b" }], to_if_alone: [{ key_code: "c" }] }))).toBe("");
    // The Hyper key and the tap/hold ⇥ send keys, and F6 sleeps the Mac.
    for (const id of ["r0.m0", "r1.m0", "fn.0"]) {
      expect(titles(bindingRow(model, model.byId.get(id)!)), id).not.toContain("Copy Command");
    }
    expect(titles(bindingRow(model, model.byId.get("r5.m63")!))).toContain("Copy Command");
  });

  it("copies a family's command with its placeholder, and isn't offered on a family that sends keys", () => {
    expect(familyCommandText(familyOf("876aa382"))).toBe("omniwmctl command switch-workspace ‹workspace›");
    expect(titles(familyRow(model, "876aa382"))).toContain("Copy Command");
    // UTM's “Type ‹value›” sends the key and then a space; its template is no command.
    expect(familyCommandText(familyOf("847bd5e1"))).toBeUndefined();
    expect(titles(familyRow(model, "847bd5e1"))).not.toContain("Copy Command");
  });
});

/**
 * Tinycast's own filtering, as the runtime does it: one field at a time, case folded, holding the
 * query's characters in order. It never splits the query into words.
 */
function nativeMatch(fields: string[], query: string): boolean {
  const wanted = query.toLowerCase();
  return fields.some((field) => {
    let at = 0;
    for (const char of field.toLowerCase()) if (char === wanted[at]) at++;
    return at === wanted.length;
  });
}

describe("the Keyboard Map's keywords", () => {
  const set = (id: string, label: string): ModifierSet => ({ id, label, count: 1 });
  const matches = (target: ModifierSet, query: string) =>
    nativeMatch([target.label, ...setKeywords(target, "Hyper")], query);

  it("lets a multi-word query match one set, as Search Shortcuts reads it", () => {
    const hyperCmd = set("mods:left_command+hyper", "Hyper ⌘");
    const hyperOptCmd = set("mods:hyper+left_option+left_command", "Hyper ⌥⌘");
    const rightCmd = set("mods:right_command", "right ⌘");
    for (const query of ["hyper cmd", "hyper command", "Hyper ⌘", "cmd"])
      expect(matches(hyperCmd, query), query).toBe(true);
    for (const query of ["hyper alt", "hyper opt cmd", "hyper option command", "hyper alt cmd"]) {
      expect(matches(hyperOptCmd, query), query).toBe(true);
    }
    for (const query of ["right cmd", "right command"]) expect(matches(rightCmd, query), query).toBe(true);
    expect(matches(hyperCmd, "hyper alt")).toBe(false);
    expect(matches(set("mods:left_command", "⌘"), "right cmd")).toBe(false);
  });

  it("spells the modifiers in label order and keeps a layer's words", () => {
    expect(setKeywords(set("mods:left_command+left_shift+hyper", "Hyper ⇧⌘"), "Hyper")).toEqual([
      "hyper",
      "shift",
      "cmd",
      "command",
      "hyper shift cmd",
      "hyper shift command",
    ]);
    expect(setKeywords(set("none", "No modifier"))).toEqual([]);
  });
});

describe("the error view", () => {
  it("says a crash while building is one, instead of blaming the file", () => {
    const error = { kind: "build-failed" as const, path: "/tmp/karabiner.json", message: "boom" };
    expect(errorTitle(error)).toBe("Couldn't build the shortcuts");
    expect(errorDescription(error)).toBe("/tmp/karabiner.json: boom. Reload, or turn off Grouping in the preferences.");
  });

  it("still sends an unreadable file to the path preference", () => {
    const error = { kind: "unreadable" as const, path: "/nowhere/karabiner.json", message: "ENOENT" };
    expect(errorTitle(error)).toBe("Can't read karabiner.json");
    expect(errorDescription(error)).toContain("Set the path in the preferences.");
  });

  it("offers Reload, the preferences and the folder, and survives Show in Finder failing", async () => {
    const error = { kind: "unreadable" as const, path: "/nowhere/karabiner.json", message: "ENOENT" };
    const view = StatusEmptyView({ state: { status: "error", error }, reload: () => undefined });
    const [emptyView] = hostElements(view, ["List.EmptyView"]);
    const actions = hostElements(emptyView.props.actions, ["Action", "Action.Push"]);
    expect(actions.map(({ props }) => props.title)).toEqual([
      "Reload karabiner.json",
      "Open Extension Preferences",
      "Show in Finder",
    ]);
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect((actions[2].props.onAction as () => Promise<void>)()).resolves.toBeUndefined();
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  });
});

describe("item ids", () => {
  // The list uses row ids as item ids, which Tinycast needs unique.
  it("are unique in every browse, set and search list", () => {
    const model = modelOf(fixtureText());
    const ctx = formatContextOf(model);
    const index = buildIndex(model, apps);
    const filters = dropdownModel(model, ctx).flatMap((section) => section.items.map((item) => item.value));
    const fronts = [
      undefined,
      ...fixtureApps.map((app) => ({ name: app.name, bundleId: app.bundleId, path: app.path })),
    ];
    const lists: ViewSection[][] = [
      ...fronts.flatMap((front) =>
        filters.map((filter) => browseSections(model, parseFilter(filter, model), { apps, front })),
      ),
      ...model.sets.map((set) => setSections(model, set.id)),
      ...["f", "hyper", "hyper f", "s 1", "workspace", "firefox", "hold s", "window"].flatMap((query) =>
        filters.map((filter) => search(model, index, parseQuery(query, model), parseFilter(filter, model), { apps })),
      ),
    ];
    for (const sections of lists) {
      const ids = sections.flatMap((section) => section.rows.map((row) => row.id));
      expect(new Set(ids).size, sections.map((section) => section.title).join(" | ")).toBe(ids.length);
    }
  });
});

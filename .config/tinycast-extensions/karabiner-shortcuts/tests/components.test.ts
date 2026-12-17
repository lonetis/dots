import { Clipboard } from "@raycast/api";
import { describe, expect, it, vi } from "vitest";
import { formatContextOf } from "../src/lib/format";
import { parseQuery } from "../src/lib/query";
import { shortTitle } from "../src/lib/text";
import { buildIndex, search } from "../src/lib/search";
import type { Binding, Manipulator, Model, ModifierSet, Row, ViewSection } from "../src/lib/types";
import { bindingRow, browseSections, dropdownModel, parseFilter, setSections } from "../src/lib/view";
import { setKeywords } from "../src/components/KeyboardMapView";
import { StatusEmptyView } from "../src/components/ShortcutList";
import { commandText, RowActions, type ViewContext } from "../src/components/RowActions";
import { detailRowIds, newRowCache, RowItem, type RowPanel } from "../src/components/RowItem";
import { isOnTop } from "../src/hooks/store";
import { errorDescription, errorTitle, reloadedTitle } from "../src/hooks/useModel";
import type { StoredState } from "../src/hooks/useStoredState";
import { hostElements } from "./fixtures/raycast";
import {
  fixtureApps,
  fixtureText,
  loadFixture,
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

// What the components add on top of lib/: the row accessories, the Keyboard Map's keywords, the
// error view, and the item ids Tinycast needs unique.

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

/** The accessories a row shows, as the texts of their tags and texts. */
function accessoryTexts(model: Model, bindingId: string): string[] {
  const binding = model.byId.get(bindingId);
  if (!binding) throw new Error(`no binding ${bindingId}`);
  const item = RowItem({
    row: bindingRow(model, binding),
    view: viewOf(model),
    cache: newRowCache(),
    searching: false,
    panel: "minimal",
    detail: false,
  });
  const accessories = (item.props as { accessories?: { tag?: unknown; text?: unknown }[] }).accessories ?? [];
  return accessories.flatMap((accessory) => {
    const value = accessory.tag ?? accessory.text;
    if (value === undefined) return [];
    return [typeof value === "string" ? value : String((value as { value: unknown }).value)];
  });
}

describe("row accessories", () => {
  it("tags a device's own function keys and simple modifications with the device", () => {
    const model = modelOf(withFnAndSimple(loadFixture()));
    const device = model.bindings.filter((binding) => binding.device);
    expect(device.length).toBeGreaterThan(0);
    for (const binding of device) expect(accessoryTexts(model, binding.id)).toContain(`device ${binding.device}`);
    const profileWide = model.bindings.find((binding) => binding.source === "simple_modifications" && !binding.device);
    expect(profileWide).toBeDefined();
    expect(accessoryTexts(model, profileWide!.id).some((text) => text.startsWith("device "))).toBe(false);
  });
});

describe("row texts", () => {
  const model = modelOf(loadFixture());
  /** The props Tinycast gets for a row. */
  const itemOf = (row: Row) =>
    RowItem({ row, view: viewOf(model), cache: newRowCache(), searching: false, panel: "minimal", detail: false })
      .props as {
      title: string;
      subtitle?: string;
      accessories?: { text?: string }[];
    };

  it("titles the row of a layer without bindings as its section would be, with no shortcuts", () => {
    const symbols = model.layers.find((layer) => layer.variable === "symbols")!;
    expect(itemOf({ kind: "layer", id: "layer-trigger:symbols", layer: symbols })).toMatchObject({
      title: "Symbols layer · hold S",
      subtitle: "0 shortcuts",
    });
  });

  it("counts in the singular for one and in the plural for more", () => {
    const section = { ...model.sections.find((candidate) => candidate.layer)!, bindingCount: 1 };
    expect(itemOf({ kind: "layer", id: "layer", layer: section.layer!, section }).subtitle).toBe("1 shortcut");
    expect(itemOf({ kind: "free-keys", id: "keys", setId: "none", keys: ["Q"] }).accessories).toEqual([
      { text: "1 key" },
    ]);
    expect(itemOf({ kind: "more", id: "more", count: 1, filterTitle: "Browser" }).title).toBe(
      "1 more match outside Browser",
    );
    expect(itemOf({ kind: "more", id: "more", count: 2, filterTitle: "Browser" }).title).toBe(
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

describe("the reload toast", () => {
  it("counts the shortcuts in the singular for one", () => {
    const binding = modelOf(loadFixture()).bindings[0];
    expect(reloadedTitle({ bindings: [binding] })).toBe("Reloaded: 1 shortcut");
    expect(reloadedTitle({ bindings: [binding, binding] })).toBe("Reloaded: 2 shortcuts");
  });
});

describe("Copy Manipulator JSON", () => {
  it("copies the manipulator as karabiner.json has it, not as extraction normalized it", async () => {
    const written = {
      type: "basic",
      from: { key_code: "x", modifiers: { optional: ["any"], mandatory: ["left_command"] } },
      to: [{ shell_command: "true" }],
      description: "do x",
    };
    const model = modelOf(
      JSON.stringify({
        profiles: [
          {
            name: "P",
            selected: true,
            complex_modifications: { rules: [{ description: "test", manipulators: [written] }] },
          },
        ],
      }),
    );
    const row = bindingRow(model, model.bindings[0]);
    const panel = RowActions({ row, view: viewOf(model), place: "list", full: true });
    const [copy] = hostElements(panel, ["Action"]).filter((action) => action.props.title === "Copy Manipulator JSON");
    const copied = vi.spyOn(Clipboard, "copy");
    await (copy.props.onAction as () => Promise<void>)();
    expect(copied).toHaveBeenCalledWith(JSON.stringify(written, null, 2));
    copied.mockRestore();
  });
});

describe("Copy Command", () => {
  const binding = modelOf(loadFixture()).bindings[0];
  const withOutputs = (fields: Record<string, unknown>): Binding => ({
    ...binding,
    manipulator: { type: "basic", from: { key_code: "a" }, ...fields } as Manipulator,
  });

  it("copies the shell commands of every output list, whatever shape the lists have", () => {
    const odd = withOutputs({
      to: [null, { shell_command: "echo hi" }],
      to_if_alone: { key_code: "b" },
      to_after_key_up: { shell_command: "echo up" },
    });
    expect(commandText(odd)).toBe("echo hi\necho up");
  });

  it("copies the output lists as Karabiner JSON when no list runs a command", () => {
    const keys = withOutputs({ to: [{ key_code: "b" }], to_if_alone: [{ key_code: "c" }] });
    expect(JSON.parse(commandText(keys))).toEqual({ to: [{ key_code: "b" }], to_if_alone: [{ key_code: "c" }] });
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

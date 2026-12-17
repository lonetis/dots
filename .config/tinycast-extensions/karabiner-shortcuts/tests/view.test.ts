import { describe, expect, it } from "vitest";
import type { Binding, Row } from "../src/lib/types";
import {
  bindingRow,
  bindingSection,
  browseSections,
  countText,
  dropdownModel,
  filterPredicate,
  filterTitle,
  filterValue,
  frontRowPrefix,
  inFrontSectionId,
  keyAnswerOrder,
  parseFilter,
  searchPlaceholder,
  setSections,
} from "../src/lib/view";
import {
  config,
  fixtureText,
  hyperRule,
  loadFixture,
  profile,
  rule,
  withDuplicate,
  withoutHyper,
  fixtureIndex as apps,
  modelOf,
} from "./fixtures/synthetic";

const model = modelOf(fixtureText());
const ctx = { layout: model.layout, hyper: model.hyper };
const byId = (id: string): Binding => model.byId.get(id)!;

/** What a row shows as its key, for compact assertions: the binding id, the family id or the kind. */
function rowKey(row: Row): string {
  switch (row.kind) {
    case "single":
      return row.entry.binding.id;
    case "member":
      return row.member.binding.id;
    case "family":
      return `family ${row.entry.family.placeholder}`;
    default:
      return row.kind;
  }
}

describe("dropdownModel on the fixture", () => {
  const dropdown = dropdownModel(model, ctx);

  it("starts with All Shortcuts, without counting them", () => {
    expect(dropdown[0]).toEqual({
      items: [{ value: "all", title: "All Shortcuts", icon: { kind: "icon", name: "Keyboard" } }],
    });
    expect(dropdown.map((section) => section.title)).toEqual([undefined, "Categories", "Modifiers", "Status"]);
  });

  it("lists every section in list order, with All items only for areas of two or more sections, and no counts", () => {
    const categories = dropdown[1].items;
    expect(categories.map((item) => item.title)).toEqual([
      "General",
      "All OmniWM",
      "OmniWM › Search",
      "OmniWM › Quake terminal",
      "OmniWM › App management",
      "OmniWM › Workspace management",
      "OmniWM › Scratchpad management",
      "OmniWM › Window management",
      "OmniWM › Layout management",
      "OmniWM › Display management",
      "UTM › Qemu keyboard fix",
      "All Tinycast",
      "Tinycast › Launcher",
      "Tinycast › Search",
      "Tinycast › Reponizer",
      "Tinycast › Scripts",
      "Tinycast › Karabiner shortcuts",
      "All Layers",
      "Dotfiles layer · hold D",
      "Symbols layer · hold S",
      "Space fn layer · hold ␣",
      "Settings layer · hold , (comma)",
      "Emoji layer · hold . (period)",
      "Function keys",
    ]);
    expect(categories.find((item) => item.value === "area:omniwm")?.icon).toEqual({
      kind: "app",
      path: "/Applications/OmniWM.app",
    });
    expect(categories.find((item) => item.value === "area:layers")?.icon).toEqual({ kind: "icon", name: "Layers" });
    expect(categories.find((item) => item.value === "section:rule:11")?.icon).toEqual({
      kind: "app",
      path: "/Applications/UTM.app",
    });
    expect(categories.find((item) => item.value === "section:general")?.icon).toEqual({
      kind: "icon",
      name: "Keyboard",
    });
  });

  it("lists the modifier sets in keyboard-map order, tinted by their tag color", () => {
    const modifiers = dropdown[2].items;
    expect(modifiers.map((item) => item.title)).toEqual([
      "Hyper",
      "Hyper ⌃",
      "Hyper ⌥",
      "Hyper ⌘",
      "Hyper ⌥⌘",
      "Hyper ⇧⌘",
      "⌃⌥",
      "right ⌘",
      "right ⌥⌘",
      "⇧",
      "⌘",
      "⌥⌘",
      "⇧⌘",
      "hold D",
      "hold S",
      "hold ␣",
      "hold ,",
      "hold .",
      "No modifier",
    ]);
    expect(modifiers.slice(0, 6).map((item) => item.icon)).toEqual(
      ["blue", "magenta", "green", "orange", "purple", "red"].map((tint) => ({ kind: "icon", name: "Circle", tint })),
    );
    expect(modifiers.find((item) => item.value === "set:mods:right_command")?.icon).toEqual({
      kind: "icon",
      name: "Circle",
    });
    expect(modifiers.find((item) => item.value === "set:layer:space fn")?.icon).toEqual({
      kind: "icon",
      name: "Layers",
    });
  });

  it("shows only the statuses some binding has, and none about what the extension can trigger", () => {
    expect(dropdown[3].items).toEqual([
      { value: "status:conditional", title: "App-specific", icon: { kind: "icon", name: "AppWindow" } },
    ]);
    const shadowed = dropdownModel(modelOf(withDuplicate(loadFixture())), ctx).find((s) => s.title === "Status");
    expect(shadowed?.items.at(-1)).toEqual({
      value: "status:shadowed",
      title: "Shadowed",
      icon: { kind: "icon", name: "Warning", tint: "red" },
    });
  });

  it("gives values that parseFilter reads back unchanged", () => {
    for (const item of dropdown.flatMap((section) => section.items)) {
      expect(filterValue(parseFilter(item.value, model))).toBe(item.value);
    }
  });
});

describe("parseFilter and filterTitle", () => {
  it("reads every kind of value", () => {
    expect(parseFilter("all", model)).toEqual({ kind: "all" });
    expect(parseFilter("area:omniwm", model)).toEqual({ kind: "area", id: "omniwm" });
    expect(parseFilter("section:rule:5", model)).toEqual({ kind: "section", id: "rule:5" });
    expect(parseFilter("set:layer:space fn", model)).toEqual({ kind: "set", id: "layer:space fn" });
    expect(parseFilter("set:mods:left_option+hyper", model)).toEqual({ kind: "set", id: "mods:left_option+hyper" });
    expect(parseFilter("status:conditional", model)).toEqual({ kind: "status", id: "conditional" });
  });

  it("falls back to all for anything the dropdown doesn't list", () => {
    for (const value of [
      "",
      "bogus",
      "section:rule:99",
      "set:mods:fn",
      "status:shadowed",
      "status:untriggerable",
      "status:nope",
      "area:x",
    ]) {
      expect(parseFilter(value, model)).toEqual({ kind: "all" });
    }
  });

  it("turns an area of one section into that section, which the dropdown does list", () => {
    expect(parseFilter("area:utm", model)).toEqual({ kind: "section", id: "rule:11" });
  });

  it("names each filter", () => {
    expect(filterTitle({ kind: "all" }, model)).toBe("All Shortcuts");
    expect(filterTitle({ kind: "area", id: "omniwm" }, model)).toBe("OmniWM");
    expect(filterTitle({ kind: "section", id: "rule:5" }, model)).toBe("OmniWM › App management");
    expect(filterTitle({ kind: "set", id: "mods:left_option+hyper" }, model)).toBe("Hyper ⌥");
    expect(filterTitle({ kind: "status", id: "conditional" }, model)).toBe("App-specific");
  });

  it("calls the status Conditional once a condition isn't about the app in front", () => {
    const withVariable = modelOf(
      config(
        profile([
          rule("test: modes", [
            { key: "a", mods: ["left_command"], shell: "true", description: "do a", app: "com.apple.Safari" },
            {
              key: "b",
              mods: ["left_command"],
              shell: "true",
              description: "do b",
              conditions: [{ type: "variable_if", name: "mode", value: 2 }],
            },
          ]),
        ]),
      ),
    );
    expect(filterTitle({ kind: "status", id: "conditional" }, withVariable)).toBe("Conditional");
  });
});

describe("filterPredicate", () => {
  const count = (value: string) => model.bindings.filter(filterPredicate(parseFilter(value, model), model)).length;

  it("passes the bindings of each kind of filter", () => {
    expect(count("all")).toBe(296);
    expect(count("area:omniwm")).toBe(197);
    expect(count("area:layers")).toBe(77);
    expect(count("section:rule:21")).toBe(34);
    expect(count("set:mods:left_option+hyper")).toBe(41);
    expect(count("status:conditional")).toBe(5);
  });
});

describe("browseSections", () => {
  it("shows every section with families collapsed under All, without In front when no app is known", () => {
    const sections = browseSections(model, { kind: "all" }, { apps });
    expect(sections).toHaveLength(21);
    expect(sections.flatMap((section) => section.rows)).toHaveLength(75);
    expect(sections[0]).toMatchObject({ id: "general", title: "General" });
    const appManagement = sections.find((section) => section.id === "rule:5")!;
    expect(appManagement.rows.map((row) => row.id)).toEqual([
      "family:e144cf38",
      "family:876aa382",
      "family:464a9b1f",
      "single:r5.m63",
    ]);
    // A section is a heading, not a statistic: none counts its shortcuts.
    expect(sections.every((section) => section.subtitle === undefined)).toBe(true);
  });

  it("puts the app's bindings in front, the app-specific ones first, at most six", () => {
    const front = { name: "UTM", bundleId: "com.utmapp.UTM", path: "/Applications/UTM.app" };
    const sections = browseSections(model, { kind: "all" }, { front, apps });
    expect(sections[0]).toEqual({ id: inFrontSectionId, title: "UTM (in front)", rows: sections[0].rows });
    expect(sections[0].rows.map((row) => row.id)).toEqual([
      "front:member:r11.m0",
      "front:single:r11.m1",
      "front:single:r11.m2",
      "front:member:r11.m3",
      "front:member:r11.m4",
      "front:member:r5.m18",
    ]);
    expect(sections[0].rows.map((row) => row.kind)).toEqual([
      "member",
      "single",
      "single",
      "member",
      "member",
      "member",
    ]);
    const ids = sections.flatMap((section) => section.rows.map((row) => row.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("lists the members whose value is the app in front", () => {
    const front = { name: "Safari", bundleId: "com.apple.Safari" };
    const [inFront] = browseSections(model, { kind: "all" }, { front, apps });
    expect(inFront.title).toBe("Safari (in front)");
    expect(
      inFront.rows.map((row) => (row.kind === "member" ? `${row.text.title} · ${row.member.binding.id}` : row.id)),
    ).toEqual([
      "Focus the Safari window focused last · r5.m21",
      "Pull a window of Safari to the workspace on the display under the pointer and focus it · r5.m59",
    ]);
    expect(inFront.rows.every((row) => row.id.startsWith(frontRowPrefix))).toBe(true);
  });

  it("hides In front over Tinycast, an unknown app, an app without bindings, and under other filters", () => {
    const tinycast = { name: "Tinycast", bundleId: "com.abueammar.tinycast" };
    expect(browseSections(model, { kind: "all" }, { front: tinycast, apps })[0].id).toBe("general");
    expect(browseSections(model, { kind: "all" }, { front: { name: "Tinycast" }, apps })[0].id).toBe("general");
    expect(browseSections(model, { kind: "all" }, { front: { name: "Music" }, apps })[0].id).toBe("general");
    const utm = { name: "UTM", bundleId: "com.utmapp.UTM" };
    expect(browseSections(model, { kind: "area", id: "utm" }, { front: utm, apps })[0].id).toBe("rule:11");
  });

  it("keeps families collapsed under an area filter", () => {
    const sections = browseSections(model, { kind: "area", id: "layers" }, { apps });
    expect(sections.map((section) => `${section.title}: ${section.rows.length}`)).toEqual([
      "Dotfiles layer · hold D: 2",
      "Symbols layer · hold S: 1",
      "Space fn layer · hold ␣: 6",
      "Settings layer · hold , (comma): 2",
      "Emoji layer · hold . (period): 1",
    ]);
  });

  it("expands every family into member rows under a section filter", () => {
    const [emoji, ...rest] = browseSections(model, { kind: "section", id: "rule:21" }, { apps });
    expect(rest).toHaveLength(0);
    expect(emoji).toEqual({ id: "rule:21", title: "Emoji layer · hold . (period)", rows: emoji.rows });
    expect(emoji.rows).toHaveLength(34);
    expect(emoji.rows.every((row) => row.kind === "member")).toBe(true);
    const heart = emoji.rows.find((row) => row.kind === "member" && row.member.value === "❤️ (heart)");
    expect(heart?.kind === "member" && heart.text.title).toBe("Paste ❤️ (heart)");
  });

  it("expands only the passing members under a set filter, in their sections", () => {
    const sections = browseSections(model, { kind: "set", id: "mods:left_option+hyper" }, { apps });
    expect(sections.map((section) => `${section.id} ${section.rows.length}`)).toEqual(["rule:6 39", "rule:10 2"]);
    expect(sections.every((section) => section.subtitle === undefined)).toBe(true);
    const rows = sections.flatMap((section) => section.rows);
    expect(rows.every((row) => row.kind !== "family")).toBe(true);
    expect(rows.map(rowKey).slice(-2)).toEqual(["r10.m2", "r10.m3"]);
  });

  it("lists members and singles that pass a status filter in source order", () => {
    const sections = browseSections(model, { kind: "status", id: "conditional" }, { apps });
    expect(sections).toHaveLength(1);
    expect(sections[0].rows.map((row) => row.id)).toEqual([
      "member:r11.m0",
      "member:r11.m3",
      "member:r11.m4",
      "single:r11.m1",
      "single:r11.m2",
    ]);
  });

  it("treats a filter it can't read as All", () => {
    const sections = browseSections(model, { kind: "section", id: "rule:99" }, { apps });
    expect(sections).toHaveLength(21);
  });
});

describe("setSections", () => {
  it("lists a set's bindings in keyboard order with a final Free keys row, under the set's name", () => {
    const [section, ...rest] = setSections(model, "mods:left_control+hyper");
    expect(rest).toHaveLength(0);
    expect(section.title).toBe("Hyper ⌃");
    expect(section.subtitle).toBeUndefined();
    expect(section.rows.map(rowKey)).toEqual([
      "r8.m18",
      "r9.m1",
      "r9.m0",
      "r8.m16",
      "r9.m2",
      "r9.m3",
      "r8.m14",
      "r8.m17",
      "r6.m81",
      "r8.m19",
      "free-keys",
    ]);
    const free = section.rows.at(-1)!;
    expect(free).toMatchObject({ kind: "free-keys", id: "free-keys:mods:left_control+hyper" });
    expect(free.kind === "free-keys" && free.keys.slice(0, 4)).toEqual(["^", "1", "2", "3"]);
  });

  it("expands families into members", () => {
    const [section] = setSections(model, "layer:emoji");
    expect(section.title).toBe("hold .");
    expect(section.rows.filter((row) => row.kind === "member")).toHaveLength(34);
    // The number row comes first: 1️⃣ is on 1.
    expect(section.rows[0].kind === "member" && section.rows[0].member.value).toBe("1️⃣");
  });

  it("returns nothing for an unknown set", () => {
    expect(setSections(model, "mods:fn")).toEqual([]);
  });
});

describe("searchPlaceholder", () => {
  it("says what can be typed under All, and names the filter otherwise", () => {
    expect(searchPlaceholder(model, { kind: "all" })).toBe(
      "Search shortcuts: what they do, an app, or keys like “hyper f”",
    );
    expect(searchPlaceholder(model, { kind: "section", id: "rule:5" })).toBe("Search OmniWM › App management…");
    expect(searchPlaceholder(model, { kind: "set", id: "mods:left_option+hyper" })).toBe("Search Hyper ⌥…");
    expect(searchPlaceholder(model, { kind: "set", id: "mods:nope" })).toMatch(/^Search shortcuts:/);
  });

  it("uses a plain modifier as the example without a Hyper", () => {
    expect(searchPlaceholder(modelOf(withoutHyper(loadFixture())), { kind: "all" })).toMatch(/like “cmd f”$/);
  });
});

describe("countText", () => {
  it("writes a count with its noun, singular for one", () => {
    expect(countText(1, "shortcut")).toBe("1 shortcut");
    expect(countText(0, "shortcut")).toBe("0 shortcuts");
    expect(countText(2, "match")).toBe("2 matches");
  });
});

describe("rows and lookups", () => {
  it("gives a family member its member row and a single its single row", () => {
    expect(bindingRow(model, byId("r5.m6"))).toMatchObject({ kind: "member", id: "member:r5.m6" });
    expect(bindingRow(model, byId("r5.m63"))).toMatchObject({ kind: "single", id: "single:r5.m63" });
  });

  it("knows each binding's section", () => {
    expect(bindingSection(model, byId("r0.m0"))?.id).toBe("general");
    expect(bindingSection(model, byId("r21.m0"))?.title).toBe("Emoji layer · hold . (period)");
    expect(bindingSection(model, byId("fn.0"))?.id).toBe("fn");
  });

  it("orders a key's bindings as a key answer does", () => {
    const onF = [...model.byKey.get("f")!].sort(keyAnswerOrder(model)).map((binding) => binding.id);
    expect(onF[0]).toBe("r5.m6");
    expect(onF).toHaveLength(6);
  });

  it("counts a side-less Hyper as one modifier, as its tag folds it (karabiner.ts toHyper)", () => {
    const sideless = modelOf(
      config(
        profile([
          hyperRule("caps_lock", ["left_command", "option", "control", "shift"]),
          rule("three", [
            { key: "f", mods: ["left_control", "left_option", "left_command"], shell: "true", description: "three" },
          ]),
          rule("hyper", [
            { key: "f", mods: ["command", "option", "control", "shift"], shell: "true", description: "hyper" },
          ]),
        ]),
      ),
    );
    const onF = [...sideless.byKey.get("f")!].sort(keyAnswerOrder(sideless));
    expect(onF.map((binding) => binding.description)).toEqual(["hyper", "three"]);
  });

  it("works on a config without families, sections of one rule and no Hyper", () => {
    const small = modelOf(
      config(
        profile([hyperRule(), rule("tools", [{ key: "t", mods: ["hyper"], shell: "true", description: "do t" }])]),
      ),
    );
    const sections = browseSections(small, { kind: "all" }, { apps });
    expect(sections.map((section) => section.title)).toEqual(["General"]);
    expect(dropdownModel(small, { layout: "de", hyper: small.hyper })[1].items.map((item) => item.title)).toEqual([
      "General",
    ]);
  });
});

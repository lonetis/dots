import { describe, expect, it } from "vitest";
import { rowDetail, type DetailContext } from "../src/lib/detail";
import type { ComboQuery, Entry, FrontApp, Manipulator, MetadataItem, Model, Row } from "../src/lib/types";
import { bindingRow, entryRow } from "../src/lib/view";
import {
  config,
  fixtureText,
  hyperModifiers,
  hyperRule,
  layerRule,
  loadFixture,
  profile,
  rule,
  withDuplicate,
  withFnAndSimple,
  fixtureIndex as apps,
  modelOf,
} from "./fixtures/synthetic";

const model = modelOf(fixtureText());
const ctx: DetailContext = { layout: "de", hyper: model.hyper, apps };
const safari: FrontApp = { name: "Safari", bundleId: "com.apple.Safari", path: "/Applications/Safari.app" };
const utm: FrontApp = { name: "UTM", bundleId: "com.utmapp.UTM", path: "/Applications/UTM.app" };

function detailOf(row: Row, options: { front?: FrontApp; on?: Model; ctx?: Partial<DetailContext> } = {}) {
  const on = options.on ?? model;
  return rowDetail(row, on, { front: options.front, apps }, { ...ctx, hyper: on.hyper, ...options.ctx });
}

function binding(id: string, on = model): Row {
  const found = on.byId.get(id);
  if (!found) throw new Error(`no binding ${id}`);
  return bindingRow(on, found);
}

function family(id: string): Row {
  const entry = model.entries.find((candidate): candidate is Extract<Entry, { kind: "family" }> => candidate.id === id);
  if (!entry) throw new Error(`no family ${id}`);
  return entryRow(entry);
}

function item(metadata: MetadataItem[], title: string): MetadataItem | undefined {
  return metadata.find((candidate) => candidate.title === title);
}

function titles(metadata: MetadataItem[]): string[] {
  return metadata.map((candidate) => candidate.title);
}

const hyperCommandOne: ComboQuery = {
  hyper: true,
  modifiers: [{ kind: "command", side: "left" }],
  key: "1",
  canonical: "Hyper ⌘ 1",
};

describe("rowDetail of a single binding", () => {
  it("is the description, its clauses as bullets, with the shortcut as its only metadata", () => {
    const detail = detailOf(binding("r5.m63"), { front: safari });
    expect(detail).toEqual({
      markdown: [
        "- Bring the 1Password window focused last to the current workspace and focus it, close it when it has focus there, or open 1Password when it has no window",
        "- Skips hidden scratchpad windows",
      ].join("\n"),
      metadata: [{ kind: "tags", title: "Shortcut", tags: [{ text: "Hyper P", color: "blue" }] }],
    });
  });

  it("says nothing about how a tap/hold key's outputs run", () => {
    expect(detailOf(binding("r1.m0"))).toEqual({
      markdown: "- Tap for ⇥, typed when the key comes up\n- Hold it for half a second for mission control instead",
      metadata: [{ kind: "tags", title: "Shortcut", tags: [{ text: "⇥" }] }],
    });
  });

  it("explains the Hyper key after its description, and not that it can't be triggered", () => {
    expect(detailOf(binding("r0.m0"))).toEqual({
      markdown: [
        "- Caps lock becomes hyper, right ⌘⌥⌃⇧",
        "- Left modifiers held with it add to it",
        "",
        "Every **Hyper** shortcut here means: hold ⇪ and press the rest. For example, **Hyper ⌘ A** is ⇪ Caps Lock + left ⌘ + A.",
      ].join("\n"),
      metadata: [{ kind: "tags", title: "Shortcut", tags: [{ text: "⇪" }] }],
    });
  });

  it("shows the app a conditional binding needs, and when Tinycast opened over another app", () => {
    const overSafari = detailOf(binding("r11.m1"), { front: safari });
    expect(overSafari.markdown).toBe("Type ° in the guest");
    expect(titles(overSafari.metadata)).toEqual(["Shortcut", "Only in"]);
    expect(item(overSafari.metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [
        { text: "UTM", icon: { kind: "app", path: "/Applications/UTM.app" } },
        { text: "UTM isn't in front: Tinycast opened over Safari", color: "orange" },
      ],
    });

    const overUtm = detailOf(binding("r11.m1"), { front: utm });
    expect(item(overUtm.metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [{ text: "UTM", icon: { kind: "app", path: "/Applications/UTM.app" } }],
    });
  });

  it("keeps the qualifier in the full description instead of a note", () => {
    expect(detailOf(binding("r8.m8")).markdown).toBe(
      "Niri only: pull the top window of the next column into the focused column, or swap the two columns when minimum window sizes leave too little room for it there",
    );
  });

  it("leaves out notes, outputs and commands: a paste is its description alone", () => {
    const paste = `osascript -e 'tell application "System Events" to keystroke "v" using command down'`;
    const pasting = modelOf(
      config(
        profile([
          hyperRule(),
          rule("Misc", [{ key: "a", mods: ["hyper"], description: "niri only: paste the clipboard", shell: paste }]),
        ]),
      ),
    );
    expect(detailOf(binding("r1.m0", pasting), { on: pasting }).markdown).toBe("Niri only: paste the clipboard");
  });

  it("states first that Karabiner never runs a shadowed binding", () => {
    const duplicated = modelOf(withDuplicate(loadFixture()));
    const shadowed = duplicated.bindings.find((candidate) => candidate.shadowedBy)!;
    const detail = detailOf(binding(shadowed.id, duplicated), { on: duplicated });
    expect(detail.markdown.split("\n\n")[0]).toBe(
      "**Karabiner never runs this:** OmniWM › App management takes Hyper F first.",
    );
    expect(titles(detail.metadata)).toEqual(["Shortcut"]);
  });

  it("names the winning binding itself when it is in the same section", () => {
    const twice = modelOf(
      config(
        profile([
          hyperRule(),
          rule("test: twice", [
            { key: "x", mods: ["hyper"], shell: "echo 1", description: "do x" },
            { key: "x", mods: ["hyper"], shell: "echo 2", description: "do x again" },
          ]),
        ]),
      ),
    );
    expect(detailOf(binding("r1.m1", twice), { on: twice }).markdown).toBe(
      "**Karabiner never runs this:** “Do x” takes Hyper X first.\n\nDo x again",
    );
  });

  it("says the winning binding takes the layer's trigger when the layer never turns on", () => {
    const mailLayer = layerRule("mail", "m", [{ key: "p", shell: "echo p", description: "previous" }]);
    mailLayer.manipulators![0].from = { key_code: "m", modifiers: { mandatory: hyperModifiers } };
    const dead = modelOf(
      config(
        profile([
          rule("mail", [{ key: "m", mods: hyperModifiers, shell: "open -a Mail", description: "focus mail" }]),
          mailLayer,
        ]),
      ),
    );
    expect(dead.byId.get("r1.m1")!.shadowedBy).toBe("r0.m0");
    expect(detailOf(binding("r1.m1", dead), { on: dead }).markdown.split("\n\n")[0]).toBe(
      "**Karabiner never runs this:** General takes the layer's trigger first.",
    );
  });

  it("names a layer's trigger that types nothing when tapped as what takes the press first", () => {
    const nav = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
    nav.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
    const first = modelOf(
      config(
        profile([nav, rule("later", [{ key: "e", mods: ["left_control"], shell: "echo", description: "later" }])]),
      ),
    );
    expect(detailOf(binding("r1.m0", first), { on: first }).markdown.split("\n\n")[0]).toBe(
      "**Karabiner never runs this:** the Nav layer's trigger takes ⌃ E first.",
    );
  });

  it("gives a generated description alone, without saying it was generated or can't be triggered", () => {
    const { markdown, metadata } = detailOf(binding("fn.0"));
    expect(markdown).toBe("Sleep the Mac");
    expect(titles(metadata)).toEqual(["Shortcut"]);
  });

  it("gives a layer binding its shortcut alone, without the layer, section, source or trigger", () => {
    const { metadata } = detailOf(binding("r17.m1"));
    expect(metadata).toEqual([{ kind: "tags", title: "Shortcut", tags: [{ text: "hold D K" }] }]);
  });

  it("names a device entry's device", () => {
    const withDevices = modelOf(withFnAndSimple(loadFixture()));
    const device = withDevices.bindings.find(
      (candidate) => candidate.device && candidate.source === "fn_function_keys",
    )!;
    const { metadata } = detailOf(binding(device.id, withDevices), { on: withDevices });
    expect(titles(metadata)).toEqual(["Shortcut", "Device"]);
    expect(item(metadata, "Device")).toEqual({ kind: "label", title: "Device", text: device.device });
  });
});

describe("rowDetail of a member", () => {
  it("bolds the member's value in its own description, with its own shortcut and nothing about its family", () => {
    expect(detailOf(binding("r5.m6"))).toEqual({
      markdown: [
        "- Focus the **Firefox** window focused last, or while one has focus the one before it (by workspace, then window id, wrapping around)",
        "- Open **Firefox** when it has no window or the helper fails",
        "- Skips hidden scratchpad windows",
      ].join("\n"),
      metadata: [{ kind: "tags", title: "Shortcut", tags: [{ text: "Hyper F", color: "blue" }] }],
    });
  });

  it("bolds every occurrence of the value that stands alone", () => {
    const { markdown } = detailOf(binding("r6.m0"));
    expect(markdown).toContain("- Show workspace **1** on the display under the pointer");
    expect(markdown).toContain("- If **1** was visible on another display");
    expect(markdown).toContain("within 0.5 s sends the workspace that **1** replaced");
    expect(markdown).not.toContain("**0**.5");
  });

  it("escapes a value that means something in markdown", () => {
    expect(detailOf(binding("r19.m2")).markdown).toBe("Type **\\|**");
  });
});

describe("rowDetail of a family", () => {
  it("lists identical values in one line without counting them, and each variant's difference", () => {
    const detail = detailOf(family("876aa382"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "Switch to workspace ‹workspace› where it is, and focus it

      **Workspaces on their own keys:** 1–9, 0, H, J, Q

      **Different for 7, 8, 9:**

      - **7:** pinned to the main display
      - **8:** pinned to the secondary display
      - **9:** pinned to the tertiary display"
    `);
    expect(detail.metadata).toEqual([
      { kind: "tags", title: "Shortcut", tags: [{ text: "Hyper ‹workspace›", color: "blue" }] },
    ]);
  });

  it("tables a table family's values under the template's verb, escaping pipes and backslashes", () => {
    const detail = detailOf(family("c74e37ac"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "Type ‹value›

      | Key | Type |
      | --- | --- |
      | , | \\[ |
      | . | \\] |
      | - | \\| |
      | Ö | { |
      | Ä | } |
      | Ü | ( |
      | + | ) |
      | ß | \\\\ |"
    `);
    expect(detail.markdown).toContain("\n| - | \\| |\n");
    expect(detail.markdown).toContain("\n| ß | \\\\ |");
  });

  it("tables apps under the placeholder, without the action template", () => {
    const { markdown } = detailOf(family("e144cf38"));
    expect(markdown).toContain("| Key | App |\n| --- | --- |\n| A | Activity Monitor |\n| Ä | Microsoft Excel |");
    expect(markdown).not.toContain("```");
    expect(markdown).not.toContain("OMNIWM_");
  });

  it("writes the whole shortcut in the Key column when members differ in modifiers, and their shared app", () => {
    const detail = detailOf(family("847bd5e1"), { front: utm });
    expect(detail.markdown).toContain("| Key | Value |\n| --- | --- |\n| ^ | ^ |\n| ´ | ´ |\n| ⇧ ´ | \\` |");
    expect(detail.markdown).not.toContain("For example");
    expect(titles(detail.metadata)).toEqual(["Shortcut", "Only in"]);
    expect(item(detail.metadata, "Only in")).toMatchObject({ title: "Only in", tags: [{ text: "UTM" }] });
  });

  it("gives the exceptions of a family whose values are mostly its keys", () => {
    expect(detailOf(family("2b60198c")).markdown).toContain(
      "**Scratchpads, mostly on their own keys:** 1–10 (10 on 0)",
    );
  });

  it("lists every emoji in its table, without the paste command or the Automation note", () => {
    const { markdown } = detailOf(family("1ebc146b"));
    expect(markdown).not.toContain("Automation");
    expect(markdown).not.toContain("Pastes");
    const rows = markdown.split("\n").filter((line) => /^\| (?!Key|---)/.test(line));
    expect(rows).toHaveLength(34);
  });

  it("is the same whether or not a search matched some members", () => {
    const row = family("e144cf38");
    if (row.kind !== "family") throw new Error("not a family row");
    const matches = row.entry.family.members.filter((member) => member.value.startsWith("Google"));
    expect(detailOf({ ...row, matches })).toEqual(detailOf(row));
  });
});

describe("rowDetail of the other rows", () => {
  it("says in one sentence that nothing in Karabiner uses a free combo", () => {
    expect(detailOf({ kind: "free", id: "free:hyper-cmd-1", combo: hyperCommandOne })).toEqual({
      markdown: "No Karabiner shortcut uses Hyper ⌘ 1. macOS or apps may still use it.",
      metadata: [{ kind: "tags", title: "Shortcut", tags: [{ text: "Hyper ⌘ 1", color: "orange" }] }],
    });
  });

  it("says where a combo is free when its bindings work only under some conditions", () => {
    const combo: ComboQuery = { hyper: false, modifiers: [], key: "grave_accent_and_tilde", canonical: "<" };
    expect(detailOf({ kind: "free", id: "free:lt", combo, where: "outside UTM" }).markdown).toBe(
      "Outside UTM, no Karabiner shortcut uses \\<. macOS or apps may still use it.",
    );
    expect(detailOf({ kind: "free", id: "free:lt", combo, where: "only in Terminal" }).markdown).toBe(
      "Only in Terminal, no Karabiner shortcut uses \\<. macOS or apps may still use it.",
    );
  });

  it("shows the keyboard map of a free-keys row under the set's name", () => {
    const set = model.sets.find((candidate) => candidate.id === "mods:left_control+hyper")!;
    const detail = detailOf({ kind: "free-keys", id: `free-keys:${set.id}`, setId: set.id, keys: ["^"] });
    expect(detail.markdown.split("\n\n")[0]).toBe("## Hyper ⌃");
    expect(detail.markdown).toContain("**Also used:** ␣ ⌫ F6");
    expect(detail.metadata).toEqual([]);
  });

  it("describes a layer row by how to use it, then its map", () => {
    const section = model.sections.find((candidate) => candidate.id === "rule:18")!;
    const detail = detailOf({ kind: "layer", id: "layer:rule:18", layer: section.layer!, section });
    expect(detail.markdown.split("\n\n")[0]).toBe("Hold S, then press a key, or press both within 300 ms.");
    expect(detail.markdown).toContain(" · {S} · ");
    expect(detail.metadata).toEqual([]);
  });

  it("describes the row of a layer without bindings, which has no map", () => {
    const empty = modelOf(
      config(
        profile([
          rule("empty layer", [
            {
              key: "e",
              mods: ["left_control"],
              to: [{ set_variable: { name: "empty", value: 1 } }],
              extra: { to_after_key_up: [{ set_variable: { name: "empty", value: 0 } }] },
            },
          ]),
        ]),
      ),
    );
    const detail = detailOf({ kind: "layer", id: "layer-trigger:empty", layer: empty.layers[0] }, { on: empty });
    expect(detail).toEqual({ markdown: "Hold ⌃ E, then press a key.", metadata: [] });
  });

  it("says where the more row's matches are", () => {
    expect(detailOf({ kind: "more", id: "more:x", count: 4, filterTitle: "OmniWM › App management" })).toEqual({
      markdown: "The filter (OmniWM › App management) hides these matches. ↵ searches all shortcuts.",
      metadata: [],
    });
  });
});

describe("escaping text from karabiner.json", () => {
  const tricky = modelOf(
    config(
      profile([
        hyperRule(),
        rule("test: tricky", [
          {
            key: "p",
            mods: ["hyper"],
            description: "pipe a|b through `sort` *now* <fast>",
            shell: "printf '%s' \"$(echo ```x```)\" | sort",
          },
          {
            key: "v",
            mods: ["hyper"],
            description: "do v",
            shell: "true",
            conditions: [{ type: "variable_if", name: "mode", value: 2 }],
          },
        ]),
      ]),
    ),
  );

  it("escapes markdown in descriptions", () => {
    expect(detailOf(binding("r1.m0", tricky), { on: tricky }).markdown).toBe(
      "Pipe a\\|b through \\`sort\\` \\*now\\* \\<fast\\>",
    );
  });

  it("leaves conditions other than an app's out of the metadata", () => {
    expect(titles(detailOf(binding("r1.m1", tricky), { on: tricky }).metadata)).toEqual(["Shortcut"]);
  });
});

describe("rowDetail of app conditions", () => {
  const conditional = (regex: string) =>
    modelOf(
      config(
        profile([
          rule("test: apps", [
            {
              key: "x",
              mods: ["left_control"],
              description: "do x",
              shell: "true",
              conditions: [{ type: "frontmost_application_if", bundle_identifiers: [regex] }],
            },
          ]),
        ]),
      ),
    );

  it("names the apps in Only in as the row's condition tag does, a pattern without its anchors", () => {
    const pattern = conditional("^com\\.apple\\.Safari");
    expect(item(detailOf(binding("r0.m0", pattern), { on: pattern }).metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [{ text: "com.apple.Safari" }],
    });
    const literal = conditional("^com.utmapp.UTM$");
    expect(item(detailOf(binding("r0.m0", literal), { on: literal }).metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [{ text: "UTM", icon: { kind: "app", path: "/Applications/UTM.app" } }],
    });
  });
});

describe("rowDetail of layers with modifiers", () => {
  const open = layerRule("open", "o", [{ key: "g", shell: "open https://github.com", description: "open GitHub" }]);
  open.manipulators![0].from = { key_code: "o", modifiers: { mandatory: hyperModifiers } };
  const layered = modelOf(config(profile([hyperRule(), open])));

  it("writes a hyperLayer's trigger with its modifiers, as the tags do", () => {
    const github = layered.bindings.find((candidate) => candidate.description === "open GitHub")!;
    expect(detailOf(binding(github.id, layered), { on: layered }).metadata).toEqual([
      { kind: "tags", title: "Shortcut", tags: [{ text: "hold Hyper O G" }] },
    ]);
    const section = layered.sections.find((candidate) => candidate.layer?.variable === "open")!;
    const detail = detailOf({ kind: "layer", id: "layer", layer: section.layer!, section }, { on: layered });
    expect(detail.markdown.split("\n\n")[0]).toBe("Hold Hyper O, then press a key.");
  });

  it("describes a binding whose output lists have any shape: a null entry, a single object", () => {
    const row = binding("r17.m1");
    if (row.kind !== "single") throw new Error("not a single");
    const odd = {
      type: "basic",
      from: { key_code: "k" },
      to: [null, { shell_command: "echo hi" }],
      to_if_alone: { key_code: "b" },
    } as unknown as Manipulator;
    const changed: Row = { ...row, entry: { ...row.entry, binding: { ...row.entry.binding, manipulator: odd } } };
    expect(detailOf(changed).markdown).toBe(detailOf(row).markdown);
  });
});

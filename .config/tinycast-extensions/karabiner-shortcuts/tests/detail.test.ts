import { describe, expect, it } from "vitest";
import { freeFromJson, rowDetail, type DetailContext } from "../src/lib/detail";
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
  return metadata.find((candidate) => candidate.kind !== "separator" && candidate.title === title);
}

const hyperCommandOne: ComboQuery = {
  hyper: true,
  modifiers: [{ kind: "command", side: "left" }],
  key: "1",
  canonical: "Hyper ⌘ 1",
};

describe("rowDetail of a single binding", () => {
  it("shows the combo, the clauses as bullets, the command with its variables and the same key elsewhere", () => {
    const detail = detailOf(binding("r5.m63"), { front: safari });
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## Hyper P

      - Bring the 1Password window focused last to the current workspace and focus it, close it when it has focus there, or open 1Password when it has no window
      - Skips hidden scratchpad windows

      \`\`\`
      omniwm-helper toggle com.1password.1password
      \`\`\`

      \`OMNIWM_PINNED_WORKSPACES=7,8,9\` \`OMNIWM_FALLBACK_WORKSPACE=q\` \`OMNIWM_FOLLOW_SECONDS=0.5\` \`OMNIWM_SWAP_SECONDS=0.5\` \`OMNIWM_PULL_RESTORE_SECONDS=5\`

      **Same key elsewhere**

      - **Hyper ⌥ P** · Show workspace P on the display under the pointer and focus it
      - **⌃⌥ P** · Search the projects in \\~/projects in Tinycast with Reponizer
      - **Hyper ⌥⌘ P** · Send the focused window to workspace P without following it"
    `);
    expect(detail.metadata).toEqual([
      { kind: "tags", title: "Shortcut", tags: [{ text: "Hyper P", color: "blue" }] },
      { kind: "label", title: "Keys", text: "⇪ Caps Lock + P" },
      {
        kind: "label",
        title: "Section",
        text: "OmniWM › App management",
        icon: { kind: "app", path: "/Applications/OmniWM.app" },
      },
      { kind: "tags", title: "Trigger", tags: [{ text: "Yes", color: "green" }] },
      { kind: "label", title: "Source", text: "omniwm: app management · manipulator 64" },
    ]);
  });

  it("explains a tap/hold key in the text and the metadata", () => {
    const detail = detailOf(binding("r1.m0"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## ⇥

      - Tap for ⇥, typed when the key comes up
      - Hold it for half a second for mission control instead

      * Hold 500 ms: opens Mission Control
      * Tap: sends ⇥

      **Same key elsewhere**

      - **Hyper ⇥** · Focus the window focused before
      - **hold S ⇥** · Paste ⇥"
    `);
    expect(item(detail.metadata, "Tap / Hold")).toEqual({
      kind: "label",
      title: "Tap / Hold",
      text: "Hold 500 ms: opens Mission Control · Tap: sends ⇥",
    });
  });

  it("explains the Hyper key and why it can't be triggered", () => {
    const detail = detailOf(binding("r0.m0"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "**Can't be triggered from here:** turns a key into modifiers, which do nothing on their own.

      ## ⇪

      - Caps lock becomes hyper, right ⌘⌥⌃⇧
      - Left modifiers held with it add to it

      Every **Hyper** shortcut here means: hold ⇪ and press the rest. ⌃⌥⇧⌘ held with ⇪ add to it: **Hyper ⌘ A** is ⇪ Caps Lock + left ⌘ + A.

      Sends right ⌃⌥⇧⌘"
    `);
    expect(item(detail.metadata, "Trigger")).toEqual({
      kind: "tags",
      title: "Trigger",
      tags: [{ text: "No", color: "red" }, { text: "Turns a key into modifiers, which do nothing on their own" }],
    });
    // The optional modifiers and the output read as the Keys line and the tags write modifiers.
    expect(item(detail.metadata, "Keys")).toMatchObject({ text: expect.stringContaining("also with ⌃⌥⇧⌘") });
  });

  it("shows the app a conditional binding needs and what triggering it does from the app in front", () => {
    const overSafari = detailOf(binding("r11.m1"), { front: safari });
    expect(overSafari.markdown).toMatchInlineSnapshot(`
      "## ⇧ ^

      Type ° in the guest

      Sends ⇧ \\<

      **Same key elsewhere**

      - **^** · Type ^ in the guest
      - **Hyper ^** · Switch the focused display back to the workspace it showed before"
    `);
    expect(item(overSafari.metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [
        { text: "UTM", icon: { kind: "app", path: "/Applications/UTM.app" } },
        { text: "UTM isn't in front: Tinycast opened over Safari", color: "orange" },
      ],
    });
    expect(item(overSafari.metadata, "Trigger")).toEqual({
      kind: "tags",
      title: "Trigger",
      tags: [{ text: "Switches to UTM first", color: "yellow", icon: { kind: "app", path: "/Applications/UTM.app" } }],
    });

    const overUtm = detailOf(binding("r11.m1"), { front: utm });
    expect(item(overUtm.metadata, "Only in")).toEqual({
      kind: "tags",
      title: "Only in",
      tags: [{ text: "UTM", icon: { kind: "app", path: "/Applications/UTM.app" } }],
    });
    expect(item(overUtm.metadata, "Trigger")).toEqual({
      kind: "tags",
      title: "Trigger",
      tags: [{ text: "Yes", color: "green" }],
    });
  });

  it("moves the qualifier from the description into a note", () => {
    const { markdown } = detailOf(binding("r8.m8"));
    expect(markdown).toContain("\n\nPull the top window of the next column into the focused column, or swap");
    expect(markdown).not.toContain("niri only:");
    expect(markdown).toContain("> Marked “niri only” in its description.");
  });

  it("writes several notes as separate quotes, without a bare “>” line between them", () => {
    const paste = `osascript -e 'tell application "System Events" to keystroke "v" using command down'`;
    const noted = modelOf(
      config(
        profile([
          hyperRule(),
          rule("Misc", [
            { key: "a", mods: ["hyper"], description: "niri only: paste the clipboard", shell: paste },
            { key: "b", mods: ["hyper"], description: "niri only: focus the left window", shell: "true" },
          ]),
        ]),
      ),
    );
    const { markdown } = detailOf(binding("r1.m0", noted), { on: noted });
    expect(markdown.split("\n")).not.toContain(">");
    expect(markdown).toContain(
      "> Marked “niri only” in its description.\n\n> Needs Automation for System Events, asked once.",
    );
  });

  it("escapes a # in the heading, which would otherwise close it", () => {
    expect(detailOf(binding("r8.m15")).markdown).toMatch(/^## Hyper ⌘ \\#\n/);
  });

  it("states problems first: Karabiner never runs a shadowed binding", () => {
    const duplicated = modelOf(withDuplicate(loadFixture()));
    const shadowed = duplicated.bindings.find((candidate) => candidate.shadowedBy)!;
    const detail = detailOf(binding(shadowed.id, duplicated), { on: duplicated });
    expect(detail.markdown.split("\n\n")[0]).toBe(
      "**Karabiner never runs this:** OmniWM › App management takes Hyper F first.",
    );
    expect(item(detail.metadata, "Trigger")).toEqual({
      kind: "tags",
      title: "Trigger",
      tags: [{ text: "Asks first", color: "orange" }],
    });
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
    expect(detailOf(binding("r1.m1", twice), { on: twice }).markdown.split("\n\n")[0]).toBe(
      "**Karabiner never runs this:** “Do x” takes Hyper X first.",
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

  it("says why a binding can't be triggered and that its description was generated", () => {
    const { markdown, metadata } = detailOf(binding("fn.0"));
    expect(markdown.split("\n\n").slice(0, 4)).toEqual([
      "**Can't be triggered from here:** software\\_function events can't be triggered from here.",
      "## F6",
      "Sleep the Mac",
      "> _No description in karabiner.json; generated from what it sends._",
    ]);
    expect(item(metadata, "Source")).toEqual({ kind: "label", title: "Source", text: "fn_function_keys · entry 1" });
  });

  it("asks first as the preference says", () => {
    const close = binding("r8.m18");
    const trigger = (confirm?: DetailContext["confirm"]) =>
      item(detailOf(close, { ctx: { confirm } }).metadata, "Trigger");
    expect(trigger()).toMatchObject({ tags: [{ text: "Asks first", color: "orange" }] });
    expect(trigger("never")).toMatchObject({ tags: [{ text: "Yes", color: "green" }] });
    const always = item(detailOf(binding("r5.m63"), { ctx: { confirm: "always" } }).metadata, "Trigger");
    expect(always).toMatchObject({ tags: [{ text: "Asks first", color: "orange" }] });
  });

  it("shows a layer binding's layer and its threshold", () => {
    expect(item(detailOf(binding("r17.m1")).metadata, "Layer")).toEqual({
      kind: "label",
      title: "Layer",
      text: "dotfiles: hold D, then K, or both within 300 ms",
    });
    expect(item(detailOf(binding("r17.m1")).metadata, "Section")).toMatchObject({
      text: "Layers › Dotfiles layer · hold D",
    });
  });

  it("names a device entry's device in its source", () => {
    const withDevices = modelOf(withFnAndSimple(loadFixture()));
    const device = withDevices.bindings.find(
      (candidate) => candidate.device && candidate.source === "fn_function_keys",
    )!;
    expect(item(detailOf(binding(device.id, withDevices), { on: withDevices }).metadata, "Source")).toEqual({
      kind: "label",
      title: "Source",
      text: `device ${device.device} · fn_function_keys · entry 1`,
    });
  });
});

describe("rowDetail of a member", () => {
  it("bolds the member's value and names its family", () => {
    const detail = detailOf(binding("r5.m6"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## Hyper F

      - Focus the **Firefox** window focused last, or while one has focus the one before it (by workspace, then window id, wrapping around)
      - Open **Firefox** when it has no window or the helper fails
      - Skips hidden scratchpad windows

      Runs omniwm-helper cycle org.mozilla.firefox, or else opens Firefox

      \`\`\`
      omniwm-helper cycle org.mozilla.firefox
      || open -b 'org.mozilla.firefox'
      \`\`\`

      \`OMNIWM_PINNED_WORKSPACES=7,8,9\` \`OMNIWM_FALLBACK_WORKSPACE=q\` \`OMNIWM_FOLLOW_SECONDS=0.5\` \`OMNIWM_SWAP_SECONDS=0.5\` \`OMNIWM_PULL_RESTORE_SECONDS=5\`

      **Same key elsewhere**

      - **Hyper ⌘ F** · Pull a window of Firefox to the workspace on the display under the pointer and focus it
      - **Hyper ⌥ F** · Show workspace F on the display under the pointer and focus it
      - **Hyper ⌃ F** · Toggle OmniWM's own fullscreen for the focused window
      - **⌃⌥ F** · Search the files in your home folder with Tinycast's file search
      - **Hyper ⌥⌘ F** · Send the focused window to workspace F without following it"
    `);
    expect(item(detail.metadata, "Family")).toEqual({
      kind: "label",
      title: "Family",
      text: "7 of 25 · Focus the ‹app› window focused last",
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
    expect(detailOf(binding("r19.m2")).markdown).toContain("\n\nType **\\|**\n\n");
  });
});

describe("rowDetail of a family", () => {
  it("lists identical values in one line and each variant's difference", () => {
    const detail = detailOf(family("876aa382"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## Hyper ‹workspace›

      Switch to workspace ‹workspace› where it is, and focus it

      **13 workspaces, each on its own key:** 1–9, 0, H, J, Q

      **Different for 7, 8, 9:**

      - **7:** pinned to the main display
      - **8:** pinned to the secondary display
      - **9:** pinned to the tertiary display

      \`\`\`
      omniwmctl command switch-workspace ‹workspace›
      \`\`\`"
    `);
    expect(item(detail.metadata, "Members")).toEqual({
      kind: "label",
      title: "Members",
      text: "13 workspaces (3 differ)",
    });
    expect(item(detail.metadata, "Trigger")).toEqual({ kind: "label", title: "Trigger", text: "↵ picks one" });
  });

  it("offers the last used value again", () => {
    const lastValues = new Map([["876aa382", "3"]]);
    const detail = detailOf(family("876aa382"), { ctx: { lastValues } });
    expect(item(detail.metadata, "Trigger")).toMatchObject({ text: "↵ picks one, ⌘↵ triggers 3 again" });
    const removed = detailOf(family("876aa382"), { ctx: { lastValues: new Map([["876aa382", "Z"]]) } });
    expect(item(removed.metadata, "Trigger")).toMatchObject({ text: "↵ picks one" });
  });

  it("tables a table family's values under the template's verb, escaping pipes and backslashes", () => {
    const detail = detailOf(family("c74e37ac"));
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## hold ␣ ‹key›

      Type ‹value›

      | Key | Type |
      | --- | --- |
      | , | \\[ |
      | . | \\] |
      | - | \\| |
      | Ö | { |
      | Ä | } |
      | Ü | ( |
      | + | ) |
      | ß | \\\\ |

      For example, **\\[**: sends ⌥ 5"
    `);
    expect(detail.markdown).toContain("\n| - | \\| |\n");
    expect(detail.markdown).toContain("\n| ß | \\\\ |");
  });

  it("tables apps under the placeholder and shows the action template", () => {
    const { markdown } = detailOf(family("e144cf38"));
    expect(markdown).toContain("| Key | App |\n| --- | --- |\n| A | Activity Monitor |\n| Ä | Microsoft Excel |");
    expect(markdown).toContain("```\nomniwm-helper cycle ‹app›\n|| open -b '‹app›'\n```");
    expect(markdown).toContain("`OMNIWM_PINNED_WORKSPACES=7,8,9`");
  });

  it("writes the whole shortcut in the Key column when members differ in modifiers, and their shared app", () => {
    const detail = detailOf(family("847bd5e1"), { front: utm });
    expect(detail.markdown).toContain("| Key | Value |\n| --- | --- |\n| ^ | ^ |\n| ´ | ´ |\n| ⇧ ´ | \\` |");
    expect(detail.markdown).toContain("For example, **^**: sends \\<, then ␣");
    expect(item(detail.metadata, "Only in")).toMatchObject({ title: "Only in", tags: [{ text: "UTM" }] });
  });

  it("gives the exceptions of a family whose values are mostly its keys", () => {
    expect(detailOf(family("2b60198c")).markdown).toContain(
      "**10 scratchpads, nearly all on their own key:** 1–10 (10 on 0)",
    );
  });

  it("notes that pasting needs Automation, and cuts long tables", () => {
    const { markdown } = detailOf(family("1ebc146b"));
    expect(markdown).toContain("> Needs Automation for System Events, asked once.");
    expect(markdown).toContain("Pastes “‹emoji›” through the clipboard (System Events ⌘V), then restores it");
    const rows = markdown.split("\n").filter((line) => /^\| (?!Key|---)/.test(line));
    expect(rows).toHaveLength(34);
  });

  it("lists the members a search matched", () => {
    const row = family("e144cf38");
    if (row.kind !== "family") throw new Error("not a family row");
    const matches = row.entry.family.members.filter((member) => member.value.startsWith("Google"));
    expect(detailOf({ ...row, matches }).markdown).toContain("**2 match:** Google Chrome, Google Chrome Canary");
  });
});

describe("rowDetail of the other rows", () => {
  it("says a free combo is free and gives its Karabiner from", () => {
    const detail = detailOf({ kind: "free", id: "free:hyper-cmd-1", combo: hyperCommandOne });
    expect(detail.markdown).toMatchInlineSnapshot(`
      "## Hyper ⌘ 1 is free

      No binding in **Default profile** uses Hyper ⌘ 1 (⇪ Caps Lock + left ⌘ + 1). Only Karabiner's rules are checked: macOS or apps may still use it.

      \`\`\`json
      {
        "key_code": "1",
        "modifiers": {
          "mandatory": [
            "right_command",
            "right_option",
            "right_control",
            "right_shift",
            "left_command"
          ]
        }
      }
      \`\`\`

      **Same key elsewhere**

      - **Hyper 1** · Switch to workspace 1 where it is, and focus it
      - **right ⌘ 1** · Show the windows of scratchpad 1 over the current workspace
      - **Hyper ⌥ 1** · Show workspace 1 on the display under the pointer and focus it
      - **right ⌥⌘ 1** · Assign the focused window to scratchpad 1
      - **Hyper ⌥⌘ 1** · Send the focused window to workspace 1 without following it
      - **hold S 1** · Paste ⌘
      - **hold . 1** · Paste 1️⃣"
    `);
    expect(detail.metadata).toEqual([
      { kind: "tags", title: "Shortcut", tags: [{ text: "Hyper ⌘ 1", color: "orange" }] },
      { kind: "label", title: "Keys", text: "⇪ Caps Lock + left ⌘ + 1" },
    ]);
  });

  it("says where a combo is free when its bindings work only under some conditions", () => {
    const combo: ComboQuery = { hyper: false, modifiers: [], key: "grave_accent_and_tilde", canonical: "<" };
    const outside = detailOf({ kind: "free", id: "free:lt", combo, where: { free: "outside UTM", taken: "in UTM" } });
    expect(outside.markdown.split("\n\n").slice(0, 2)).toEqual([
      "## \\< is free outside UTM",
      "In UTM, bindings use \\< (\\<); outside UTM, no binding in **Default profile** does. Only Karabiner's rules are checked: macOS or apps may still use it.",
    ]);
    const where = { free: "only in Terminal", taken: "everywhere but in Terminal" };
    expect(detailOf({ kind: "free", id: "free:lt", combo, where }).markdown.split("\n\n").slice(0, 2)).toEqual([
      "## \\< is free only in Terminal",
      "Everywhere but in Terminal, bindings use \\< (\\<); only in Terminal, no binding in **Default profile** does. Only Karabiner's rules are checked: macOS or apps may still use it.",
    ]);
  });

  it("writes a layer press's from with the layer's condition", () => {
    const combo: ComboQuery = { hyper: false, modifiers: [], key: "6", layerKey: "s", canonical: "hold S 6" };
    expect(JSON.parse(freeFromJson(combo, model))).toEqual({
      from: { key_code: "6" },
      conditions: [{ type: "variable_if", name: "symbols", value: 1 }],
    });
    expect(JSON.parse(freeFromJson(hyperCommandOne, model))).toEqual({
      key_code: "1",
      modifiers: { mandatory: ["right_command", "right_option", "right_control", "right_shift", "left_command"] },
    });
  });

  it("gives a side-less ⌘ on top of Hyper the side Hyper leaves free, as “cmd hyper 1” is parsed", () => {
    const sideless: ComboQuery = { ...hyperCommandOne, modifiers: [{ kind: "command", side: "any" }] };
    expect(JSON.parse(freeFromJson(sideless, model)).modifiers.mandatory).toContain("left_command");
    expect(JSON.parse(freeFromJson(sideless, model)).modifiers.mandatory).not.toContain("command");
  });

  it("shows the keyboard map of a free-keys row", () => {
    const set = model.sets.find((candidate) => candidate.id === "mods:left_control+hyper")!;
    const detail = detailOf({ kind: "free-keys", id: `free-keys:${set.id}`, setId: set.id, keys: ["^"] });
    expect(detail.markdown.split("\n\n")[0]).toBe("## Hyper ⌃ · 8 of 48 keys used");
    expect(detail.markdown).toContain("**Also used:** ␣ ⌫ F6");
    expect(detail.metadata).toEqual([
      { kind: "tags", title: "Modifiers", tags: [{ text: "Hyper ⌃", color: "magenta" }] },
      { kind: "label", title: "Free", text: "1 key" },
    ]);
  });

  it("describes a layer row with its map", () => {
    const section = model.sections.find((candidate) => candidate.id === "rule:18")!;
    const detail = detailOf({ kind: "layer", id: "layer:rule:18", layer: section.layer!, section });
    expect(detail.markdown.split("\n\n").slice(0, 2)).toEqual([
      "## Symbols layer · hold S",
      "Hold S, then press a key, or press both within 300 ms. 15 shortcuts.",
    ]);
    expect(detail.markdown).toContain(" · {S} · ");
    expect(item(detail.metadata, "Shortcuts")).toEqual({ kind: "label", title: "Shortcuts", text: "15" });
  });

  it("describes the row of a layer without bindings, which has no section", () => {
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
    expect(detail.markdown.split("\n\n")).toEqual([
      "## Empty layer · hold ⌃ E",
      "Hold ⌃ E, then press a key. 0 shortcuts.",
    ]);
    expect(detail.metadata).toEqual([
      { kind: "label", title: "Layer", text: "empty: hold ⌃ E" },
      { kind: "label", title: "Shortcuts", text: "0" },
    ]);
  });

  it("says where the more row's matches are", () => {
    expect(detailOf({ kind: "more", id: "more:x", count: 4, filterTitle: "OmniWM › App management" })).toEqual({
      markdown: "## 4 more matches\n\nThey are outside OmniWM › App management. ↵ searches all shortcuts.",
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

  it("escapes markdown in descriptions and fences code that holds backticks", () => {
    const { markdown } = detailOf(binding("r1.m0", tricky), { on: tricky });
    expect(markdown).toContain("Pipe a\\|b through \\`sort\\` \\*now\\* \\<fast\\>");
    expect(markdown).toContain("````\nprintf '%s' \"$(echo ```x```)\" | sort\n````");
  });

  it("lists conditions the trigger doesn't check", () => {
    expect(item(detailOf(binding("r1.m1", tricky), { on: tricky }).metadata, "Not checked")).toEqual({
      kind: "label",
      title: "Not checked",
      text: "when mode = 2",
    });
  });

  it("writes each Same key elsewhere line as the bold combo, a middle dot and the title, escaped", () => {
    // Tinycast draws inline code without a background, so a code chip ran into the title.
    const slash = modelOf(
      config(
        profile([
          hyperRule(),
          rule("test: slash", [
            { key: "backslash", mods: ["hyper"], description: "do a", shell: "true" },
            { key: "backslash", mods: ["left_control"], description: "do *b*", shell: "true" },
          ]),
        ]),
      ),
      { layout: "us" },
    );
    const { markdown } = detailOf(binding("r1.m0", slash), { on: slash, ctx: { layout: "us" } });
    const elsewhere = markdown.slice(markdown.indexOf("**Same key elsewhere**"));
    expect(elsewhere).toBe("**Same key elsewhere**\n\n- **⌃ \\\\** · Do \\*b\\*");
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

describe("rowDetail of layers with modifiers and of generated descriptions", () => {
  const open = layerRule("open", "o", [{ key: "g", shell: "open https://github.com", description: "open GitHub" }]);
  open.manipulators![0].from = { key_code: "o", modifiers: { mandatory: hyperModifiers } };
  const layered = modelOf(
    config(
      profile([hyperRule(), open, rule("keys", [{ key: "x", mods: ["left_control"], send: ["left_command+q"] }])]),
    ),
  );

  it("writes a hyperLayer's trigger with its modifiers, as the tags do", () => {
    const github = layered.bindings.find((candidate) => candidate.description === "open GitHub")!;
    expect(item(detailOf(binding(github.id, layered), { on: layered }).metadata, "Layer")).toEqual({
      kind: "label",
      title: "Layer",
      text: "open: hold Hyper O, then G",
    });
    const section = layered.sections.find((candidate) => candidate.layer?.variable === "open")!;
    const detail = detailOf({ kind: "layer", id: "layer", layer: section.layer!, section }, { on: layered });
    expect(detail.markdown).toContain("Hold Hyper O, then press a key. 1 shortcut.");
    expect(item(detail.metadata, "Layer")).toMatchObject({ text: "open: hold Hyper O" });
  });

  it("asks first for a binding whose generated description hides that it quits", () => {
    const quit = layered.bindings.find((candidate) => candidate.description === "send ⌘ Q")!;
    expect(quit.synthesized).toBe(true);
    expect(item(detailOf(binding(quit.id, layered), { on: layered }).metadata, "Trigger")).toEqual({
      kind: "tags",
      title: "Trigger",
      tags: [{ text: "Asks first", color: "orange" }],
    });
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
    expect(detailOf(changed).markdown).toContain("```\necho hi\n```");
  });
});

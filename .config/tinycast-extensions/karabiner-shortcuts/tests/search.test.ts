import { describe, expect, it } from "vitest";
import { comboParts, familyComboParts } from "../src/lib/format";
import { parseQuery } from "../src/lib/query";
import { buildIndex, rankMembers, search } from "../src/lib/search";
import type { Family, Filter, Row, ViewSection } from "../src/lib/types";
import {
  config,
  fixtureText,
  hyperRule,
  layerRule,
  loadFixture,
  profile,
  rule,
  rulesOf,
  selectedProfile,
  variableIf,
  withFnAndSimple,
  fixtureIndex as apps,
  modelOf,
} from "./fixtures/synthetic";

const model = modelOf(fixtureText());
const index = buildIndex(model, apps);
const format = { layout: model.layout, hyper: model.hyper };

function run(raw: string, filter: Filter = { kind: "all" }, on = model, onIndex = index): ViewSection[] {
  const q = parseQuery(raw, on);
  return search(on, onIndex, q, filter, { apps });
}

/** A row as one line: its title and, for bindings, the shortcut: "Focus the Firefox window focused last [Hyper F]". */
function line(row: Row): string {
  switch (row.kind) {
    case "single":
      return `${row.entry.text.title} [${comboParts(row.entry.binding.combo, format).text}]`;
    case "member":
      return `${row.text.title} [${comboParts(row.member.binding.combo, format).text}]`;
    case "family":
      return `${row.entry.text.title} [${familyComboParts(row.entry.family, format).text}]`;
    case "free":
      return `free: ${row.combo.canonical}${row.where ? ` ${row.where.free}` : ""}`;
    case "free-keys":
      return `free keys: ${row.keys.join(" ")}`;
    case "layer":
      return `layer: ${row.section?.title ?? `${row.layer.variable} without a section`}`;
    case "more":
      return `more: ${row.count} outside ${row.filterTitle}`;
  }
}

function section(sections: ViewSection[], id: string): ViewSection {
  const found = sections.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no section ${id} in ${sections.map((s) => s.id).join(", ")}`);
  return found;
}

const lines = (sections: ViewSection[], id: string) => section(sections, id).rows.map(line);
const shortcut = (row: Row) => line(row).replace(/^.*\[(.*)\]$/, "$1");
const familyOf = (title: string): Family => {
  const entry = model.entries.find((candidate) => candidate.kind === "family" && candidate.text.title === title);
  if (!entry || entry.kind !== "family") throw new Error(`no family “${title}”`);
  return entry.family;
};

describe("search: the expected results on the fixture", () => {
  it("fir: both Firefox members first", () => {
    expect(lines(run("fir"), "best").slice(0, 2)).toEqual([
      "Focus the Firefox window focused last [Hyper F]",
      "Pull a window of Firefox to the workspace on the display under the pointer and focus it [Hyper ⌘ F]",
    ]);
  });

  it("workspace 3: the three workspace members, the shortest title first, then scratchpad 3 without the phrase bonus", () => {
    const rows = lines(run("workspace 3"), "best");
    // Equal scores: the shorter title comes first, so Send comes before Show.
    expect(rows).toEqual([
      "Switch to workspace 3 where it is, and focus it [Hyper 3]",
      "Send the focused window to workspace 3 without following it [Hyper ⌥⌘ 3]",
      "Show workspace 3 on the display under the pointer and focus it [Hyper ⌥ 3]",
      "Show the windows of scratchpad 3 over the current workspace [right ⌘ 3]",
    ]);
  });

  it("heart, pipe, brace: values found through emoji labels and symbol names", () => {
    expect(lines(run("heart"), "best")[0]).toBe("Paste ❤️ (heart) [hold . H]");
    expect(lines(run("pipe"), "best")[0]).toBe("Type | [hold ␣ -]");
    expect(lines(run("brace"), "best")).toEqual(["Type { [hold ␣ Ö]", "Type } [hold ␣ Ä]"]);
  });

  it("chrome: four members, Google Chrome before Google Chrome Canary", () => {
    expect(lines(run("chrome"), "best")).toEqual([
      "Focus the Google Chrome window focused last [Hyper G]",
      "Focus the Google Chrome Canary window focused last [Hyper Y]",
      "Pull a window of Google Chrome to the workspace on the display under the pointer and focus it [Hyper ⌘ G]",
      "Pull a window of Google Chrome Canary to the workspace on the display under the pointer and focus it [Hyper ⌘ Y]",
    ]);
  });

  it("close: the two close shortcuts, then description matches such as 1Password", () => {
    const rows = lines(run("close"), "best");
    expect(rows.slice(0, 2)).toEqual([
      "Close the focused window through its close button [Hyper ⌃ W]",
      "Close every other window on the focused window's workspace [Hyper ⌃ ⌫]",
    ]);
    expect(rows.slice(2)).toContain(
      "Bring the 1Password window focused last to the current workspace and focus it [Hyper P]",
    );
  });

  it("f: Key F with its six bindings, fewer modifiers first, then section order", () => {
    const answer = section(run("f"), "key");
    expect(answer).toMatchObject({ title: "Key F", subtitle: "6 shortcuts" });
    expect(answer.rows.map(shortcut)).toEqual(["Hyper F", "Hyper ⌘ F", "Hyper ⌥ F", "Hyper ⌃ F", "⌃⌥ F", "Hyper ⌥⌘ F"]);
    expect(line(answer.rows[3])).toBe("Toggle OmniWM's own fullscreen for the focused window [Hyper ⌃ F]");
  });

  it("s: Key S with layers last, then the symbols layer it turns on", () => {
    const answer = section(run("s"), "key");
    expect(answer.subtitle).toBe("8 shortcuts");
    expect(answer.rows.map(line)).toEqual([
      "Focus the Slack window focused last [Hyper S]",
      "Pull a window of Slack to the workspace on the display under the pointer and focus it [Hyper ⌘ S]",
      "Show workspace S on the display under the pointer and focus it [Hyper ⌥ S]",
      "Browse the screenshots in ~/Documents/Screenshots as a grid in Tinycast [⌃⌥ S]",
      "Send the focused window to workspace S without following it [Hyper ⌥⌘ S]",
      "Press ↓ [hold ␣ S]",
      "Open the Privacy & Security settings [hold , S]",
      "Paste 🙂 (smile) [hold . S]",
      "layer: Symbols layer · hold S",
    ]);
  });

  it("hyper f: the Firefox member, then five bindings on F elsewhere", () => {
    const sections = run("hyper f");
    expect(section(sections, "combo")).toMatchObject({ title: "Hyper F" });
    expect(lines(sections, "combo")).toEqual(["Focus the Firefox window focused last [Hyper F]"]);
    expect(section(sections, "same-key")).toMatchObject({ title: "Same key elsewhere", subtitle: "5" });
    expect(sections.map((s) => s.id)).toEqual(["combo", "same-key"]);
  });

  it("cmd hyper 1: a Free row, then the seven bindings on 1", () => {
    const sections = run("cmd hyper 1");
    expect(section(sections, "combo").title).toBe("Hyper ⌘ 1");
    expect(lines(sections, "combo")).toEqual(["free: Hyper ⌘ 1"]);
    const elsewhere = section(sections, "same-key");
    expect(elsewhere.subtitle).toBe("7");
    expect(elsewhere.rows.map(shortcut).sort()).toEqual(
      ["Hyper 1", "Hyper ⌥ 1", "Hyper ⌥⌘ 1", "right ⌘ 1", "right ⌥⌘ 1", "hold S 1", "hold . 1"].sort(),
    );
    expect(elsewhere.rows.map(line)).toContain("Paste ⌘ [hold S 1]");
    expect(elsewhere.rows.map(line)).toContain("Paste 1️⃣ [hold . 1]");
  });

  it("hyper ctrl: the ten Hyper ⌃ bindings in keyboard order, then the 40 free keys", () => {
    const answer = section(run("hyper ctrl"), "mods");
    expect(answer).toMatchObject({ title: "Hyper ⌃", subtitle: "10 shortcuts" });
    const keys = answer.rows.slice(0, -1).map((row) => shortcut(row).replace("Hyper ⌃ ", ""));
    expect(keys).toEqual(["W", "R", "T", "F", "L", "C", "B", "M", "␣", "⌫"]);
    const free = answer.rows.at(-1)!;
    expect(free).toMatchObject({ kind: "free-keys", id: "free-keys:mods:left_control+hyper" });
    expect(free.kind === "free-keys" && free.keys).toHaveLength(40);
  });

  it("hyper ⌘ firefox: the mixed answer, then Best Matches without the row shown above", () => {
    const sections = run("hyper ⌘ firefox");
    expect(section(sections, "mixed").title).toBe("Hyper ⌘ · “firefox”");
    expect(lines(sections, "mixed")).toEqual([
      "Pull a window of Firefox to the workspace on the display under the pointer and focus it [Hyper ⌘ F]",
    ]);
    expect(lines(sections, "best")).toEqual(["Focus the Firefox window focused last [Hyper F]"]);
  });

  it("space w, . h, s 6: layer presses, and a free one with Same key elsewhere", () => {
    expect(section(run("space w"), "combo")).toMatchObject({ title: "hold ␣ W" });
    expect(lines(run("space w"), "combo")).toEqual(["Press ↑ [hold ␣ W]"]);
    expect(lines(run(". h"), "combo")).toEqual(["Paste ❤️ (heart) [hold . H]"]);
    const free = run("s 6");
    expect(lines(free, "combo")).toEqual(["free: hold S 6"]);
    expect(section(free, "same-key").rows.length).toBeGreaterThan(0);
  });

  it("rcmd 1, hyper ä: right ⌘ and the German Ä", () => {
    expect(lines(run("rcmd 1"), "combo")).toEqual([
      "Show the windows of scratchpad 1 over the current workspace [right ⌘ 1]",
    ]);
    expect(lines(run("hyper ä"), "combo")).toEqual(["Focus the Microsoft Excel window focused last [Hyper Ä]"]);
  });

  it("command palette: the empty mixed answer is left out, Best Matches finds the palette", () => {
    const sections = run("command palette");
    expect(sections.map((s) => s.id)).toEqual(["best"]);
    expect(lines(sections, "best")[0]).toBe("Search all windows in OmniWM's command palette [Hyper ␣]");
  });

  it("firefx: both Firefox members through typo tolerance", () => {
    expect(lines(run("firefx"), "best")).toEqual([
      "Focus the Firefox window focused last [Hyper F]",
      "Pull a window of Firefox to the workspace on the display under the pointer and focus it [Hyper ⌘ F]",
    ]);
  });
});

describe("search: answers", () => {
  it("lists bindings that only work in an app, with a Free row for everywhere else", () => {
    expect(lines(run("⇧ ^"), "combo")).toEqual(["Type ° in the guest [⇧ ^]", "free: ⇧ ^ outside UTM"]);
  });

  it("keeps a family whose members all have the set as one row in a modifiers-only answer", () => {
    const hold = section(run("hold s"), "mods");
    expect(hold).toMatchObject({ title: "hold S", subtitle: "15 shortcuts" });
    expect(hold.rows.map((row) => row.kind)).toEqual(["family", "free-keys"]);
    expect(hold.rows[1].kind === "free-keys" && hold.rows[1].keys).toHaveLength(42);

    const hyper = section(run("hyper"), "mods");
    expect(hyper.subtitle).toBe("47 shortcuts");
    expect(hyper.rows.filter((row) => row.kind === "family")).toHaveLength(2);
    const free = hyper.rows.at(-1)!;
    expect(free.kind === "free-keys" && free.keys).toEqual(["ß", "´", "+", "#", "<", ",", ".", "-"]);
  });

  it("lists every free key for a set nothing uses", () => {
    const answer = section(run("hyper shift"), "mods");
    expect(answer).toMatchObject({ title: "Hyper ⇧", subtitle: "0 shortcuts" });
    expect(answer.rows).toHaveLength(1);
    expect(answer.rows[0]).toMatchObject({ kind: "free-keys", setId: "mods:left_shift+hyper" });
  });

  it("leaves out a key answer for a key nothing uses, so text matches come first", () => {
    const sections = run("page up");
    expect(sections.map((s) => s.id)).toEqual(["best"]);
    expect(lines(sections, "best")).toEqual(["Press page up [hold ␣ ↑]"]);
  });

  it("answers a chord query on a config with chords", () => {
    const chords = modelOf(
      config(profile([hyperRule(), rule("chords", [{ key: "j+k", shell: "echo hi", description: "say hi" }])])),
    );
    const sections = run("j k", { kind: "all" }, chords, buildIndex(chords, apps));
    expect(section(sections, "combo").title).toBe("J + K");
    expect(section(sections, "combo").rows.map((row) => row.kind)).toEqual(["single"]);
    expect(run("j l", { kind: "all" }, chords, buildIndex(chords, apps))[0].rows[0]).toMatchObject({
      kind: "free",
      id: "free:J + L",
    });
  });

  it("says where a combo bound only under conditions of one kind is still free", () => {
    const conditional = modelOf(
      config(
        profile([
          hyperRule(),
          rule("conditions", [
            {
              key: "x",
              mods: ["hyper"],
              shell: "echo x",
              description: "clear the line except in Finder",
              conditions: [{ type: "frontmost_application_unless", bundle_identifiers: ["^com\\.apple\\.finder$"] }],
            },
            {
              key: "v",
              mods: ["hyper"],
              shell: "echo v",
              description: "paste in vim mode",
              conditions: [variableIf("vim")],
            },
            {
              key: "n",
              mods: ["hyper"],
              shell: "echo n",
              description: "new line outside vim mode",
              conditions: [{ type: "variable_unless", name: "vim", value: 1 }],
            },
            // karabiner.ts mapDoubleTap: the second tap under variable_if, the first under its variable_unless twin.
            {
              key: "q",
              mods: ["left_command"],
              shell: "echo q",
              description: "quit",
              conditions: [variableIf("tap-q")],
            },
            {
              key: "q",
              mods: ["left_command"],
              to: [{ set_variable: { name: "tap-q", value: 1 } }],
              description: "wait for the second tap",
              conditions: [{ type: "variable_unless", name: "tap-q", value: 1 }],
            },
          ]),
        ]),
      ),
    );
    const answer = (raw: string) =>
      lines(run(raw, { kind: "all" }, conditional, buildIndex(conditional, apps)), "combo");
    expect(answer("hyper x")).toEqual(["Clear the line except in Finder [Hyper X]", "free: Hyper X only in Finder"]);
    const finder = section(run("hyper x", { kind: "all" }, conditional, buildIndex(conditional, apps)), "combo");
    expect(finder.rows[1]).toMatchObject({
      where: { free: "only in Finder", taken: "everywhere but in Finder" },
    });
    expect(answer("hyper v")).toEqual(["Paste in vim mode [Hyper V]", "free: Hyper V while vim ≠ 1"]);
    expect(answer("hyper n")).toEqual(["New line outside vim mode [Hyper N]", "free: Hyper N while vim = 1"]);
    // Together, the variable_if binding and its variable_unless twin take every value: nothing is free.
    expect(answer("cmd q")).toEqual(["Quit [⌘ Q]", "Wait for the second tap [⌘ Q]"]);
  });

  it("puts the binding Karabiner runs first and the matches it overrides in their own section", () => {
    const overlapping = modelOf(
      config(
        profile([
          rule("specific", [{ key: "n", mods: ["control", "shift"], shell: "echo n", description: "open a new note" }]),
          rule("catch-all", [
            { key: "n", mods: ["control"], optional: ["any"], shell: "echo notes", description: "open Notes" },
          ]),
        ]),
      ),
    );
    const sections = run("ctrl shift n", { kind: "all" }, overlapping, buildIndex(overlapping, apps));
    expect(lines(sections, "combo")).toEqual(["Open a new note [⌃⇧ N]"]);
    expect(section(sections, "shadowed").title).toBe("Shadowed for ⌃⇧ N");
    expect(lines(sections, "shadowed")).toEqual(["Open Notes [⌃ N]"]);
    expect(sections.some((candidate) => candidate.id === "same-key")).toBe(false);
  });

  it("shows the layer a combo turns on instead of a Free row, and leaves its key out of the free keys", () => {
    // karabiner.ts hyperLayer("o"): Hyper O turns the layer on, and the trigger is no binding of its own.
    const open = layerRule("open-app", "o", [
      { key: "f", mods: ["any"], shell: "echo f", description: "open Firefox" },
    ]);
    open.manipulators![0].from = { key_code: "o", modifiers: { mandatory: ["command", "option", "control", "shift"] } };
    const layered = modelOf(config(profile([hyperRule(), open])));
    const sections = (raw: string) => run(raw, { kind: "all" }, layered, buildIndex(layered, apps));
    const combo = section(sections("hyper o"), "combo");
    expect(combo.rows.map((row) => row.kind)).toEqual(["layer"]);
    const mods = section(sections("hyper"), "mods");
    expect(mods.rows.map((row) => row.kind)).toEqual(["layer", "free-keys"]);
    const free = mods.rows[1];
    expect(free.kind === "free-keys" && free.keys).not.toContain("O");
  });

  it("shows the binding an earlier one outside the layer leaves running for a press in a held layer", () => {
    const plain = rule("plain", [{ key: "k", optional: ["any"], shell: "echo plain", description: "plain k" }]);
    const nav = layerRule("nav", "tab", [
      { key: "k", shell: "echo k", description: "nav k" },
      { key: "j", shell: "echo j", description: "nav j" },
    ]);
    const held = modelOf(config(profile([plain, nav])));
    const sections = run("tab k", { kind: "all" }, held, buildIndex(held, apps));
    expect(lines(sections, "combo")).toEqual(["Plain k [K]"]);
    expect(lines(sections, "shadowed")).toEqual(["Nav k [hold ⇥ K]"]);
  });

  it("shows the layer a trigger turns on with modifiers it takes optionally: cmd q", () => {
    const nav = layerRule("nav", "q", [
      { key: "h", shell: "echo h", description: "left" },
      { key: "j", shell: "echo j", description: "down" },
    ]);
    const optional = modelOf(config(profile([nav])));
    const sections = run("cmd q", { kind: "all" }, optional, buildIndex(optional, apps));
    expect(section(sections, "combo").rows.map((row) => row.kind)).toEqual(["layer"]);
  });

  it("lists a device's simple modification beside the rule on its key, since it applies on its device", () => {
    const device = modelOf(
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
    const sections = run("cmd caps", { kind: "all" }, device, buildIndex(device, apps));
    expect(lines(sections, "combo")).toEqual(["Escape [⇪]", "⇪ acts as ⌃ [⇪]"]);
    expect(sections.some((candidate) => candidate.id === "shadowed")).toBe(false);
  });

  it("lists the bindings of a layer without a section of its own where its row would be", () => {
    // One rule holds both triggers and both layers' bindings, so neither layer has 80 % of it.
    const off = (name: string) => ({ extra: { to_after_key_up: [{ set_variable: { name, value: 0 } }] } });
    const mixed = modelOf(
      config(
        profile([
          rule("layers", [
            { key: "e", mods: ["control"], to: [{ set_variable: { name: "e_layer", value: 1 } }], ...off("e_layer") },
            { key: "q", to: [{ set_variable: { name: "q_layer", value: 1 } }], ...off("q_layer") },
            { key: "k", layer: "e_layer", shell: "echo ek", description: "e k" },
            { key: "j", layer: "q_layer", shell: "echo qj", description: "q j" },
          ]),
          rule("plain", [{ key: "x", mods: ["control"], shell: "echo x", description: "ctrl x" }]),
        ]),
      ),
    );
    expect(mixed.sections.some((candidate) => candidate.layer)).toBe(false);
    const answer = (raw: string, id: string) => lines(run(raw, { kind: "all" }, mixed, buildIndex(mixed, apps)), id);
    expect(answer("ctrl e", "combo")).toEqual(["E k [hold ⌃ E K]"]);
    expect(answer("q", "key")).toEqual(["Q j [hold Q J]"]);
    expect(answer("ctrl", "mods")).toContain("E k [hold ⌃ E K]");
  });

  it("leaves out a layer whose trigger an earlier binding always takes", () => {
    const hyperMods = ["command", "option", "control", "shift"];
    const mail = rule("mail", [{ key: "m", mods: hyperMods, shell: "open -a Mail", description: "focus Mail" }]);
    const mailLayer = layerRule("mail", "m", [{ key: "p", shell: "echo p", description: "previous" }]);
    mailLayer.manipulators![0].from = { key_code: "m", modifiers: { mandatory: hyperMods } };
    const taken = modelOf(config(profile([hyperRule(), mail, mailLayer])));
    const sections = (raw: string) => run(raw, { kind: "all" }, taken, buildIndex(taken, apps));
    expect(lines(sections("hyper m"), "combo")).toEqual(["Focus Mail [Hyper M]"]);
    expect(section(sections("hyper"), "mods").rows.some((row) => row.kind === "layer")).toBe(false);
    expect(section(sections("m"), "key").rows.some((row) => row.kind === "layer")).toBe(false);
  });

  it("shows a sublayer's trigger, pressed with its parent layer held, instead of a Free row", () => {
    // mxstbr's Hyper sublayers: caps lock turns `hyper` on, and O within it turns the O sublayer on.
    const hyper = layerRule("hyper", "caps_lock", [{ key: "q", shell: "echo q", description: "quit" }]);
    const sublayer = layerRule("o", "o", [{ key: "f", shell: "echo f", description: "open Firefox" }]);
    sublayer.manipulators![0].conditions!.push(variableIf("hyper"));
    const nested = modelOf(config(profile([hyper, sublayer])));
    const sections = (raw: string) => run(raw, { kind: "all" }, nested, buildIndex(nested, apps));
    expect(section(sections("caps o"), "combo").rows.map((row) => row.kind)).toEqual(["layer"]);
    const mods = section(sections("hold caps"), "mods");
    expect(mods.rows.map((row) => row.kind)).toEqual(["single", "layer", "free-keys"]);
    const free = mods.rows[2];
    expect(free.kind === "free-keys" && free.keys).not.toContain("O");
  });

  it("finds a family again from its copied shortcut, ‹key› and all", () => {
    let checked = 0;
    for (const entry of model.entries) {
      if (entry.kind !== "family") continue;
      const copied = familyComboParts(entry.family, format).text;
      const first = run(copied)[0];
      expect(first.id, copied).toBe("family-combo");
      expect(
        first.rows.map((row) => row.id),
        copied,
      ).toContain(`family:${entry.family.id}`);
      checked++;
    }
    expect(checked).toBe(13);
  });

  it("leaves catch-all bindings out of the mixed answer: hyper key", () => {
    const sections = run("hyper key");
    expect(sections.map((candidate) => candidate.id)).toEqual(["best"]);
    expect(lines(sections, "best")[0]).toBe("Caps lock becomes hyper, right ⌘⌥⌃⇧ [⇪]");
    expect(lines(sections, "best")).toContain("Sleep the Mac [F6]");
    // A layer's bindings take any modifier as well, and a layer query still reaches them.
    expect(lines(run("hold s arrow"), "mixed")).toContain("Paste ← [hold S ←]");
  });

  it("keeps a free layer press first when Best Matches holds nothing of that layer: space 9, d d", () => {
    expect(run("space 9").map((candidate) => candidate.id)).toEqual(["combo", "same-key"]);
    expect(lines(run("space 9"), "combo")).toEqual(["free: hold ␣ 9"]);
    expect(run("space r")[0].id).toBe("combo");
    expect(run("d d")[0].id).toBe("combo");
  });

  it("puts text matches before a free layer press: space home, space fn", () => {
    const home = run("space home");
    expect(home.map((candidate) => candidate.id)).toEqual(["best", "combo"]);
    expect(lines(home, "best")[0]).toBe("Press home [hold ␣ Q]");
    expect(lines(home, "combo")).toEqual(["free: hold ␣ ↖"]);
    // fn is a modifier word, so it doesn't make "space fn" a layer press: it is the layer's name.
    const fn = run("space fn");
    expect(fn.map((candidate) => candidate.id)).toEqual(["best"]);
    expect(lines(fn, "best")).toContain("Type a space [hold ␣ B]");
    expect(run("space w")[0].id).toBe("combo");
  });

  it("counts Best Matches and Same key elsewhere by the rows they show: space u, space space", () => {
    // The free press goes first, and Same key elsewhere shows the workspace U members Best Matches matched too.
    const u = run("space u");
    expect(u.map((candidate) => candidate.id)).toEqual(["combo", "same-key", "best"]);
    expect(section(u, "best").subtitle).toBe("2");
    expect(section(u, "best").rows).toHaveLength(2);
    // Best Matches holds the space layer's bindings, so it goes first and Same key elsewhere leaves its rows out.
    const space = run("space space");
    expect(space.map((candidate) => candidate.id)).toEqual(["best", "combo", "same-key"]);
    for (const sections of [u, space]) {
      const sameKey = section(sections, "same-key");
      expect(sameKey.subtitle).toBe(String(sameKey.rows.length));
    }
  });

  it("puts a binding a trigger without a tap output takes first under Shadowed, with only the layer above", () => {
    const nav = layerRule("nav", "e", [{ key: "k", shell: "echo k", description: "nav k" }]);
    nav.manipulators![0].from = { key_code: "e", modifiers: { mandatory: ["left_control"] } };
    const later = rule("later", [{ key: "e", mods: ["left_control"], shell: "echo later", description: "later" }]);
    const first = modelOf(config(profile([nav, later])));
    const sections = run("ctrl e", { kind: "all" }, first, buildIndex(first, apps));
    expect(lines(sections, "combo")).toEqual(["layer: Nav layer · hold ⌃ E"]);
    expect(lines(sections, "shadowed")).toEqual(["Later [⌃ E]"]);
  });

  it("shows a layer without bindings as taking its trigger's press, never as free: ctrl e, e, ctrl", () => {
    const off = { to_after_key_up: [{ set_variable: { name: "empty", value: 0 } }] };
    const empty = modelOf(
      config(
        profile([
          rule("empty layer", [
            { key: "e", mods: ["left_control"], to: [{ set_variable: { name: "empty", value: 1 } }], extra: off },
          ]),
          rule("plain", [{ key: "x", mods: ["left_control"], shell: "echo x", description: "ctrl x" }]),
        ]),
      ),
    );
    const sections = (raw: string) => run(raw, { kind: "all" }, empty, buildIndex(empty, apps));
    expect(lines(sections("ctrl e"), "combo")).toEqual(["layer: empty without a section"]);
    expect(lines(sections("e"), "key")).toEqual(["layer: empty without a section"]);
    const mods = section(sections("ctrl"), "mods");
    expect(mods.rows.map(line)).toContain("layer: empty without a section");
    const free = mods.rows.at(-1)!;
    expect(free.kind === "free-keys" && free.keys).not.toContain("E");
  });

  it("lists free keys for a side-less modifier that are free with either side: cmd", () => {
    const answer = section(run("cmd"), "mods");
    expect(answer.rows.map(shortcut)).toContain("right ⌘ ‹key›");
    const free = answer.rows.at(-1)!;
    expect(free).toMatchObject({ kind: "free-keys", setId: "mods:left_command" });
    expect(free.kind === "free-keys" && free.keys).not.toContain("1");
    expect(free.kind === "free-keys" && free.keys).toContain("Q");
  });

  it("returns nothing for an empty query, which the browse view covers", () => {
    expect(run("")).toEqual([]);
  });
});

describe("search: text rules", () => {
  it("lists the families whose placeholder a term names first: workspace, app, emoji", () => {
    const placeholders = (raw: string, count: number) =>
      section(run(raw), "best")
        .rows.slice(0, count)
        .map((row) => (row.kind === "family" ? row.entry.family.placeholder : row.kind));
    expect(placeholders("workspace", 4)).toEqual(["workspace", "workspace", "workspace", "single"]);
    expect(placeholders("workspaces", 3)).toEqual(["workspace", "workspace", "workspace"]);
    expect(placeholders("work", 3)).toEqual(["workspace", "workspace", "workspace"]);
    expect(placeholders("app", 3)).toEqual(["app", "app", "single"]);
    expect(placeholders("emoji", 1)).toEqual(["emoji"]);
    expect(placeholders("scratch", 2)).toEqual(["scratchpad", "scratchpad"]);
    expect(placeholders("settings", 1)).toEqual(["settings"]);
    expect(placeholders("symbol", 1)).toEqual(["symbol"]);
    // A member still needs a term only it has: "workspace 3" gives members, not the families.
    expect(section(run("workspace 3"), "best").rows.every((row) => row.kind === "member")).toBe(true);
  });

  it("finds a device's own binding by the device and a command in any output list by its summary", () => {
    const fixture = withFnAndSimple(loadFixture());
    selectedProfile(fixture).devices![0].identifiers = { vendor_id: 1452, product_id: 832 };
    rulesOf(fixture).push(
      rule("tools", [
        {
          key: "z",
          mods: ["left_control"],
          description: "do z",
          extra: { to_after_key_up: [{ shell_command: "open -b com.apple.systempreferences" }] },
        },
      ]),
    );
    const on = modelOf(fixture);
    const onIndex = buildIndex(on, apps);
    const lines = (raw: string) => section(run(raw, { kind: "all" }, on, onIndex), "best").rows.map(line);
    expect(lines("1452")).toEqual(["⇪ acts as ⎋ [⇪]"]);
    const tool = on.bindings.find((binding) => binding.description === "do z")!;
    const ids = section(run("system settings", { kind: "all" }, on, onIndex), "best").rows.map((row) => row.id);
    expect(ids).toContain(`single:${tool.id}`);
  });

  it("lets one-character terms match only values and key labels: a matches no description", () => {
    const sections = run("a");
    for (const row of sections.find((s) => s.id === "best")?.rows ?? []) {
      expect(row.kind).toBe("member");
      if (row.kind !== "member") continue;
      const key = shortcut(row).split(" ").at(-1)!;
      expect([row.member.value.toLowerCase(), key.toLowerCase()].some((text) => ["a", "ä"].includes(text))).toBe(true);
    }
    // "a" doesn't match the family's "a window", so only members on A (or valued A) are left.
    const pullA = section(run("pull a"), "best").rows;
    expect(line(pullA[0])).toBe(
      "Pull a window of Activity Monitor to the workspace on the display under the pointer and focus it [Hyper ⌘ A]",
    );
    expect(pullA.every((row) => row.kind === "member")).toBe(true);
  });

  it("shows the family, not its members, when only the template matched: pull", () => {
    const rows = section(run("pull"), "best").rows;
    expect(rows.slice(0, 2).map(line)).toEqual([
      "Pull the top window of the next column into the focused column [Hyper ⇧⌘ ↑]",
      "Pull a window of ‹app› to the workspace on the display under the pointer and focus it [Hyper ⌘ ‹key›]",
    ]);
    expect(rows.some((row) => row.kind === "member")).toBe(false);
  });

  it("shows only the member when the template and a value both match: pull firefox", () => {
    const rows = section(run("pull firefox"), "best").rows;
    expect(line(rows[0])).toBe(
      "Pull a window of Firefox to the workspace on the display under the pointer and focus it [Hyper ⌘ F]",
    );
    expect(rows.some((row) => row.kind === "family")).toBe(false);
  });

  it("instantiates variants through the words only they have: pinned", () => {
    const rows = section(run("pinned"), "best").rows.filter((row) => row.kind === "member");
    expect(rows.map(shortcut)).toEqual(["Hyper 7", "Hyper 8", "Hyper 9"]);
  });

  it("shows five member rows of a family, then the family row with every match", () => {
    const names = ["Mailbox", "Mailchimp", "Mailspring", "Mailmate", "Mailplane", "Mailbird", "Mailtrap", "Mailcow"];
    const mail = modelOf(
      config(
        profile([
          hyperRule(),
          rule(
            "apps: focus",
            names.map((name, i) => ({
              key: "abcdefgh"[i],
              mods: ["hyper"],
              shell: `open -a '${name}'`,
              description: `focus the ${name} window`,
            })),
          ),
        ]),
      ),
    );
    const best = section(run("mail", { kind: "all" }, mail, buildIndex(mail, apps)), "best");
    expect(best.rows.map((row) => row.kind)).toEqual(["member", "member", "member", "member", "member", "family"]);
    const family = best.rows[5];
    expect(family.kind === "family" && family.matches?.map((member) => member.value).sort()).toEqual([...names].sort());
    expect(family.kind === "family" && family.matches?.slice(0, 5)).toEqual(
      best.rows.slice(0, 5).map((row) => row.kind === "member" && row.member),
    );
  });

  it("falls back to partial matches only when nothing else was found", () => {
    const sections = run("zzzz firefox");
    expect(sections.map((s) => s.id)).toEqual(["partial"]);
    expect(lines(sections, "partial")).toHaveLength(2);
    expect(run("hyper f").some((s) => s.id === "partial")).toBe(false);
    expect(run("xyzzy")).toEqual([]);
  });

  it("caps Best Matches at 50 rows and says how many there were", () => {
    const sections = run("the");
    const best = section(sections, "best");
    expect(best.rows).toHaveLength(50);
    expect(best.subtitle).toMatch(/^Showing 50 of \d+: type more to narrow it down$/);
  });

  it("never shows a row twice", () => {
    for (const raw of ["s", "f", "hyper f", "hyper ctrl", "hyper ⌘ firefox", "space w", "workspace", "hold s", "a"]) {
      const ids = run(raw).flatMap((s) => s.rows.map((row) => row.id));
      expect(new Set(ids).size, raw).toBe(ids.length);
    }
  });

  it("gives rows the ids browse uses", () => {
    const ids = run("f").flatMap((s) => s.rows.map((row) => row.id));
    expect(ids).toContain("member:r5.m6");
    expect(ids).toContain("single:r8.m16");
    expect(run("pull")[0].rows[1].id).toMatch(/^family:[0-9a-f]+$/);
    expect(run("cmd hyper 1")[0].rows[0].id).toBe("free:Hyper ⌘ 1");
    expect(section(run("s"), "key").rows.at(-1)?.id).toBe("layer:rule:18");
  });
});

describe("search: filters", () => {
  const appManagement: Filter = { kind: "section", id: "rule:5" };

  it("narrows text matches and counts the hidden ones in a more row", () => {
    const sections = run("close", appManagement);
    expect(lines(sections, "best")).toEqual([
      "Bring the 1Password window focused last to the current workspace and focus it [Hyper P]",
      "more: 4 outside OmniWM › App management",
    ]);
  });

  it("shows only the more row when nothing matches inside the filter", () => {
    const sections = run("firefox", { kind: "section", id: "rule:13" });
    expect(sections).toHaveLength(1);
    expect(lines(sections, "best")).toEqual(["more: 2 outside Tinycast › Search"]);
  });

  it("ignores the filter in combo, key and modifiers-only answers", () => {
    const tinycast: Filter = { kind: "section", id: "rule:13" };
    expect(lines(run("hyper f", tinycast), "combo")).toEqual(["Focus the Firefox window focused last [Hyper F]"]);
    expect(section(run("f", tinycast), "key").subtitle).toBe("6 shortcuts");
    expect(section(run("hyper ctrl", tinycast), "mods").subtitle).toBe("10 shortcuts");
  });

  it("narrows the mixed answer and counts a row both answers hid once", () => {
    const sections = run("hyper ⌘ firefox", { kind: "section", id: "rule:13" });
    expect(sections.map((s) => s.id)).toEqual(["best"]);
    expect(lines(sections, "best")).toEqual(["more: 2 outside Tinycast › Search"]);
  });

  it("shows a family partly inside a set filter by its passing members", () => {
    const shift: Filter = { kind: "set", id: "mods:left_shift" };
    const rows = section(run("guest", shift), "best").rows.filter((row) => row.kind !== "more");
    expect(rows.map(line)).toEqual(["Type ° in the guest [⇧ ^]", "Type ` in the guest [⇧ ´]"]);
  });
});

describe("rankMembers", () => {
  const apps = familyOf("Focus the ‹app› window focused last");
  const workspaces = familyOf("Switch to workspace ‹workspace› where it is, and focus it");
  const emoji = familyOf("Paste ‹emoji›");
  const typed = familyOf("Type ‹value›");
  const pressed = familyOf("Press ‹value›");
  const values = (family: Family, query: string) => rankMembers(family, query, format).map((member) => member.value);

  it("puts the member on the typed key first: f, ä, 3", () => {
    expect(values(apps, "f")[0]).toBe("Firefox");
    expect(values(apps, "ä").slice(0, 2)).toEqual(["Microsoft Excel", "Activity Monitor"]);
    expect(values(workspaces, "3")[0]).toBe("3");
  });

  it("finds values by prefix, emoji label and symbol name: joy, brace", () => {
    expect(values(emoji, "joy")).toEqual(["😂 (joy)"]);
    expect(values(typed, "brace")).toEqual(["{", "}"]);
  });

  it("lets the key win over a value that is the same symbol: ↑", () => {
    expect(values(pressed, "↑")).toEqual(["page up", "↑"]);
  });

  it("keeps source order on ties and leaves out what doesn't match", () => {
    expect(values(apps, "google")).toEqual(["Google Chrome", "Google Chrome Canary"]);
    expect(values(apps, "zz")).toEqual([]);
    expect(rankMembers(apps, "  ", format)).toEqual(apps.members);
  });
});

describe("search: speed", () => {
  it("builds the index and answers 20 queries in bounded time", () => {
    const queries = [
      "fir",
      "workspace 3",
      "heart",
      "chrome",
      "close",
      "f",
      "s",
      "hyper f",
      "cmd hyper 1",
      "hyper ctrl",
      "hyper ⌘ firefox",
      "space w",
      ". h",
      "s 6",
      "rcmd 1",
      "hyper ä",
      "command palette",
      "firefx",
      "the",
      "zzzz firefox",
    ];
    const start = performance.now();
    const fresh = buildIndex(model, apps);
    for (const raw of queries) run(raw, { kind: "all" }, model, fresh);
    // About 70 ms in Node and 40 ms in JavaScriptCore on a cold start, but 400 ms while other test files
    // or programs keep every core busy, since the clock also counts the time the process waits for a
    // core. The bound only has to catch a search that blows up, so it leaves room for any load.
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

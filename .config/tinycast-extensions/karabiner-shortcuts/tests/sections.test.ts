import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import { deriveSections, layerKeysTitle, sectionIdOf, splitRuleName } from "../src/lib/sections";
import type { Binding, Layer, Model, Rule, Section } from "../src/lib/types";
import {
  config,
  fixtureText,
  hyperRule,
  layerRule,
  loadFixture,
  profile,
  rule,
  rulesOf,
  simlayerRule,
  stressVariant,
  withFnAndSimple,
  type Spec,
  fixtureIndex as apps,
  modelOf,
} from "./fixtures/synthetic";

const noApps = appIndex([]);

function sectionsOf(rules: Rule[]): Section[] {
  return modelOf(config(profile(rules))).sections;
}

function rowCount(model: Model, sectionId: string): number {
  return model.entries.filter((entry) => entry.sectionId === sectionId).length;
}

function bindingCount(model: Model, sectionId: string): number {
  return model.entries
    .filter((entry) => entry.sectionId === sectionId)
    .reduce((count, entry) => count + (entry.kind === "single" ? 1 : entry.family.members.length), 0);
}

/** Unrelated descriptions and commands, which never form a family. */
const unrelated = [
  ["lock the screen", "pmset displaysleepnow"],
  ["empty the trash", "osascript -e 'tell application \"Finder\" to empty trash'"],
  ["toggle dark mode", "shortcuts run 'Dark Mode'"],
  ["show the desktop", "open -a 'Mission Control' --args 1"],
  ["start a timer", "say go"],
];

/** Up to five unrelated bindings on ⌃⌥ digits from `key` on; `tag` makes them differ between rules. */
function distinct(tag: string, count = 3, key = 1): Spec[] {
  return unrelated.slice(0, count).map(([description, shell], index) => ({
    key: String(key + index),
    mods: ["left_control", "left_option"],
    shell: tag ? `${shell} # ${tag}` : shell,
    description,
  }));
}

/** Like distinct, for rules whose descriptions needn't differ from another rule's. */
function plain(count: number, key = "1"): Spec[] {
  return distinct("", count, Number(key));
}

describe("splitRuleName", () => {
  it.each([
    ["omniwm: app management", "omniwm", "app management"],
    ["utm:qemu keyboard fix", "utm", "qemu keyboard fix"],
    ["Simlayer - emoji", "Simlayer", "emoji"],
    ["Browser — Tabs", "Browser", "Tabs"],
    ["Browser – Tabs", "Browser", "Tabs"],
    ["OmniWM › Windows", "OmniWM", "Windows"],
    ["vim / navigation", "vim", "navigation"],
    ["  tinycast :  karabiner shortcuts ", "tinycast", "karabiner shortcuts"],
  ])("splits %j", (name, area, topic) => {
    expect(splitRuleName(name)).toEqual({ area, topic });
  });

  it.each(["hyper key", "space-fn layer", "a/b testing", "macos shortcuts", "a very long rule name head here: topic"])(
    "keeps %j whole",
    (name) => {
      expect(splitRuleName(name)).toEqual({ topic: name });
    },
  );
});

describe("deriveSections on the fixture", () => {
  const model = modelOf(fixtureText());

  it("gives the 21 live sections in rule order", () => {
    expect(model.sections.map((section) => [section.id, section.area, section.title])).toEqual([
      ["general", "General", "General"],
      ["rule:3", "OmniWM", "OmniWM › Search"],
      ["rule:4", "OmniWM", "OmniWM › Quake terminal"],
      ["rule:5", "OmniWM", "OmniWM › App management"],
      ["rule:6", "OmniWM", "OmniWM › Workspace management"],
      ["rule:7", "OmniWM", "OmniWM › Scratchpad management"],
      ["rule:8", "OmniWM", "OmniWM › Window management"],
      ["rule:9", "OmniWM", "OmniWM › Layout management"],
      ["rule:10", "OmniWM", "OmniWM › Display management"],
      ["rule:11", "UTM", "UTM › Qemu keyboard fix"],
      ["rule:12", "Tinycast", "Tinycast › Launcher"],
      ["rule:13", "Tinycast", "Tinycast › Search"],
      ["rule:14", "Tinycast", "Tinycast › Reponizer"],
      ["rule:15", "Tinycast", "Tinycast › Scripts"],
      ["rule:16", "Tinycast", "Tinycast › Karabiner shortcuts"],
      ["rule:17", "Layers", "Dotfiles layer · hold D"],
      ["rule:18", "Layers", "Symbols layer · hold S"],
      ["rule:19", "Layers", "Space fn layer · hold ␣"],
      ["rule:20", "Layers", "Settings layer · hold , (comma)"],
      ["rule:21", "Layers", "Emoji layer · hold . (period)"],
      ["fn", "Function keys", "Function keys"],
    ]);
  });

  it("counts the rows and bindings of each section", () => {
    expect(
      model.sections.map((section) => `${rowCount(model, section.id)}/${bindingCount(model, section.id)}`),
    ).toEqual([
      "3/3",
      ...["2/2", "1/1", "4/64", "6/82", "2/20", "20/20", "4/4", "4/4"],
      "3/5",
      ...["3/3", "5/5", "3/3", "1/1", "1/1"],
      ...["2/2", "1/15", "6/20", "2/6", "1/34"],
      "1/1",
    ]);
  });

  it("pools the three small rules without a separator into General", () => {
    const general = model.sections[0];
    expect(general).toMatchObject({ kind: "general", areaId: "general", title: "General", ruleIndexes: [0, 1, 2] });
    expect(general.areaAppPath).toBeUndefined();
  });

  it("gives areas their app's case, id and icon", () => {
    const byArea = new Map(model.sections.map((section) => [section.area, section]));
    expect(byArea.get("OmniWM")).toMatchObject({ areaId: "omniwm", areaAppPath: "/Applications/OmniWM.app" });
    expect(byArea.get("UTM")).toMatchObject({ areaId: "utm", areaAppPath: "/Applications/UTM.app" });
    expect(byArea.get("Tinycast")).toMatchObject({ areaId: "tinycast", areaAppPath: "/Applications/Tinycast.app" });
    expect(byArea.get("Layers")).toMatchObject({ areaId: "layers" });
    expect(byArea.get("Layers")!.areaAppPath).toBeUndefined();
    expect(byArea.get("Function keys")).toMatchObject({ areaId: "function-keys", kind: "fn", ruleIndexes: [] });
  });

  it("finds the case in the descriptions when no app matches", () => {
    const bare = modelOf(fixtureText(), { apps: noApps });
    expect([...new Set(bare.sections.map((section) => section.area))]).toEqual([
      "General",
      "OmniWM",
      "UTM",
      "Tinycast",
      "Layers",
      "Function keys",
    ]);
    expect(bare.sections.every((section) => section.areaAppPath === undefined)).toBe(true);
  });

  it("writes the topic after the area, first letter capitalized", () => {
    expect(model.sections.find((section) => section.id === "rule:5")).toMatchObject({
      title: "OmniWM › App management",
      kind: "rule",
      ruleIndexes: [5],
    });
    expect(model.sections.find((section) => section.id === "rule:11")!.title).toBe("UTM › Qemu keyboard fix");
  });

  it("makes the five simlayer rules layer sections with their layer", () => {
    const layers = model.sections.filter((section) => section.kind === "layer");
    expect(layers.map((section) => section.layer?.variable)).toEqual([
      "dotfiles",
      "symbols",
      "space fn",
      "settings",
      "emoji",
    ]);
    expect(layers.every((section) => section.area === "Layers")).toBe(true);
  });

  it("maps every rule with bindings to its section", () => {
    const { sectionOfRule } = deriveSections({
      bindings: model.bindings,
      rowsPerRule: new Map(),
      layers: model.layers,
      layout: "de",
      hypers: model.hypers,
      caser: (word) => word,
      apps,
    });
    expect(sectionOfRule.get(0)).toBe("general");
    expect(sectionOfRule.get(5)).toBe("rule:5");
    expect(sectionOfRule.get(21)).toBe("rule:21");
    expect(sectionOfRule.has(-1)).toBe(false);
    const f6 = model.byId.get("fn.0")!;
    expect(sectionIdOf(f6, sectionOfRule)).toBe("fn");
    expect(sectionIdOf(model.byId.get("r8.m0")!, sectionOfRule)).toBe("rule:8");
  });

  it("without rows per rule, counts every binding as a row, so rules with families aren't pooled", () => {
    const { sections } = deriveSections({
      bindings: model.bindings,
      rowsPerRule: new Map(),
      layers: model.layers,
      layout: "de",
      hypers: model.hypers,
      caser: (word) => word.toUpperCase(),
      apps,
    });
    expect(sections.find((section) => section.id === "rule:5")!.title).toBe("OMNIWM › App management");
    expect(sections[0].ruleIndexes).toEqual([0, 1, 2]);
  });
});

describe("deriveSections on synthetic rules", () => {
  it("reads every separator", () => {
    const sections = sectionsOf([
      rule("browser — tabs", distinct("tabs")),
      rule("vim / navigation", distinct("nav")),
      rule("Notes - lists", distinct("lists")),
      rule(
        "visual studio code › editor",
        distinct("editor").map((spec) => ({ ...spec, app: "com.microsoft.VSCode" })),
      ),
    ]);
    expect(sections.map((section) => [section.areaId, section.title])).toEqual([
      ["browser", "Browser › Tabs"],
      ["vim", "Vim › Navigation"],
      ["notes", "Notes › Lists"],
      ["visual-studio-code", "Visual Studio Code › Editor"],
    ]);
    expect(sections[3].areaAppPath).toBe("/Applications/Visual Studio Code.app");
  });

  it("gives rules with the same head one area", () => {
    const sections = sectionsOf([rule("omniwm: one", distinct("a", 1)), rule("OmniWM — two", distinct("b", 1))]);
    expect(sections.map((section) => [section.areaId, section.area, section.title])).toEqual([
      ["omniwm", "OmniWM", "OmniWM › One"],
      ["omniwm", "OmniWM", "OmniWM › Two"],
    ]);
  });

  it("pools rules without a separator and with 1–2 rows into General, where the first of them sits", () => {
    const model = modelOf(
      config(
        profile([
          rule("tools: clipboard", distinct("clip")),
          rule("alpha", plain(1)),
          rule("beta", plain(2, "4")),
          rule("tools: windows", distinct("win")),
          rule("delta", plain(1, "7")),
        ]),
      ),
    );
    const sections = model.sections;
    expect(
      sections.map((section) => [section.id, section.title, section.ruleIndexes, bindingCount(model, section.id)]),
    ).toEqual([
      ["rule:0", "Tools › Clipboard", [0], 3],
      ["general", "General", [1, 2, 4], 4],
      ["rule:3", "Tools › Windows", [3], 3],
    ]);
  });

  it("pools a rule whose bindings form one family, since it is one row", () => {
    const bookmarks: Spec[] = ["1", "2", "3", "4"].map((n) => ({
      key: n,
      mods: ["left_control"],
      shell: `open -u 'https://example.com/${n}'`,
      description: `open bookmark ${n} in the default browser`,
    }));
    const model = modelOf(config(profile([rule("bookmarks", bookmarks), rule("tools: a", distinct("a"))])));
    expect(model.entries.filter((entry) => entry.kind === "family")).toHaveLength(1);
    expect(model.sections.map((section) => [section.id, section.ruleIndexes, bindingCount(model, section.id)])).toEqual(
      [
        ["general", [0], 4],
        ["rule:1", [1], 3],
      ],
    );
  });

  it("gives a future rule without a separator and with 3 or more rows a section of its own in General", () => {
    const sections = sectionsOf([rule("small", plain(1)), rule("window tricks", plain(3, "4"))]);
    expect(sections.map((section) => [section.id, section.areaId, section.area, section.title, section.kind])).toEqual([
      ["general", "general", "General", "General", "general"],
      ["rule:1", "general", "General", "Window tricks", "rule"],
    ]);
  });

  it("makes a rule named after an installed app it is about that app's section, also with few rows", () => {
    const tinycast: Spec[] = [
      {
        key: "e",
        mods: ["left_option", "left_control"],
        shell: "open -g -u 'tinycast://command/search-emoji'",
        description: "search emoji in Tinycast",
      },
      {
        key: "f",
        mods: ["left_option", "left_control"],
        shell: "open -g -u 'tinycast://command/search-files'",
        description: "search files in Tinycast",
      },
    ];
    const sections = sectionsOf([rule("small", plain(1)), rule("tinycast", tinycast)]);
    expect(sections.map((section) => [section.id, section.area, section.title, section.kind])).toEqual([
      ["general", "General", "General", "general"],
      ["rule:1", "Tinycast", "Tinycast", "rule"],
    ]);
    expect(sections[1].areaAppPath).toBe(apps.byName.get("Tinycast")?.path);
  });

  it("pools a rule named after an app it isn't about", () => {
    const sections = sectionsOf([rule("small", plain(1)), rule("tinycast", plain(2, "4"))]);
    expect(sections.map((section) => [section.id, section.ruleIndexes])).toEqual([["general", [0, 1]]]);
  });

  it("leaves General out when no rule is pooled", () => {
    const sections = sectionsOf([rule("window tricks", plain(3))]);
    expect(sections.map((section) => section.id)).toEqual(["rule:0"]);
  });

  describe("the 80 % layer rule", () => {
    const specs: Spec[] = ["a", "b", "c", "d", "e"].map((key, index) => ({
      key,
      shell: `echo ${index}`,
      description: ["lock the screen", "empty the trash", "toggle dark mode", "show the desktop", "start a timer"][
        index
      ],
    }));
    /** The simlayer of the five specs, plus bindings outside the layer in the same rule. */
    function layerRuleWith(others: number): Rule {
      const simlayer = simlayerRule("nav", "tab", specs);
      simlayer.manipulators!.push(...rule("others", plain(others)).manipulators!);
      return simlayer;
    }

    it("makes a rule with 5 of 6 bindings in one layer that layer's section", () => {
      const model = modelOf(config(profile([layerRuleWith(1)])));
      const [section] = model.sections;
      expect(section).toMatchObject({
        id: "rule:0",
        kind: "layer",
        area: "Layers",
        areaId: "layers",
        title: "Nav layer · hold ⇥",
      });
      expect(bindingCount(model, section.id)).toBe(6);
      expect(section.layer?.variable).toBe("nav");
    });

    it("keeps a rule with 5 of 7 bindings in the layer a normal section", () => {
      const model = modelOf(config(profile([layerRuleWith(2)])));
      expect(model.sections.map((section) => [section.kind, section.area, section.title])).toEqual([
        ["rule", "Simlayer", "Simlayer › Nav"],
      ]);
      expect(model.sections[0].layer).toBeUndefined();
      // Its layer bindings still carry the layer, for their "hold ⇥" tags.
      expect(model.bindings.filter((binding) => binding.combo.layer?.variable === "nav")).toHaveLength(5);
    });

    it("names the layer after its variable when the rule name has no separator", () => {
      const named = simlayerRule("space_fn-mode", "spacebar", specs);
      named.description = "my keyboard layer";
      const [section] = sectionsOf([named]);
      expect(section.title).toBe("Space fn mode layer · hold ␣");
    });

    it("doesn't say layer twice", () => {
      const named = simlayerRule("arrows", "f", specs);
      named.description = "layers: arrows layer";
      expect(sectionsOf([named])[0].title).toBe("Arrows layer · hold F");
    });

    it("counts a karabiner.ts layer() trigger kept for its tap toward its layer (stress G)", () => {
      const model = modelOf(stressVariant("G").config);
      const section = model.sections.find((s) => s.ruleIndexes.includes(rulesOf(stressVariant("G").config).length - 1));
      expect(section).toMatchObject({ kind: "layer", title: "Nav layer · hold ⇥" });
      expect(bindingCount(model, section!.id)).toBe(4);
      expect(rowCount(model, section!.id)).toBe(2);
    });

    it("counts a layer() rule without a tap key the same way", () => {
      const model = modelOf(config(profile([layerRule("nav", "tab", specs.slice(0, 2))])));
      const [section] = model.sections;
      expect(section).toMatchObject({ kind: "layer", title: "Nav layer · hold ⇥" });
      expect(bindingCount(model, section.id)).toBe(2);
    });
  });

  it("adds Function keys and Simple modifications at the end", () => {
    const model = modelOf(withFnAndSimple(loadFixture()));
    expect(model.sections.slice(-2).map((section) => [section.id, section.area, section.kind])).toEqual([
      ["fn", "Function keys", "fn"],
      ["simple", "Simple modifications", "simple"],
    ]);
    const counts = (source: Binding["source"]) => model.bindings.filter((b) => b.source === source).length;
    expect(bindingCount(model, "fn")).toBe(counts("fn_function_keys"));
    expect(bindingCount(model, "simple")).toBe(counts("simple_modifications"));
    expect(model.sections.at(-1)).toMatchObject({ areaId: "simple-modifications", title: "Simple modifications" });
  });

  it("keeps section ids tied to the rule index, not the position", () => {
    const fixture = loadFixture();
    rulesOf(fixture).splice(3, 0, rule("browser: tabs", distinct("tabs")));
    const ids = modelOf(fixture).sections.map((section) => section.id);
    expect(ids.slice(0, 3)).toEqual(["general", "rule:3", "rule:4"]);
    expect(modelOf(fixture).sections[1].title).toBe("Browser › Tabs");
  });
});

describe("layerKeysTitle", () => {
  const layer = (...keys: string[]): Layer => ({ variable: "x", on: 1, kind: "simlayer", keys, ruleIndex: 0 });

  it.each([
    [["comma"], "de", ", (comma)"],
    [["period"], "de", ". (period)"],
    [["spacebar"], "de", "␣"],
    [["s"], "de", "S"],
    [["non_us_backslash"], "de", "^ (caret)"],
    [["slash"], "de", "- (hyphen)"],
    [["slash"], "us", "/ (slash)"],
    [["tab"], "us", "⇥"],
    [["left_arrow"], "us", "←"],
    [["a", "semicolon"], "us", "A/; (semicolon)"],
  ] as const)("writes %j on %s as %j", (keys, layout, title) => {
    expect(layerKeysTitle(layer(...keys), { layout })).toBe(title);
  });

  it("writes a trigger's modifiers, keys held together and the parent layer", () => {
    const hyper = { key: "caps_lock", modifiers: ["right_command", "right_option", "right_control", "right_shift"] };
    const ctx = { layout: "us" as const, hyper: { ...hyper, name: "Hyper", bindingId: "r0.m0" } };
    const o: Layer = { ...layer("o"), kind: "layer", modifiers: ["command", "option", "control", "shift"] };
    expect(layerKeysTitle(o, ctx)).toBe("Hyper O");
    expect(layerKeysTitle({ ...layer("f", "d"), kind: "together" }, ctx)).toBe("F+D");
    const parent: Layer = { ...layer("caps_lock"), kind: "layer" };
    expect(layerKeysTitle({ ...layer("o"), kind: "layer", parent }, ctx)).toBe("⇪ O");
  });
});

describe("section titles of unusual rule names", () => {
  it("titles a karabiner.ts hyperLayer() section with its modifiers", () => {
    const open = layerRule("open", "o", [
      { key: "g", shell: "open https://github.com", description: "open GitHub" },
      { key: "m", shell: "open https://mail.google.com", description: "open mail" },
    ]);
    open.manipulators![0].from!.modifiers = { mandatory: ["command", "option", "control", "shift"] };
    const sections = sectionsOf([hyperRule(), { ...open, description: "Hyper O: open things" }]);
    expect(sections.map((section) => section.title)).toContain("Open things layer · hold Hyper O");
  });

  it("titles a second rule of one layer after the rule, not the variable again", () => {
    const trigger = layerRule("hyper_mode", "caps_lock", [{ key: "a", shell: "echo a", description: "a" }]);
    const bindings = layerRule("hyper_mode", "caps_lock", [
      { key: "b", shell: "echo b", description: "b" },
      { key: "c", shell: "echo c", description: "c" },
    ]).manipulators!.slice(1);
    const sections = sectionsOf([
      { ...trigger, description: "Change caps_lock to hyper mode (variable)" },
      rule("Hyper mode bindings", bindings),
    ]);
    expect(sections.map((section) => section.title)).toEqual([
      "Hyper mode layer · hold ⇪",
      "Hyper mode bindings · hold ⇪",
    ]);
  });

  it("counts a kept trigger toward its layer only when it sets the value that turns the layer on", () => {
    // A sets mode to 1, the layer's value; B sets it to 2. Both type their key when tapped, so both are rows.
    const toggle = (key: string, value: number) => ({
      type: "basic",
      from: { key_code: key },
      to: [{ set_variable: { name: "mode", value } }],
      to_after_key_up: [{ set_variable: { name: "mode", value: 0 } }],
      to_if_alone: [{ key_code: key }],
    });
    const modes: Rule = { description: "modes", manipulators: [toggle("a", 1), toggle("b", 2)] };
    const model = modelOf(config(profile([modes])));
    expect(model.layers.map((layer) => [layer.variable, layer.on, layer.keys])).toEqual([["mode", 1, ["a"]]]);
    expect(model.sections.map((section) => [section.kind, section.title])).toEqual([["general", "General"]]);
  });

  it("doesn't take a shortcut's key for a separator", () => {
    expect(splitRuleName("Ctrl + / to toggle comments")).toEqual({ topic: "Ctrl + / to toggle comments" });
    expect(splitRuleName("Cmd - to zoom out")).toEqual({ topic: "Cmd - to zoom out" });
    expect(splitRuleName("hyper: apps")).toEqual({ area: "hyper", topic: "apps" });
  });

  it("gives an area an app's icon only when the rule is about that app", () => {
    const home = appIndex([{ name: "Home", path: "/Applications/Home.app", bundleId: "com.apple.Home" }]);
    const rules = [
      rule("home: row mods", distinct("row")),
      rule("home: lights", [{ key: "l", mods: ["left_control"], shell: "open -a Home", description: "open Home" }]),
    ];
    const sections = modelOf(config(profile(rules)), { apps: home }).sections;
    expect(sections.map((section) => section.areaAppPath)).toEqual([undefined, "/Applications/Home.app"]);
  });
});

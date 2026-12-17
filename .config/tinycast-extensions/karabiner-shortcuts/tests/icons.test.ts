import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appIndex } from "../src/lib/apps";
import { bindingIcon, isSafeGlyph, memberIcon, memberRowIcon, sectionIcon } from "../src/lib/icons";
import { shortTitle } from "../src/lib/text";
import { triggerability } from "../src/lib/trigger/plan";
import type { Binding, Family, KarabinerConfig, Manipulator, Member, Section } from "../src/lib/types";

const apps = appIndex([
  { name: "1Password", path: "/Applications/1Password.app", bundleId: "com.1password.1password" },
  {
    name: "Activity Monitor",
    path: "/System/Applications/Utilities/Activity Monitor.app",
    bundleId: "com.apple.ActivityMonitor",
  },
  { name: "Mission Control", path: "/System/Applications/Mission Control.app", bundleId: "com.apple.exposelauncher" },
  { name: "OmniWM", path: "/Applications/OmniWM.app", bundleId: "com.barut.OmniWM" },
  {
    name: "Screenshot",
    path: "/System/Applications/Utilities/Screenshot.app",
    bundleId: "com.apple.screenshot.launcher",
  },
  { name: "Spotlight", path: "/System/Library/CoreServices/Spotlight.app", bundleId: "com.apple.Spotlight" },
  {
    name: "System Settings",
    path: "/System/Applications/System Settings.app",
    bundleId: "com.apple.systempreferences",
  },
  { name: "Tinycast", path: "/Applications/Tinycast.app", bundleId: "com.abueammar.tinycast" },
  { name: "UTM", path: "/Applications/UTM.app", bundleId: "com.utmapp.UTM" },
  { name: "Visual Studio Code", path: "/Applications/Visual Studio Code.app", bundleId: "com.microsoft.VSCode" },
  { name: "Zotero", path: "/Applications/Zotero.app", bundleId: "org.zotero.zotero" },
]);

const config = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;
const rules = config.profiles![0].complex_modifications!.rules!;

/** Just enough of a Binding for the icon chain: manipulator, conditions and trigger plans. */
function bindingOf(m: Manipulator): Binding {
  const conditions = (m.conditions ?? []).filter((condition) => condition.type !== "variable_if");
  return {
    id: "r0.m0",
    source: "rule",
    ruleIndex: 0,
    manipulatorIndex: 0,
    ruleName: "test",
    description: m.description ?? "",
    synthesized: false,
    combo: { key: { type: "key_code", code: m.from?.key_code ?? "" }, mandatory: [], optional: [] },
    setId: "none",
    conditions,
    contexts: [conditions],
    manipulator: m,
    original: m,
    action: "",
    actionSig: "",
    run: triggerability(m),
  };
}

/** The icon of the fixture binding whose description starts so, with its short title as the UI passes it. */
function fixtureIcon(ruleName: string, description: string) {
  const rule = rules.find((candidate) => candidate.description === ruleName);
  const m = rule?.manipulators?.find(
    (candidate) => candidate.description?.startsWith(description) && !candidate.from?.simultaneous,
  );
  if (!m) throw new Error(`no manipulator "${description}" in "${ruleName}"`);
  return bindingIcon(bindingOf(m), shortTitle(m.description!, new Set()).title, apps);
}

const app = (name: string) => ({ kind: "app", path: apps.byName.get(name)!.path });

describe("isSafeGlyph", () => {
  it("accepts up to 4 grapheme clusters, however many code points they have", () => {
    for (const text of ["⌘", "F", "{", "❤️", "0️⃣", "🤷‍♂️", "⌃⌥⇧⌘", "→"]) expect(isSafeGlyph(text), text).toBe(true);
  });

  it("rejects what Tinycast resolves as a file, path or URL, and longer or empty text", () => {
    for (const text of [
      ".",
      "a.b",
      "/x",
      "~",
      "~/x",
      "http",
      "https://x",
      "data:image/png",
      "abcde",
      "😀😀😀😀😀",
      "",
      "  ",
    ]) {
      expect(isSafeGlyph(text), text).toBe(false);
    }
  });
});

describe("bindingIcon on the fixture", () => {
  it("prefers an app the title names over the URL scheme: Zotero, not Tinycast", () => {
    expect(fixtureIcon("tinycast: search", "search the Zotero library")).toEqual(app("Zotero"));
  });

  it("takes an app the title names when the command names none: VS Code, Tinycast", () => {
    expect(fixtureIcon("Simlayer - dotfiles", "open ~ in Visual Studio Code")).toEqual(app("Visual Studio Code"));
    expect(fixtureIcon("tinycast: launcher", "open Tinycast's clipboard history")).toEqual(app("Tinycast"));
    // The first name in the title wins: Tinycast comes before Spotlight.
    expect(fixtureIcon("tinycast: launcher", "show or hide Tinycast's launcher")).toEqual(app("Tinycast"));
  });

  it("finds OmniWM in the title or, failing that, in the executable's name", () => {
    expect(fixtureIcon("omniwm: search", "show or hide OmniWM's overview")).toEqual(app("OmniWM"));
    expect(fixtureIcon("omniwm: window management", "focus the window above")).toEqual(app("OmniWM"));
    expect(fixtureIcon("omniwm: workspace management", "send the focused window to workspace 1 ")).toEqual(
      app("OmniWM"),
    );
  });

  it("takes a bundle ID in the command first: Activity Monitor, 1Password, Screenshot, System Settings", () => {
    expect(fixtureIcon("omniwm: app management", "focus the Activity Monitor window")).toEqual(app("Activity Monitor"));
    expect(fixtureIcon("omniwm: app management", "bring the 1Password window")).toEqual(app("1Password"));
    expect(fixtureIcon("macos shortcuts", "open the Screenshot app")).toEqual(app("Screenshot"));
    expect(fixtureIcon("Simlayer - settings", "open System Settings")).toEqual(app("System Settings"));
  });

  it("names System Settings from the x-apple.systempreferences scheme", () => {
    expect(fixtureIcon("Simlayer - settings", "open the Sound settings")).toEqual(app("System Settings"));
  });

  it("shows the app an open step opens: Mission Control for the tap/hold key", () => {
    expect(fixtureIcon("mission control", "tap for ⇥")).toEqual(app("Mission Control"));
  });

  it("shows the app a frontmost-app condition requires: UTM", () => {
    expect(fixtureIcon("utm: qemu keyboard fix", "type ° in the guest")).toEqual(app("UTM"));
  });

  it("shows a pasted glyph, else the kind of output", () => {
    expect(fixtureIcon("Simlayer - space fn", 'paste " → "')).toEqual({ kind: "glyph", text: "→" });
    expect(fixtureIcon("Simlayer - space fn", "paste an empty markdown code block")).toEqual({
      kind: "icon",
      name: "Clipboard",
    });
    expect(fixtureIcon("Simlayer - space fn", "type [")).toEqual({ kind: "icon", name: "Keyboard" });
    expect(fixtureIcon("Simlayer - space fn", "type ⏎")).toEqual({ kind: "icon", name: "Keyboard" });
    expect(fixtureIcon("hyper key", "caps lock becomes hyper")).toEqual({ kind: "icon", name: "Keyboard" });
    expect(fixtureIcon("Simlayer - dotfiles", "update the Karabiner config")).toEqual({
      kind: "icon",
      name: "Terminal",
    });
  });
});

describe("bindingIcon order", () => {
  const icon = (m: Manipulator, title: string) => bindingIcon(bindingOf(m), title, apps);

  it("puts a bundle ID in the command before an app the title names", () => {
    const m: Manipulator = { type: "basic", to: [{ shell_command: "open -b com.apple.systempreferences" }] };
    expect(icon(m, "Open Tinycast's settings")).toEqual(app("System Settings"));
  });

  it("shows no app for a literal bundle ID in the wrong case, as the tag and the trigger read it", () => {
    const m: Manipulator = {
      type: "basic",
      to: [{ key_code: "b" }],
      conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.utmapp\\.utm$"] }],
    };
    expect(icon(m, "Do b")).toEqual({ kind: "icon", name: "Keyboard" });
    const right = {
      ...m,
      conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.utmapp\\.UTM$"] }],
    };
    expect(icon(right, "Do b")).toEqual(app("UTM"));
  });

  it("puts the URL scheme before the executable and the condition", () => {
    const m: Manipulator = {
      type: "basic",
      to: [{ shell_command: "omniwmctl command x; open -g -u 'tinycast://command/x'" }],
      conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.utmapp\\.UTM$"] }],
    };
    expect(icon(m, "Do something")).toEqual(app("Tinycast"));
  });

  it("falls back to a glyph only when it is safe and no word", () => {
    const paste = (text: string): Manipulator => ({
      type: "basic",
      to: [
        {
          shell_command: `osascript -e '\nset prev to the clipboard\nset the clipboard to "${text}"\ntell application "System Events"\n  keystroke "v" using command down\n  delay 0.1\nend tell\nset the clipboard to prev'`,
        },
      ],
    });
    expect(icon(paste("😂"), "Paste 😂")).toEqual({ kind: "glyph", text: "😂" });
    expect(icon(paste("..."), "Paste ...")).toEqual({ kind: "icon", name: "Clipboard" });
    expect(icon(paste("home"), "Paste home")).toEqual({ kind: "icon", name: "Clipboard" });
    expect(icon(paste("/x"), "Paste /x")).toEqual({ kind: "icon", name: "Clipboard" });
  });

  it("shows the pasted glyph and the clipboard for a paste indented another way", () => {
    const paste = (text: string): Manipulator => ({
      type: "basic",
      to: [
        {
          shell_command: `osascript -e '\n set prev to the clipboard\n set the clipboard to "${text}"\n tell application "System Events"\n keystroke "v" using command down\n end tell\n set the clipboard to prev\n'`,
        },
      ],
    });
    expect(icon(paste("→"), "Paste →")).toEqual({ kind: "glyph", text: "→" });
    expect(icon(paste("hi"), "Paste hi")).toEqual({ kind: "icon", name: "Clipboard" });
  });

  it("reads output lists of any shape: a null entry, a single object", () => {
    const odd = {
      type: "basic",
      from: { key_code: "a" },
      to: [null, { shell_command: "echo hi" }],
      to_if_alone: { key_code: "b" },
      to_after_key_up: { shell_command: "open -b com.apple.systempreferences" },
    } as unknown as Manipulator;
    expect(icon(odd, "Do something")).toEqual(app("System Settings"));
  });

  it("gives an untriggerable binding the keyboard icon", () => {
    const sleep: Manipulator = {
      type: "basic",
      to: [{ software_function: { iokit_power_management_sleep_system: {} } }],
    };
    expect(icon(sleep, "Sleep the Mac")).toEqual({ kind: "icon", name: "Keyboard" });
  });
});

describe("memberIcon", () => {
  const binding = bindingOf({ type: "basic", to: [{ shell_command: "true" }] });
  const member = (value: string, actionValue?: string): Member => ({ binding, value, actionValue, variant: false });
  const family = (table: boolean, members: Member[]): Family => ({
    id: "f",
    sectionId: "rule:0",
    ruleIndex: 0,
    template: { parts: ["paste ", ""] },
    placeholder: table ? "value" : "app",
    plural: table ? "values" : "apps",
    keyRelation: "unrelated",
    table,
    members,
  });

  it("finds the app by name or by the bundle ID of the action value", () => {
    const appFamily = family(false, []);
    expect(memberIcon(appFamily, member("Activity Monitor", "com.apple.ActivityMonitor"), apps)).toEqual(
      app("Activity Monitor"),
    );
    expect(memberIcon(appFamily, member("Code", "com.microsoft.VSCode"), apps)).toEqual(app("Visual Studio Code"));
    expect(memberIcon(appFamily, member("Zoom", "us.zoom.xos"), apps)).toBeUndefined();
  });

  it("shows a table value as a glyph, the emoji without its label", () => {
    const table = family(true, []);
    expect(memberIcon(table, member("❤️ (heart)"), apps)).toEqual({ kind: "glyph", text: "❤️" });
    expect(memberIcon(table, member("🤷‍♂️ (don't know)"), apps)).toEqual({ kind: "glyph", text: "🤷‍♂️" });
    expect(memberIcon(table, member("{"), apps)).toEqual({ kind: "glyph", text: "{" });
    expect(memberIcon(table, member("⌘"), apps)).toEqual({ kind: "glyph", text: "⌘" });
  });

  it("gives words, unsafe values and members of other families no icon", () => {
    const table = family(true, []);
    for (const value of ["home", "page up", ".", "~"])
      expect(memberIcon(table, member(value), apps), value).toBe(undefined);
    expect(memberIcon(family(false, []), member("7"), apps)).toBeUndefined();
  });
});

describe("memberRowIcon", () => {
  const helper = bindingOf({ type: "basic", to: [{ shell_command: "omniwm-helper summon 7" }] });
  const workspaces: Family = {
    id: "f",
    sectionId: "rule:0",
    ruleIndex: 0,
    template: { parts: ["show workspace ", ""] },
    placeholder: "workspace",
    plural: "workspaces",
    keyRelation: "identical",
    table: false,
    members: [],
  };

  it("gives a member without an icon of its own its binding's, so its row lines up with the others", () => {
    // A workspace member's title starts as far left as every other row's only with an icon.
    const seven: Member = { binding: helper, value: "7", variant: false };
    expect(memberIcon(workspaces, seven, apps)).toBeUndefined();
    expect(memberRowIcon(workspaces, seven, "Show workspace 7", apps)).toEqual(app("OmniWM"));
    expect(memberRowIcon(workspaces, seven, "Show workspace 7", apps)).toEqual(
      bindingIcon(helper, "Show workspace 7", apps),
    );
  });

  it("keeps a member's own icon", () => {
    const code: Member = { binding: helper, value: "Code", actionValue: "com.microsoft.VSCode", variant: false };
    expect(memberRowIcon({ ...workspaces, placeholder: "app" }, code, "Focus Code", apps)).toEqual(
      app("Visual Studio Code"),
    );
  });
});

describe("sectionIcon", () => {
  const section = (kind: Section["kind"], areaAppPath?: string): Section => ({
    id: "s",
    areaId: "a",
    area: "A",
    areaAppPath,
    title: "A",
    kind,
    ruleIndexes: [],
    bindingCount: 1,
  });

  it("shows the area's app, else Layers for a layer, else a keyboard", () => {
    expect(sectionIcon(section("rule", "/Applications/OmniWM.app"))).toEqual({
      kind: "app",
      path: "/Applications/OmniWM.app",
    });
    expect(sectionIcon(section("layer"))).toEqual({ kind: "icon", name: "Layers" });
    expect(sectionIcon(section("general"))).toEqual({ kind: "icon", name: "Keyboard" });
    expect(sectionIcon(section("fn"))).toEqual({ kind: "icon", name: "Keyboard" });
  });
});

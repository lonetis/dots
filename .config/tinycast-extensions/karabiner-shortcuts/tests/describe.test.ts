import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appForBundleId, appIndex, bundleIdInCommand } from "../src/lib/apps";
import {
  commandPhrase,
  describeCommand,
  describeOutputs,
  escapeMarkdown,
  pastedText,
  typedText,
  type OutputContext,
} from "../src/lib/describe";
import { triggerability } from "../src/lib/trigger/plan";
import type { Binding, KarabinerConfig, Manipulator, ToEvent } from "../src/lib/types";
import * as synthetic from "./fixtures/synthetic";

const apps = appIndex([
  {
    name: "Activity Monitor",
    path: "/System/Applications/Utilities/Activity Monitor.app",
    bundleId: "com.apple.ActivityMonitor",
  },
  { name: "Mission Control", path: "/System/Applications/Mission Control.app", bundleId: "com.apple.exposelauncher" },
  {
    name: "Screenshot",
    path: "/System/Applications/Utilities/Screenshot.app",
    bundleId: "com.apple.screenshot.launcher",
  },
  {
    name: "System Settings",
    path: "/System/Applications/System Settings.app",
    bundleId: "com.apple.systempreferences",
  },
  { name: "Tinycast", path: "/Applications/Tinycast.app", bundleId: "com.abueammar.tinycast" },
  { name: "Visual Studio Code", path: "/Applications/Visual Studio Code.app", bundleId: "com.microsoft.VSCode" },
]);

const config = JSON.parse(
  readFileSync(new URL("./fixtures/karabiner.json", import.meta.url), "utf8"),
) as KarabinerConfig;
const profile = config.profiles![0];
const rules = profile.complex_modifications!.rules!;
const ctx: OutputContext = { layout: "de", apps, parameters: profile.complex_modifications!.parameters! };

/** The fixture's manipulator whose description starts so in this rule, never a simlayer twin. */
function fixtureManipulator(ruleName: string, description: string): Manipulator {
  const rule = rules.find((candidate) => candidate.description === ruleName);
  const m = rule?.manipulators?.find(
    (candidate) => candidate.description?.startsWith(description) && !candidate.from?.simultaneous,
  );
  if (!m) throw new Error(`no manipulator "${description}" in "${ruleName}"`);
  return m;
}

/** Just enough of a Binding for describeOutputs: the manipulator and its trigger plans. */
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

/** karabiner.ts's clipboard paste of a text, inserted as it inserts it: unescaped. */
function pasteCommand(text: string): string {
  return `osascript -e '
set prev to the clipboard
set the clipboard to "${text}"
tell application "System Events"
  keystroke "v" using command down
  delay 0.1
end tell
set the clipboard to prev'`;
}

const helperPrefix =
  "OMNIWM_PINNED_WORKSPACES='7,8,9' OMNIWM_FALLBACK_WORKSPACE='q' OMNIWM_FOLLOW_SECONDS='0.5' " +
  "OMNIWM_SWAP_SECONDS='0.5' OMNIWM_PULL_RESTORE_SECONDS='5' ";

describe("describeCommand: display", () => {
  it("splits the variable prefix off into env, in order", () => {
    const view = describeCommand(`${helperPrefix}~/.config/omniwm/helper/omniwm-helper summon 1`, apps);
    expect(view.env).toEqual([
      ["OMNIWM_PINNED_WORKSPACES", "7,8,9"],
      ["OMNIWM_FALLBACK_WORKSPACE", "q"],
      ["OMNIWM_FOLLOW_SECONDS", "0.5"],
      ["OMNIWM_SWAP_SECONDS", "0.5"],
      ["OMNIWM_PULL_RESTORE_SECONDS", "5"],
    ]);
    expect(view.display).toBe("omniwm-helper summon 1");
  });

  it("has no env without a prefix, and reads lower-case, bare and double-quoted assignments too", () => {
    expect(describeCommand("omniwmctl command toggle-overview", apps).env).toEqual([]);
    expect(describeCommand("foo='x' bar", apps)).toMatchObject({ env: [["foo", "x"]], display: "bar" });
    expect(describeCommand(`A=1 B="x \\"y\\"" C=a'b c' tool`, apps)).toMatchObject({
      env: [
        ["A", "1"],
        ["B", 'x "y"'],
        ["C", "ab c"],
      ],
      display: "tool",
    });
    // An assignment alone runs nothing, so it stays the command.
    expect(describeCommand("A=1", apps)).toMatchObject({ env: [], display: "A=1" });
  });

  it("cuts a path-like executable to its base name, in every part, but no argument", () => {
    expect(describeCommand("/usr/local/bin/tool --config ~/.config/tool.json", apps).display).toBe(
      "tool --config ~/.config/tool.json",
    );
    expect(describeCommand("A=1 ~/bin/x a/b; B=2 /bin/echo done", apps).display).toBe("x a/b; B=2 echo done");
    expect(describeCommand("cd ~/projects && make", apps).display).toBe("cd ~/projects\n&& make");
    expect(describeCommand("'/odd path/tool' run", apps).display).toBe("'/odd path/tool' run");
  });

  it("breaks the line before each top-level || and &&, not inside quotes or parentheses", () => {
    const update = fixtureManipulator("Simlayer - dotfiles", "update the Karabiner config");
    expect(describeCommand(update.to![0].shell_command!, apps).display).toBe(
      [
        "cd ~/.config/karabiner-config",
        "&& npm run update",
        "&& npm run build",
        `&& osascript -e 'display notification with title "reloaded karabiner config"'`,
        `|| osascript -e 'display notification with title "karabiner config build failed"'`,
      ].join("\n"),
    );
    expect(describeCommand(`osascript -e 'a || b' && say "x && y" || (c && d)`, apps).display).toBe(
      `osascript -e 'a || b'\n&& say "x && y"\n|| (c && d)`,
    );
    expect(describeCommand("a||b", apps).display).toBe("a||b");
  });

  it("keeps a multi-line paste template intact", () => {
    const command = pasteCommand("```\n```");
    expect(describeCommand(command, apps).display).toBe(command);
  });
});

describe("describeCommand: summaries", () => {
  it("recognizes the paste template, with an escaped apostrophe and a newline", () => {
    const view = describeCommand(pasteCommand(`it'\\''s\nfine`), apps);
    expect(view.summary).toBe("Pastes “it's⏎fine” through the clipboard (System Events ⌘V), then restores it");
    expect(view.needsAutomation).toBe(true);
    expect(pastedText(pasteCommand(`it'\\''s\nfine`))).toBe("it's\nfine");
  });

  it("recognizes the paste template whose raw apostrophe breaks the shell quoting", () => {
    expect(describeCommand(pasteCommand("don't"), apps).summary).toBe(
      "Pastes “don't” through the clipboard (System Events ⌘V), then restores it",
    );
  });

  it("undoes AppleScript escapes in the pasted text and cuts a long one", () => {
    expect(pastedText(pasteCommand(`say \\"hi\\" \\\\o/`))).toBe(`say "hi" \\o/`);
    expect(describeCommand(pasteCommand("x".repeat(100)), apps).summary).toBe(
      `Pastes “${"x".repeat(59)}…” through the clipboard (System Events ⌘V), then restores it`,
    );
  });

  it("recognizes every paste of the fixture", () => {
    const pastes = rules
      .flatMap((rule) => rule.manipulators ?? [])
      .filter((m) => m.description?.startsWith("paste ") && !m.from?.simultaneous);
    expect(pastes.length).toBeGreaterThan(40);
    for (const m of pastes) {
      const view = describeCommand(m.to![0].shell_command!, apps);
      expect(view.summary, m.description).toMatch(/^Pastes “.+” through the clipboard/);
      expect(view.needsAutomation).toBe(true);
    }
    const heart = fixtureManipulator("Simlayer - emoji", "paste ❤️ (heart)");
    expect(describeCommand(heart.to![0].shell_command!, apps).summary).toBe(
      "Pastes “❤️” through the clipboard (System Events ⌘V), then restores it",
    );
  });

  it("names the app of open -b, case-insensitively, and the bundle ID when it isn't installed", () => {
    expect(describeCommand("open -b 'com.apple.screenshot.launcher'", apps).summary).toBe("Opens Screenshot");
    expect(describeCommand("open -b com.microsoft.vscode", apps).summary).toBe("Opens Visual Studio Code");
    expect(describeCommand("open -g -b 'com.example.Missing'", apps).summary).toBe("Opens com.example.Missing");
  });

  it("names the app of a URL scheme for open -u and a bare URL", () => {
    expect(describeCommand("open -g -u 'tinycast://command/clipboard-history'", apps).summary).toBe(
      "Opens tinycast://command/clipboard-history in Tinycast",
    );
    expect(describeCommand("open -u 'x-apple.systempreferences:com.apple.BluetoothSettings'", apps).summary).toBe(
      "Opens x-apple.systempreferences:com.apple.BluetoothSettings in System Settings",
    );
    expect(describeCommand("open 'https://example.com/a b'", apps).summary).toBe("Opens https://example.com/a b");
    expect(describeCommand("open -b com.microsoft.VSCode ~/notes.md", apps).summary).toBe(
      "Opens ~/notes.md in Visual Studio Code",
    );
  });

  it("recognizes open -a and leaves options it doesn't know unexplained", () => {
    expect(describeCommand(`open -a "Visual Studio Code".app`, apps).summary).toBe("Opens Visual Studio Code");
    expect(describeCommand("open -R ~/Downloads", apps).summary).toBeUndefined();
    expect(describeCommand("open", apps).summary).toBeUndefined();
  });

  it("gives a lone command no summary, as it would only repeat it", () => {
    expect(describeCommand("omniwmctl command toggle-overview", apps)).toEqual({
      display: "omniwmctl command toggle-overview",
      env: [],
      needsAutomation: false,
    });
  });

  it("joins recognized parts with “or else” and “then”, generic ones as Runs <executable> <args>", () => {
    expect(
      describeCommand(
        `${helperPrefix}~/.config/omniwm/helper/omniwm-helper cycle com.apple.ActivityMonitor || open -b 'com.apple.ActivityMonitor'`,
        apps,
      ).summary,
    ).toBe("Runs omniwm-helper cycle com.apple.ActivityMonitor, or else opens Activity Monitor");
    expect(describeCommand("open -b com.apple.systempreferences && ~/bin/notify done", apps).summary).toBe(
      "Opens System Settings, then runs notify done",
    );
  });

  it("gives no summary when a part isn't literal or the operators are mixed", () => {
    expect(describeCommand("echo $HOME || open -b com.apple.systempreferences", apps).summary).toBeUndefined();
    expect(describeCommand("a && b || open -b com.apple.systempreferences", apps).summary).toBeUndefined();
    expect(describeCommand("a; open -b com.apple.systempreferences", apps).summary).toBeUndefined();
    expect(describeCommand("ls | open -f", apps).summary).toBeUndefined();
  });

  it("recognizes typing through System Events, but not a shortcut", () => {
    const typing = `osascript -e 'tell application "System Events" to keystroke "→"'`;
    expect(describeCommand(typing, apps).summary).toBe("Types “→” through System Events");
    expect(typedText(typing)).toBe("→");
    expect(typedText(`osascript -e 'tell application "System Events" to keystroke "c" using command down'`)).toBe(
      undefined,
    );
  });

  it("flags System Events for Automation, and other AppleScript not", () => {
    expect(describeCommand(`osascript -e 'tell app "System Events" to key code 36'`, apps).needsAutomation).toBe(true);
    expect(describeCommand(`osascript -e 'display notification "x"'`, apps).needsAutomation).toBe(false);
  });
});

describe("commandPhrase and the summary read a command alike", () => {
  /** The generated description and the detail pane's summary of one command. */
  const both = (command: string) => [commandPhrase(command, apps), describeCommand(command, apps).summary];

  it("reads any variable prefix the shell would, so a generated title and the summary agree", () => {
    expect(both("FOO=bar open -a Safari")).toEqual(["open Safari", "Opens Safari"]);
    expect(both("foo='x' open -a Safari")).toEqual(["open Safari", "Opens Safari"]);
    expect(describeCommand("FOO=bar open -a Safari", apps).env).toEqual([["FOO", "bar"]]);
  });

  it("recognizes a paste whose template is indented differently", () => {
    const paste = [
      "osascript -e '",
      " set prev to the clipboard",
      ' set the clipboard to "hi"',
      ' tell application "System Events"',
      '   keystroke "v" using command down',
      " end tell",
      " set the clipboard to prev",
      "'",
    ].join("\n");
    expect(pastedText(paste)).toBe("hi");
    expect(both(paste)).toEqual([
      "paste “hi”",
      "Pastes “hi” through the clipboard (System Events ⌘V), then restores it",
    ]);
  });

  it("doesn't call a paste that never restores the clipboard one", () => {
    const keeps = `osascript -e 'set the clipboard to "hi"\ntell application "System Events" to keystroke "v" using command down'`;
    expect(pastedText(keeps)).toBeUndefined();
  });

  it("words opening, typing and anything else the same way in both", () => {
    expect(both("open '/Applications/Visual Studio Code.app'")).toEqual([
      "open Visual Studio Code",
      "Opens Visual Studio Code",
    ]);
    expect(both("open -g -u 'tinycast://command/x'")).toEqual([
      "open tinycast://command/x in Tinycast",
      "Opens tinycast://command/x in Tinycast",
    ]);
    const typing = `osascript -e 'tell application "System Events" to keystroke "→"'`;
    expect(both(typing)).toEqual(["type “→”", "Types “→” through System Events"]);
    expect(both("A=1 ~/bin/tool run")).toEqual(["run tool run", undefined]);
  });
});

describe("app lookups", () => {
  it("finds an app by bundle ID in any case, and the first installed bundle ID among a command's tokens", () => {
    expect(appForBundleId("COM.APPLE.EXPOSELAUNCHER", apps)?.name).toBe("Mission Control");
    expect(appForBundleId("com.example.Missing", apps)).toBeUndefined();
    expect(
      bundleIdInCommand("helper cycle com.example.Missing || open -b 'com.apple.ActivityMonitor'", apps)?.name,
    ).toBe("Activity Monitor");
    expect(bundleIdInCommand("open -u 'x-apple.systempreferences:com.apple.Sound-Settings.extension'", apps)).toBe(
      undefined,
    );
  });
});

describe("describeOutputs", () => {
  it("sends key outputs with their modifiers", () => {
    expect(describeOutputs(bindingOf(fixtureManipulator("Simlayer - space fn", "type [")), ctx)).toEqual(["Sends ⌥ 5"]);
    expect(
      describeOutputs(bindingOf(fixtureManipulator("utm: qemu keyboard fix", "type ^ in the guest")), ctx),
    ).toEqual(["Sends <, then ␣"]);
  });

  it("spells a modifier key sent with modifiers as the title generated from it does", () => {
    const sent = (to: ToEvent) => describeOutputs(bindingOf({ type: "basic", from: { key_code: "a" }, to: [to] }), ctx);
    expect(sent({ key_code: "left_command", modifiers: ["right_option"] })).toEqual(["Sends R⌥⌘"]);
    expect(sent({ key_code: "right_command", modifiers: ["right_option"] })).toEqual(["Sends right ⌥⌘"]);
    const { config: configOf, modelOf, profile: profileOf, rule } = synthetic;
    const spec = { key: "a", to: [{ key_code: "left_command", modifiers: ["right_option"] }] };
    const generated = modelOf(configOf(profileOf([rule("keys", [spec])]))).bindings[0];
    expect(generated.description).toBe("send R⌥⌘");
    expect(describeOutputs(generated, ctx)).toEqual(["Sends R⌥⌘"]);
  });

  it("puts Hold first for the tap/hold key, with the profile's threshold, and opens Mission Control", () => {
    const tab = fixtureManipulator("mission control", "tap for ⇥");
    expect(describeOutputs(bindingOf(tab), ctx)).toEqual(["Hold 500 ms: opens Mission Control", "Tap: sends ⇥"]);
  });

  it("takes the manipulator's own threshold over the profile's", () => {
    const tab = { ...fixtureManipulator("mission control", "tap for ⇥") };
    tab.parameters = { "basic.to_if_held_down_threshold_milliseconds": 300 };
    expect(describeOutputs(bindingOf(tab), ctx)[0]).toBe("Hold 300 ms: opens Mission Control");
  });

  it("summarizes shell outputs, with Runs for a command without a summary", () => {
    expect(describeOutputs(bindingOf(fixtureManipulator("Simlayer - settings", "open System Settings")), ctx)).toEqual([
      "Opens System Settings",
    ]);
    expect(
      describeOutputs(
        bindingOf(fixtureManipulator("omniwm: search", "show or hide OmniWM's overview of all workspaces")),
        ctx,
      ),
    ).toEqual(["Runs omniwmctl command toggle-overview"]);
    const update = fixtureManipulator("Simlayer - dotfiles", "update the Karabiner config");
    expect(describeOutputs(bindingOf(update), ctx)).toEqual([
      "Runs cd ~/.config/karabiner-config && npm run update && npm run build && osascript -…",
    ]);
  });

  it("describes outputs that can't be triggered too", () => {
    const hyper = fixtureManipulator("hyper key", "caps lock becomes hyper");
    expect(describeOutputs(bindingOf(hyper), ctx)).toEqual(["Sends right ⌃⌥⇧⌘"]);
    const sleep: Manipulator = {
      type: "basic",
      from: { key_code: "f6" },
      to: [{ software_function: { iokit_power_management_sleep_system: {} } }],
    };
    expect(describeOutputs(bindingOf(sleep), ctx)).toEqual([
      "Runs software_function iokit_power_management_sleep_system",
    ]);
  });

  it("labels every list of a dual-role key, a key-up output and a delayed action", () => {
    const dual: Manipulator = {
      type: "basic",
      from: { key_code: "caps_lock" },
      to: [{ key_code: "left_control" }],
      to_if_alone: [{ key_code: "escape" }],
      to_after_key_up: [{ shell_command: "open -b com.apple.systempreferences" }],
      to_delayed_action: { to_if_invoked: [{ key_code: "a" }], to_if_canceled: [{ key_code: "b" }] },
    };
    expect(describeOutputs(bindingOf(dual), ctx)).toEqual([
      "Press: sends ⌃",
      "Tap: sends ⎋",
      "On release: opens System Settings",
      "After 500 ms: sends A",
      "If another key follows: sends B",
    ]);
  });

  it("leaves variable switches out unless they are all a binding does", () => {
    const layered: Manipulator = {
      type: "basic",
      from: { key_code: "a" },
      to: [{ set_variable: { name: "nav", value: 1 } }, { key_code: "left_arrow" }, { shell_command: "say hi" }],
    };
    expect(describeOutputs(bindingOf(layered), ctx)).toEqual(["Sends ←, then runs say hi"]);
    const toggle: Manipulator = {
      type: "basic",
      from: { key_code: "a" },
      to: [{ set_variable: { name: "nav", value: 1 } }],
    };
    expect(describeOutputs(bindingOf(toggle), ctx)).toEqual(["Sets nav to 1"]);
  });

  it("reads output lists of any shape: a null entry, a single object", () => {
    const odd = {
      type: "basic",
      from: { key_code: "a" },
      to: [null, { key_code: "b" }],
      to_if_alone: { key_code: "c" },
      to_delayed_action: { to_if_invoked: { key_code: "d" } },
    } as unknown as Manipulator;
    expect(describeOutputs(bindingOf(odd), ctx)).toEqual(["Press: sends B", "Tap: sends C", "After 500 ms: sends D"]);
  });

  it("opens the app of software_function.open_application", () => {
    const open: Manipulator = {
      type: "basic",
      from: { key_code: "a" },
      to: [{ software_function: { open_application: { bundle_identifier: "com.microsoft.VSCode" } } }],
    };
    expect(describeOutputs(bindingOf(open), ctx)).toEqual(["Opens Visual Studio Code"]);
  });
});

describe("escapeMarkdown", () => {
  it("escapes pipes, backslashes, backticks and emphasis in a table cell", () => {
    expect(escapeMarkdown("|", "table")).toBe("\\|");
    expect(escapeMarkdown("\\", "table")).toBe("\\\\");
    expect(escapeMarkdown("a`b*c_d[e]<f>&~", "table")).toBe("a\\`b\\*c\\_d\\[e\\]\\<f\\>\\&\\~");
    expect(escapeMarkdown("❤️ (heart)", "table")).toBe("❤️ (heart)");
  });

  it("keeps a backslash before a pipe from unescaping it", () => {
    // Tinycast splits table cells at a pipe after an even number of backslashes.
    expect(escapeMarkdown("\\|", "table")).toBe("\\\\\\|");
  });

  it("wraps inline code in a fence longer than any backtick run inside", () => {
    expect(escapeMarkdown("Hyper ⌘ F", "inline")).toBe("`Hyper ⌘ F`");
    expect(escapeMarkdown("OMNIWM_PINNED_WORKSPACES=7,8,9", "inline")).toBe("`OMNIWM_PINNED_WORKSPACES=7,8,9`");
    expect(escapeMarkdown("a`b", "inline")).toBe("``a`b``");
    expect(escapeMarkdown("`", "inline")).toBe("`` ` ``");
    expect(escapeMarkdown("```", "inline")).toBe("```` ``` ````");
    expect(escapeMarkdown("a|b\\c", "inline")).toBe("`a|b\\c`");
    expect(escapeMarkdown(" → ", "inline")).toBe("`  →  `");
    expect(escapeMarkdown("", "inline")).toBe("` `");
  });

  it("turns line breaks into ⏎ in both", () => {
    expect(escapeMarkdown("```\n```", "table")).toBe("\\`\\`\\`⏎\\`\\`\\`");
    expect(escapeMarkdown("a\nb", "inline")).toBe("`a⏎b`");
  });
});

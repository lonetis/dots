import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { appForBundleId, appIndex, bundleIdInCommand } from "../src/lib/apps";
import { commandPhrase, commandSummary, escapeMarkdown, pastedText, typedText } from "../src/lib/describe";
import type { KarabinerConfig, Manipulator } from "../src/lib/types";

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
const rules = config.profiles![0].complex_modifications!.rules!;

/** The fixture's manipulator whose description starts so in this rule, never a simlayer twin. */
function fixtureManipulator(ruleName: string, description: string): Manipulator {
  const rule = rules.find((candidate) => candidate.description === ruleName);
  const m = rule?.manipulators?.find(
    (candidate) => candidate.description?.startsWith(description) && !candidate.from?.simultaneous,
  );
  if (!m) throw new Error(`no manipulator "${description}" in "${ruleName}"`);
  return m;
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

describe("the variable prefix and the executable", () => {
  it("leaves out the variable prefix the shell reads: quoted, bare, lower-case and double-quoted assignments", () => {
    expect(commandPhrase(`${helperPrefix}~/.config/omniwm/helper/omniwm-helper summon 1`, apps)).toBe(
      "run omniwm-helper summon 1",
    );
    expect(commandPhrase("foo='x' bar", apps)).toBe("run bar");
    expect(commandPhrase(`A=1 B="x \\"y\\"" C=a'b c' tool`, apps)).toBe("run tool");
    // An assignment alone runs nothing, so it stays the command.
    expect(commandPhrase("A=1", apps)).toBe("run A=1");
  });

  it("cuts a path-like executable to its base name, but no argument", () => {
    expect(commandPhrase("/usr/local/bin/tool --config ~/.config/tool.json", apps)).toBe(
      "run tool --config ~/.config/tool.json",
    );
    expect(commandPhrase("'/odd path/tool' run", apps)).toBe("run '/odd path/tool' run");
    expect(commandSummary("A=1 ~/bin/x a/b && /bin/echo done", apps)).toBe("Runs x a/b, then runs echo done");
  });
});

describe("commandSummary", () => {
  it("recognizes the paste template, with an escaped apostrophe and a newline", () => {
    expect(commandSummary(pasteCommand(`it'\\''s\nfine`), apps)).toBe(
      "Pastes “it's⏎fine” through the clipboard (System Events ⌘V), then restores it",
    );
    expect(pastedText(pasteCommand(`it'\\''s\nfine`))).toBe("it's\nfine");
  });

  it("recognizes the paste template whose raw apostrophe breaks the shell quoting", () => {
    expect(commandSummary(pasteCommand("don't"), apps)).toBe(
      "Pastes “don't” through the clipboard (System Events ⌘V), then restores it",
    );
  });

  it("undoes AppleScript escapes in the pasted text and cuts a long one", () => {
    expect(pastedText(pasteCommand(`say \\"hi\\" \\\\o/`))).toBe(`say "hi" \\o/`);
    expect(commandSummary(pasteCommand("x".repeat(100)), apps)).toBe(
      `Pastes “${"x".repeat(59)}…” through the clipboard (System Events ⌘V), then restores it`,
    );
  });

  it("recognizes every paste of the fixture", () => {
    const pastes = rules
      .flatMap((rule) => rule.manipulators ?? [])
      .filter((m) => m.description?.startsWith("paste ") && !m.from?.simultaneous);
    expect(pastes.length).toBeGreaterThan(40);
    for (const m of pastes) {
      expect(commandSummary(m.to![0].shell_command!, apps), m.description).toMatch(
        /^Pastes “.+” through the clipboard/,
      );
    }
    const heart = fixtureManipulator("Simlayer - emoji", "paste ❤️ (heart)");
    expect(commandSummary(heart.to![0].shell_command!, apps)).toBe(
      "Pastes “❤️” through the clipboard (System Events ⌘V), then restores it",
    );
  });

  it("names the app of open -b, case-insensitively, and the bundle ID when it isn't installed", () => {
    expect(commandSummary("open -b 'com.apple.screenshot.launcher'", apps)).toBe("Opens Screenshot");
    expect(commandSummary("open -b com.microsoft.vscode", apps)).toBe("Opens Visual Studio Code");
    expect(commandSummary("open -g -b 'com.example.Missing'", apps)).toBe("Opens com.example.Missing");
  });

  it("names the app of a URL scheme for open -u and a bare URL", () => {
    expect(commandSummary("open -g -u 'tinycast://command/clipboard-history'", apps)).toBe(
      "Opens tinycast://command/clipboard-history in Tinycast",
    );
    expect(commandSummary("open -u 'x-apple.systempreferences:com.apple.BluetoothSettings'", apps)).toBe(
      "Opens x-apple.systempreferences:com.apple.BluetoothSettings in System Settings",
    );
    expect(commandSummary("open 'https://example.com/a b'", apps)).toBe("Opens https://example.com/a b");
    expect(commandSummary("open -b com.microsoft.VSCode ~/notes.md", apps)).toBe(
      "Opens ~/notes.md in Visual Studio Code",
    );
  });

  it("recognizes open -a and leaves options it doesn't know unexplained", () => {
    expect(commandSummary(`open -a "Visual Studio Code".app`, apps)).toBe("Opens Visual Studio Code");
    expect(commandSummary("open -R ~/Downloads", apps)).toBeUndefined();
    expect(commandSummary("open", apps)).toBeUndefined();
  });

  it("gives a lone command no summary, as it would only repeat it", () => {
    expect(commandSummary("omniwmctl command toggle-overview", apps)).toBeUndefined();
  });

  it("joins recognized parts with “or else” and “then”, generic ones as Runs <executable> <args>", () => {
    expect(
      commandSummary(
        `${helperPrefix}~/.config/omniwm/helper/omniwm-helper cycle com.apple.ActivityMonitor || open -b 'com.apple.ActivityMonitor'`,
        apps,
      ),
    ).toBe("Runs omniwm-helper cycle com.apple.ActivityMonitor, or else opens Activity Monitor");
    expect(commandSummary("open -b com.apple.systempreferences && ~/bin/notify done", apps)).toBe(
      "Opens System Settings, then runs notify done",
    );
  });

  it("gives no summary when a part isn't literal or the operators are mixed", () => {
    expect(commandSummary("echo $HOME || open -b com.apple.systempreferences", apps)).toBeUndefined();
    expect(commandSummary("a && b || open -b com.apple.systempreferences", apps)).toBeUndefined();
    expect(commandSummary("a; open -b com.apple.systempreferences", apps)).toBeUndefined();
    expect(commandSummary("ls | open -f", apps)).toBeUndefined();
  });

  it("recognizes typing through System Events, but not a shortcut", () => {
    const typing = `osascript -e 'tell application "System Events" to keystroke "→"'`;
    expect(commandSummary(typing, apps)).toBe("Types “→” through System Events");
    expect(typedText(typing)).toBe("→");
    expect(typedText(`osascript -e 'tell application "System Events" to keystroke "c" using command down'`)).toBe(
      undefined,
    );
  });
});

describe("commandPhrase and the summary read a command alike", () => {
  /** The generated description and the summary of one command. */
  const both = (command: string) => [commandPhrase(command, apps), commandSummary(command, apps)];

  it("reads any variable prefix the shell would, so a generated title and the summary agree", () => {
    expect(both("FOO=bar open -a Safari")).toEqual(["open Safari", "Opens Safari"]);
    expect(both("foo='x' open -a Safari")).toEqual(["open Safari", "Opens Safari"]);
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

describe("escapeMarkdown", () => {
  it("escapes pipes, backslashes, backticks and emphasis in a table cell", () => {
    expect(escapeMarkdown("|")).toBe("\\|");
    expect(escapeMarkdown("\\")).toBe("\\\\");
    expect(escapeMarkdown("a`b*c_d[e]<f>&~")).toBe("a\\`b\\*c\\_d\\[e\\]\\<f\\>\\&\\~");
    expect(escapeMarkdown("❤️ (heart)")).toBe("❤️ (heart)");
  });

  it("keeps a backslash before a pipe from unescaping it", () => {
    // Tinycast splits table cells at a pipe after an even number of backslashes.
    expect(escapeMarkdown("\\|")).toBe("\\\\\\|");
  });

  it("turns line breaks into ⏎", () => {
    expect(escapeMarkdown("```\n```")).toBe("\\`\\`\\`⏎\\`\\`\\`");
  });
});

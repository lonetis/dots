import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { literalBundleId } from "../src/lib/apps";
import { conditionText } from "../src/lib/format";
import { triggerability } from "../src/lib/trigger/plan";
import {
  appRequirement,
  checkFront,
  frontVerdict,
  isDestructive,
  isRisky,
  needsConfirmation,
  triggerTitle,
} from "../src/lib/trigger/safety";
import type {
  AppIndex,
  AppInfo,
  Binding,
  Condition,
  KarabinerConfig,
  LaunchInfo,
  Manipulator,
  ToEvent,
} from "../src/lib/types";

function index(apps: AppInfo[]): AppIndex {
  return {
    apps,
    byBundleId: new Map(apps.flatMap((app) => (app.bundleId ? [[app.bundleId, app] as const] : []))),
    byName: new Map(apps.map((app) => [app.name, app])),
    byCompact: new Map(apps.map((app) => [app.name.toLowerCase().replace(/\s+/g, ""), app])),
    signature: apps.map((app) => app.path).join("\n"),
  };
}

const utm: AppInfo = { name: "UTM", path: "/Applications/UTM.app", bundleId: "com.utmapp.UTM" };
const safari: AppInfo = { name: "Safari", path: "/Applications/Safari.app", bundleId: "com.apple.Safari" };
const chrome: AppInfo = {
  name: "Google Chrome",
  path: "/Applications/Google Chrome.app",
  bundleId: "com.google.Chrome",
};
const apps = index([utm, safari, chrome]);

const inApp = (...regexes: string[]): Condition => ({ type: "frontmost_application_if", bundle_identifiers: regexes });
const notInApp = (...regexes: string[]): Condition => ({
  type: "frontmost_application_unless",
  bundle_identifiers: regexes,
});
const inUtm = [[inApp("^com\\.utmapp\\.UTM$")]];

describe("isRisky", () => {
  it("matches exactly the four destructive descriptions of the fixture", () => {
    const config = JSON.parse(readFileSync(join(__dirname, "fixtures/karabiner.json"), "utf8")) as KarabinerConfig;
    const descriptions = new Set(
      (config.profiles?.[0].complex_modifications?.rules ?? []).flatMap((rule) =>
        (rule.manipulators ?? []).map((m) => m.description ?? ""),
      ),
    );
    const risky = [...descriptions].filter(isRisky);
    expect(risky).toHaveLength(4);
    expect(risky.map((description) => description.slice(0, 40)).sort()).toEqual([
      "close every other window on the focused ",
      "close the focused window through its clo",
      "move every window except scratchpad wind",
      "update the Karabiner config's npm packag",
    ]);
  });

  it.each([
    ["Quit the app", true],
    ["shut down the Mac", true],
    ["log out", true],
    ["rebuild the index", true],
    ["raise every visible floating window", false],
    ["bring 1Password to this workspace, or close it when it has focus there", false],
    ["closer look", false],
  ])("%j → %s", (description, expected) => {
    expect(isRisky(description)).toBe(expected);
  });
});

describe("isDestructive and needsConfirmation", () => {
  /**
   * The parts of a binding the checks read. A description generated from the outputs starts with send,
   * run, open or paste: "send ⌘ Q", "run killall Dock".
   */
  function binding(description: string, to: ToEvent[], synthesized = true): Binding {
    const manipulator: Manipulator = { type: "basic", from: { key_code: "a" }, to };
    return { description, synthesized, run: triggerability(manipulator) } as Binding;
  }

  const press = (key_code: string, ...modifiers: string[]) => binding("send", [{ key_code, modifiers }]);

  it("judges a generated description by the outputs", () => {
    const bindings = [
      binding("send ⌘ Q", [{ key_code: "q", modifiers: ["command"] }]),
      binding("run killall Dock", [{ shell_command: "killall Dock" }]),
      binding("run pmset sleepnow", [{ shell_command: "pmset sleepnow" }]),
      binding("send ⌘ W", [{ key_code: "w", modifiers: ["command"] }]),
    ];
    expect(bindings.map((b) => isRisky(b.description))).toEqual([false, false, false, false]);
    expect(bindings.map(isDestructive)).toEqual([true, true, true, true]);
    expect(bindings.map((b) => needsConfirmation(b, "risky"))).toEqual([true, true, true, true]);
  });

  it("trusts the author's description", () => {
    expect(isDestructive(binding("Close window", [{ key_code: "w", modifiers: ["command"] }], false))).toBe(true);
    expect(isDestructive(binding("Hide the app", [{ key_code: "q", modifiers: ["command"] }], false))).toBe(false);
  });

  it("leaves harmless outputs alone", () => {
    expect(isDestructive(press("q", "command", "control"))).toBe(false);
    expect(isDestructive(press("escape", "command"))).toBe(false);
    expect(isDestructive(press("m", "command"))).toBe(false);
    expect(isDestructive(press("q"))).toBe(false);
    expect(isDestructive(binding("run", [{ shell_command: "omniwmctl command focus left" }]))).toBe(false);
    expect(isDestructive(binding("run", [{ shell_command: "open -a 'Warm Closer'" }]))).toBe(false);
  });

  it("knows the destructive presses", () => {
    expect(isDestructive(press("q", "left_command", "left_shift"))).toBe(true);
    expect(isDestructive(press("w", "command", "option"))).toBe(true);
    expect(isDestructive(press("delete_or_backspace", "command"))).toBe(true);
    expect(isDestructive(press("escape", "command", "option"))).toBe(true);
  });

  it("flags only the fixture's destructive bindings by their outputs alone", () => {
    const config = JSON.parse(readFileSync(join(__dirname, "fixtures/karabiner.json"), "utf8")) as KarabinerConfig;
    const flagged = (config.profiles?.[0].complex_modifications?.rules ?? [])
      .flatMap((rule) => rule.manipulators ?? [])
      .filter((m) => isDestructive({ ...binding("", []), run: triggerability(m) }))
      .map((m) => m.description ?? "");
    expect(flagged.map((description) => description.slice(0, 40))).toEqual([
      "close the focused window through its clo",
      "close every other window on the focused ",
    ]);
    expect(flagged.every(isRisky)).toBe(true);
  });

  it("asks for a shadowed binding and as the preference says", () => {
    const harmless = press("m", "command");
    expect(needsConfirmation(harmless, "risky")).toBe(false);
    expect(needsConfirmation(harmless, "always")).toBe(true);
    expect(needsConfirmation({ ...harmless, shadowedBy: "r0.m0" }, "never")).toBe(true);
    expect(needsConfirmation(press("q", "command"), "never")).toBe(false);
  });
});

describe("literalBundleId", () => {
  it.each([
    ["^com\\.utmapp\\.UTM$", "com.utmapp.UTM"],
    ["^com.apple.Safari$", "com.apple.Safari"],
    ["^org.mozilla.firefox-dev_1$", "org.mozilla.firefox-dev_1"],
    ["com\\.utmapp\\.UTM", undefined],
    ["^com\\.utmapp\\.UTM", undefined],
    ["^com\\.apple\\..*$", undefined],
    ["^com\\.(apple|google)\\.Chrome$", undefined],
    ["^com\\.apple\\.Safari$|^com\\.google\\.Chrome$", undefined],
    ["^$", undefined],
  ])("%j → %s", (regex, expected) => {
    expect(literalBundleId(regex)).toBe(expected);
  });
});

describe("appRequirement", () => {
  it("names an installed app it can switch to", () => {
    expect(appRequirement(inUtm, apps)).toMatchObject({
      unless: false,
      bundleId: "com.utmapp.UTM",
      app: utm,
      name: "UTM",
    });
  });

  it("can't switch to an app that isn't installed", () => {
    const req = appRequirement(inUtm, index([safari]));
    expect(req?.bundleId).toBeUndefined();
    expect(req?.name).toBe("com.utmapp.UTM");
  });

  it("uses the first installed app of several contexts", () => {
    const req = appRequirement(
      [[inApp("^com\\.example\\.Gone$")], [inApp("^com\\.apple\\.Safari$")], [inApp("^com\\.google\\.Chrome$")]],
      apps,
    );
    expect(req?.bundleId).toBe("com.apple.Safari");
    // Named as the Only in tags and conditions are: two names, then how many more.
    expect(req?.name).toBe("com.example.Gone, Safari +1");
  });

  it("names a regex that isn't a plain bundle ID as the condition tag does", () => {
    const contexts = [[inApp("^com\\.utmapp\\.UTM")]];
    const req = appRequirement(contexts, apps);
    expect(req?.name).toBe("com.utmapp.UTM");
    expect(req?.bundleId).toBeUndefined();
    expect(conditionText(contexts, apps)).toBe(`in ${req?.name}`);
  });

  it("names an app of a file_paths condition by its bundle's name", () => {
    const req = appRequirement(
      [[{ type: "frontmost_application_if", file_paths: ["^/Applications/UTM\\.app/"] }]],
      apps,
    );
    expect(req?.name).toBe("UTM");
  });

  it("is undefined when a context needs no app", () => {
    expect(appRequirement([[]], apps)).toBeUndefined();
    expect(appRequirement([], apps)).toBeUndefined();
    expect(
      appRequirement([[inApp("^com\\.apple\\.Safari$")], [{ type: "variable_if", name: "x", value: 1 }]], apps),
    ).toBeUndefined();
  });

  it("marks a requirement made only of exclusions", () => {
    const req = appRequirement([[notInApp("^com\\.apple\\.Safari$")]], apps);
    expect(req).toMatchObject({ unless: true, name: "Safari" });
    expect(req?.bundleId).toBeUndefined();
  });
});

describe("checkFront", () => {
  const req = appRequirement(inUtm, apps)!;

  it("tells a match from a mismatch", () => {
    expect(checkFront(req, { name: "UTM", bundleId: "com.utmapp.UTM" })).toBe("ok");
    expect(checkFront(req, { name: "Safari", bundleId: "com.apple.Safari" })).toBe("mismatch");
  });

  it("can't tell without an app, for Tinycast itself, or without the needed field", () => {
    expect(checkFront(req)).toBe("unknown");
    expect(checkFront(req, { name: "Tinycast", bundleId: "com.abueammar.tinycast" })).toBe("unknown");
    expect(checkFront(req, { name: "Mystery" })).toBe("unknown");
    expect(checkFront(req, { name: "UTM", path: "/Applications/UTM.app" })).toBe("unknown");
  });

  it("matches file paths", () => {
    const byPath = appRequirement(
      [[{ type: "frontmost_application_if", file_paths: ["^/Applications/UTM\\.app"] }]],
      apps,
    )!;
    expect(checkFront(byPath, { name: "UTM", path: "/Applications/UTM.app" })).toBe("ok");
    expect(checkFront(byPath, { name: "UTM", bundleId: "com.utmapp.UTM", path: "/Users/me/UTM.app" })).toBe("mismatch");
  });

  it("accepts any context", () => {
    const either = appRequirement([[inApp("^com\\.apple\\.Safari$")], [inApp("^com\\.google\\.Chrome$")]], apps)!;
    expect(checkFront(either, { name: "Google Chrome", bundleId: "com.google.Chrome" })).toBe("ok");
    expect(checkFront(either, { name: "UTM", bundleId: "com.utmapp.UTM" })).toBe("mismatch");
  });

  it("inverts an exclusion", () => {
    const unless = appRequirement([[notInApp("^com\\.apple\\.Safari$")]], apps)!;
    expect(checkFront(unless, { name: "Safari", bundleId: "com.apple.Safari" })).toBe("mismatch");
    expect(checkFront(unless, { name: "UTM", bundleId: "com.utmapp.UTM" })).toBe("ok");
  });

  it("never matches an invalid regex", () => {
    const invalid = appRequirement([[inApp("^com\\.(broken$")]], apps)!;
    expect(checkFront(invalid, { name: "Safari", bundleId: "com.apple.Safari" })).toBe("mismatch");
  });
});

describe("frontVerdict and triggerTitle", () => {
  const launch = (front?: LaunchInfo["front"], appIndex = apps): LaunchInfo => ({ front, apps: appIndex });
  const plan = { variant: "press" as const, title: "Trigger", steps: [] };

  it("goes ahead without a requirement or with the right app in front", () => {
    expect(frontVerdict([[]], launch())).toEqual({ kind: "ok" });
    expect(frontVerdict(inUtm, launch({ name: "UTM", bundleId: "com.utmapp.UTM" }))).toEqual({ kind: "ok" });
  });

  it("switches to the installed app otherwise", () => {
    const verdict = frontVerdict(inUtm, launch({ name: "Safari", bundleId: "com.apple.Safari" }));
    expect(verdict).toEqual({ kind: "activate", bundleId: "com.utmapp.UTM", app: utm });
    expect(triggerTitle(plan, verdict)).toBe("Switch to UTM and Trigger");
    expect(frontVerdict(inUtm, launch({ name: "Tinycast", bundleId: "com.abueammar.tinycast" })).kind).toBe("activate");
  });

  it("refuses when it can't switch", () => {
    expect(frontVerdict(inUtm, launch({ name: "Safari", bundleId: "com.apple.Safari" }, index([safari])))).toEqual({
      kind: "refuse",
      title: "Only works in com.utmapp.UTM",
      message: "Tinycast was opened over Safari",
    });
    expect(frontVerdict([[inApp("^com\\.utmapp\\..*$")]], launch())).toEqual({
      kind: "refuse",
      title: "Only works in com.utmapp..*",
      message: "Tinycast couldn't tell which app is in front",
    });
  });

  it("refuses an exclusion only for a known excluded app", () => {
    const unless = [[notInApp("^com\\.apple\\.Safari$")]];
    expect(frontVerdict(unless, launch({ name: "Safari", bundleId: "com.apple.Safari" }))).toEqual({
      kind: "refuse",
      title: "Doesn't work in Safari",
      message: "Tinycast was opened over Safari",
    });
    expect(frontVerdict(unless, launch())).toEqual({ kind: "ok" });
  });

  it("keeps the plan's title otherwise", () => {
    expect(triggerTitle({ ...plan, title: "Trigger Hold" }, { kind: "ok" })).toBe("Trigger Hold");
  });
});

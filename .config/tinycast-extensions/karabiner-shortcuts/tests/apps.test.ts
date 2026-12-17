import { describe, expect, it } from "vitest";
import {
  appForBundleRegex,
  appForCommand,
  appForConditions,
  appIndex,
  appInText,
  compactName,
  literalBundleId,
} from "../src/lib/apps";
import type { AppInfo } from "../src/lib/types";
import { frontmostApp, loadFixture, rulesOf } from "./fixtures/synthetic";

function app(name: string, bundleId?: string, path = `/Applications/${name}.app`): AppInfo {
  return { name, path, ...(bundleId ? { bundleId } : {}) };
}

const installed = [
  app("Firefox", "org.mozilla.firefox"),
  app("Google Chrome", "com.google.Chrome"),
  app("Google Chrome Canary", "com.google.Chrome.canary"),
  app("Visual Studio Code", "com.microsoft.VSCode"),
  app("1Password", "com.1password.1password"),
  app("OmniWM", "com.omniwm.OmniWM"),
  app("Tinycast", "com.abueammar.tinycast"),
  app("System Settings", "com.apple.systempreferences", "/System/Applications/System Settings.app"),
  app("UTM", "com.utmapp.UTM"),
  app("Rex", "com.superlogical.rex"),
  app("Go"),
  app("Zotero", "org.zotero.zotero"),
];
const index = appIndex(installed);

describe("appIndex", () => {
  it("indexes by bundle ID, exact name and compact name", () => {
    expect(index.byBundleId.get("com.utmapp.UTM")?.name).toBe("UTM");
    expect(index.byName.get("Visual Studio Code")?.bundleId).toBe("com.microsoft.VSCode");
    expect(index.byCompact.get("visualstudiocode")?.name).toBe("Visual Studio Code");
    expect(index.byCompact.get("omniwm")?.name).toBe("OmniWM");
    expect(compactName("Google Chrome  Canary")).toBe("googlechromecanary");
  });

  it("keeps the first of two apps with the same name or bundle ID", () => {
    const twice = appIndex([
      app("Firefox", "org.mozilla.firefox"),
      app("Firefox", "org.mozilla.firefox", "/Users/x/Firefox.app"),
    ]);
    expect(twice.byName.get("Firefox")?.path).toBe("/Applications/Firefox.app");
    expect(twice.byBundleId.get("org.mozilla.firefox")?.path).toBe("/Applications/Firefox.app");
  });

  it("has a signature that depends on the names and bundle IDs, not their order or paths", () => {
    expect(appIndex([...installed].reverse()).signature).toBe(index.signature);
    const moved = installed.map((a) => ({ ...a, path: `/elsewhere/${a.name}.app` }));
    expect(appIndex(moved).signature).toBe(index.signature);
    expect(appIndex([...installed, app("Spotify", "com.spotify.client")]).signature).not.toBe(index.signature);
    expect(appIndex(installed.map((a) => (a.name === "Rex" ? { ...a, name: "Rex 2" } : a))).signature).not.toBe(
      index.signature,
    );
    expect(index.signature).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("appInText", () => {
  it("finds an app named as a whole word, case-sensitively", () => {
    expect(appInText("Focus the Firefox window focused last", index)?.name).toBe("Firefox");
    expect(appInText("focus the firefox window", index)).toBeUndefined();
    expect(appInText("Open Rexford", index)).toBeUndefined();
    expect(appInText("Show OmniWM's overview", index)?.name).toBe("OmniWM");
    expect(appInText("Bring the 1Password window focused last", index)?.name).toBe("1Password");
    expect(appInText("Open ~ in Visual Studio Code with git", index)?.name).toBe("Visual Studio Code");
  });

  it("takes the first app in the text, and the longer name where two overlap", () => {
    expect(appInText("Pull Zotero, then Firefox", index)?.name).toBe("Zotero");
    expect(appInText("Focus the Google Chrome Canary window", index)?.name).toBe("Google Chrome Canary");
    expect(appInText("Focus the Google Chrome window", index)?.name).toBe("Google Chrome");
  });

  it("ignores names shorter than three characters", () => {
    expect(appInText("Go to the next tab", index)).toBeUndefined();
    expect(appInText("Type in UTM", index)?.name).toBe("UTM");
  });
});

describe("appForCommand", () => {
  it("finds a bundle ID among the tokens, in any case", () => {
    const helper = "OMNIWM_FOLLOW_SECONDS='0.5' ~/.config/omniwm/helper/omniwm-helper";
    expect(appForCommand(`${helper} cycle com.microsoft.VSCode || open -b 'com.microsoft.VSCode'`, index)?.name).toBe(
      "Visual Studio Code",
    );
    expect(appForCommand("open -b 'com.microsoft.vscode'", index)?.name).toBe("Visual Studio Code");
  });

  it("finds the app of the URL scheme an open command opens", () => {
    expect(appForCommand("open -g -u 'tinycast://extensions/lonetis/x/y'", index)?.name).toBe("Tinycast");
    expect(appForCommand("open -u 'x-apple.systempreferences:com.apple.Sound-Settings.extension'", index)?.name).toBe(
      "System Settings",
    );
    expect(appForCommand("open -u 'https://example.com'", index)).toBeUndefined();
  });

  it("finds the app an executable is named after, past variables and folders", () => {
    expect(appForCommand("omniwmctl command focus left", index)?.name).toBe("OmniWM");
    expect(appForCommand("OMNIWM_X='7,8,9' ~/.config/omniwm/helper/omniwm-helper summon 3", index)?.name).toBe(
      "OmniWM",
    );
    expect(appForCommand("cd ~/x && omniwmctl command focus left", index)?.name).toBe("OmniWM");
    expect(appForCommand(`env A=1 foo="a b" omniwmctl command focus left`, index)?.name).toBe("OmniWM");
    // UTM's compact name has 3 characters, too few to stand for an executable's prefix.
    expect(appForCommand("utmctl list", index)).toBeUndefined();
  });

  it("doesn't read the lines of a quoted script as commands", () => {
    const paste = `osascript -e '\nset prev to the clipboard\nrex now\nend tell'`;
    expect(appForCommand(paste, index)).toBeUndefined();
    expect(appForCommand("dots edit", index)).toBeUndefined();
  });

  it("finds an app for most commands of the fixture", () => {
    const real = appIndex([
      app("OmniWM", "com.omniwm.OmniWM"),
      app("Tinycast", "com.abueammar.tinycast"),
      app("System Settings", "com.apple.systempreferences"),
    ]);
    const commands = rulesOf(loadFixture()).flatMap((r) =>
      (r.manipulators ?? []).flatMap((m) => (m.to ?? []).map((e) => e.shell_command)).filter((c) => c !== undefined),
    );
    const named = new Map<string, number>();
    for (const command of commands) {
      const found = appForCommand(command, real)?.name ?? "none";
      named.set(found, (named.get(found) ?? 0) + 1);
    }
    expect(named.get("OmniWM")).toBeGreaterThan(190);
    expect(named.get("Tinycast")).toBeGreaterThanOrEqual(12);
    expect(named.get("System Settings")).toBeGreaterThanOrEqual(5);
  });
});

describe("appForConditions", () => {
  it("finds the app of a literal frontmost_application_if bundle ID", () => {
    expect(appForConditions([frontmostApp("com.utmapp.UTM")], index)?.name).toBe("UTM");
  });

  it("needs both anchors, since a regex without them also matches longer bundle IDs", () => {
    for (const regex of ["com.utmapp.UTM", "^com\\.utmapp\\.UTM", "com\\.utmapp\\.UTM$"]) {
      expect(appForConditions([{ type: "frontmost_application_if", bundle_identifiers: [regex] }], index)).toBe(
        undefined,
      );
    }
  });

  it("ignores real patterns, other condition types and unknown apps", () => {
    expect(
      appForConditions([{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.google\\..*"] }], index),
    ).toBeUndefined();
    expect(
      appForConditions([{ ...frontmostApp("com.utmapp.UTM"), type: "frontmost_application_unless" }], index),
    ).toBeUndefined();
    expect(appForConditions([frontmostApp("com.example.none")], index)).toBeUndefined();
    expect(appForConditions([{ type: "variable_if", name: "x", value: 1 }], index)).toBeUndefined();
  });

  it("names no app for a literal bundle ID in the wrong case, which Karabiner never matches", () => {
    expect(appForConditions([frontmostApp("com.utmapp.utm")], index)).toBeUndefined();
    expect(appForBundleRegex("^com\\.utmapp\\.utm$", index)).toBeUndefined();
    expect(appForBundleRegex("^com\\.utmapp\\.UTM$", index)?.name).toBe("UTM");
  });

  it("takes the first known app of several", () => {
    expect(
      appForConditions([frontmostApp("com.example.none", "com.google.Chrome", "org.mozilla.firefox")], index)?.name,
    ).toBe("Google Chrome");
  });
});

describe("literalBundleId", () => {
  it("reads a regex anchored at both ends, with escaped or unescaped dots", () => {
    expect(literalBundleId("^com\\.apple\\.Safari$")).toBe("com.apple.Safari");
    expect(literalBundleId("^com.utmapp.UTM$")).toBe("com.utmapp.UTM");
    expect(literalBundleId("^com\\.install4j\\.6592-1155$")).toBe("com.install4j.6592-1155");
  });

  it("names no app for a real pattern or a regex that matches longer IDs too", () => {
    for (const regex of [
      "^com\\.apple\\.Safari",
      "com\\.apple\\.Safari$",
      "^com\\.jetbrains\\.",
      "^com\\.(a|b)$",
      "",
    ]) {
      expect(literalBundleId(regex), regex).toBeUndefined();
    }
  });
});

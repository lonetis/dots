import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { expandHome, lineAndColumn, parseConfig, readConfigFile } from "../src/lib/config";
import type { ConfigError, Profile, Result } from "../src/lib/types";
import { config, configFile, fixtureText, multiProfileConfig, profile, rule } from "./fixtures/synthetic";

const fixturesPath = fileURLToPath(new URL("fixtures", import.meta.url));

function error<T>(result: Result<T, ConfigError>): ConfigError {
  if (result.ok) throw new Error("expected an error");
  return result.error;
}

describe("expandHome", () => {
  it("expands a leading ~ and leaves everything else alone", () => {
    expect(expandHome("~")).toBe(homedir());
    expect(expandHome("~/.config/karabiner/karabiner.json")).toBe(join(homedir(), ".config/karabiner/karabiner.json"));
    expect(expandHome("  ~/x.json ")).toBe(join(homedir(), "x.json"));
    expect(expandHome("/etc/karabiner.json")).toBe("/etc/karabiner.json");
    expect(expandHome("~other/x.json")).toBe("~other/x.json");
  });
});

describe("readConfigFile", () => {
  it("reads the text", () => {
    const path = join(fixturesPath, "karabiner.json");
    expect(readConfigFile(path)).toEqual({ ok: true, value: { path, text: fixtureText() } });
  });

  it("reports a missing file as unreadable, without repeating the path in the message", () => {
    const path = join(fixturesPath, "missing.json");
    const failure = error(readConfigFile(path));
    expect(failure).toMatchObject({ kind: "unreadable", path });
    expect(failure.kind === "unreadable" && failure.message).toMatch(/^ENOENT/);
    expect(failure.kind === "unreadable" && failure.message).not.toContain(path);
  });

  it("reports a folder as unreadable", () => {
    expect(error(readConfigFile(fixturesPath)).kind).toBe("unreadable");
  });
});

describe("parseConfig", () => {
  it("picks the selected profile of the fixture", () => {
    const result = parseConfig(configFile(fixtureText()));
    expect(result.ok && [result.value.name, result.value.fallback]).toEqual(["Default profile", false]);
    expect(result.ok && result.value.profile.complex_modifications?.rules).toHaveLength(22);
  });

  it("gives the line and column where the JSON breaks", () => {
    const failure = error(parseConfig(configFile('{\n  "profiles": [\n    {,}\n  ]\n}', "/x/karabiner.json")));
    expect(failure).toMatchObject({ kind: "invalid-json", path: "/x/karabiner.json", line: 3, column: 6 });
    expect(failure.kind === "invalid-json" && failure.message).not.toMatch(/position|line \d/);
  });

  it("reports truncated JSON without a position", () => {
    const failure = error(parseConfig(configFile("")));
    expect(failure.kind).toBe("invalid-json");
  });

  it("accepts a byte order mark", () => {
    expect(parseConfig(configFile(`\uFEFF${fixtureText()}`)).ok).toBe(true);
  });

  it("fails without profiles", () => {
    for (const text of ["{}", '{"profiles": []}', "[]", "null", '{"profiles": {}}']) {
      expect(error(parseConfig(configFile(text, "/k.json")))).toEqual({ kind: "no-profiles", path: "/k.json" });
    }
  });

  it("picks a profile by name, ignoring case if it has to, and lists the names when there is none", () => {
    const file = configFile(multiProfileConfig());
    const work = parseConfig(file, "Work");
    expect(work.ok && [work.value.name, work.value.fallback]).toEqual(["Work", false]);
    const lower = parseConfig(file, "  work ");
    expect(lower.ok && lower.value.name).toBe("Work");
    expect(error(parseConfig(file, "Home"))).toEqual({
      kind: "no-such-profile",
      path: file.path,
      name: "Home",
      available: ["Work", "Default profile", "Empty"],
    });
  });

  it("treats a blank profile name as none", () => {
    const result = parseConfig(configFile(multiProfileConfig()), "  ");
    expect(result.ok && result.value.name).toBe("Default profile");
  });

  it("falls back to the first profile when none is selected", () => {
    const result = parseConfig(configFile(multiProfileConfig(false)));
    expect(result.ok && [result.value.name, result.value.fallback]).toEqual(["Work", true]);
  });

  it("names unnamed profiles by position", () => {
    const unnamed: Profile = { complex_modifications: { rules: [rule("r", [{ key: "a", shell: "true" }])] } };
    const result = parseConfig(configFile(config(unnamed)));
    expect(result.ok && result.value.name).toBe("Profile 1");
  });

  it("fails for a profile with nothing to show", () => {
    const file = configFile(multiProfileConfig());
    expect(error(parseConfig(file, "Empty"))).toEqual({ kind: "empty", path: file.path, profile: "Empty" });
    const disabled = profile([{ ...rule("off", [{ key: "a", shell: "true" }]), enabled: false }]);
    expect(error(parseConfig(configFile(config(disabled)))).kind).toBe("empty");
    const ignored = profile([], {
      devices: [{ ignore: true, simple_modifications: [{ from: { key_code: "a" }, to: [{ key_code: "b" }] }] }],
    });
    expect(error(parseConfig(configFile(config(ignored)))).kind).toBe("empty");
  });

  it("accepts a profile with only function keys or simple modifications", () => {
    const fnOnly = profile([], { fn_function_keys: [{ from: { key_code: "f1" }, to: [{ key_code: "f2" }] }] });
    expect(parseConfig(configFile(config(fnOnly))).ok).toBe(true);
    const deviceOnly = profile([], {
      devices: [{ simple_modifications: [{ from: { key_code: "a" }, to: [{ key_code: "b" }] }] }],
    });
    expect(parseConfig(configFile(config(deviceOnly))).ok).toBe(true);
  });
});

describe("lineAndColumn", () => {
  it("counts from 1", () => {
    expect(lineAndColumn("ab\ncd", 0)).toEqual({ line: 1, column: 1 });
    expect(lineAndColumn("ab\ncd", 2)).toEqual({ line: 1, column: 3 });
    expect(lineAndColumn("ab\ncd", 4)).toEqual({ line: 2, column: 2 });
    expect(lineAndColumn("ab", 99)).toEqual({ line: 1, column: 3 });
  });
});

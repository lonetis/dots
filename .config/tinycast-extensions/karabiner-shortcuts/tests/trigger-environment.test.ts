import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  fallbackPath,
  karabinerEnvironment,
  launchdPath,
  parseKarabinerEnvironment,
  trimLog,
} from "../src/lib/trigger/environment";

const base = { HOME: "/Users/me", PATH: "/usr/bin:/bin" };

describe("parseKarabinerEnvironment", () => {
  it("keeps the base without a file", () => {
    const env = parseKarabinerEnvironment(undefined, base);
    expect(env).toEqual(base);
    expect(env).not.toBe(base);
  });

  it("reads KEY=VALUE lines and skips comments, blank lines and lines without a name", () => {
    const text = [
      "# Karabiner's environment",
      "",
      "  EDITOR = code --wait   # trailing comment",
      "URL=a=b",
      "no equals sign",
      "=value",
      "1BAD=x",
      "bad-name=x",
      'QUOTED="kept"\r',
    ].join("\n");
    expect(parseKarabinerEnvironment(text, {})).toEqual({ EDITOR: "code --wait", URL: "a=b", QUOTED: '"kept"' });
  });

  it("expands $VAR and ${VAR} against what is defined so far", () => {
    const text = [
      "PATH=/opt/homebrew/bin:$PATH",
      "BIN=${HOME}/.bin",
      "A=1",
      "B=$A$A",
      "A=2",
      "C=$UNSET:x",
      "D=$1 $",
    ].join("\n");
    expect(parseKarabinerEnvironment(text, base)).toEqual({
      HOME: "/Users/me",
      PATH: "/opt/homebrew/bin:/usr/bin:/bin",
      BIN: "/Users/me/.bin",
      A: "2",
      B: "11",
      C: ":x",
      D: "$1 $",
    });
  });

  it("treats names such as __proto__ and constructor as plain variables", () => {
    const env = parseKarabinerEnvironment("__proto__=x\nC=$constructor", {});
    expect(Object.keys(env).sort()).toEqual(["C", "__proto__"]);
    expect(env.C).toBe("");
    expect(Object.getPrototypeOf(env)).toBe(Object.prototype);
  });
});

describe("karabinerEnvironment and trimLog", () => {
  let directory: string;

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "karabiner-shortcuts-env-"));
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  it("applies the file to the base it builds", () => {
    const path = join(directory, "karabiner_environment");
    writeFileSync(path, "PATH=$HOME/.bin:/usr/bin # mine\nGREETING=hi\n");
    const env = karabinerEnvironment(path);
    expect(env.HOME).toBeTruthy();
    expect(env.USER).toBeTruthy();
    expect(env.LOGNAME).toBeTruthy();
    expect(env.SHELL).toBeTruthy();
    expect(env.PATH).toBe(`${env.HOME}/.bin:/usr/bin`);
    expect(env.GREETING).toBe("hi");
  });

  it("falls back to launchd's PATH with Homebrew without the file", () => {
    expect(karabinerEnvironment(join(directory, "missing")).PATH).toBe(fallbackPath);
  });

  it("applies the file to launchd's PATH, never to this process's own", () => {
    const saved = process.env.PATH;
    process.env.PATH = "/Users/me/depot_tools:/opt/rex/bin:/usr/bin:/bin";
    try {
      const extending = join(directory, "extends");
      writeFileSync(extending, "PATH=$HOME/opt/bin:$PATH\n");
      const env = karabinerEnvironment(extending);
      expect(env.PATH).toBe(`${env.HOME}/opt/bin:${launchdPath}`);
      const noPath = join(directory, "no-path");
      writeFileSync(noPath, "LANG=en_US.UTF-8\n");
      expect(karabinerEnvironment(noPath).PATH).toBe(launchdPath);
      expect(karabinerEnvironment(join(directory, "missing")).PATH).toBe(fallbackPath);
    } finally {
      process.env.PATH = saved;
    }
  });

  it("cuts a log of more than 1000 lines to its last 500", () => {
    const path = join(directory, "trigger.log");
    writeFileSync(path, Array.from({ length: 1001 }, (_, i) => `line ${i}\n`).join(""));
    expect(trimLog(path)).toBe(true);
    const lines = readFileSync(path, "utf8").split("\n");
    expect(lines).toHaveLength(501);
    expect(lines[0]).toBe("line 501");
    expect(lines[499]).toBe("line 1000");
    expect(lines[500]).toBe("");
  });

  it("leaves a short or missing log alone", () => {
    const path = join(directory, "trigger.log");
    const text = Array.from({ length: 1000 }, (_, i) => `line ${i}\n`).join("");
    writeFileSync(path, text);
    expect(trimLog(path)).toBe(false);
    expect(readFileSync(path, "utf8")).toBe(text);
    expect(trimLog(join(directory, "missing.log"))).toBe(false);
  });

  it("takes other limits", () => {
    const path = join(directory, "trigger.log");
    writeFileSync(path, "a\nb\nc\nd\n");
    expect(trimLog(path, 3, 2)).toBe(true);
    expect(readFileSync(path, "utf8")).toBe("c\nd\n");
  });
});

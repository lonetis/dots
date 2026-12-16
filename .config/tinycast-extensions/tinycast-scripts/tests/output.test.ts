import { homedir } from "node:os";
import { describe, expect, it } from "vitest";
import { stepTitle, usageLine } from "../src/lib/describe";
import type { ScriptArgument } from "../src/lib/header";
import {
  appendLimited,
  cleanOutput,
  codeBlock,
  commandLine,
  lastLine,
  outputLimit,
  shellQuote,
} from "../src/lib/output";

const argument = (name: string, overrides: Partial<ScriptArgument> = {}): ScriptArgument => ({
  name,
  optional: false,
  custom: true,
  secret: false,
  values: [],
  ...overrides,
});

describe("cleanOutput", () => {
  it("removes colors and lets a carriage return overwrite its line", () => {
    expect(cleanOutput("\x1b[32mok\x1b[0m\r\nprogress 10%\rprogress 100%\ndone")).toBe("ok\nprogress 100%\ndone");
  });
});

describe("appendLimited", () => {
  it("keeps whole lines at the end once the limit is passed", () => {
    const line = `${"x".repeat(99)}\n`;
    const { output, truncated } = appendLimited(line.repeat(outputLimit / 100), "last\n");
    expect(truncated).toBe(true);
    expect(output.length).toBeLessThanOrEqual(outputLimit);
    expect(output.startsWith("x")).toBe(true);
    expect(output.endsWith("last\n")).toBe(true);
  });
});

describe("codeBlock", () => {
  it("uses a fence longer than any backtick run in the text", () => {
    expect(codeBlock("a ``` b\n")).toBe("````\na ``` b\n````");
  });
});

describe("lastLine", () => {
  it("is the last line with text", () => {
    expect(lastLine("first\n  second  \n\n")).toBe("second");
    expect(lastLine("\n")).toBeUndefined();
  });
});

describe("commandLine", () => {
  const path = `${homedir()}/.config/tinycast-scripts/run.sh`;

  it("quotes values, masks secrets and drops trailing skipped values", () => {
    const args = [argument("dest"), argument("key", { secret: true }), argument("branch", { optional: true })];
    expect(commandLine(path, args, ["~/my dir", "s3cret", ""])).toBe(
      "~/.config/tinycast-scripts/run.sh '~/my dir' <key>",
    );
    expect(commandLine(path, args, ["", "", "main"])).toBe("~/.config/tinycast-scripts/run.sh '' '' main");
  });

  it("escapes single quotes", () => {
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });
});

describe("usageLine and stepTitle", () => {
  const script = {
    id: "burp.sh",
    path: `${homedir()}/s/burp.sh`,
    title: "Burp",
    header: { arguments: [argument("browser"), argument("profile", { optional: true })] },
  };

  it("shows required and optional arguments", () => {
    expect(usageLine(script)).toBe("burp.sh <browser> [profile]");
  });

  it("titles a step with the values picked so far", () => {
    expect(stepTitle(script, [])).toBe("Burp › Browser");
    expect(stepTitle(script, ["canary"])).toBe("Burp › canary › Profile");
  });
});

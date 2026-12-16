import { describe, expect, it } from "vitest";
import { parseHeader, splitFirstWord } from "../src/lib/header";

const script = (...lines: string[]) => ["#!/usr/bin/env bash", ...lines, "", "set -euo pipefail"].join("\n");

describe("parseHeader", () => {
  it("reads every tag of a full header", () => {
    const header = parseHeader(
      script(
        "# @title Burp Chrome",
        "# @description Launch Chrome",
        "# @description wired to Burp.",
        "# @icon Bug orange",
        "# @output hud",
        "#",
        "# @arg browser: Chrome channel",
        "# @value chrome  Google Chrome",
        '# @value "Chrome Beta" The beta channel',
        "# @arg length (optional, custom): Length",
        "# @value 32",
        "# @arg key (optional, secret): Private key",
      ),
    );

    expect(header.errors).toEqual([]);
    expect(header).toMatchObject({
      title: "Burp Chrome",
      description: "Launch Chrome wired to Burp.",
      icon: { source: "Bug", color: "orange" },
      output: "hud",
      hasTags: true,
    });
    expect(header.arguments).toEqual([
      {
        name: "browser",
        description: "Chrome channel",
        optional: false,
        custom: false,
        secret: false,
        values: [
          { value: "chrome", description: "Google Chrome" },
          { value: "Chrome Beta", description: "The beta channel" },
        ],
      },
      { name: "length", description: "Length", optional: true, custom: true, secret: false, values: [{ value: "32" }] },
      { name: "key", description: "Private key", optional: true, custom: true, secret: true, values: [] },
    ]);
  });

  it("defaults to the output view and a free argument without values", () => {
    const header = parseHeader(script("# @title Plain", "# @arg username"));
    expect(header.output).toBe("view");
    expect(header.arguments[0]).toMatchObject({ name: "username", custom: true, optional: false });
  });

  it("attaches a values command to its argument, which then is strict unless custom", () => {
    const header = parseHeader(
      script(
        "# @arg repo: Repository",
        "# @values-from gh repo list --json sshUrl --jq '.[].sshUrl'",
        "# @arg branch (custom)",
        '# @values-from git ls-remote --heads "$1"',
      ),
    );
    expect(header.errors).toEqual([]);
    expect(header.arguments[0]).toMatchObject({
      custom: false,
      valuesCommand: "gh repo list --json sshUrl --jq '.[].sshUrl'",
    });
    expect(header.arguments[1]).toMatchObject({ custom: true, valuesCommand: 'git ls-remote --heads "$1"' });
  });

  it("stops at the first line that isn't a comment", () => {
    const header = parseHeader(script("# @title Top", "", "# @arg ignored"));
    expect(header.arguments).toEqual([]);
  });

  it("accepts // comments and a file without a shebang", () => {
    const header = parseHeader("// @title Node script\n// @arg name\nconsole.log(1)");
    expect(header.title).toBe("Node script");
    expect(header.arguments).toHaveLength(1);
  });

  it("ignores comment lines without a tag but notes files without any tag", () => {
    const header = parseHeader(script("# Just a comment"));
    expect(header.hasTags).toBe(false);
    expect(header.errors).toEqual([]);
  });

  it.each([
    ["# @raycast.title Old", "line 2: unknown tag @raycast.title"],
    ["# @output loud", "line 2: @output must be view or hud, not 'loud'"],
    ["# @value orphan", "line 2: @value must follow the @arg it belongs to"],
    ["# @values-from ls", "line 2: @values-from must follow the @arg it belongs to"],
    ["# @arg 9lives", "line 2: @arg must be '<name> [(flags)] [: description]', not '9lives'"],
    ["# @arg name (sometimes)", "line 2: unknown flag sometimes on 'name' (use optional, custom, secret)"],
    ["# @icon Bug red extra", "line 2: @icon takes an icon and an optional color, nothing more"],
  ])("reports %s", (line, error) => {
    expect(parseHeader(script(line)).errors).toEqual([error]);
  });

  it("reports duplicates and contradictions", () => {
    const header = parseHeader(
      script(
        "# @title A",
        "# @title B",
        "# @arg name",
        "# @arg name",
        "# @arg mode",
        "# @value a",
        "# @value a",
        "# @arg key (secret, custom)",
        "# @arg token (secret)",
        "# @value x",
        "# @values-from ls",
        "# @arg repo",
        "# @values-from ls",
        "# @values-from ls -a",
        "# @values-from",
      ),
    );
    expect(header.errors).toEqual([
      "line 3: @title is set twice",
      "line 5: argument 'name' is declared twice",
      "line 8: value 'a' of 'mode' is listed twice",
      "line 9: secret argument 'key' can't be custom: it has no values to pick",
      "line 11: secret argument 'token' can't have values",
      "line 12: secret argument 'token' can't have values",
      "line 15: 'repo' has @values-from twice",
      "line 16: 'repo' has @values-from twice",
    ]);
  });
});

describe("splitFirstWord", () => {
  it("splits a bare word from its description", () => {
    expect(splitFirstWord("fresh   Wiped on close")).toEqual({ word: "fresh", rest: "Wiped on close" });
  });

  it("unquotes a quoted word with escapes", () => {
    expect(splitFirstWord('"say \\"hi\\"" greeting')).toEqual({ word: 'say "hi"', rest: "greeting" });
  });

  it("rejects an unterminated or empty quote", () => {
    expect(splitFirstWord('"open')).toEqual({ error: "unterminated quote in '\"open'" });
    expect(splitFirstWord('"" nothing')).toHaveProperty("error");
  });
});

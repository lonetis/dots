import { describe, expect, it } from "vitest";
import { runValuesCommand } from "../src/lib/runner";
import { mergeValues, parseValuesOutput } from "../src/lib/values";

describe("parseValuesOutput", () => {
  it("reads one value per line with an optional tab-separated description", () => {
    expect(parseValuesOutput("a/one\tFirst repo\r\n\n  a/two  \na b\twith spaces\na/one\tagain\n")).toEqual([
      { value: "a/one", description: "First repo" },
      { value: "a/two", description: undefined },
      { value: "a b", description: "with spaces" },
    ]);
  });

  it("skips lines without a value", () => {
    expect(parseValuesOutput("\tonly a description\n\n")).toEqual([]);
  });
});

describe("mergeValues", () => {
  it("keeps listed values first and drops the command's duplicates", () => {
    expect(mergeValues([{ value: "a", description: "listed" }], [{ value: "a" }, { value: "b" }])).toEqual([
      { value: "a", description: "listed" },
      { value: "b" },
    ]);
  });
});

describe("runValuesCommand", () => {
  it("passes the script as $0 and the earlier values as $1…", async () => {
    await expect(
      runValuesCommand('printf "%s|%s|%s" "${0##*/}" "$1" "$2"', "/x/run.sh", ["one", "t w o"]),
    ).resolves.toBe("run.sh|one|t w o");
  });

  it("fails with the last line of stderr", async () => {
    await expect(
      runValuesCommand("echo first >&2; echo 'gh: not logged in' >&2; exit 4", "/x/run.sh", []),
    ).rejects.toThrow("gh: not logged in");
  });
});

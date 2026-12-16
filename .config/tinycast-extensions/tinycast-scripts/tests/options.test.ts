import { describe, expect, it } from "vitest";
import type { ScriptArgument } from "../src/lib/header";
import { lastArguments, pickerOptions, rememberValues } from "../src/lib/options";

const argument = (overrides: Partial<ScriptArgument>): ScriptArgument => ({
  name: "arg",
  optional: false,
  custom: false,
  secret: false,
  values: [],
  ...overrides,
});

const browser = argument({
  name: "browser",
  values: [{ value: "chrome", description: "Google Chrome" }, { value: "canary" }, { value: "beta" }],
});
const length = argument({ name: "length", optional: true, custom: true, values: [{ value: "16" }, { value: "32" }] });
const username = argument({ name: "username", custom: true });

const titles = (options: ReturnType<typeof pickerOptions>) => options.map((option) => `${option.kind}:${option.title}`);

describe("pickerOptions", () => {
  it("lists the values of a strict argument, last used first", () => {
    expect(titles(pickerOptions(browser, ["canary", "beta"], ""))).toEqual([
      "recent:canary",
      "value:chrome",
      "value:beta",
    ]);
  });

  it("filters by value and description, without a typed option for a strict argument", () => {
    expect(titles(pickerOptions(browser, [], "goo"))).toEqual(["value:chrome"]);
    expect(pickerOptions(browser, [], "firefox")).toEqual([]);
  });

  it("offers the typed text, recent values, Skip and the values of a custom argument", () => {
    expect(titles(pickerOptions(length, ["64", "16"], ""))).toEqual([
      "recent:64",
      "recent:16",
      "skip:Skip",
      "value:32",
    ]);
    expect(titles(pickerOptions(length, ["64"], "40"))).toEqual(["typed:Use “40”"]);
    expect(pickerOptions(length, [], "40")[0].value).toBe("40");
  });

  it("doesn't repeat a typed value that is already listed", () => {
    expect(titles(pickerOptions(length, ["64"], "64"))).toEqual(["recent:64"]);
    expect(titles(pickerOptions(length, [], "32"))).toEqual(["value:32"]);
  });

  it("shows a skipped last run as Skip first", () => {
    expect(titles(pickerOptions(length, ["", "64"], ""))).toEqual(["recent:Skip", "recent:64", "value:16", "value:32"]);
  });

  it("drops recent values the argument no longer allows", () => {
    expect(titles(pickerOptions(browser, ["firefox", ""], ""))).toEqual(["value:chrome", "value:canary", "value:beta"]);
  });

  it("is empty for a free argument until something is typed", () => {
    expect(pickerOptions(username, [], "")).toEqual([]);
    expect(titles(pickerOptions(username, [], "alice"))).toEqual(["typed:Use “alice”"]);
  });
});

describe("pickerOptions with a values command", () => {
  const repo = argument({
    name: "repo",
    valuesCommand: "gh repo list",
    values: [{ value: "a/one" }, { value: "a/two" }],
  });

  it("lists up to five recent values, trusted before the command has run", () => {
    expect(titles(pickerOptions({ ...repo, values: [] }, ["a/gone", "a/two"], ""))).toEqual([
      "recent:a/gone",
      "recent:a/two",
    ]);
    expect(titles(pickerOptions(repo, ["a/two"], ""))).toEqual(["recent:a/two", "value:a/one"]);
  });

  it("offers no typed value unless custom", () => {
    expect(pickerOptions(repo, [], "zzz")).toEqual([]);
    expect(titles(pickerOptions({ ...repo, custom: true }, [], "zzz"))).toEqual(["typed:Use “zzz”"]);
  });
});

describe("lastArguments", () => {
  it("returns the values of the last run", () => {
    expect(lastArguments([browser, length], { browser: ["beta"], length: [""] })).toEqual(["beta", ""]);
  });

  it("is undefined when a value is missing, no longer allowed or secret", () => {
    expect(lastArguments([browser, length], { browser: ["beta"] })).toBeUndefined();
    expect(lastArguments([browser], { browser: ["firefox"] })).toBeUndefined();
    expect(lastArguments([argument({ name: "key", secret: true, custom: true })], { key: ["x"] })).toBeUndefined();
  });

  it("trusts a remembered value of an argument whose values come from a command", () => {
    expect(lastArguments([argument({ name: "repo", valuesCommand: "ls" })], { repo: ["a/one"] })).toEqual(["a/one"]);
  });
});

describe("rememberValues", () => {
  it("moves each value to the front, keeps five and never keeps secrets", () => {
    const key = argument({ name: "key", secret: true, custom: true });
    const history = { length: ["1", "2", "3", "4", "5"], key: ["leaked"] };
    expect(rememberValues([length, key], history, ["3", "secret"])).toEqual({ length: ["3", "1", "2", "4", "5"] });
    expect(rememberValues([length], history, ["9"]).length).toEqual(["9", "1", "2", "3", "4"]);
  });
});

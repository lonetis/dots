import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { isObject } from "./json";
import type { ConfigError, ConfigFile, KarabinerConfig, Profile, Result } from "./types";

/** Expands a leading `~` to the home directory, as the preference allows `~/.config/…`. */
export function expandHome(path: string): string {
  const trimmed = path.trim();
  return trimmed === "~" || trimmed.startsWith("~/") ? join(homedir(), trimmed.slice(1)) : trimmed;
}

/**
 * Reads karabiner.json synchronously, so the first render can already show the bindings. The file
 * is only ever read.
 */
export function readConfigFile(path: string): Result<ConfigFile, ConfigError> {
  const expanded = expandHome(path);
  try {
    const text = readFileSync(expanded, "utf8");
    return { ok: true, value: { path: expanded, text } };
  } catch (error) {
    return { ok: false, error: { kind: "unreadable", path: expanded, message: readErrorMessage(error, expanded) } };
  }
}

/** Node's message without the `, open '<path>'` it appends, as the error view shows the path anyway. */
function readErrorMessage(error: unknown, path: string): string {
  const message = error instanceof Error ? error.message : String(error);
  const suffix = /, (?:open|stat|read) '([^']*)'$/.exec(message);
  return suffix && suffix[1] === path ? message.slice(0, suffix.index) : message;
}

/** The profile parseConfig picked, with the name it is shown under. */
export interface ParsedProfile {
  profile: Profile;
  name: string;
  /** True when no profile is selected and the first one stands in. */
  fallback: boolean;
}

/**
 * Parses karabiner.json and picks the profile: the one named in the preference, else the selected
 * one, else the first. Fails on invalid JSON (with the line and column where the parser says it
 * stopped), on a config without profiles, on an unknown profile name and on a profile with nothing
 * to show.
 */
export function parseConfig(file: ConfigFile, profileName?: string): Result<ParsedProfile, ConfigError> {
  let config: KarabinerConfig;
  try {
    // A byte order mark is invisible in editors but makes JSON.parse fail.
    config = JSON.parse(file.text.replace(/^\uFEFF/, "")) as KarabinerConfig;
  } catch (error) {
    return { ok: false, error: jsonError(error, file) };
  }

  const profiles = isObject(config) && Array.isArray(config.profiles) ? config.profiles.filter(isObject) : [];
  if (profiles.length === 0) {
    return { ok: false, error: { kind: "no-profiles", path: file.path } };
  }
  const names = profiles.map((profile, index) => profileTitle(profile, index));

  const wanted = profileName?.trim();
  let index: number;
  let fallback = false;
  if (wanted) {
    index = names.indexOf(wanted);
    if (index === -1) index = names.findIndex((name) => name.toLowerCase() === wanted.toLowerCase());
    if (index === -1) {
      return { ok: false, error: { kind: "no-such-profile", path: file.path, name: wanted, available: names } };
    }
  } else {
    index = profiles.findIndex((profile) => profile.selected === true);
    if (index === -1) {
      index = 0;
      fallback = true;
    }
  }

  const profile = profiles[index];
  if (!hasBindings(profile)) {
    return { ok: false, error: { kind: "empty", path: file.path, profile: names[index] } };
  }
  return { ok: true, value: { profile, name: names[index], fallback } };
}

/** A profile's name; Karabiner always writes one, but a hand-written config may leave it out. */
function profileTitle(profile: Profile, index: number): string {
  return typeof profile.name === "string" && profile.name.trim() !== "" ? profile.name : `Profile ${index + 1}`;
}

/**
 * Whether the profile has anything extractBindings turns into a binding: an enabled rule with a
 * manipulator, or a function key or simple modification of the profile or of a device Karabiner
 * doesn't ignore.
 */
function hasBindings(profile: Profile): boolean {
  const rules = profile.complex_modifications?.rules;
  if (
    Array.isArray(rules) &&
    rules.some((rule) => isObject(rule) && rule.enabled !== false && (rule.manipulators?.length ?? 0) > 0)
  ) {
    return true;
  }
  const sources = [profile, ...(Array.isArray(profile.devices) ? profile.devices : []).filter((d) => !d?.ignore)];
  return sources.some((source) => nonEmpty(source?.fn_function_keys) || nonEmpty(source?.simple_modifications));
}

/** Simple modifications are an array today; very old configs wrote them as an object. */
function nonEmpty(list: unknown): boolean {
  if (Array.isArray(list)) return list.length > 0;
  return isObject(list) && Object.keys(list).length > 0;
}

/**
 * The invalid-json error. V8 names the position ("at position 812", newer versions also "(line 31
 * column 5)"); JavaScriptCore names none, so line and column stay unset there.
 */
function jsonError(error: unknown, file: ConfigFile): ConfigError {
  const raw = error instanceof Error ? error.message : String(error);
  const lineColumn = /\(line (\d+) column (\d+)\)/.exec(raw);
  const position = /at position (\d+)/.exec(raw);
  let line: number | undefined;
  let column: number | undefined;
  if (lineColumn) {
    line = Number(lineColumn[1]);
    column = Number(lineColumn[2]);
  } else if (position) {
    ({ line, column } = lineAndColumn(file.text.replace(/^\uFEFF/, ""), Number(position[1])));
  }
  const message = raw.replace(/ in JSON at position \d+(?: \(line \d+ column \d+\))?/, "").trim();
  return { kind: "invalid-json", path: file.path, message, line, column };
}

/** The 1-based line and column of a character offset. */
export function lineAndColumn(text: string, offset: number): { line: number; column: number } {
  const before = text.slice(0, Math.max(0, Math.min(offset, text.length)));
  const lineStart = before.lastIndexOf("\n") + 1;
  return { line: before.split("\n").length, column: before.length - lineStart + 1 };
}

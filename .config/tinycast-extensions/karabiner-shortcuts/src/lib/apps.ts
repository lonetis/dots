import { fnv1a } from "./hash";
import { baseName, executableIn, topLevelParts } from "./shell";
import type { AppIndex, AppInfo, Condition } from "./types";

/** Names this short ("Go", "X") turn up as ordinary words too often to stand for an app. */
const minNameLength = 3;

/** A command's executable has to start with this much of an app's name ("omni" would be too little). */
const minExecutablePrefix = 4;

/**
 * Indexes the installed apps by bundle ID, exact name and compact name (lower case, no spaces).
 * Where two apps share a key, the first one wins, so the order of getApplications() decides.
 */
export function appIndex(apps: AppInfo[]): AppIndex {
  const byBundleId = new Map<string, AppInfo>();
  const byName = new Map<string, AppInfo>();
  const byCompact = new Map<string, AppInfo>();
  for (const app of apps) {
    if (app.bundleId && !byBundleId.has(app.bundleId)) byBundleId.set(app.bundleId, app);
    if (!byName.has(app.name)) byName.set(app.name, app);
    const compact = compactName(app.name);
    if (compact && !byCompact.has(compact)) byCompact.set(compact, app);
  }
  // Paths are left out on purpose: the grouping depends on names and bundle IDs only, so moving an
  // app to another folder needn't invalidate the cached grouping.
  const lines = apps.map((app) => `${app.name}\u0000${app.bundleId ?? ""}`).sort();
  return { apps, byBundleId, byName, byCompact, signature: fnv1a(lines.join("\n")) };
}

/** An app name in lower case without whitespace: "Visual Studio Code" → "visualstudiocode". */
export function compactName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, "");
}

interface Lookups {
  /** Names of at least minNameLength characters, longest first. */
  names: string[];
  /** Bundle IDs in lower case, because configs and apps don't always agree on their case. */
  byLowerBundleId: Map<string, AppInfo>;
  /** The last dot component of each bundle ID in lower case: "systempreferences" → System Settings. */
  byBundleTail: Map<string, AppInfo>;
}

const lookupCache = new WeakMap<AppIndex, Lookups>();

/** Derived tables, built once per index since every binding asks for them. */
function lookups(index: AppIndex): Lookups {
  let cached = lookupCache.get(index);
  if (!cached) {
    const names = [...index.byName.keys()].filter((name) => name.length >= minNameLength);
    names.sort((a, b) => b.length - a.length);
    const byLowerBundleId = new Map<string, AppInfo>();
    const byBundleTail = new Map<string, AppInfo>();
    for (const app of index.apps) {
      if (!app.bundleId) continue;
      const lower = app.bundleId.toLowerCase();
      if (!byLowerBundleId.has(lower)) byLowerBundleId.set(lower, app);
      const tail = lower.slice(lower.lastIndexOf(".") + 1);
      if (tail && !byBundleTail.has(tail)) byBundleTail.set(tail, app);
    }
    cached = { names, byLowerBundleId, byBundleTail };
    lookupCache.set(index, cached);
  }
  return cached;
}

const wordCharacter = /[\p{L}\p{N}\p{M}_]/u;

/** Whether the name sits in the text as a whole word: no letter or digit glued to either end. */
function isWholeWord(text: string, start: number, name: string): boolean {
  const end = start + name.length;
  const glued = (inside: string, outside: string | undefined) =>
    outside !== undefined && wordCharacter.test(inside) && wordCharacter.test(outside);
  return !glued(name[0], text[start - 1]) && !glued(name[name.length - 1], text[end]);
}

/**
 * The installed app a text names: case-sensitive and as a whole word, the first occurrence in the
 * text, and the longer name where two overlap ("Google Chrome Canary" over "Google Chrome").
 * Names shorter than 3 characters are ignored, as they match ordinary words.
 */
export function appInText(text: string, index: AppIndex): AppInfo | undefined {
  let best: { start: number; end: number; name: string } | undefined;
  for (const name of lookups(index).names) {
    for (let start = text.indexOf(name); start !== -1; start = text.indexOf(name, start + 1)) {
      if (!isWholeWord(text, start, name)) continue;
      const end = start + name.length;
      const overlaps = best !== undefined && start < best.end && end > best.start;
      // Names come longest first, so an overlapping later match is never longer than the one held.
      if (!best || (!overlaps && start < best.start)) best = { start, end, name };
      break;
    }
  }
  return best ? index.byName.get(best.name) : undefined;
}

/** Looks like a bundle ID: at least three dot-separated parts of letters, digits and hyphens. */
const bundleIdToken = /^[A-Za-z0-9-]+(?:\.[A-Za-z0-9_-]+){2,}$/;

/** `open -g -u 'tinycast://…'`, `open "x-apple.systempreferences:…"`: the scheme of the URL opened. */
const openedScheme = /(?:^|[\s;&|(])open\s+(?:-[A-Za-z]+\s+)*['"]?([A-Za-z][A-Za-z0-9+.-]*):/g;

/** Schemes every app handles, which say nothing about the app the command is for. */
const genericSchemes = new Set(["http", "https", "file", "ftp", "data"]);

/**
 * The app a shell command is for, from the command alone: a bundle ID among its tokens, else the
 * URL scheme it opens when that names an app ("tinycast:" → Tinycast, "x-apple.systempreferences:"
 * → System Settings), else an executable whose base name starts with an app's compact name of at
 * least 4 characters (`omniwmctl`, `omniwm-helper` → OmniWM).
 */
export function appForCommand(command: string, index: AppIndex): AppInfo | undefined {
  const { byBundleTail } = lookups(index);
  const named = bundleIdInCommand(command, index);
  if (named) return named;

  for (const match of command.matchAll(openedScheme)) {
    const scheme = match[1].toLowerCase();
    if (genericSchemes.has(scheme)) continue;
    const tail = scheme.slice(scheme.lastIndexOf(".") + 1);
    const app = index.byCompact.get(scheme) ?? index.byCompact.get(tail) ?? byBundleTail.get(tail);
    if (app) return app;
  }

  // The lines of a quoted AppleScript are one part, so their words aren't taken for commands.
  for (const part of topLevelParts(command).parts) {
    const app = appForExecutable(executableOf(part.text), index);
    if (app) return app;
  }
  return undefined;
}

/** The installed app whose bundle ID is a token of the command, first token first. */
export function bundleIdInCommand(command: string, index: AppIndex): AppInfo | undefined {
  for (const token of command.split(/[\s'"`|&;()<>,=]+/)) {
    if (!bundleIdToken.test(token)) continue;
    const app = appForBundleId(token, index);
    if (app) return app;
  }
  return undefined;
}

/** The base name of a part's executable in lower case, past variable assignments and `env`. */
function executableOf(part: string): string {
  let rest = part;
  let found = executableIn(rest);
  // `env A=1 tool` runs tool.
  while (found?.word === "env") {
    rest = rest.slice(found.start + found.word.length);
    found = executableIn(rest);
  }
  return baseName(found?.word ?? "").toLowerCase();
}

/** The app whose compact name is the longest prefix (of at least 4 characters) of an executable. */
function appForExecutable(executable: string, index: AppIndex): AppInfo | undefined {
  for (let length = executable.length; length >= minExecutablePrefix; length--) {
    const app = index.byCompact.get(executable.slice(0, length));
    if (app) return app;
  }
  return undefined;
}

/** The installed app with this bundle ID; bundle IDs are case-insensitive to macOS, so the lookup is too. */
export function appForBundleId(bundleId: string, index: AppIndex): AppInfo | undefined {
  return index.byBundleId.get(bundleId) ?? lookups(index).byLowerBundleId.get(bundleId.toLowerCase());
}

/**
 * The app a frontmost_application_if condition names through a literal bundle ID such as
 * `^com\.utmapp\.UTM$`. Patterns that really are patterns ("^com\.jetbrains\.") name no single app.
 */
export function appForConditions(conditions: Condition[], index: AppIndex): AppInfo | undefined {
  for (const condition of conditions) {
    if (condition.type !== "frontmost_application_if") continue;
    for (const pattern of condition.bundle_identifiers ?? []) {
      const app = appForBundleRegex(pattern, index);
      if (app) return app;
    }
  }
  return undefined;
}

/**
 * The installed app a bundle_identifiers regex names: the one whose bundle ID is the regex's literal
 * bundle ID (literalBundleId), case included. Karabiner matches the regex case-sensitively, so a
 * literal in the wrong case never matches that app in front, and names none: the icon, the tags and
 * the trigger all read a condition this way.
 */
export function appForBundleRegex(regex: string, index: AppIndex): AppInfo | undefined {
  const bundleId = literalBundleId(regex);
  return bundleId === undefined ? undefined : index.byBundleId.get(bundleId);
}

/**
 * The bundle ID a bundle_identifiers regex matches when it names exactly one app: anchored at both
 * ends, with nothing but letters, digits, `_`, `-` and dots in between. A dot may be escaped
 * (`^com\.apple\.Safari$`) or not (`^com.apple.Safari$`): an unescaped one also matches any
 * character, but nobody writes it to mean that. Undefined for real patterns such as `^com\.jetbrains\.`
 * or a regex without `$`, which also matches longer IDs.
 */
export function literalBundleId(regex: string): string | undefined {
  const literal = /^\^((?:[A-Za-z0-9_-]|\\?\.)+)\$$/.exec(regex);
  return literal ? literal[1].replaceAll("\\.", ".") : undefined;
}

import { readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir, userInfo } from "node:os";

/** The file Karabiner reads the environment of its shell commands from (written by bootstrap step 002). */
export const karabinerEnvironmentPath = "/Library/Application Support/org.pqrs/config/karabiner_environment";

/**
 * launchd's default PATH, which Karabiner's server starts with and the file applies to. Tinycast's own
 * PATH is never used, because it comes from wherever Tinycast was started (a terminal adds its whole
 * shell PATH).
 */
export const launchdPath = "/usr/bin:/bin:/usr/sbin:/sbin";

/** launchd's default PATH with Homebrew in front: used when the file is missing. */
export const fallbackPath = `/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:${launchdPath}`;

/** The variables besides PATH that Karabiner's console user server passes to its commands (read with `ps -wwE`). */
const baseNames = ["HOME", "USER", "LOGNAME", "SHELL", "TMPDIR", "SSH_AUTH_SOCK"];

const variable = /\$(?:\{([A-Za-z_][A-Za-z0-9_]*)\}|([A-Za-z_][A-Za-z0-9_]*))/g;

/**
 * Applies a karabiner_environment file to a base environment, as Karabiner does: one `KEY=VALUE` per
 * line, anything after `#` a comment, and `$VAR` or `${VAR}` expanded against what is defined so far, so
 * `PATH=$HOME/bin:$PATH` extends the base. An undefined variable expands to nothing. Quotes aren't
 * documented, so they stay part of the value. Lines without a valid name are skipped.
 */
export function parseKarabinerEnvironment(
  text: string | undefined,
  base: Record<string, string>,
): Record<string, string> {
  // A Map, so names such as __proto__ or constructor are plain variables.
  const env = new Map(Object.entries(base));
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const hash = raw.indexOf("#");
    const line = (hash >= 0 ? raw.slice(0, hash) : raw).trim();
    const equals = line.indexOf("=");
    const name = line.slice(0, Math.max(equals, 0)).trim();
    if (equals <= 0 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) continue;
    const value = line
      .slice(equals + 1)
      .trim()
      .replace(variable, (_match, braced?: string, bare?: string) => env.get(braced ?? bare ?? "") ?? "");
    env.set(name, value);
  }
  return Object.fromEntries(env);
}

/**
 * The environment Karabiner gives a shell command, read on every trigger: the variables its server has,
 * from this process with fallbacks for the ones missing, and launchd's default PATH, then the
 * karabiner_environment file. Without the file, PATH is launchd's default with Homebrew.
 */
export function karabinerEnvironment(path = karabinerEnvironmentPath): Record<string, string> {
  const base: Record<string, string> = {};
  for (const name of baseNames) {
    const value = process.env[name];
    if (value) base[name] = value;
  }
  // The runtime's os shim may lack a field, so each fallback may fail on its own.
  const fallbacks: [string, () => string | null | undefined][] = [
    ["HOME", () => homedir()],
    ["USER", () => userInfo().username],
    ["LOGNAME", () => base.USER],
    ["SHELL", () => attempt(() => userInfo().shell) || "/bin/zsh"],
    ["TMPDIR", () => tmpdir()],
  ];
  for (const [name, get] of fallbacks) {
    const value = base[name] || attempt(get);
    if (value) base[name] = value;
  }

  const text = attempt(() => readFileSync(path, "utf8"));
  base.PATH = text === undefined ? fallbackPath : launchdPath;
  return parseKarabinerEnvironment(text, base);
}

/**
 * Keeps the trigger log short: when it has more than `maxLines` lines, only the last `keep` stay. A
 * missing or unwritable log is left alone, since the log is a convenience. Returns whether it was cut.
 */
export function trimLog(path: string, maxLines = 1000, keep = 500): boolean {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return false;
  }
  const lines = text.split("\n");
  if (lines.at(-1) === "") lines.pop();
  if (lines.length <= maxLines) return false;
  try {
    writeFileSync(path, `${lines.slice(-keep).join("\n")}\n`);
    return true;
  } catch {
    return false;
  }
}

function attempt(get: () => string | null | undefined): string | undefined {
  try {
    return get() ?? undefined;
  } catch {
    return undefined;
  }
}

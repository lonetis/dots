import type { ScriptValue } from "./header";

/**
 * Reads the output of a `@values-from` command: one value per line, optionally followed by a tab
 * and its description. Tabs rather than spaces separate them, so a value may contain spaces.
 * Empty lines are skipped, and a repeated value keeps its first description.
 */
export function parseValuesOutput(output: string): ScriptValue[] {
  const values: ScriptValue[] = [];
  const seen = new Set<string>();
  for (const line of output.split(/\r?\n/)) {
    const tab = line.indexOf("\t");
    const value = (tab === -1 ? line : line.slice(0, tab)).trim();
    const description = tab === -1 ? "" : line.slice(tab + 1).trim();
    if (value && !seen.has(value)) {
      seen.add(value);
      values.push({ value, description: description || undefined });
    }
  }
  return values;
}

/** Listed values first, then the command's values that aren't listed already. */
export function mergeValues(listed: ScriptValue[], fromCommand: ScriptValue[]): ScriptValue[] {
  const known = new Set(listed.map(({ value }) => value));
  return [...listed, ...fromCommand.filter(({ value }) => !known.has(value))];
}

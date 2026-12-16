import type { ScriptArgument } from "./header";

/** Recently used values of one script, most recent first, by argument name. "" means skipped. */
export type ArgumentHistory = Record<string, string[]>;

const recentLimit = 5;

export type OptionKind = "typed" | "recent" | "skip" | "value";

export interface PickerOption {
  id: string;
  kind: OptionKind;
  value: string;
  title: string;
  subtitle?: string;
}

/**
 * The options of one argument step for the current search text: the typed text (when the argument
 * takes custom values), recently used values, "Skip" (when optional) and the declared values.
 * Recent values come first so that pressing ↵ on every step repeats the last run.
 */
export function pickerOptions(argument: ScriptArgument, recent: string[], search: string): PickerOption[] {
  const query = search.trim().toLowerCase();
  const matches = (value: string, description?: string) =>
    !query || value.toLowerCase().includes(query) || (description ?? "").toLowerCase().includes(query);
  const describe = (value: string) => argument.values.find((known) => known.value === value)?.description;

  const recentCount = argument.custom || argument.valuesCommand !== undefined ? recentLimit : 1;
  const usableRecent = recent.filter((value) => isAllowed(argument, value)).slice(0, recentCount);
  const options: PickerOption[] = [];

  if (search && argument.custom && !usableRecent.includes(search) && !describesValue(argument, search)) {
    options.push({ id: `typed:${search}`, kind: "typed", value: search, title: `Use “${search}”` });
  }

  for (const value of usableRecent) {
    if (value === "") {
      if (!query) options.push(skipOption("recent"));
    } else if (matches(value, describe(value))) {
      options.push({ id: `recent:${value}`, kind: "recent", value, title: value, subtitle: describe(value) });
    }
  }

  if (argument.optional && !query && !usableRecent.includes("")) {
    options.push(skipOption("skip"));
  }

  for (const { value, description } of argument.values) {
    if (!usableRecent.includes(value) && matches(value, description)) {
      options.push({ id: `value:${value}`, kind: "value", value, title: value, subtitle: description });
    }
  }
  return options;
}

function skipOption(kind: "recent" | "skip"): PickerOption {
  return { id: `${kind}:`, kind, value: "", title: "Skip", subtitle: "Leave it empty: the script uses its default" };
}

function describesValue(argument: ScriptArgument, value: string): boolean {
  return argument.values.some((known) => known.value === value);
}

/**
 * Whether a value can be passed to the argument: a listed value, a typed one, or "" to skip it.
 * Values from a command aren't known before it runs, so a remembered one is trusted.
 */
function isAllowed(argument: ScriptArgument, value: string): boolean {
  if (value === "") return argument.optional;
  return argument.custom || argument.valuesCommand !== undefined || describesValue(argument, value);
}

/** The values of the last run, or undefined when one is missing, no longer allowed or secret. */
export function lastArguments(argumentsOfScript: ScriptArgument[], history: ArgumentHistory): string[] | undefined {
  const values: string[] = [];
  for (const argument of argumentsOfScript) {
    const last = history[argument.name]?.[0];
    if (argument.secret || last === undefined || !isAllowed(argument, last)) {
      return undefined;
    }
    values.push(last);
  }
  return values;
}

/** Puts the values of a run in front of each argument's history; secrets are never kept. */
export function rememberValues(
  argumentsOfScript: ScriptArgument[],
  history: ArgumentHistory,
  values: string[],
): ArgumentHistory {
  const updated: ArgumentHistory = { ...history };
  argumentsOfScript.forEach((argument, index) => {
    if (argument.secret) {
      delete updated[argument.name];
      return;
    }
    const value = values[index] ?? "";
    const previous = (history[argument.name] ?? []).filter((existing) => existing !== value);
    updated[argument.name] = [value, ...previous].slice(0, recentLimit);
  });
  return updated;
}

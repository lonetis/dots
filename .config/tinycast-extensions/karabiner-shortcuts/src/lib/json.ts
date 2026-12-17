// Guards for values read from karabiner.json or the cache, which may hold anything that parses.

/** Whether a value is a JSON object: not null and not an array. */
export function isObject<T>(value: T): value is T & Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The strings of a list; anything else holds none. */
export function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

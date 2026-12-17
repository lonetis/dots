import { compactName } from "./apps";
import type { MemberNote, TitleParts } from "./types";

// Text heuristics over the descriptions in karabiner.json: titles cut from long descriptions,
// shared qualifiers, proper case, plurals, value ranges, variant notes and symbol names. They
// know nothing about a particular config.

/** A prefix such as "niri only: " that may qualify a description: at most three words before ": ". */
const qualifierPattern = /^([^\s:;,()]+(?: [^\s:;,()]+){0,2}): \S/;

/** Clause openers whose first comma ends the condition rather than the main clause. */
const openerPattern = /^(when|if|while|once|unless|until|after|before)\b/i;

/**
 * The description prefixes that qualify several descriptions, such as "niri only" and "niri".
 * A prefix counts only when at least two distinct descriptions share it, so a one-off "open
 * Safari: …" stays part of its title. The prefixes are lower case.
 */
export function findQualifiers(descriptions: string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const description of new Set(descriptions)) {
    const match = qualifierPattern.exec(description.trim());
    if (match) counts.set(match[1].toLowerCase(), (counts.get(match[1].toLowerCase()) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count >= 2).map(([prefix]) => prefix));
}

/**
 * Cuts a description into a readable title: the qualifier off, the first top-level "; "
 * clause, and if that is longer than maxLength, the text before the first top-level ", " or ": "
 * with three words before it (the first comma after when, if and the like ends a condition, so it
 * doesn't count); if still too long, without its " (…)" groups. Nothing is truncated: the UI does
 * that, and `full` keeps every word.
 */
export function shortTitle(description: string, qualifiers: Set<string>, maxLength = 64): TitleParts {
  const whole = description.trim();
  let text = whole;
  let qualifier: string | undefined;
  const prefix = qualifierPattern.exec(text);
  if (prefix && qualifiers.has(prefix[1].toLowerCase())) {
    qualifier = prefix[1];
    text = text.slice(prefix[1].length + 1).trimStart();
  }

  let cutAt: number | undefined;
  const semicolon = topLevelIndexes(text, ["; "])[0];
  if (semicolon !== undefined) cutAt = semicolon;
  let title = text.slice(0, cutAt);

  if (length(title) > maxLength) {
    let candidates = topLevelIndexes(title, [", ", ": "]);
    if (openerPattern.test(title)) {
      const firstComma = candidates.find((index) => title.startsWith(", ", index));
      candidates = candidates.filter((index) => index !== firstComma);
    }
    const comma = candidates.find((index) => wordCount(title.slice(0, index)) >= 3);
    if (comma !== undefined) {
      cutAt = comma;
      title = title.slice(0, comma);
    }
  }
  if (length(title) > maxLength) title = dropParentheses(title);

  const rest = cutAt === undefined ? "" : text.slice(cutAt).replace(/^[\s;:,.–—-]+/, "");
  const parts: TitleParts = { title: capitalize(title.trim()), rest, full: capitalize(whole) };
  if (qualifier !== undefined) parts.qualifier = qualifier;
  return parts;
}

/** The top-level "; " clauses of a description, for bullets in the detail. */
export function clauses(description: string): string[] {
  const text = description.trim();
  const parts: string[] = [];
  let start = 0;
  for (const index of topLevelIndexes(text, ["; "])) {
    parts.push(text.slice(start, index));
    start = index + 2;
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** Names with an unusual case that neither the apps nor the descriptions may spell out. */
const genericCase: Record<string, string> = {
  macos: "macOS",
  ios: "iOS",
  ipados: "iPadOS",
  watchos: "watchOS",
  tvos: "tvOS",
  visionos: "visionOS",
  github: "GitHub",
  gitlab: "GitLab",
  json: "JSON",
  yaml: "YAML",
  url: "URL",
  api: "API",
  cli: "CLI",
  ssh: "SSH",
  vpn: "VPN",
};

/**
 * A function that gives a rule-name word its proper case: the installed app whose name
 * matches without case and spaces ("omniwm" → OmniWM), else the most frequent spelling in the
 * descriptions that isn't all lower case, else a small table (macOS, GitHub, JSON), else only the
 * first letter upper-cased. A phrase is cased word by word unless an app matches it whole.
 */
export function makeCaser(corpus: string[], appNames: string[]): (word: string) => string {
  const apps = new Map<string, string>();
  for (const name of appNames) {
    if (!apps.has(compactName(name))) apps.set(compactName(name), name);
  }

  const spellings = new Map<string, Map<string, number>>();
  for (const text of corpus) {
    for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
      const spelling = match[0];
      const lower = spelling.toLowerCase();
      // A capital at the start of a sentence is grammar, not the word's spelling.
      if (spelling === lower || /^\s*$|[.!?]\s+$/.test(text.slice(0, match.index))) continue;
      const counts = spellings.get(lower) ?? new Map<string, number>();
      counts.set(spelling, (counts.get(spelling) ?? 0) + 1);
      spellings.set(lower, counts);
    }
  }

  function known(word: string): string | undefined {
    const lower = word.toLowerCase();
    const app = apps.get(compactName(word));
    if (app) return app;
    const counts = spellings.get(lower);
    if (counts) return [...counts].sort((a, b) => b[1] - a[1])[0][0];
    return genericCase[lower];
  }

  return (word: string) => {
    const whole = apps.get(compactName(word));
    if (whole) return whole;
    let first = true;
    return word.replace(/[\p{L}\p{N}]+/gu, (part) => {
      const cased = known(part) ?? (first ? capitalize(part) : part);
      first = false;
      return cased;
    });
  };
}

/**
 * Upper-cases the first letter. A first word that already mixes cases ("iOS", "macOS") is left
 * alone, since upper-casing it would misspell it.
 */
export function capitalize(text: string): string {
  const first = /^[^\s]*/.exec(text)?.[0] ?? "";
  if (/^.[^\p{Lu}]*\p{Lu}/u.test(first)) return text;
  const [head, ...tail] = [...text];
  return head === undefined ? text : head.toUpperCase() + tail.join("");
}

/** The text with its first character in lower case: "Opens Firefox" → "opens Firefox". */
export function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The message of a thrown value, for toasts and logs. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * The noun for a count, without the number: "app" for 1, else "apps". Words ending in s stay as
 * they are ("5 settings"), a consonant before y becomes "ies", x, z, ch and sh take "es".
 */
export function pluralize(noun: string, count: number): string {
  if (count === 1 || /s$/i.test(noun)) return noun;
  if (/[^aeiou]y$/i.test(noun)) return `${noun.slice(0, -1)}ies`;
  if (/(x|z|ch|sh)$/i.test(noun)) return `${noun}es`;
  return `${noun}s`;
}

/** The singular of a plural noun: "symbols" → "symbol", "categories" → "category"; "emoji" stays. */
export function singularize(noun: string): string {
  if (/[^aeiou]ies$/i.test(noun)) return `${noun.slice(0, -3)}y`;
  if (/(x|z|ch|sh|ss)es$/i.test(noun)) return noun.slice(0, -2);
  if (/(ss|us|sis)$/i.test(noun)) return noun;
  if (/s$/i.test(noun) && noun.length > 1) return noun.slice(0, -1);
  return noun;
}

/**
 * The values as a short list with runs of three or more consecutive numbers or same-case letters
 * as ranges: "1–9, 0, A–Z, Ä, Ö, Ü", "1–10". Other values are listed as they are.
 */
export function compressValues(values: string[]): string {
  const out: string[] = [];
  let run: string[] = [];
  let previous: number | undefined;
  let previousClass = "";

  function flush(): void {
    if (run.length >= 3) out.push(`${run[0]}–${run[run.length - 1]}`);
    else out.push(...run);
    run = [];
  }

  for (const value of values) {
    const ordinal = ordinalOf(value);
    if (ordinal && previous !== undefined && ordinal.kind === previousClass && ordinal.value === previous + 1) {
      run.push(value);
    } else {
      flush();
      run = [value];
    }
    previous = ordinal?.value;
    previousClass = ordinal?.kind ?? "";
  }
  flush();
  return out.join(", ");
}

function ordinalOf(value: string): { kind: string; value: number } | undefined {
  if (/^\d{1,9}$/.test(value)) return { kind: "number", value: Number(value) };
  const chars = [...value];
  if (chars.length === 1 && /\p{L}/u.test(value)) {
    const kind = value === value.toUpperCase() ? "upper" : value === value.toLowerCase() ? "lower" : "letter";
    return { kind, value: value.codePointAt(0)! };
  }
  return undefined;
}

/**
 * How a variant's description differs from its family's template filled in with its value: an
 * LCS over the words. At most 8 inserted and 2 deleted words make it `inserted`, with the
 * inserted words as the note ("pinned to the main display"); anything else `differs`.
 */
export function memberNote(filledTemplate: string, description: string): MemberNote {
  const a = filledTemplate.trim().split(/\s+/).filter(Boolean);
  const b = description.trim().split(/\s+/).filter(Boolean);
  const na = a.map(normalizeWord);
  const nb = b.map(normalizeWord);

  // lengths[i][j] is the LCS of a[i..] and b[j..].
  const lengths = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] = na[i] === nb[j] ? lengths[i + 1][j + 1] + 1 : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
  }
  const keptB = new Array<boolean>(b.length).fill(false);
  let deleted = 0;
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (na[i] === nb[j]) {
      keptB[j] = true;
      i++;
      j++;
    } else if (lengths[i + 1][j] >= lengths[i][j + 1]) {
      if (na[i]) deleted++;
      i++;
    } else {
      j++;
    }
  }
  for (; i < a.length; i++) if (na[i]) deleted++;

  const groups: string[][] = [];
  let inserted = 0;
  for (let k = 0; k < b.length; k++) {
    if (keptB[k]) continue;
    if (k === 0 || keptB[k - 1]) groups.push([]);
    groups[groups.length - 1].push(b[k]);
    if (nb[k]) inserted++;
  }
  if (inserted === 0 || inserted > 8 || deleted > 2) return { kind: "differs", description };
  const text = groups.map((group) => group.join(" ")).join(" … ");
  return { kind: "inserted", text: text.replace(/^[\s,;:.]+|[\s,;:.]+$/g, "") };
}

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/** Spoken names of the symbols that values and keys use, first the one the UI shows. */
const glyphTable: Record<string, string[]> = {
  "{": ["left curly brace", "opening brace"],
  "}": ["right curly brace", "closing brace"],
  "[": ["left square bracket", "opening bracket"],
  "]": ["right square bracket", "closing bracket"],
  "(": ["left parenthesis", "opening paren"],
  ")": ["right parenthesis", "closing paren"],
  "<": ["less than", "left angle bracket"],
  ">": ["greater than", "right angle bracket"],
  "|": ["pipe", "vertical bar"],
  "\\": ["backslash"],
  "/": ["slash"],
  "`": ["backtick", "grave accent"],
  "´": ["acute accent"],
  "^": ["caret", "circumflex"],
  "~": ["tilde"],
  "#": ["hash", "number sign"],
  "@": ["at sign"],
  $: ["dollar sign"],
  "%": ["percent sign"],
  "&": ["ampersand"],
  "*": ["asterisk", "star"],
  _: ["underscore"],
  "-": ["hyphen", "minus", "dash"],
  "+": ["plus"],
  "=": ["equals"],
  '"': ["double quote"],
  "'": ["single quote", "apostrophe"],
  ":": ["colon"],
  ";": ["semicolon"],
  ",": ["comma"],
  ".": ["period", "dot"],
  "!": ["exclamation mark"],
  "?": ["question mark"],
  "§": ["section sign"],
  "°": ["degree sign"],
  "€": ["euro sign"],
  "…": ["ellipsis"],
  "–": ["en dash"],
  "—": ["em dash"],
  "⌘": ["command", "cmd"],
  "⌥": ["option", "alt"],
  "⌃": ["control", "ctrl"],
  "⇧": ["shift"],
  "⇪": ["caps lock"],
  "←": ["left arrow"],
  "→": ["right arrow"],
  "↑": ["up arrow"],
  "↓": ["down arrow"],
  "⬅": ["left arrow"],
  "➡": ["right arrow"],
  "⬆": ["up arrow"],
  "⬇": ["down arrow"],
  "␣": ["space"],
  "⏎": ["return", "enter"],
  "⇥": ["tab"],
  "⎋": ["escape", "esc"],
  "⌫": ["backspace", "delete"],
  "⌦": ["forward delete"],
  "⇞": ["page up"],
  "⇟": ["page down"],
  "↖": ["home"],
  "↘": ["end"],
};

/**
 * The spoken names of the symbols in a short value, so search finds `{` by "brace" and `|` by
 * "pipe": the value's own entry, else the names of each of its glyphs (at most four). Empty for
 * words and other text.
 */
export function glyphNames(value: string): string[] {
  const text = value
    .normalize("NFC")
    .replace(/\u{FE0F}/gu, "")
    .trim();
  if (Object.hasOwn(glyphTable, text)) return [...glyphTable[text]];
  const parts = graphemes(text);
  if (parts.length === 0 || parts.length > 4) return [];
  return parts.flatMap((part) => (Object.hasOwn(glyphTable, part) ? glyphTable[part] : []));
}

/**
 * Splits a value such as "❤️ (heart)" into its glyph and label. Values that aren't a short glyph
 * followed by a parenthesized label come back whole as the glyph: "Firefox (beta)" isn't one.
 */
export function splitEmojiLabel(value: string): { glyph: string; label?: string } {
  const match = /^(\S+)\s+\(([^()]+)\)$/u.exec(value.trim());
  if (match && graphemes(match[1]).length <= 2 && !/[\p{L}\p{N}]{2,}/u.test(match[1])) {
    return { glyph: match[1], label: match[2] };
  }
  return { glyph: value };
}

/** Both runtimes, Node under vitest and the system JavaScriptCore Tinycast uses, have Intl.Segmenter. */
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The grapheme clusters of a text: what a reader counts as characters, so "🤷‍♂️" and "0️⃣" are one each. */
export function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (part) => part.segment);
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

/** Where the separators occur outside parentheses and double quotes, in order. */
function topLevelIndexes(text: string, separators: string[]): number[] {
  const indexes: number[] = [];
  let depth = 0;
  let quoted = false;
  let curly = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '"') quoted = !quoted;
    else if (char === "“") curly++;
    else if (char === "”") curly = Math.max(0, curly - 1);
    else if (!quoted && curly === 0 && char === "(") depth++;
    else if (!quoted && curly === 0 && char === ")") depth = Math.max(0, depth - 1);
    else if (
      depth === 0 &&
      !quoted &&
      curly === 0 &&
      separators.some((separator) => text.startsWith(separator, index))
    ) {
      indexes.push(index);
    }
  }
  return indexes;
}

/** Removes the top-level " (…)" groups. */
function dropParentheses(text: string): string {
  let out = "";
  let depth = 0;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === "(" && (depth > 0 || text[index - 1] === " ")) {
      if (depth === 0) out = out.replace(/ $/, "");
      depth++;
    } else if (char === ")" && depth > 0) {
      depth--;
    } else if (depth === 0) {
      out += char;
    }
  }
  return out;
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function length(text: string): number {
  return [...text].length;
}

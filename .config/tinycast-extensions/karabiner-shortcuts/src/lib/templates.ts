// Templates: a text with one value that may occur several times, inferred from two texts that differ
// only in that value.

import type { Template } from "./types";

/** Stands for the placeholder in a template's token list; descriptions and commands never contain it. */
export const placeholderToken = "\u0000";

/**
 * Word runs (combining marks included, so `1️⃣` stays one token), whitespace runs, and single symbols
 * with their trailing marks, joiners and variation selectors, which keeps emoji intact.
 */
const tokenPattern = /[\p{L}\p{N}\p{M}_]+|\s+|[^\p{L}\p{N}\p{M}_\s](?:\p{M}|\u200D|\uFE0F)*/gu;

/** What the grouping needs to know about a template, derived once from its parts. */
export interface TemplateInfo {
  /** The template's tokens, with placeholderToken where the value goes. */
  tokens: string[];
  /** The anchored regex: the first placeholder captures lazily, later ones must repeat it. */
  re: RegExp;
  /** Characters of fixed text, whitespace left out: what a family saves per extra member. */
  fixed: number;
  /** Every placeholder stands on its own: whitespace, a quote, = or the text's edge on both sides. */
  clean: boolean;
  /** Fixed tokens that are words. */
  words: number;
}

/** Limits on the templates pairTemplates proposes. */
export interface PairOptions {
  /** Whether a candidate value is acceptable; values that fail it never become a template. */
  valueOk?: (value: string) => boolean;
  /** How many non-whitespace tokens the value may grow by on each side. */
  backoff?: number;
}

// Templates are matched against every binding of a bucket, so their regex is compiled once per object.
const infos = new WeakMap<Template, TemplateInfo>();

/** Splits a text into the tokens templates are made of: words, whitespace runs and single symbols. */
export function tokenize(text: string): string[] {
  return text.match(tokenPattern) ?? [];
}

/** The identity of a template: its parts joined by the placeholder token. Equal keys mean equal templates. */
export function templateKey(template: Template): string {
  return template.parts.join(placeholderToken);
}

/** Builds a template from tokens in which placeholderToken marks each occurrence of the value. */
export function templateFromTokens(tokens: string[]): Template {
  const parts = [""];
  for (const token of tokens) {
    if (token === placeholderToken) {
      parts.push("");
    } else {
      parts[parts.length - 1] += token;
    }
  }
  const template = { parts };
  infos.set(template, describeTokens(tokens));
  return template;
}

/** The tokens, regex and scores of a template, computed on first use and cached for the object. */
export function templateInfo(template: Template): TemplateInfo {
  let info = infos.get(template);
  if (!info) {
    // Each part starts and ends at a token boundary of the text it came from, so tokenizing the
    // parts on their own gives back the original tokens.
    const tokens = template.parts.flatMap((part, index) =>
      index === 0 ? tokenize(part) : [placeholderToken, ...tokenize(part)],
    );
    info = describeTokens(tokens);
    infos.set(template, info);
  }
  return info;
}

/**
 * The value a text fills the template with, or null when it doesn't fit. Every occurrence must hold
 * the same value, and a value with whitespace at either end doesn't count.
 */
export function matchTemplate(template: Template, text: string): string | null {
  const match = templateInfo(template).re.exec(text);
  const value = match?.[1];
  return value && !/^\s|\s$/.test(value) ? value : null;
}

/** The template with a named placeholder in each slot: "focus the ‹app› window". */
export function renderTemplate(template: Template, name: string): string {
  return template.parts.join(`‹${name}›`);
}

/** The template with a value in each slot: the description of the member with that value. */
export function fillTemplate(template: Template, value: string): string {
  return template.parts.join(value);
}

/**
 * Whether a text can be the value of a description template: short (at most 5 words and 48
 * characters) and, with several words, free of sentence punctuation. This keeps templates that end
 * in the placeholder ("paste ‹›") from swallowing whole clauses ("paste the clipboard; strips it").
 */
export function descriptionValueOk(value: string): boolean {
  const words = value.split(/\s+/);
  if (value.length > 48 || words.length > 5) return false;
  return words.length === 1 || !/[;:,]\s|[;:,.]$/.test(value);
}

/** Whether a text can be the value of an action template: one line of at most 200 characters. */
export function actionValueOk(value: string): boolean {
  return value.length <= 200 && !value.includes("\n");
}

/**
 * The candidate templates for two texts that differ in one value, which may occur several times in
 * each. The value starts where the texts stop agreeing and ends where they agree again up to the
 * end. Backing off a few tokens on either side copes with values that share leading or trailing
 * words ("Google Chrome" and "Google Chrome Canary"), and the borders of the differing middle find a
 * value that is repeated ("show workspace 1 … if 1 was visible"). Each template must give back both
 * values and keep at least one word of fixed text.
 */
export function pairTemplates(a: string, b: string, options: PairOptions = {}): Template[] {
  const valueOk = options.valueOk ?? (() => true);
  const backoff = options.backoff ?? 4;
  const tokensA = tokenize(a);
  const tokensB = tokenize(b);
  let prefix = 0;
  while (prefix < tokensA.length && prefix < tokensB.length && tokensA[prefix] === tokensB[prefix]) {
    prefix++;
  }
  if (prefix === tokensA.length && prefix === tokensB.length) return [];
  let suffix = 0;
  while (
    suffix < tokensA.length - prefix &&
    suffix < tokensB.length - prefix &&
    tokensA[tokensA.length - 1 - suffix] === tokensB[tokensB.length - 1 - suffix]
  ) {
    suffix++;
  }

  const out = new Map<string, Template>();
  for (const start of backoffs(tokensA, prefix, -1, backoff)) {
    for (const endA of backoffs(tokensA, tokensA.length - suffix, 1, backoff)) {
      const tail = tokensA.length - endA;
      const middleA = tokensA.slice(start, tokensA.length - tail);
      const middleB = tokensB.slice(start, tokensB.length - tail);
      if (middleA.length === 0 || middleB.length === 0 || start + tail > tokensB.length) continue;
      for (const lengthA of borders(middleA)) {
        const valueA = middleA.slice(0, lengthA);
        if (!valueFits(valueA, valueOk)) continue;
        for (const lengthB of borders(middleB)) {
          const valueB = middleB.slice(0, lengthB);
          if (!valueFits(valueB, valueOk)) continue;
          const replacedA = replaceValue(middleA, valueA);
          const replacedB = replaceValue(middleB, valueB);
          if (replacedA.count !== replacedB.count || !sameTokens(replacedA.tokens, replacedB.tokens)) continue;
          const tokens = [...tokensA.slice(0, start), ...replacedA.tokens, ...tokensA.slice(tokensA.length - tail)];
          // The fixed part must say something.
          if (!tokens.some((token) => token !== placeholderToken && isWord(token))) continue;
          const template = templateFromTokens(tokens);
          if (matchTemplate(template, a) === valueA.join("") && matchTemplate(template, b) === valueB.join("")) {
            const key = templateKey(template);
            if (!out.has(key)) out.set(key, template);
          }
        }
      }
    }
  }
  return [...out.values()];
}

/** Whether a token is whitespace; whitespace runs are always tokens of their own. */
export function isSpaceToken(token: string): boolean {
  return /^\s/.test(token);
}

/** Whether a token is a word that starts with a letter or digit. */
export function isWord(token: string): boolean {
  return /^[\p{L}\p{N}]/u.test(token);
}

function describeTokens(tokens: string[]): TemplateInfo {
  let first = true;
  const source = tokens
    .map((token) => {
      if (token !== placeholderToken) return escapeRegExp(token);
      if (first) {
        first = false;
        return "([\\s\\S]+?)";
      }
      return "\\1";
    })
    .join("");
  const fixedTokens = tokens.filter((token) => token !== placeholderToken);
  const clean = tokens.every(
    (token, index) =>
      token !== placeholderToken ||
      ((index === 0 || /[\s'"=:/(]$/.test(tokens[index - 1])) &&
        (index === tokens.length - 1 || /^[\s'"),;:.]/.test(tokens[index + 1]))),
  );
  return {
    tokens,
    re: new RegExp(`^${source}$`, "u"),
    fixed: fixedTokens.filter((token) => !isSpaceToken(token)).join("").length,
    clean,
    words: fixedTokens.filter(isWord).length,
  };
}

/** Escapes the characters a `u` regex treats as syntax; every escape here is also valid in `u` mode. */
export function escapeRegExp(text: string): string {
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
}

function valueFits(value: string[], valueOk: (value: string) => boolean): boolean {
  return !isSpaceToken(value[0]) && !isSpaceToken(value[value.length - 1]) && valueOk(value.join(""));
}

function sameTokens(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((token, index) => token === b[index]);
}

/**
 * The lengths at which the first tokens equal the last ones, the whole array included, longest
 * first: where a value that both starts and ends the middle can end. KMP's failure function.
 */
function borders(tokens: string[]): number[] {
  const failure = new Array<number>(tokens.length).fill(0);
  for (let i = 1, k = 0; i < tokens.length; i++) {
    while (k > 0 && tokens[i] !== tokens[k]) {
      k = failure[k - 1];
    }
    if (tokens[i] === tokens[k]) k++;
    failure[i] = k;
  }
  const out = [tokens.length];
  for (let k = failure[tokens.length - 1]; k > 0; k = failure[k - 1]) out.push(k);
  return out;
}

/** Replaces every occurrence of the value, left to right without overlaps, by the placeholder. */
function replaceValue(tokens: string[], value: string[]): { tokens: string[]; count: number } {
  const out: string[] = [];
  let count = 0;
  for (let i = 0; i < tokens.length;) {
    if (startsWithAt(tokens, value, i)) {
      out.push(placeholderToken);
      i += value.length;
      count++;
    } else {
      out.push(tokens[i++]);
    }
  }
  return { tokens: out, count };
}

function startsWithAt(tokens: string[], value: string[], at: number): boolean {
  if (at + value.length > tokens.length) return false;
  for (let j = 0; j < value.length; j++) if (tokens[at + j] !== value[j]) return false;
  return true;
}

/** The start position and up to n positions before (or after, for the end) that aren't inside whitespace. */
function backoffs(tokens: string[], start: number, step: 1 | -1, n: number): number[] {
  const out = [start];
  for (let i = start; out.length <= n;) {
    i += step;
    if (i < 0 || i > tokens.length) break;
    const token = step < 0 ? tokens[i] : tokens[i - 1];
    if (token !== undefined && !isSpaceToken(token)) out.push(i);
  }
  return out;
}

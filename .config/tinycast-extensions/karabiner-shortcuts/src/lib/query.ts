import { comboParts } from "./format";
import { parseModifier, queryKey, queryModifier, sideBesideHyper } from "./keys";
import type { Combo, ComboQuery, Hyper, Layer, Layout, Modifier, ModifierKind, QueryKind } from "./types";

// Reads what was typed into the search field: a combo ("hyper f", "⌃⌥k", "cmd hyper 1"), a
// modifier set ("hyper ctrl"), a layer press ("space w", ". h"), a chord, a single key, modifiers
// with words ("hyper ⌘ firefox"), or plain text. Keys are read from the tokens as typed, since
// folding accents away would turn the German ä into a.

/** What the parser needs to know about the config; a Model is one. */
export interface QueryContext {
  layout: Layout;
  hyper?: Hyper;
  /** Every Hyper-like key, whose names stand for their modifiers ("meh f"); without it only `hyper`'s. */
  hypers?: Hyper[];
  layers: Layer[];
  /** Whether some binding is a chord outside a layer; only then are two keys a chord. */
  hasChords: boolean;
}

/** A term in the two forms text search compares: folded, and as typed (lower case, accents kept). */
export interface QueryTerm {
  folded: string;
  raw: string;
}

/** A parsed search query. */
export interface Query {
  raw: string;
  kind: QueryKind;
  combo?: ComboQuery;
  /** Every term. */
  terms: QueryTerm[];
  /**
   * The terms that aren't modifiers, keys or `hold`: the text part of a mixed query. They are the
   * same objects as in `terms`, so search can tell the other terms apart.
   */
  textTerms: QueryTerm[];
  /** The text part as typed, for a mixed answer's title: "Firefox". */
  text: string;
}

/** Characters whose compatibility decomposition is a space plus a mark: NFKD would turn them into a bare space. */
const spacingAccents = /([\u00A8\u00AF\u00B4\u00B8\u02D8-\u02DD])/;

/** Modifier glyphs, split off their neighbors even without spaces: "⌃⌥k" is ⌃, ⌥ and k. */
const modifierGlyphs = new Set(["⌘", "⌥", "⌃", "⇧", "✦", "⇪"]);

/** Words that give the next modifier a side; otherwise "left" and "right" are arrow keys. */
const sideWords = new Set(["l", "left", "r", "right"]);

/** Key names of two words, read as one key: "caps lock", "page up". */
const twoWordKeys: Record<string, string> = {
  "caps lock": "caps_lock",
  "page up": "page_up",
  "page down": "page_down",
  "forward delete": "delete_forward",
  "left arrow": "left_arrow",
  "right arrow": "right_arrow",
  "up arrow": "up_arrow",
  "down arrow": "down_arrow",
};

const hyperKinds: ModifierKind[] = ["control", "option", "shift", "command"];

interface Token {
  /** As typed, NFC. */
  text: string;
  /** Lower case, U+FE0F removed: what keys and modifiers are read from. */
  raw: string;
  /** The whitespace-separated chunk it came from, so a side word covers a glued run ("right ⌥⌘"). */
  chunk: number;
  /** The key code it names, if any. */
  key?: string;
  /** The words it stands for in text search; two for a two-word key name. */
  words: string[];
}

/**
 * Folds text for comparison: compatibility decomposition (NFKD), combining marks and U+FE0F
 * removed, lower case. "Ä" and "ä" become "a", "0️⃣" becomes "0". A spacing accent such as "´",
 * which NFKD would reduce to a space, is kept as it is, since it is a key on German keyboards.
 */
export function normalize(text: string): string {
  return text
    .split(spacingAccents)
    .map((part, index) => (index % 2 === 1 ? part : part.normalize("NFKD").replace(/[\p{M}\uFE0F]/gu, "")))
    .join("")
    .toLowerCase();
}

/**
 * Parses a search query. Modifiers count only at the start, so "mission control" stays text
 * while "command palette" is modifiers with words. The kinds, in this order: `combo` (modifiers and
 * one key), `mods` (modifiers only), `layer` (a layer's trigger key and a key, or `hold` and the
 * trigger key alone), `chord` (two keys, only when the config has chords), `key` (one key),
 * `mixed` (modifiers, or `hold` and a layer key, before words) and `text`. A combo's `canonical`
 * is the combo as comboParts writes it, so a copied "Hyper ⌘ F" reads back as the same combo.
 */
export function parseQuery(raw: string, ctx: QueryContext): Query {
  const hypers = ctx.hypers ?? (ctx.hyper ? [ctx.hyper] : []);
  const hyperWords = new Set(["✦", "hyper", ...hypers.map((key) => key.name.toLowerCase())]);
  const isModifierWord = (token: string) => hyperWords.has(token) || queryModifier(token) !== undefined;
  const tokens = mergeKeyNames(tokenize(raw, isModifierWord), ctx.layout);
  const formsOf = new Map(
    tokens.map((token) => [
      token,
      token.words.map((word) => ({ folded: normalize(word), raw: word })).filter((form) => form.folded),
    ]),
  );
  const terms = tokens.flatMap((token) => formsOf.get(token)!);
  const result = (kind: QueryKind, combo?: ComboQuery, textTokens: Token[] = []): Query => ({
    raw,
    kind,
    ...(combo ? { combo } : {}),
    terms,
    textTerms: kind === "text" ? terms : textTokens.flatMap((token) => formsOf.get(token)!),
    text: (kind === "text" ? tokens : textTokens).map((token) => token.text).join(" "),
  });
  if (tokens.length === 0) return result("empty");

  // The leading modifiers: Hyper, modifier words and glyphs, sides, and `hold`.
  let hyper = false;
  let hold = false;
  const modifiers: Modifier[] = [];
  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index];
    if (token.raw === "hold") {
      hold = true;
      index++;
      continue;
    }
    // A Hyper-like key's name: the primary one is Hyper, any other stands for its modifiers.
    const named = hyperNamed(tokens, index, hypers);
    if (named) {
      if (named.key === ctx.hyper) hyper = true;
      else modifiers.push(...named.key.modifiers.flatMap((name) => parseModifier(name) ?? []));
      index += named.length;
      continue;
    }
    if (token.raw === "✦" || token.raw === "hyper") {
      // ✦ is the primary key's glyph; "hyper" without a key named so means its usual four modifiers.
      if (ctx.hyper && token.raw === "✦") hyper = true;
      else modifiers.push(...hyperKinds.map((kind): Modifier => ({ kind, side: "any" })));
      index++;
      continue;
    }
    // The Hyper key's own name ("caps", "⇪") stands for Hyper only before another token; alone it is the key.
    if (ctx.hyper && token.key === ctx.hyper.key && index < tokens.length - 1) {
      hyper = true;
      index++;
      continue;
    }
    if (sideWords.has(token.raw)) {
      const next = tokens[index + 1];
      const nextModifier = next ? queryModifier(next.raw) : undefined;
      if (!next || !nextModifier || nextModifier.side) break;
      // The side covers the modifiers glued together after it: "right ⌥⌘" is right ⌥ and right ⌘.
      const side = token.raw.startsWith("l") ? "left" : "right";
      index++;
      while (index < tokens.length && tokens[index].chunk === next.chunk) {
        const modifier = queryModifier(tokens[index].raw);
        if (!modifier || modifier.side) break;
        modifiers.push({ kind: modifier.kind, side: modifier.kind === "fn" ? "any" : side });
        index++;
      }
      continue;
    }
    const modifier = queryModifier(token.raw);
    if (!modifier) break;
    modifiers.push({ kind: modifier.kind, side: modifier.side ?? "any" });
    index++;
  }

  const unique = uniqueModifiers(modifiers);
  // All of Hyper's kinds named without sides are Hyper: "⌃⌥⇧⌘ F" reads back as "Hyper F".
  if (ctx.hyper && !hyper && foldsIntoHyper(unique, ctx.hyper)) {
    hyper = true;
    const kinds = hyperKindsOf(ctx.hyper);
    unique.splice(0, unique.length, ...unique.filter((m) => !(m.side === "any" && kinds.has(m.kind))));
  }

  const rest = tokens.slice(index);
  const hasModifiers = hyper || unique.length > 0;
  const layerOf = (code: string | undefined) =>
    code === undefined ? undefined : ctx.layers.find((layer) => layer.keys.includes(code));
  const make = (parts: Omit<ComboQuery, "canonical" | "hyper" | "modifiers">, withModifiers = true): ComboQuery => {
    const combo: Omit<ComboQuery, "canonical"> = {
      hyper: withModifiers && hyper,
      modifiers: withModifiers ? unique : [],
      ...parts,
    };
    return { ...combo, canonical: canonicalText(combo, ctx) };
  };

  if (rest.length === 0) {
    return hasModifiers ? result("mods", make({})) : result("text");
  }
  // A modifier word past the leading modifiers names no key: "space fn" is words, not hold ␣ and fn.
  const allKeys = rest.every((token) => token.key !== undefined && !isModifierWord(token.raw));
  if (rest.length === 1 && allKeys) {
    const key = rest[0].key!;
    if (hasModifiers) return result("combo", make({ key }));
    if (hold && layerOf(key)) return result("layer", make({ layerKey: key }, false));
    if (!hold) return result("key", make({ key }, false));
    return result("text");
  }
  if (rest.length === 2 && allKeys && !hasModifiers) {
    const [first, second] = [rest[0].key!, rest[1].key!];
    if (layerOf(first)) return result("layer", make({ layerKey: first, key: second }, false));
    if (ctx.hasChords && !hold) return result("chord", make({ chord: [first, second] }, false));
    return result("text");
  }
  if (hasModifiers) return result("mixed", make({}), rest);
  if (hold && rest.length >= 2 && layerOf(rest[0].key)) {
    return result("mixed", make({ layerKey: rest[0].key! }, false), rest.slice(1));
  }
  return result("text");
}

/**
 * Splits a query into tokens: on whitespace and `+` (a `+` standing alone at the end is the plus
 * key), modifier glyphs off their neighbors keeping a glued side ("r⌘1" is r⌘ and 1), and `-` only
 * right after a modifier word ("cmd-shift-4"), so a lone "-" stays the minus key.
 */
function tokenize(raw: string, isModifierWord: (token: string) => boolean): Token[] {
  const chunks = raw
    .normalize("NFC")
    .replace(/\uFE0F/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const tokens: Token[] = [];
  chunks.forEach((chunk, index) => {
    for (const piece of splitPlus(chunk, index === chunks.length - 1)) {
      for (const glyphPiece of splitGlyphs(piece)) {
        for (const text of splitDash(glyphPiece, isModifierWord)) {
          const lower = text.toLowerCase();
          // A family's copied shortcut names its placeholder in guillemets: "Hyper ⌥⌘ ‹workspace›".
          const word = lower.replace(/[‹›]/g, "");
          tokens.push({ text, raw: lower, chunk: index, words: word ? [word] : [] });
        }
      }
    }
  });
  return tokens;
}

function splitPlus(chunk: string, last: boolean): string[] {
  if (chunk === "+") return last ? ["+"] : [];
  // "hyper+⌘++" ends in the plus key.
  if (chunk.endsWith("++")) return [...chunk.slice(0, -2).split("+").filter(Boolean), "+"];
  return chunk.split("+").filter(Boolean);
}

function splitGlyphs(piece: string): string[] {
  const out: string[] = [];
  let buffer = "";
  for (const char of piece) {
    if (!modifierGlyphs.has(char)) {
      buffer += char;
      continue;
    }
    if (sideWords.has(buffer.toLowerCase())) {
      out.push(buffer + char);
    } else {
      if (buffer) out.push(buffer);
      out.push(char);
    }
    buffer = "";
  }
  if (buffer) out.push(buffer);
  return out;
}

function splitDash(piece: string, isModifierWord: (token: string) => boolean): string[] {
  const out: string[] = [];
  let rest = piece;
  for (;;) {
    const match = /^([^-]+)-(.*)$/.exec(rest);
    if (!match || !isModifierWord(match[1].toLowerCase())) break;
    out.push(match[1]);
    rest = match[2];
    // "cmd-" while typing: the dash only separates.
    if (!rest) return out;
  }
  out.push(rest);
  return out;
}

/** Reads each token's key and joins two-word key names into one token that keeps both words. */
function mergeKeyNames(tokens: Token[], layout: Layout): Token[] {
  const out: Token[] = [];
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const next = tokens[index + 1];
    const pair = next ? twoWordKeys[`${token.raw} ${next.raw}`] : undefined;
    if (next && pair) {
      out.push({
        text: `${token.text} ${next.text}`,
        raw: `${token.raw} ${next.raw}`,
        chunk: token.chunk,
        key: pair,
        words: [token.raw, next.raw],
      });
      index++;
      continue;
    }
    const key = queryKey(token.text, layout);
    out.push(key === undefined ? token : { ...token, key });
  }
  return out;
}

/** The Hyper-like key whose name starts at this token, and how many tokens it takes ("super hyper": 2). */
function hyperNamed(tokens: Token[], index: number, hypers: Hyper[]): { key: Hyper; length: number } | undefined {
  for (const key of hypers) {
    const words = key.name.toLowerCase().split(/\s+/);
    if (words.every((word, offset) => tokens[index + offset]?.raw === word)) return { key, length: words.length };
  }
  return undefined;
}

function uniqueModifiers(modifiers: Modifier[]): Modifier[] {
  const seen = new Set<string>();
  return modifiers.filter((modifier) => {
    const key = `${modifier.side}_${modifier.kind}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hyperKindsOf(hyper: Hyper): Set<ModifierKind> {
  return new Set(hyper.modifiers.flatMap((name) => parseModifier(name)?.kind ?? []));
}

function foldsIntoHyper(modifiers: Modifier[], hyper: Hyper): boolean {
  const kinds = hyperKindsOf(hyper);
  const named = new Set(modifiers.filter((m) => m.side === "any").map((m) => m.kind));
  return kinds.size > 0 && [...kinds].every((kind) => named.has(kind));
}

/**
 * The Combo a combo query stands for, as a binding would hold it, so it is written, colored, mapped
 * and turned into Karabiner JSON like one: Hyper's own modifiers, then the extra ones. A side-less
 * modifier that Hyper holds on one side gets the other side ("cmd hyper 1" is Hyper plus left ⌘, as
 * pressesFor reads it); any other side-less one stays side-less, which Karabiner reads as either side.
 */
export function queryCombo(q: Omit<ComboQuery, "canonical">, ctx: { hyper?: Hyper; layers: Layer[] }): Combo {
  const hyper = q.hyper ? ctx.hyper : undefined;
  const mandatory = hyper ? [...hyper.modifiers] : [];
  for (const modifier of q.modifiers) {
    const name = karabinerName(modifier, hyper);
    if (name && !mandatory.includes(name)) mandatory.push(name);
  }
  const layer = q.layerKey === undefined ? undefined : ctx.layers.find((l) => l.keys.includes(q.layerKey!));
  const key: Combo["key"] = q.chord
    ? { type: "simultaneous", codes: q.chord }
    : q.key !== undefined
      ? { type: "key_code", code: q.key }
      : { type: "none", reason: "no key" };
  return { key, mandatory, optional: [], ...(layer ? { layer } : {}) };
}

/**
 * The combo as comboParts writes it: "Hyper ⌘ 1", "right ⌥⌘ 0", "hold S 1", "J + K", the key alone
 * ("F"), or the modifiers alone for a query without a key ("Hyper ⌃", "hold S").
 */
function canonicalText(q: Omit<ComboQuery, "canonical">, ctx: QueryContext): string {
  const combo = queryCombo(q, ctx);
  const parts = comboParts(combo, { layout: ctx.layout, hyper: ctx.hyper, hypers: ctx.hypers });
  return combo.key.type === "none" ? parts.modifiers : parts.text;
}

/** The Karabiner name a query modifier is written with; undefined when Hyper already holds it on both sides. */
function karabinerName(modifier: Modifier, hyper?: Hyper): string | undefined {
  const { kind } = modifier;
  if (kind === "fn" || kind === "caps_lock") return kind;
  const side = sideBesideHyper(modifier, hyper);
  if (side === "held") return undefined;
  return side === "any" ? kind : `${side}_${kind}`;
}

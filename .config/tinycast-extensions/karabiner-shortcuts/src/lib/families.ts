// Families: bindings of one rule whose descriptions differ only in one value ("focus the Firefox
// window", "focus the Safari window") become one family with a placeholder. The thresholds are
// generic, about how descriptions are written, and nothing in here knows a particular config.

import { fnv1a } from "./hash";
import { isObject } from "./json";
import { keyLabel } from "./keys";
import {
  actionValueOk,
  descriptionValueOk,
  escapeRegExp,
  fillTemplate,
  isSpaceToken,
  isWord,
  matchTemplate,
  pairTemplates,
  placeholderToken,
  templateInfo,
  templateKey,
} from "./templates";
import { splitRuleName } from "./sections";
import { memberNote, pluralize, singularize } from "./text";
import type { AppIndex, Binding, Family, KeyRelation, Layout, Member, MemberNote, Rule, Template } from "./types";

/** How groupBindings groups: the labels and apps it names placeholders with, and its thresholds. */
export interface GroupOptions {
  layout: Layout;
  apps: AppIndex;
  /** False: every binding is a single (the Group Similar Shortcuts preference). */
  enabled: boolean;
  /** The fewest members a family has; 2 only adds pairs such as up/down that read worse as one row. */
  minSize: number;
  /** Buckets with more bindings skip pairs a candidate already covers, which keeps huge configs fast. */
  skipCoveredAbove: number;
}

/** Every binding exactly once: in a family or as a single. */
export interface Grouping {
  /** In the source order of their first member, so by rule and then by position within it. */
  families: Omit<Family, "sectionId">[];
  /** In source order. */
  singles: Binding[];
}

/** What placeholderName needs beside the family: the apps and the family's share of its rule. */
export interface PlaceholderContext {
  apps: AppIndex;
  /** The rule's topic: the rule name after an "area:" or "area - " head, else the whole name. */
  ruleTopic?: string;
  /** The share of the rule's bindings that are members of the family. */
  ruleCoverage: number;
}

/** A binding in a bucket, with its position in the input so families and singles keep source order. */
interface Item {
  binding: Binding;
  position: number;
}

interface Candidate {
  template: Template;
  /** The value of every item of the bucket that fits the template, by item index. */
  values: Map<number, string>;
}

interface DraftMember {
  item: Item;
  value: string;
  actionValue?: string;
}

interface Draft {
  template: Template;
  members: DraftMember[];
  variants: DraftMember[];
  actionTemplate?: Template;
}

/**
 * The version of the serialized grouping, bumped whenever its shape changes. It is part of the
 * grouping cache key and of the serialized text, so an old cache entry is ignored instead of misread.
 */
export const groupingFormat = 1;

/** An emoji anywhere in a value: a pictograph, a keycap such as 0️⃣ or a flag. */
const emojiPattern = /\p{Extended_Pictographic}|\u{20E3}|\p{Regional_Indicator}/u;

/** Words that never name a value's type, however they sit next to the placeholder. */
const stopwords = new Set(
  "the a an of to in on at by for from with and or as into its it this that when while then if is".split(" "),
);

/**
 * Groups bindings into families and singles. A bucket is a rule plus its layer plus the shape of its
 * other conditions (types and variable names, not values); the modifiers are deliberately not part of
 * it, so a family split across modifiers stays one family whose members carry their own trigger.
 * Families come from the descriptions; the actions then confirm them and pull in exceptions whose
 * description names the value (pinned workspaces) as variants. Every binding ends up in exactly one
 * family or in the singles.
 */
export function groupBindings(bindings: Binding[], rules: Rule[], options: GroupOptions): Grouping {
  if (!options.enabled) return { families: [], singles: [...bindings] };

  const buckets = new Map<string, Item[]>();
  bindings.forEach((binding, position) => {
    const key = JSON.stringify([
      binding.source,
      binding.device ?? null,
      binding.ruleIndex,
      binding.combo.layer?.variable ?? null,
      binding.conditions.map((condition) => [condition.type, condition.name ?? null]),
    ]);
    const bucket = buckets.get(key);
    if (bucket) {
      bucket.push({ binding, position });
    } else {
      buckets.set(key, [{ binding, position }]);
    }
  });

  const perRule = new Map<string, number>();
  for (const binding of bindings) {
    const key = ruleKey(binding);
    perRule.set(key, (perRule.get(key) ?? 0) + 1);
  }

  const drafts: Draft[] = [];
  const grouped = new Set<number>();
  for (const items of buckets.values()) {
    const cover = coverBucket(items, options.minSize, items.length > options.skipCoveredAbove);
    let rest = cover.rest;
    for (const draft of cover.families) rest = attachVariants(draft, rest);
    for (const draft of cover.families) {
      drafts.push(draft);
      for (const member of [...draft.members, ...draft.variants]) grouped.add(member.item.position);
    }
  }

  const usedIds = new Set<string>();
  const families = drafts
    .map((draft) => {
      const all = [...draft.members, ...draft.variants].sort((x, y) => x.item.position - y.item.position);
      return { draft, all, first: all[0].item.position };
    })
    // Bindings come in source order, so this is by rule and then by position within it.
    .sort((x, y) => x.first - y.first)
    .map(({ draft, all }) => {
      const binding = all[0].item.binding;
      const variants = new Set(draft.variants);
      const members: Member[] = all.map((member) => toMember(member, variants.has(member), draft.template));
      const relation = keyRelation(members, options.layout);
      const table = templateInfo(draft.template).words <= 2;
      const placeholder = placeholderName(
        { template: draft.template, members, keyRelation: relation, table },
        {
          apps: options.apps,
          // The same topic the rule's section title uses ("Simlayer - emoji" → "emoji").
          ruleTopic: splitRuleName(rules[binding.ruleIndex]?.description ?? binding.ruleName).topic,
          ruleCoverage: all.length / (perRule.get(ruleKey(binding)) ?? all.length),
        },
      );
      const family: Omit<Family, "sectionId"> = {
        id: uniqueId(familyId(binding.ruleName, templateKey(draft.template)), usedIds),
        ruleIndex: binding.ruleIndex,
        template: draft.template,
        ...(draft.actionTemplate ? { actionTemplate: draft.actionTemplate } : {}),
        placeholder,
        plural: pluralize(placeholder, 2),
        keyRelation: relation,
        table,
        members,
      };
      return family;
    });

  return { families, singles: bindings.filter((_, position) => !grouped.has(position)) };
}

/** A family's id: the hash of its rule name and template, independent of indexes so it keys the last used value. */
export function familyId(ruleName: string, templateKey: string): string {
  return fnv1a(`${ruleName}\u0000${templateKey}`);
}

/**
 * How a family's values relate to its keys' labels: "identical" when every value is its key's label
 * (workspace 7 on 7), "mostly" from 80 % (scratchpad 10 on 0), else "unrelated" (apps).
 */
export function keyRelation(members: Member[], layout: Layout): KeyRelation {
  const same = members.filter((member) => {
    const key = member.binding.combo.key;
    return "code" in key && keyLabel(key.code, layout).toLowerCase() === member.value.toLowerCase();
  }).length;
  if (same === members.length) return "identical";
  return same >= 0.8 * members.length ? "mostly" : "unrelated";
}

/**
 * A name for a family's placeholder, from the strongest signal down: "app" when most values are
 * installed apps or most action values their bundle IDs; the noun before identifier-like values
 * ("workspace 7"); the noun after "the ‹›" ("the ‹Sound› settings"); "app" when the members differ
 * in their frontmost app; "key" when the values are the keys; for a table that is most of a rule
 * whose topic is one plural noun, the singular topic ("symbols" → "symbol"); else "value".
 */
export function placeholderName(
  family: { template: Template; members: Member[]; keyRelation: KeyRelation; table: boolean },
  context: PlaceholderContext,
): string {
  const { members } = family;
  const { apps } = context;
  if (members.filter((member) => apps.byName.has(member.value)).length >= 0.6 * members.length) return "app";
  // The action value equals the value when actionValue is left out.
  const actionValues = members.filter((member) => !member.variant).map((member) => member.actionValue ?? member.value);
  if (
    actionValues.length > 0 &&
    actionValues.filter((value) => apps.byBundleId.has(value)).length >= 0.6 * actionValues.length
  ) {
    return "app";
  }

  // Digits or up to 3 capitals: the noun before them names their type. Not for words like "left",
  // whose noun before is no type ("the window left").
  const idLike = members.filter((member) => /^(\d+|\p{Lu}{1,3})$/u.test(member.value)).length >= 0.8 * members.length;
  // Neighbors are the tokens right before and after the placeholder, across whitespace only: "the
  // ‹left›, dwindle" has no noun after it.
  const tokens = templateInfo(family.template).tokens.filter((token) => !isSpaceToken(token));
  const firstWord = tokens.findIndex(isWord);
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index] !== placeholderToken) continue;
    const before = tokens[index - 1];
    const after = tokens[index + 1];
    // The first word is the description's verb, never the value's type.
    if (idLike && index - 1 !== firstWord && isNoun(before)) return before.toLowerCase();
    if (!idLike && before !== undefined && /^(the|a|an)$/i.test(before) && isNoun(after)) return after.toLowerCase();
  }

  const frontmost = members
    .filter((member) => !member.variant)
    .flatMap((member) => member.binding.contexts.flat())
    .filter((condition) => condition.type.startsWith("frontmost_application"));
  if (frontmost.length > 0 && new Set(frontmost.map((c) => JSON.stringify(c.bundle_identifiers))).size > 1) {
    return "app";
  }

  if (family.keyRelation === "identical") return "key";
  const topic = context.ruleTopic?.trim().toLowerCase();
  if (family.table && context.ruleCoverage >= 0.8 && topic && /^\p{L}+$/u.test(topic)) {
    // Only a plural noun names the values ("symbols" → symbol); "navigation" or "nav" doesn't. Emoji
    // is its own plural, so it counts when the values are emoji (keycaps and flags included).
    const singular = singularize(topic);
    if (singular !== topic || members.every((member) => emojiPattern.test(member.value))) return singular;
  }
  return "value";
}

/**
 * The grouping as JSON for the cache: bindings by id, so it can only be read back against bindings
 * from the same file, profile and settings.
 */
export function serializeGrouping(grouping: Grouping): string {
  const families: SerializedFamily[] = grouping.families.map((family) => ({
    id: family.id,
    ruleIndex: family.ruleIndex,
    template: family.template.parts,
    ...(family.actionTemplate ? { actionTemplate: family.actionTemplate.parts } : {}),
    placeholder: family.placeholder,
    plural: family.plural,
    keyRelation: family.keyRelation,
    table: family.table,
    members: family.members.map((member) => ({
      id: member.binding.id,
      value: member.value,
      ...(member.actionValue !== undefined ? { actionValue: member.actionValue } : {}),
      variant: member.variant,
      ...(member.note ? { note: member.note } : {}),
    })),
  }));
  const data: SerializedGrouping = {
    version: groupingFormat,
    families,
    singles: grouping.singles.map((binding) => binding.id),
  };
  return JSON.stringify(data);
}

/**
 * Reads a serialized grouping back. Undefined when the text is malformed, from another version, names
 * a binding that byId lacks, or doesn't hold every binding of byId exactly once: then the caller
 * groups again instead of showing a grouping that lost or doubled a binding.
 */
export function deserializeGrouping(text: string, byId: Map<string, Binding>): Grouping | undefined {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!isObject(data) || data.version !== groupingFormat) return undefined;
  if (!Array.isArray(data.families) || !Array.isArray(data.singles)) return undefined;

  const seen = new Set<string>();
  const lookup = (id: unknown): Binding | undefined => {
    if (typeof id !== "string" || seen.has(id)) return undefined;
    seen.add(id);
    return byId.get(id);
  };

  const families: Omit<Family, "sectionId">[] = [];
  for (const raw of data.families) {
    const family = readFamily(raw, lookup);
    if (!family) return undefined;
    families.push(family);
  }
  const singles: Binding[] = [];
  for (const id of data.singles) {
    const binding = lookup(id);
    if (!binding) return undefined;
    singles.push(binding);
  }
  return seen.size === byId.size ? { families, singles } : undefined;
}

interface SerializedMember {
  id: string;
  value: string;
  actionValue?: string;
  variant: boolean;
  note?: MemberNote;
}

interface SerializedFamily {
  id: string;
  ruleIndex: number;
  template: string[];
  actionTemplate?: string[];
  placeholder: string;
  plural: string;
  keyRelation: KeyRelation;
  table: boolean;
  members: SerializedMember[];
}

interface SerializedGrouping {
  version: number;
  families: SerializedFamily[];
  singles: string[];
}

function readFamily(raw: unknown, lookup: (id: unknown) => Binding | undefined): Omit<Family, "sectionId"> | undefined {
  if (!isObject(raw) || !Array.isArray(raw.members)) return undefined;
  const template = readTemplate(raw.template);
  const actionTemplate = raw.actionTemplate === undefined ? undefined : readTemplate(raw.actionTemplate);
  if (
    typeof raw.id !== "string" ||
    typeof raw.ruleIndex !== "number" ||
    !template ||
    (raw.actionTemplate !== undefined && !actionTemplate) ||
    typeof raw.placeholder !== "string" ||
    typeof raw.plural !== "string" ||
    !isKeyRelation(raw.keyRelation) ||
    typeof raw.table !== "boolean"
  ) {
    return undefined;
  }
  const members: Member[] = [];
  for (const item of raw.members) {
    if (!isObject(item) || typeof item.value !== "string" || typeof item.variant !== "boolean") return undefined;
    if (item.actionValue !== undefined && typeof item.actionValue !== "string") return undefined;
    const note = item.note === undefined ? undefined : readNote(item.note);
    if (item.note !== undefined && !note) return undefined;
    const binding = lookup(item.id);
    if (!binding) return undefined;
    members.push({
      binding,
      value: item.value,
      ...(item.actionValue !== undefined ? { actionValue: item.actionValue } : {}),
      variant: item.variant,
      ...(note ? { note } : {}),
    });
  }
  if (members.length === 0) return undefined;
  return {
    id: raw.id,
    ruleIndex: raw.ruleIndex,
    template,
    ...(actionTemplate ? { actionTemplate } : {}),
    placeholder: raw.placeholder,
    plural: raw.plural,
    keyRelation: raw.keyRelation,
    table: raw.table,
    members,
  };
}

function readTemplate(raw: unknown): Template | undefined {
  return Array.isArray(raw) && raw.length >= 2 && raw.every((part) => typeof part === "string")
    ? { parts: raw }
    : undefined;
}

function readNote(raw: unknown): MemberNote | undefined {
  if (!isObject(raw)) return undefined;
  if (raw.kind === "inserted" && typeof raw.text === "string") return { kind: "inserted", text: raw.text };
  if (raw.kind === "differs" && typeof raw.description === "string") {
    return { kind: "differs", description: raw.description };
  }
  return undefined;
}

function isKeyRelation(value: unknown): value is KeyRelation {
  return value === "identical" || value === "mostly" || value === "unrelated";
}

/**
 * Greedy template cover of one bucket. Candidate templates come from every pair of descriptions; the
 * one that saves the most text wins, unless more specific templates inside it do better, until no
 * template covers minSize unassigned bindings.
 */
function coverBucket(items: Item[], minSize: number, skipCovered: boolean): { families: Draft[]; rest: Item[] } {
  const candidates = new Map<string, Candidate>();
  const covered = (i: number, j: number) => {
    for (const candidate of candidates.values()) if (candidate.values.has(i) && candidate.values.has(j)) return true;
    return false;
  };
  for (let i = 0; i < items.length; i++) {
    const a = items[i].binding.description;
    if (!a) continue;
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j].binding.description;
      if (!b || (skipCovered && covered(i, j))) continue;
      for (const template of pairTemplates(a, b, { valueOk: descriptionValueOk })) {
        const key = templateKey(template);
        if (candidates.has(key)) continue;
        const values = new Map<number, string>();
        items.forEach((item, k) => {
          const value = item.binding.description ? matchTemplate(template, item.binding.description) : null;
          if (value && descriptionValueOk(value)) values.set(k, value);
        });
        // A value at the very start holds the description's verb when it has several words ("search
        // the cloned repositories"): no family.
        let words = 0;
        for (const value of values.values()) words += value.split(/\s+/).length;
        const startsWithValue =
          templateInfo(template).tokens.find((token) => !isSpaceToken(token)) === placeholderToken;
        if (startsWithValue && words / Math.max(1, values.size) > 2) continue;
        candidates.set(key, { template, values });
      }
    }
  }

  const assigned = new Set<number>();
  const families: Draft[] = [];
  const own = (candidate: Candidate) => [...candidate.values.keys()].filter((k) => !assigned.has(k));
  const fixed = (candidate: Candidate) => templateInfo(candidate.template).fixed;
  const clean = (candidate: Candidate) => templateInfo(candidate.template).clean;
  // What a family saves: its fixed text is read once instead of once per member.
  const saving = (candidate: Candidate) => (own(candidate).length - 1) * fixed(candidate);
  const take = (candidate: Candidate) => {
    const keys = own(candidate);
    const members = keys.map((k) => ({ item: items[k], value: candidate.values.get(k) as string }));
    for (const k of keys) assigned.add(k);
    families.push({ template: candidate.template, members, variants: [] });
  };

  for (;;) {
    let best: Candidate | undefined;
    for (const candidate of candidates.values()) {
      const size = own(candidate).length;
      if (size < minSize) continue;
      if (!best) {
        best = candidate;
        continue;
      }
      const gain = saving(candidate) - saving(best);
      const bestSize = own(best).length;
      if (gain > 0 || (gain === 0 && (size > bestSize || (size === bestSize && clean(candidate) && !clean(best))))) {
        best = candidate;
      }
    }
    if (!best) break;
    const chosenBest = best;

    // More specific templates that mostly lie inside the best one's members ("open the ‹› settings"
    // inside "open ‹›").
    const inBest = new Set(own(chosenBest));
    const subs = [...candidates.values()].filter((candidate) => {
      const inside = own(candidate).filter((k) => inBest.has(k)).length;
      return fixed(candidate) > fixed(chosenBest) && inside >= minSize && inside * 2 >= own(candidate).length;
    });
    // One that keeps all but one member (or 20 %) wins: "select tab ‹› in …" ×5 and a single beat
    // "select ‹› in …" ×6 with "the last tab" as a value.
    const keep = inBest.size - Math.max(1, Math.floor(0.2 * inBest.size));
    const narrow = subs
      .filter((candidate) => own(candidate).filter((k) => inBest.has(k)).length >= keep)
      .sort((x, y) => fixed(y) - fixed(x))[0];
    if (narrow) {
      take(narrow);
      continue;
    }
    // Several disjoint ones win when together they save at least as much: "switch to workspace ‹›"
    // and "switch again to workspace ‹›" beat one "switch ‹›" whose values swallow words.
    const chosen: Candidate[] = [];
    const used = new Set<number>();
    for (const candidate of subs.sort((x, y) => saving(y) - saving(x))) {
      const keys = own(candidate);
      if (keys.some((k) => used.has(k))) continue;
      chosen.push(candidate);
      for (const k of keys) used.add(k);
    }
    if (chosen.length > 1 && chosen.reduce((sum, candidate) => sum + saving(candidate), 0) >= saving(chosenBest)) {
      for (const candidate of chosen) take(candidate);
      continue;
    }
    take(chosenBest);
  }
  return { families, rest: items.filter((_, k) => !assigned.has(k)) };
}

/**
 * The one template that every member's action fits, or undefined when the actions don't vary in a
 * single value. Pairs of the first few actions are enough to find it; clean values win, then the
 * template with the most fixed text.
 */
function findActionTemplate(members: DraftMember[]): Template | undefined {
  const actions = members.map((member) => member.item.binding.action);
  if (new Set(actions).size < 2) return undefined;
  const seen = new Map<string, Template>();
  for (let i = 0; i < Math.min(actions.length, 4); i++) {
    for (let j = i + 1; j < Math.min(actions.length, 6); j++) {
      for (const template of pairTemplates(actions[i], actions[j], { valueOk: actionValueOk })) {
        const key = templateKey(template);
        if (!seen.has(key)) seen.set(key, template);
      }
    }
  }
  const fitting = [...seen.values()].filter((template) =>
    actions.every((action) => matchTemplate(template, action) !== null),
  );
  fitting.sort(
    (x, y) =>
      Number(templateInfo(y).clean) - Number(templateInfo(x).clean) || templateInfo(y).fixed - templateInfo(x).fixed,
  );
  return fitting[0];
}

/**
 * Pulls in bindings whose description doesn't fit the family's template but whose action does, under
 * the family's modifiers and with the same output kinds: exceptions such as pinned workspaces. One
 * joins as a variant only when its own description names the value its action varies in. A family
 * with more variants than half its members isn't one, so then they all stay single.
 */
function attachVariants(draft: Draft, rest: Item[]): Item[] {
  const template = findActionTemplate(draft.members);
  draft.actionTemplate = template;
  if (!template) return rest;
  for (const member of draft.members) {
    member.actionValue = matchTemplate(template, member.item.binding.action) ?? undefined;
  }
  const actionValues = new Set(draft.members.map((member) => member.actionValue));
  const modifiers = new Set(draft.members.map((member) => modifierKey(member.item.binding)));
  const kinds = new Set(draft.members.map((member) => member.item.binding.actionSig));
  const left: Item[] = [];
  for (const item of rest) {
    const { binding } = item;
    const value =
      modifiers.has(modifierKey(binding)) && kinds.has(binding.actionSig)
        ? matchTemplate(template, binding.action)
        : null;
    const shown = value && !actionValues.has(value) ? findWord(binding.description, value) : null;
    if (value && shown) {
      draft.variants.push({ item, value: shown, actionValue: value });
      actionValues.add(value);
    } else {
      left.push(item);
    }
  }
  if (draft.variants.length * 2 > draft.members.length) {
    left.push(...draft.variants.map((variant) => variant.item));
    left.sort((x, y) => x.position - y.position);
    draft.variants = [];
  }
  return left;
}

/** The value as a whole word of the text, case ignored, in the text's own case; null when absent. */
function findWord(text: string, value: string): string | null {
  const match = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(value)}(?![\\p{L}\\p{N}])`, "iu").exec(text);
  return match ? match[0] : null;
}

function modifierKey(binding: Binding): string {
  return [...binding.combo.mandatory].sort().join(",");
}

function toMember(draft: DraftMember, variant: boolean, template: Template): Member {
  const { binding } = draft.item;
  return {
    binding,
    value: draft.value,
    // Only kept when it says something the value doesn't: the bundle ID behind an app name.
    ...(draft.actionValue !== undefined && draft.actionValue !== draft.value ? { actionValue: draft.actionValue } : {}),
    variant,
    ...(variant ? { note: memberNote(fillTemplate(template, draft.value), binding.description) } : {}),
  };
}

function isNoun(token: string | undefined): token is string {
  return (
    token !== undefined &&
    token !== placeholderToken &&
    !stopwords.has(token.toLowerCase()) &&
    /^\p{L}{3,}$/u.test(token)
  );
}

function ruleKey(binding: Binding): string {
  return `${binding.source}\u0000${binding.device ?? ""}\u0000${binding.ruleIndex}`;
}

/** Two families of one rule may share a template in different buckets; the later ones get a salted id. */
function uniqueId(id: string, used: Set<string>): string {
  let unique = id;
  for (let salt = 2; used.has(unique); salt++) unique = fnv1a(`${id}\u0000${salt}`);
  used.add(unique);
  return unique;
}

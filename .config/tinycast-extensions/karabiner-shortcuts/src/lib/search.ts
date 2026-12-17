import { describeCommand } from "./describe";
import { shellCommands } from "./events";
import {
  bundleRegexApp,
  conditionText,
  familyComboParts,
  formatContextOf,
  listShort,
  pathNameOfRegex,
  setIdOf,
} from "./format";
import { keyLabel, keyName } from "./keys";
import { setUsage, triggerCodes } from "./keymap";
import { comboMatches, matchLayers, matchSet, pressesFor, pressMatches } from "./press";
import { normalize, type Query, type QueryTerm } from "./query";
import { glyphNames, shortTitle, splitEmojiLabel } from "./text";
import { appRequirement } from "./trigger/safety";
import {
  bindingRow,
  bindingsOnKeys,
  countText,
  entryRow,
  familyEntry,
  filterPredicate,
  filterTitle,
  keyAnswerOrder,
  keyboardOrder,
  maxElsewhere,
  memberRow,
} from "./view";
import type {
  AppIndex,
  Binding,
  Combo,
  ComboQuery,
  Condition,
  Entry,
  Family,
  Filter,
  FormatContext,
  FreeWhere,
  Layer,
  Member,
  Model,
  ModifierSet,
  Row,
  TitleParts,
  ViewSection,
} from "./types";

// Search: the answer sections for combos, modifier sets, single keys and mixed queries, then
// the weighted text search over every single, family and family member. A member gets a row of its
// own only when a term matched something only it has (its value, its key), so "pull" finds the
// family and "pull firefox" the Firefox member.

/** The fields of a unit, best first; a term's score is its best weight × match quality over them. */
type FieldName = "value" | "key" | "title" | "placeholder" | "alias" | "section" | "description" | "command";

const weights: Record<FieldName, number> = {
  value: 10,
  key: 8,
  title: 6,
  placeholder: 5,
  alias: 4,
  section: 3,
  description: 2,
  command: 1,
};

const fieldOrder: FieldName[] = ["value", "key", "title", "placeholder", "alias", "section", "description", "command"];

/** A word of a field in both forms a term is compared with. */
interface Word {
  /** Lower case, accents kept. */
  raw: string;
  /** normalize(raw). */
  folded: string;
  /** Characters of the folded form. */
  length: number;
}

/** One thing text search can find: a single binding, a family as a whole, or one family member. */
export interface SearchUnit {
  kind: "single" | "family" | "member";
  /** The single's entry, or the family's for a family or member unit. */
  entry: Entry;
  family?: Family;
  member?: Member;
  /** The binding of a single or member. */
  binding?: Binding;
  /** The title the row shows: the member's own, filled in. */
  text: TitleParts;
  fields: Partial<Record<FieldName, Word[]>>;
  /** Words of a variant member's description that its family's template doesn't have. */
  specific: Word[];
  /** The folded title, for the phrase and verb bonuses. */
  titleFolded: string;
  /** The title's first word, folded: the verb the first term may start. */
  firstWord: string;
  /** A member's folded value, for the value bonuses. */
  valueFolded?: string;
  /** The family's folded placeholder, for the "workspace 3" bonus. */
  placeholderFolded?: string;
  /** A family's folded placeholder and its plural, which a term names to ask for the family: "workspaces". */
  placeholderNames?: string[];
  /** The section's place in the list, for ties. */
  sectionIndex: number;
  /** Display order: the entry's order, then the member's place in its family. */
  order: number;
  /** Characters of the title; a shorter title wins a tie. */
  titleLength: number;
}

/** The text index of a model, built once per model. */
export interface SearchIndex {
  units: SearchUnit[];
}

/** Best Matches, mixed and partial answers show at most this many rows. */
const maxTextRows = 50;

/** A family shows at most this many member rows; more go into one family row with `matches`. */
const maxMemberRows = 5;

/** Letter and digit runs, and single symbols with their marks, so an emoji or a keycap is a word of its own. */
const wordPattern = /[\p{L}\p{N}\p{M}]+|[^\s\p{L}\p{N}\p{M}]\p{M}*/gu;

const kindRank: Record<SearchUnit["kind"], number> = { member: 0, single: 1, family: 2 };

/** Spaces entries apart in a unit's `order`, leaving room for any family's members in between. */
const orderStep = 1_000_000;

/**
 * Builds the text index: a unit for every single, every family (its template without the
 * placeholder) and every family member, each with its weighted fields: the member's value with its
 * emoji label and symbol names, the key label, the title, the placeholder, the qualifier with the
 * condition apps and the layer variable, the section and rule name, the full description, and the
 * command with its summary.
 */
export function buildIndex(model: Model, apps: AppIndex): SearchIndex {
  const sectionIndex = new Map(model.sections.map((section, index) => [section.id, index]));
  const sectionById = new Map(model.sections.map((section) => [section.id, section]));
  const units: SearchUnit[] = [];

  for (const entry of model.entries) {
    const section = sectionById.get(entry.sectionId);
    const sectionWords = [section?.title ?? ""];
    const base = { sectionIndex: sectionIndex.get(entry.sectionId) ?? Infinity };
    if (entry.kind === "single") {
      units.push(
        makeUnit({
          ...base,
          kind: "single",
          entry,
          binding: entry.binding,
          text: entry.text,
          order: entry.order * orderStep,
          fields: bindingFields(entry.binding, entry.text, sectionWords, model, apps),
        }),
      );
      continue;
    }

    const family = entry.family;
    const first = family.members[0]?.binding;
    units.push(
      makeUnit({
        ...base,
        kind: "family",
        entry,
        family,
        text: entry.text,
        order: entry.order * orderStep,
        placeholderFolded: normalize(family.placeholder),
        placeholderNames: [normalize(family.placeholder), normalize(family.plural)],
        fields: {
          title: wordsOf(entry.text.title.replace(/‹[^›]*›/g, " ")),
          placeholder: wordsOf(`${family.placeholder} ${family.plural}`),
          alias: first ? wordsOf(aliasText(first, entry.text, apps)) : [],
          section: wordsOf([...sectionWords, first?.ruleName ?? ""].join(" ")),
          description: wordsOf(family.template.parts.join(" ")),
          command: wordsOf(family.actionTemplate?.parts.join(" ") ?? ""),
        },
      }),
    );
    const templateWords = new Set(wordsOf(family.template.parts.join(" ")).map((word) => word.folded));
    family.members.forEach((member, index) => {
      const text = shortTitle(member.binding.description, model.qualifiers);
      const { glyph, label } = splitEmojiLabel(member.value);
      const valueText = [member.value, label ?? "", ...glyphNames(member.value), ...glyphNames(glyph)].join(" ");
      units.push(
        makeUnit({
          ...base,
          kind: "member",
          entry,
          family,
          member,
          binding: member.binding,
          text,
          order: entry.order * orderStep + index + 1,
          valueFolded: normalize(member.value),
          placeholderFolded: normalize(family.placeholder),
          specific: member.variant
            ? wordsOf(member.binding.description).filter((word) => !templateWords.has(word.folded))
            : [],
          fields: { value: wordsOf(valueText), ...bindingFields(member.binding, text, sectionWords, model, apps) },
        }),
      );
    });
  }
  return { units };
}

/**
 * The result sections for a query, in order: the families whose copied shortcut the query is, the
 * combo answer (the bindings Karabiner runs, the layer whose trigger it is, or a Free row; then the
 * bindings an earlier one or a trigger takes the press from, and Same key elsewhere), the
 * modifiers-only answer (that set's bindings in keyboard order and its free keys), the key answer
 * (every binding on the key, and the layer it turns on), the mixed answer (omitted when empty), Best
 * Matches (at most 50 rows, the total in the subtitle), partial matches when nothing else was found,
 * and a `more` row when the filter hid text matches. A layer press nothing is bound to comes after
 * Best Matches when those hold a binding of that layer. Combo, key and modifiers-only answers ignore
 * the filter, since whether a key is free doesn't depend on it. A row appears only in the first
 * section that has it, and a section counts and caps only the rows it shows. `apps` names the apps
 * of conditions.
 */
export function search(
  model: Model,
  index: SearchIndex,
  q: Query,
  filter: Filter,
  { apps }: { apps: AppIndex },
): ViewSection[] {
  if (q.kind === "empty") return [];
  const sections: ViewSection[] = [];
  const shown = new Set<string>();
  const add = (section: ViewSection | undefined): boolean => {
    if (!section) return false;
    const rows = section.rows.filter((row) => !shown.has(row.id));
    if (rows.length === 0) return false;
    rows.forEach((row) => shown.add(row.id));
    sections.push({ ...section, rows });
    return true;
  };

  let answered = add(familyComboAnswer(model, q.raw));
  const combo = q.combo;
  let answer: ViewSection | undefined;
  let shadowed: ViewSection | undefined;
  let elsewhere: Binding[] = [];
  if (combo && (q.kind === "combo" || q.kind === "chord" || (q.kind === "layer" && combo.key !== undefined))) {
    ({ answer, shadowed, elsewhere } = comboAnswer(model, combo, apps));
  } else if (combo && (q.kind === "mods" || q.kind === "layer")) {
    answer = setAnswer(model, combo);
  } else if (combo && q.kind === "key") {
    answer = keyAnswer(model, combo);
  }
  const addAnswer = () => {
    answered = add(answer) || answered;
    add(shadowed);
    // Same key elsewhere is assembled only now, without the rows shown above it, so that its count
    // and its cap hold when the answer or Best Matches already shows some of its bindings.
    add(sameKeySection(model, elsewhere, shown));
  };
  // A layer press nothing is bound to waits for Best Matches, which decide whether it goes first.
  const freeLayerKey =
    q.kind === "layer" && answer?.rows.every((row) => row.kind === "free") ? combo?.layerKey : undefined;
  if (freeLayerKey === undefined) addAnswer();

  const terms = termsOf(q);
  const filtered = filter.kind !== "all";
  const passes = filterPredicate(filter, model);
  const phrase = normalize(q.raw).trim().replace(/\s+/g, " ");
  const textSearch = (required: Term[], optional: Term[], allow: (b: Binding) => boolean, mode: Mode) =>
    assembleRows(model, rankUnits(index, required, optional, terms.all, phrase, mode), allow, shown);

  // Rows the filter hid, by id, since the mixed answer and Best Matches may hide the same row.
  const hidden = new Set<string>();
  if (q.kind === "mixed" && combo && terms.text.length > 0) {
    const presses = pressesFor(combo, model.hyper);
    const reached = (b: Binding) =>
      (combo.layerKey !== undefined || !catchesAll(b.combo)) &&
      presses.some((press) => pressMatches(press, b.combo, undefined, combo.layerKey));
    const rows = textSearch(terms.text, [], (b) => reached(b) && passes(b), "and");
    answered =
      add({ id: "mixed", title: `${combo.canonical} · “${q.text}”`, rows: rows.slice(0, maxTextRows) }) || answered;
    if (filtered) addHidden(hidden, textSearch(terms.text, [], reached, "and"), rows, shown);
  }

  const required = q.kind === "mixed" ? terms.text : terms.all;
  const optional = q.kind === "mixed" ? terms.optional : [];
  const ranked = rankUnits(index, required, optional, terms.all, phrase, "and");
  let best = assembleRows(model, ranked, passes, shown);
  // "space home" presses the layer key and a key nothing is bound to, but is likelier the words of
  // the layer's "Press home", so that layer's text matches come first; "space 9" stays a key press.
  const deferred = freeLayerKey !== undefined && best.some((row) => rowInLayer(row, freeLayerKey));
  if (freeLayerKey !== undefined && !deferred) {
    addAnswer();
    // The answer's rows are shown now, so Best Matches is assembled again without them: its count,
    // its five member rows per family and its family rows have to be those of the rows it shows.
    best = assembleRows(model, ranked, passes, shown);
  }
  let last = textSection("best", "Best Matches", best);
  add(last);
  const unfiltered = filtered ? assembleRows(model, ranked, () => true, shown) : best;
  if (filtered) addHidden(hidden, unfiltered, best, shown);
  if (deferred) addAnswer();

  if (best.length === 0 && unfiltered.length === 0 && !answered && terms.all.length > 1) {
    const partial = textSearch(terms.all, [], passes, "or");
    const section = textSection("partial", "Partial Matches", partial);
    if (add(section)) last = section;
  }

  if (hidden.size > 0) {
    const more: Row = { kind: "more", id: "more", count: hidden.size, filterTitle: filterTitle(filter, model) };
    const target = sections.find((section) => section.id === last?.id);
    if (target) target.rows.push(more);
    else sections.push({ id: "best", title: "Best Matches", rows: [more] });
  }
  return sections;
}

/**
 * The members of a family ranked for the picker's search field: the key label equal to the
 * query (as typed before folded) 100, the value equal 90, a value prefix 70, a prefix of a word of
 * the value 60, a word of a symbol name or emoji label 40, a value substring of 3+ characters 20, a
 * word of a variant's description or of the key's name 10. Members that match nothing are left
 * out; ties keep source order; an empty query gives every member in source order.
 */
export function rankMembers(family: Family, query: string, ctx: FormatContext): Member[] {
  const raw = query
    .normalize("NFC")
    .replace(/\uFE0F/g, "")
    .trim()
    .toLowerCase();
  if (!raw) return [...family.members];
  const folded = normalize(raw);
  return family.members
    .map((member, index) => ({ member, index, score: memberScore(member, family, raw, folded, ctx) }))
    .filter((scored) => scored.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((scored) => scored.member);
}

// ---------------------------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------------------------

/**
 * The families whose copied shortcut the query is ("Hyper ⌘ ‹key›"): Copy Shortcut on a family row
 * names its placeholder in guillemets, and a word such as "key" is in none of the family's fields.
 */
function familyComboAnswer(model: Model, raw: string): ViewSection | undefined {
  const typed = raw.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  if (!typed.includes("‹")) return undefined;
  const ctx = formatContextOf(model);
  const rows = model.entries.flatMap((entry): Row[] =>
    entry.kind === "family" && familyComboParts(entry.family, ctx).text.toLowerCase() === typed
      ? [entryRow(entry)]
      : [],
  );
  return rows.length > 0 ? { id: "family-combo", title: raw.trim(), rows } : undefined;
}

/**
 * The combo answer: the bindings Karabiner runs for the combo, in rule order, and the layers whose
 * trigger it is; a Free row when it reaches neither, or when it reaches only bindings that work
 * under some conditions, saying where it is free. Then the bindings it matches that never run for
 * it, because an earlier binding or a layer's trigger takes the press, and the other bindings on
 * the same key, for sameKeySection.
 */
function comboAnswer(
  model: Model,
  combo: ComboQuery,
  apps: AppIndex,
): { answer: ViewSection; shadowed?: ViewSection; elsewhere: Binding[] } {
  const { applied, overridden, layers } = comboMatches(combo, model);
  const rows: Row[] = [
    ...applied.map((binding) => bindingRow(model, binding)),
    ...layers.flatMap((layer) => layerRows(model, layer)),
  ];
  const free: Row = { kind: "free", id: `free:${combo.canonical}`, combo };
  if (applied.length === 0 && layers.length === 0) {
    rows.push(free);
  } else if (layers.length === 0) {
    const where = freeWhere(applied, apps);
    if (where) rows.push({ ...free, where });
  }
  const answer: ViewSection = { id: "combo", title: combo.canonical, rows };
  const shadowed: ViewSection | undefined =
    overridden.length > 0
      ? {
          id: "shadowed",
          title: `Shadowed for ${combo.canonical}`,
          subtitle: "an earlier binding runs instead",
          rows: overridden.map((binding) => bindingRow(model, binding)),
        }
      : undefined;

  const reached = new Set([...applied, ...overridden]);
  const codes = combo.chord ?? (combo.key !== undefined ? [combo.key] : []);
  return { answer, shadowed, elsewhere: bindingsOnKeys(model, codes, (binding) => reached.has(binding)) };
}

/** Same key elsewhere: at most 8 of the other bindings on the combo's key that no section above shows. */
function sameKeySection(model: Model, bindings: Binding[], shown: Set<string>): ViewSection | undefined {
  const rows = bindings.map((binding) => bindingRow(model, binding)).filter((row) => !shown.has(row.id));
  if (rows.length === 0) return undefined;
  const listed = rows.slice(0, maxElsewhere);
  return {
    id: "same-key",
    title: "Same key elsewhere",
    subtitle: listed.length < rows.length ? `${listed.length} of ${rows.length}` : `${rows.length}`,
    rows: listed,
  };
}

/**
 * Where a combo is still free when the bindings it reaches work only under conditions, read from
 * the conditions of every context (a context holds when all its conditions do, the combo is taken
 * when any context holds):
 * - only `frontmost_application_if`: free outside the apps they name;
 * - only `frontmost_application_unless`: free only in the apps every context excludes;
 * - one variable condition per context, all on one variable: free while it has none of the values
 *   the `variable_if` ones need, or the one value every `variable_unless` names.
 * Undefined when some context has no condition, mixes kinds or names devices or input sources, or
 * when the contexts together cover every case (a variable_if binding and its variable_unless twin).
 */
function freeWhere(bindings: Binding[], apps: AppIndex): FreeWhere | undefined {
  const contexts = bindings.flatMap((binding) => binding.contexts);
  if (contexts.length === 0 || contexts.some((conditions) => conditions.length === 0)) return undefined;
  const types = new Set(contexts.flat().map((condition) => condition.type));
  if (types.size === 1 && types.has("frontmost_application_if")) {
    const name = appRequirement(contexts, apps)?.name;
    return name ? { free: `outside ${name}`, taken: `in ${name}` } : undefined;
  }
  if (types.size === 1 && types.has("frontmost_application_unless")) return freeOnlyIn(contexts, apps);
  if ([...types].every((type) => type === "variable_if" || type === "variable_unless")) return freeWhile(contexts);
  return undefined;
}

/**
 * Where `frontmost_application_unless` contexts leave a combo free: each context works outside the
 * apps its conditions name, so the combo is free only in the apps every context names.
 */
function freeOnlyIn(contexts: Condition[][], apps: AppIndex): FreeWhere | undefined {
  const named = contexts.map(
    (conditions) =>
      new Set(
        conditions.flatMap((condition) => [...(condition.bundle_identifiers ?? []), ...(condition.file_paths ?? [])]),
      ),
  );
  const shared = [...named[0]].filter((regex) => named.every((set) => set.has(regex)));
  if (shared.length === 0) return undefined;
  const names = shared.map((regex) =>
    contexts.some((conditions) => conditions.some((condition) => condition.file_paths?.includes(regex)))
      ? pathNameOfRegex(regex)
      : bundleRegexApp(regex, apps).name,
  );
  const list = listShort([...new Set(names)]);
  return { free: `only in ${list}`, taken: `everywhere but in ${list}` };
}

/**
 * Where contexts of one variable condition each leave a combo free: while the variable has none of
 * the values `variable_if` needs, or has the one value every `variable_unless` excludes. Mixed or
 * several `_unless` values together hold for every value, so nothing is free then.
 */
function freeWhile(contexts: Condition[][]): FreeWhere | undefined {
  if (contexts.some((conditions) => conditions.length !== 1)) return undefined;
  const conditions = contexts.map((context) => context[0]);
  const name = String(conditions[0].name);
  if (conditions.some((condition) => String(condition.name) !== name)) return undefined;
  const values = [...new Set(conditions.map((condition) => JSON.stringify(condition.value) ?? "null"))];
  if (conditions.every((condition) => condition.type === "variable_if")) {
    return values.length === 1
      ? { free: `while ${name} ≠ ${values[0]}`, taken: `while ${name} = ${values[0]}` }
      : { free: `while ${name} is none of ${values.join(", ")}`, taken: `while ${name} is ${values.join(" or ")}` };
  }
  if (conditions.every((condition) => condition.type === "variable_unless") && values.length === 1) {
    return { free: `while ${name} = ${values[0]}`, taken: `while ${name} ≠ ${values[0]}` };
  }
  return undefined;
}

/**
 * The modifiers-only answer ("hyper ctrl", "hold s"): every binding with exactly that set, in
 * keyboard order, a family whose members all have it as one row, and the layers whose trigger it
 * is, then the free keys of the main block as one row.
 */
function setAnswer(model: Model, combo: ComboQuery): ViewSection {
  const bindings = matchSet(combo, model).sort(keyboardOrder(model));
  const ids = new Set(bindings.map((binding) => binding.id));
  const families = new Set<string>();
  const rows: Row[] = [];
  for (const binding of bindings) {
    const family = model.memberOf.get(binding.id);
    const whole = family?.members.every((member) => ids.has(member.binding.id));
    const entry = family && whole ? familyEntry(model, family) : undefined;
    if (!entry) {
      rows.push(bindingRow(model, binding));
    } else if (!families.has(entry.id)) {
      families.add(entry.id);
      rows.push(entryRow(entry));
    }
  }
  rows.push(...matchLayers(combo, model).flatMap((layer) => layerRows(model, layer)));

  // The list holds the bindings of every press ("cmd" is left ⌘ and right ⌘), so a key is free
  // only when it is free with each.
  const sets = querySets(combo, model);
  const [free, ...others] = sets.map((set) => setUsage(model, set).free);
  const keys = free.filter((label) => others.every((list) => list.includes(label)));
  const setId = sets[0].id;
  if (keys.length > 0) rows.push({ kind: "free-keys", id: `free-keys:${setId}`, setId, keys });
  return { id: "mods", title: combo.canonical, subtitle: countText(bindings.length, "shortcut"), rows };
}

/**
 * The key answer: every binding on the key, fewer modifiers first (Hyper counts as one, layers
 * last), then section order; then the layers the key turns on, unless an earlier binding always
 * takes their trigger.
 */
function keyAnswer(model: Model, combo: ComboQuery): ViewSection {
  const code = combo.key!;
  const bindings = [...(model.byKey.get(code) ?? [])].sort(keyAnswerOrder(model));
  const rows: Row[] = bindings.map((binding) => bindingRow(model, binding));
  for (const layer of model.layers) {
    if (layer.keys.includes(code) && layer.takenBy === undefined) rows.push(...layerRows(model, layer));
  }
  return { id: "key", title: `Key ${combo.canonical}`, subtitle: countText(bindings.length, "shortcut"), rows };
}

/**
 * The rows that show a layer: the row of its section, which lists its bindings. A layer without a
 * section of its own (its bindings are under 80 % of their rule) shows its bindings instead, in
 * keyboard order, whose tags name its trigger. One without bindings still takes its trigger's press,
 * so it gets a layer row without a section rather than nothing, which would leave the press free.
 */
function layerRows(model: Model, layer: Layer): Row[] {
  const section = model.sections.find((candidate) => candidate.layer?.variable === layer.variable);
  if (section) return [{ kind: "layer", id: `layer:${section.id}`, layer, section }];
  const rows = model.bindings
    .filter((binding) => binding.combo.layer === layer)
    .sort(keyboardOrder(model))
    .map((binding) => bindingRow(model, binding));
  return rows.length > 0 ? rows : [{ kind: "layer", id: `layer-trigger:${layer.variable}`, layer }];
}

/** Whether a row shows a binding of a layer this key turns on, or a family with such a member. */
function rowInLayer(row: Row, layerKey: string): boolean {
  const inLayer = (binding: Binding) => binding.combo.layer?.keys.includes(layerKey) ?? false;
  switch (row.kind) {
    case "single":
      return inLayer(row.entry.binding);
    case "member":
      return inLayer(row.member.binding);
    case "family":
      return row.entry.family.members.some((member) => inLayer(member.binding));
    default:
      return false;
  }
}

/**
 * The sets a modifiers-only query stands for, one per press: the layer's, a modifier set, or one
 * made up for a press no binding uses. The first is one some binding uses ("cmd shift" is left ⇧⌘
 * when that is the set in use), for the Free keys row's keyboard map.
 */
function querySets(combo: ComboQuery, model: Model): ModifierSet[] {
  const layer = combo.layerKey === undefined ? undefined : model.layers.find((l) => l.keys.includes(combo.layerKey!));
  const ids = pressesFor(combo, model.hyper).map((press) =>
    setIdOf(
      { key: { type: "none", reason: "" }, mandatory: press, optional: [], ...(layer ? { layer } : {}) },
      model.hyper,
    ),
  );
  const sets = [...new Set(ids)].map(
    (id) =>
      model.sets.find((set) => set.id === id) ?? { id, label: combo.canonical, count: 0, ...(layer ? { layer } : {}) },
  );
  return sets.sort((a, b) => Number(model.sets.includes(b)) - Number(model.sets.includes(a)));
}

/**
 * Whether a binding takes any modifiers without needing one, as F6's sleep does: every press
 * reaches it, so it says nothing about a mixed query's modifiers.
 */
function catchesAll(combo: Combo): boolean {
  return combo.mandatory.every((name) => name === "any") && [...combo.mandatory, ...combo.optional].includes("any");
}

// ---------------------------------------------------------------------------------------------
// Text search
// ---------------------------------------------------------------------------------------------

interface Term extends QueryTerm {
  /** Characters of the folded form. */
  length: number;
}

type Mode = "and" | "or";

interface UnitMatch {
  unit: SearchUnit;
  score: number;
  /** How many terms matched, for the OR pass. */
  matched: number;
}

/** The query's terms: all of them, the text part of a mixed query, and its modifier words as optional extras. */
function termsOf(q: Query): { all: Term[]; text: Term[]; optional: Term[] } {
  const toTerm = (term: QueryTerm): Term => ({ ...term, length: [...term.folded].length });
  const text = new Set(q.textTerms);
  const optional = q.terms.filter((term) => !text.has(term)).map(toTerm);
  return {
    all: q.terms.map(toTerm),
    text: q.textTerms.map(toTerm),
    optional: optional.filter((term) => term.length >= 2),
  };
}

function rankUnits(
  index: SearchIndex,
  required: Term[],
  optional: Term[],
  ordered: Term[],
  phrase: string,
  mode: Mode,
): UnitMatch[] {
  if (required.length === 0) return [];
  const matches: UnitMatch[] = [];
  for (const unit of index.units) {
    const match = matchUnit(unit, required, optional, ordered, phrase, mode);
    if (match) matches.push(match);
  }
  return matches.sort(
    (a, b) =>
      (mode === "or" ? b.matched - a.matched : 0) ||
      b.score - a.score ||
      kindRank[a.unit.kind] - kindRank[b.unit.kind] ||
      a.unit.titleLength - b.unit.titleLength ||
      a.unit.sectionIndex - b.unit.sectionIndex ||
      a.unit.order - b.unit.order,
  );
}

/**
 * Scores a unit: each term's best weight × quality over the fields; in the AND pass every required
 * term must match. A member counts only when some term matched something only it has. Bonuses: +4
 * for the whole query as a phrase of the title, +3 when the first term starts the title's first
 * word, +8 for a family whose placeholder a term names, so "workspace" lists the workspace families
 * before the bindings that only mention a workspace, +6 for a family's placeholder followed by the
 * member's value ("workspace 3"), +6 when the value is the whole query.
 */
function matchUnit(
  unit: SearchUnit,
  required: Term[],
  optional: Term[],
  ordered: Term[],
  phrase: string,
  mode: Mode,
): UnitMatch | undefined {
  let score = 0;
  let matched = 0;
  let specific = false;
  for (const term of required) {
    const result = termScore(term, unit);
    if (result.score === 0) {
      if (mode === "and") return undefined;
      continue;
    }
    score += result.score;
    matched++;
    specific ||= result.specific;
  }
  if (matched === 0) return undefined;
  if (unit.kind === "member" && !specific) return undefined;
  for (const term of optional) score += termScore(term, unit).score;

  if (phrase && containsPhrase(unit.titleFolded, phrase)) score += 4;
  const first = required[0];
  if (first && first.length >= 2 && unit.firstWord.startsWith(first.folded)) score += 3;
  const names = unit.placeholderNames;
  if (names && required.some((term) => namesPlaceholder(term, names))) score += 8;
  if (unit.kind === "member" && unit.valueFolded !== undefined) {
    for (let i = 0; i + 1 < ordered.length; i++) {
      if (ordered[i].folded === unit.placeholderFolded && ordered[i + 1].folded === unit.valueFolded) {
        score += 6;
        break;
      }
    }
    if (unit.valueFolded === phrase) score += 6;
  }
  // Rounded, so equal scores reached through different sums of weights tie exactly.
  return { unit, score: Math.round(score * 1e6) / 1e6, matched };
}

/**
 * Whether a term names a family's placeholder: the word or its plural, or a prefix of 4 or more
 * characters ("work"), which is long enough not to be the start of some other word by chance.
 */
function namesPlaceholder(term: Term, names: string[]): boolean {
  return names.some((name) => name === term.folded || (term.length >= 4 && name.startsWith(term.folded)));
}

function termScore(term: Term, unit: SearchUnit): { score: number; specific: boolean } {
  let best = 0;
  let specific = false;
  for (const field of fieldOrder) {
    // One-character terms match only values, keys and symbol names, exactly: "a" never matches "a window".
    if (term.length < 2 && field !== "value" && field !== "key") continue;
    const weight = weights[field];
    // Value and key come first, so once no field left can beat the best, nothing changes.
    if (weight * 1.05 <= best) break;
    for (const word of unit.fields[field] ?? []) {
      const quality = field === "key" ? keyQuality(term, word) : wordQuality(term, word);
      if (quality === 0) continue;
      if (field === "value" || field === "key") specific = true;
      if (quality * weight > best) best = quality * weight;
    }
  }
  if (!specific && best > 0 && unit.specific.some((word) => wordQuality(term, word) > 0)) specific = true;
  return { score: best, specific };
}

/** Exact (1, or 1.05 also before folding), prefix (0.75), inside the word (0.35), one typo (0.3). */
function wordQuality(term: Term, word: Word): number {
  if (word.folded === term.folded) return word.raw === term.raw ? 1.05 : 1;
  if (term.length < 2) return 0;
  if (word.folded.startsWith(term.folded)) return 0.75;
  if (term.length >= 3 && word.folded.includes(term.folded)) return 0.35;
  if (term.length >= 5 && word.length >= 5 && withinOneEdit(term.folded, word.folded)) return 0.3;
  return 0;
}

/** Key labels match only exactly, accents included: "ä" is its own key, not "a". */
function keyQuality(term: Term, word: Word): number {
  return word.raw === term.raw ? 1 : 0;
}

/** Damerau distance at most 1: one substitution, insertion, deletion or swap of neighbors. */
function withinOneEdit(a: string, b: string): boolean {
  if (a === b) return true;
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > 1) return false;
  let start = 0;
  while (start < x.length && start < y.length && x[start] === y[start]) start++;
  let endX = x.length - 1;
  let endY = y.length - 1;
  while (endX >= start && endY >= start && x[endX] === y[endY]) {
    endX--;
    endY--;
  }
  const restX = endX - start + 1;
  const restY = endY - start + 1;
  if (restX <= 1 && restY <= 1) return true;
  return restX === 2 && restY === 2 && x[start] === y[start + 1] && x[start + 1] === y[start];
}

function containsPhrase(text: string, phrase: string): boolean {
  let from = 0;
  for (;;) {
    const at = text.indexOf(phrase, from);
    if (at < 0) return false;
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1])) return true;
    from = at + 1;
  }
}

/**
 * Turns ranked units into rows. `allow` narrows by binding (the filter, the mixed query's
 * modifiers): a family whose members only partly pass is shown by those members. At most five
 * member rows per family; more matches add the family row with `matches` after the fifth. A family
 * whose members have rows isn't shown as a whole as well, and rows earlier sections show are left out.
 */
function assembleRows(model: Model, matches: UnitMatch[], allow: (b: Binding) => boolean, shown: Set<string>): Row[] {
  interface Candidate {
    family?: Family;
    member?: Member;
    unit: SearchUnit;
  }
  const candidates: Candidate[] = [];
  for (const { unit } of matches) {
    if (unit.kind === "single") {
      if (allow(unit.binding!)) candidates.push({ unit });
    } else if (unit.kind === "member") {
      if (allow(unit.binding!)) candidates.push({ unit, family: unit.family, member: unit.member });
    } else {
      const family = unit.family!;
      const passing = family.members.filter((member) => allow(member.binding));
      if (passing.length === family.members.length) candidates.push({ unit, family });
      else for (const member of passing) candidates.push({ unit, family, member });
    }
  }

  const memberRows = new Map<string, number>();
  const overflow = new Map<string, Member[]>();
  const withMembers = new Set<string>();
  for (const candidate of candidates) {
    if (candidate.member && !shown.has(`member:${candidate.member.binding.id}`)) withMembers.add(candidate.family!.id);
  }

  const rows: Row[] = [];
  const used = new Set<string>();
  const anchors = new Map<string, number>();
  for (const candidate of candidates) {
    const { family, member, unit } = candidate;
    if (family && member) {
      const id = `member:${member.binding.id}`;
      if (shown.has(id) || used.has(id)) continue;
      const count = memberRows.get(family.id) ?? 0;
      if (count >= maxMemberRows) {
        const extra = overflow.get(family.id);
        if (extra) extra.push(member);
        else overflow.set(family.id, [member]);
        continue;
      }
      memberRows.set(family.id, count + 1);
      used.add(id);
      rows.push(memberRow(model, family, member));
      if (count + 1 === maxMemberRows) anchors.set(family.id, rows.length);
    } else if (family) {
      const id = `family:${family.id}`;
      if (withMembers.has(family.id) || shown.has(id) || used.has(id)) continue;
      used.add(id);
      rows.push(entryRow(unit.entry));
    } else {
      const row = entryRow(unit.entry);
      if (shown.has(row.id) || used.has(row.id)) continue;
      used.add(row.id);
      rows.push(row);
    }
  }

  // Insert the family rows of overflowing families after their fifth member, last anchor first.
  const inserts = [...overflow.entries()]
    .map(([familyId, extra]) => ({ familyId, extra, at: anchors.get(familyId) ?? rows.length }))
    .sort((a, b) => b.at - a.at);
  for (const { familyId, extra, at } of inserts) {
    const id = `family:${familyId}`;
    const family = model.memberOf.get(extra[0].binding.id);
    const entry = family ? familyEntry(model, family) : undefined;
    if (!family || !entry || shown.has(id)) continue;
    const shownMembers = rows.flatMap((row) =>
      row.kind === "member" && row.family.id === familyId ? [row.member] : [],
    );
    rows.splice(at, 0, { kind: "family", id, entry, matches: [...shownMembers, ...extra] });
  }
  return rows;
}

function textSection(id: string, title: string, rows: Row[]): ViewSection | undefined {
  if (rows.length === 0) return undefined;
  const subtitle =
    rows.length > maxTextRows
      ? `Showing ${maxTextRows} of ${rows.length}: type more to narrow it down`
      : `${rows.length}`;
  return { id, title, subtitle, rows: rows.slice(0, maxTextRows) };
}

/** Adds the rows the unfiltered search finds that the filtered one doesn't and no section shows. */
function addHidden(hidden: Set<string>, unfiltered: Row[], filtered: Row[], shown: Set<string>): void {
  const ids = new Set(filtered.map((row) => row.id));
  for (const row of unfiltered) if (!ids.has(row.id) && !shown.has(row.id)) hidden.add(row.id);
}

// ---------------------------------------------------------------------------------------------
// Index building
// ---------------------------------------------------------------------------------------------

function makeUnit(
  parts: Omit<SearchUnit, "titleFolded" | "firstWord" | "titleLength" | "specific"> & { specific?: Word[] },
): SearchUnit {
  const titleFolded = normalize(parts.text.title);
  return {
    ...parts,
    specific: parts.specific ?? [],
    titleFolded,
    firstWord: /^[\p{L}\p{N}]*/u.exec(titleFolded)?.[0] ?? "",
    titleLength: [...parts.text.title].length,
  };
}

function bindingFields(
  binding: Binding,
  text: TitleParts,
  sectionWords: string[],
  model: Model,
  apps: AppIndex,
): Partial<Record<FieldName, Word[]>> {
  return {
    key: keyWords(binding, model),
    title: wordsOf(text.title),
    alias: wordsOf(aliasText(binding, text, apps)),
    section: wordsOf([...sectionWords, binding.ruleName].join(" ")),
    description: wordsOf(binding.description),
    command: wordsOf(commandText(binding, apps)),
  };
}

/**
 * The qualifier, the apps of the conditions, the layer variable and the device: "niri", "utm",
 * "symbols", "1452:832".
 */
function aliasText(binding: Binding, text: TitleParts, apps: AppIndex): string {
  const condition = conditionText(binding.contexts, apps) ?? "";
  return [
    text.qualifier ?? "",
    condition.replace(/\b(?:not )?in\b/g, " "),
    binding.combo.layer?.variable ?? "",
    binding.device ?? "",
  ].join(" ");
}

/** Every output as text (shell commands verbatim) with the summaries describeCommand gives the commands. */
function commandText(binding: Binding, apps: AppIndex): string {
  const summaries = shellCommands(binding.manipulator).map((command) => describeCommand(command, apps).summary ?? "");
  return [binding.action, ...summaries].join(" ");
}

/** The trigger key's label, which matches only exactly; for a chord each key's. */
function keyWords(binding: Binding, model: Model): Word[] {
  const words: Word[] = [];
  for (const code of labeledCodes(binding)) {
    const label = keyLabel(code, model.layout);
    // A label of several words ("Num 1") matches word by word and whole.
    words.push(...wordsOf(label), toWord(label.normalize("NFC").toLowerCase()));
  }
  return unique(words);
}

/** The words of a text, each once: letter and digit runs, single symbols, and chunks with inner punctuation ("apps.json"). */
function wordsOf(text: string): Word[] {
  const lower = text
    .normalize("NFC")
    .replace(/\uFE0F/g, "")
    .toLowerCase();
  const words: Word[] = [];
  for (const match of lower.matchAll(wordPattern)) words.push(toWord(match[0]));
  for (const chunk of lower.split(/\s+/)) {
    const trimmed = chunk.replace(/^[("“'‹[]+|[)"”',;:.!?›\]]+$/gu, "");
    if ([...trimmed].length > 1 && /[^\p{L}\p{N}\p{M}]/u.test(trimmed)) words.push(toWord(trimmed));
  }
  return unique(words.filter((word) => word.folded));
}

/** The keys a binding's trigger names: triggerCodes without the `key_code` of an any-key binding, which is no key. */
function labeledCodes(binding: Binding): string[] {
  return binding.combo.key.type === "any" ? [] : triggerCodes(binding);
}

/** Words seen before, since descriptions repeat most of theirs; cleared when it grows past a few configs' worth. */
const wordCache = new Map<string, Word>();

function toWord(raw: string): Word {
  let word = wordCache.get(raw);
  if (!word) {
    if (wordCache.size > 50_000) wordCache.clear();
    const folded = normalize(raw).trim();
    word = { raw, folded, length: [...folded].length };
    wordCache.set(raw, word);
  }
  return word;
}

function unique(words: Word[]): Word[] {
  const seen = new Set<string>();
  return words.filter((word) => {
    if (seen.has(word.raw)) return false;
    seen.add(word.raw);
    return true;
  });
}

// ---------------------------------------------------------------------------------------------
// The picker's ranking
// ---------------------------------------------------------------------------------------------

function memberScore(member: Member, family: Family, raw: string, folded: string, ctx: FormatContext): number {
  const codes = labeledCodes(member.binding);
  const labels = codes.map((code) => keyLabel(code, ctx.layout).normalize("NFC").toLowerCase());
  if (labels.includes(raw)) return 100;
  if (labels.some((label) => normalize(label) === folded)) return 95;

  const value = normalize(member.value);
  if (value === folded) return 90;
  if (value.startsWith(folded)) return 70;
  const valueWords = wordsOf(member.value);
  if (valueWords.some((word) => word.folded.startsWith(folded))) return 60;
  const { glyph, label } = splitEmojiLabel(member.value);
  const names = wordsOf([label ?? "", ...glyphNames(member.value), ...glyphNames(glyph)].join(" "));
  if (names.some((word) => word.folded.startsWith(folded))) return 40;
  if ([...folded].length >= 3 && value.includes(folded)) return 20;
  const template = new Set(wordsOf(family.template.parts.join(" ")).map((word) => word.folded));
  const variantWords = member.variant
    ? wordsOf(member.binding.description).filter((word) => !template.has(word.folded))
    : [];
  const keyNames = codes.flatMap((code) => wordsOf(`${code.replaceAll("_", " ")} ${keyName(code, ctx.layout)}`));
  if ([...variantWords, ...keyNames].some((word) => word.folded.startsWith(folded))) return 10;
  return 0;
}

import { extractBindings } from "./bindings";
import { parseConfig } from "./config";
import { deserializeGrouping, groupBindings, groupingFormat, serializeGrouping, type Grouping } from "./families";
import { noModifierSetId, setColor, setLabel, sortModifiers } from "./format";
import { fnv1a } from "./hash";
import { triggerCodes } from "./keymap";
import { modifierOrder, parseModifier } from "./keys";
import { deriveSections, sectionIdOf } from "./sections";
import { renderTemplate } from "./templates";
import { findQualifiers, makeCaser, shortTitle } from "./text";
import type {
  AppIndex,
  Binding,
  ConfigError,
  ConfigFile,
  Entry,
  Family,
  FormatContext,
  Hyper,
  Layer,
  Layout,
  Model,
  ModifierSet,
  Result,
} from "./types";

// The launch pipeline after the file read: parse, extract, group (or reuse the cached
// grouping), then derive sections, entries, indexes and modifier sets. Pure, so the hook only reads
// the file and the cache.

/** What buildModel works from: the file read, the preferences, the layout and the installed apps. */
export interface BuildInput {
  file: ConfigFile;
  /** The Profile preference; empty or undefined picks the selected profile. */
  profileName?: string;
  layout: Layout;
  apps: AppIndex;
  groupFamilies: boolean;
  /**
   * Changes with every build of the extension, such as the modification time of its installed
   * package.json, which every build writes. It is part of the grouping cache key, so a grouping
   * cached by older code is never reused, whatever that code changed.
   */
  buildStamp: string;
  /** The serialized grouping stored under groupingCacheKey(input), if any. */
  cachedGrouping?: string;
}

/** The model and the grouping to cache for the next launch. */
export interface BuildOutput {
  model: Model;
  /** The serialized grouping, to store under groupingCacheKey(input): the cached one when it was reused. */
  grouping: string;
}

/** Families need at least this many members; pairs such as up/down read better as two rows. */
const minFamilySize = 3;

/** Buckets larger than this skip pairs a candidate already covers, which keeps huge configs fast. */
const skipCoveredAbove = 200;

/**
 * The cache key of a grouping: the hash of the file's text and the hash of everything else the
 * grouping depends on (the build of the extension and the grouping's format, the profile, the
 * layout, the Group Similar Shortcuts preference, the installed apps). Two inputs with the same key
 * group identically.
 */
export function groupingCacheKey(input: Omit<BuildInput, "cachedGrouping">): string {
  const settings = JSON.stringify([
    input.buildStamp,
    groupingFormat,
    input.profileName?.trim() ?? "",
    input.layout,
    input.groupFamilies,
    input.apps.signature,
  ]);
  return fnv1a(input.file.text) + fnv1a(settings);
}

/**
 * Builds the model of a karabiner.json: the profile's bindings, their families (from the cached
 * grouping when it still fits the bindings, else grouped anew), sections, entries in display order,
 * lookups and modifier sets. Fails only on the config errors parseConfig reports.
 */
export function buildModel(input: BuildInput): Result<BuildOutput, ConfigError> {
  const parsed = parseConfig(input.file, input.profileName);
  if (!parsed.ok) return parsed;
  const { profile, name, fallback } = parsed.value;

  const extraction = extractBindings(profile, { layout: input.layout, apps: input.apps });
  // Later stages read the rules extraction normalized, never the raw ones.
  const { bindings, rules, layers, hyper, hypers } = extraction;
  const byId = new Map(bindings.map((binding) => [binding.id, binding]));

  let grouping: Grouping | undefined;
  let serialized = input.cachedGrouping;
  if (serialized !== undefined) grouping = deserializeGrouping(serialized, byId);
  // Grouping off is the escape hatch when a heuristic misfires, so a stray cached family never overrides it.
  if (grouping && !input.groupFamilies && grouping.families.length > 0) grouping = undefined;
  if (!grouping) {
    grouping = groupBindings(bindings, rules, {
      layout: input.layout,
      apps: input.apps,
      enabled: input.groupFamilies,
      minSize: minFamilySize,
      skipCoveredAbove,
    });
    serialized = serializeGrouping(grouping);
  }

  const rowsPerRule = new Map<number, number>();
  const countRow = (ruleIndex: number) => rowsPerRule.set(ruleIndex, (rowsPerRule.get(ruleIndex) ?? 0) + 1);
  grouping.families.forEach((family) => countRow(family.ruleIndex));
  grouping.singles.forEach((binding) => countRow(binding.ruleIndex));

  const caser = makeCaser(
    bindings.map((binding) => binding.description),
    input.apps.apps.map((app) => app.name),
  );
  const { sections, sectionOfRule } = deriveSections({
    bindings,
    rowsPerRule,
    layers,
    layout: input.layout,
    hypers,
    caser,
    apps: input.apps,
  });

  const qualifiers = findQualifiers(bindings.map((binding) => binding.description));
  const position = new Map(bindings.map((binding, index) => [binding.id, index]));
  const sectionOrder = new Map(sections.map((section, index) => [section.id, index]));
  // Every binding of a family shares its bucket, and so its rule and section.
  const sectionOf = (binding: Binding) => sectionIdOf(binding, sectionOfRule) ?? sections[0]?.id ?? "";

  const memberOf = new Map<string, Family>();
  // Entries get their order once they are sorted into display order.
  const drafts: { entry: Entry; first: number }[] = [];
  for (const draft of grouping.families) {
    const family: Family = { ...draft, sectionId: sectionOf(draft.members[0].binding) };
    for (const member of family.members) memberOf.set(member.binding.id, family);
    drafts.push({
      entry: {
        kind: "family",
        id: family.id,
        sectionId: family.sectionId,
        order: 0,
        family,
        text: shortTitle(renderTemplate(family.template, family.placeholder), qualifiers),
      },
      first: Math.min(...family.members.map((member) => position.get(member.binding.id) ?? Infinity)),
    });
  }
  for (const binding of grouping.singles) {
    drafts.push({
      entry: {
        kind: "single",
        id: binding.id,
        sectionId: sectionOf(binding),
        order: 0,
        binding,
        text: shortTitle(binding.description, qualifiers),
      },
      first: position.get(binding.id) ?? Infinity,
    });
  }
  drafts.sort(
    (a, b) =>
      (sectionOrder.get(a.entry.sectionId) ?? Infinity) - (sectionOrder.get(b.entry.sectionId) ?? Infinity) ||
      a.first - b.first,
  );
  const entries = drafts.map(({ entry }, order) => {
    entry.order = order;
    return entry;
  });

  const byKey = new Map<string, Binding[]>();
  for (const binding of bindings) {
    for (const code of triggerCodes(binding)) {
      const list = byKey.get(code);
      if (list) list.push(binding);
      else byKey.set(code, [binding]);
    }
  }

  const warnings = [...extraction.warnings];
  if (fallback) warnings.unshift(`No profile is selected: showing “${name}”.`);

  const model: Model = {
    path: input.file.path,
    profile: name,
    profileFallback: fallback,
    layout: input.layout,
    ...(hyper ? { hyper } : {}),
    hypers,
    layers,
    parameters: extraction.parameters,
    qualifiers,
    bindings,
    byId,
    byKey,
    memberOf,
    entries,
    sections,
    sets: modifierSets(bindings, layers, { layout: input.layout, hyper, hypers }),
    hasChords: bindings.some((binding) => binding.combo.key.type === "simultaneous" && !binding.combo.layer),
    warnings,
  };
  return { ok: true, value: { model, grouping: serialized! } };
}

/**
 * The modifier sets and layers in use, with their labels, colors and binding counts, in the order of
 * the keyboard map: the Hyper sets (fewest extra modifiers first, then Apple's order), the
 * other sets by count, the layers in rule order, and No modifier last.
 */
export function modifierSets(bindings: Binding[], layers: Layer[], ctx: FormatContext): ModifierSet[] {
  const counts = new Map<string, number>();
  for (const binding of bindings) counts.set(binding.setId, (counts.get(binding.setId) ?? 0) + 1);
  const sets: ModifierSet[] = [...counts].map(([id, count]) => {
    const layer = id.startsWith("layer:") ? layers.find((l) => `layer:${l.variable}` === id) : undefined;
    const color = setColor(id, ctx);
    return {
      id,
      label: setLabel(id, ctx, layers),
      ...(color ? { color } : {}),
      ...(layer ? { layer } : {}),
      count,
    };
  });
  return sets.sort((a, b) => compareSets(a, b, layers, ctx.hyper));
}

/** Where a set goes in the list: 0 Hyper sets, 1 other modifier sets, 2 layers, 3 No modifier. */
function setGroup(set: ModifierSet, hyper?: Hyper): number {
  if (set.id === noModifierSetId) return 3;
  if (set.id.startsWith("layer:")) return 2;
  return hyper && setNames(set.id).includes("hyper") ? 0 : 1;
}

function compareSets(a: ModifierSet, b: ModifierSet, layers: Layer[], hyper?: Hyper): number {
  const group = setGroup(a, hyper) - setGroup(b, hyper);
  if (group !== 0) return group;
  switch (setGroup(a, hyper)) {
    case 0:
      return compareModifiers(a.id, b.id) || a.id.localeCompare(b.id);
    case 1:
      return b.count - a.count || compareModifiers(a.id, b.id) || a.id.localeCompare(b.id);
    case 2:
      return layerRank(a, layers) - layerRank(b, layers) || a.id.localeCompare(b.id);
    default:
      return 0;
  }
}

/** The names of a `mods:` set id: Karabiner modifier names and "hyper". */
function setNames(id: string): string[] {
  return id.startsWith("mods:") ? id.slice("mods:".length).split("+") : [];
}

/** Fewer modifiers first, then Apple's order of their kinds (fn ⌃ ⌥ ⇧ ⌘), so ⌃ comes before ⌥⌘. */
function compareModifiers(a: string, b: string): number {
  const ranks = (id: string) =>
    sortModifiers(setNames(id).flatMap((name) => parseModifier(name) ?? [])).map((modifier) =>
      modifierOrder.indexOf(modifier.kind),
    );
  const x = ranks(a);
  const y = ranks(b);
  if (x.length !== y.length) return x.length - y.length;
  for (let index = 0; index < x.length; index++) {
    if (x[index] !== y[index]) return x[index] - y[index];
  }
  return 0;
}

function layerRank(set: ModifierSet, layers: Layer[]): number {
  const index = set.layer ? layers.indexOf(set.layer) : -1;
  return set.layer ? set.layer.ruleIndex * 1000 + Math.max(index, 0) : Number.MAX_SAFE_INTEGER;
}

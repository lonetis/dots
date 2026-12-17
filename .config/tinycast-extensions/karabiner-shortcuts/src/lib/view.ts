import { foldHypers, setColor } from "./format";
import { sectionIcon } from "./icons";
import { keyRank, setUsage, triggerCodes } from "./keymap";
import { pluralize, shortTitle } from "./text";
import { appRequirement, checkFront } from "./trigger/safety";
import { tinycastBundleId } from "./trigger/script";
import type {
  AppIndex,
  AppInfo,
  Binding,
  DropdownItem,
  DropdownSection,
  Entry,
  Family,
  Filter,
  FormatContext,
  FrontApp,
  IconSpec,
  LaunchInfo,
  Member,
  Model,
  Row,
  Section,
  StatusFilter,
  TitleParts,
  ViewSection,
} from "./types";

// What the list shows without a query: the filter dropdown, the browse sections for each filter,
// the In front section and the fixed set list of the keyboard map. Row ids follow one scheme
// across browse and search ("single:<binding>", "family:<family>", "member:<binding>", …), so search
// can deduplicate rows and the UI can memoize per row.

type SingleEntry = Extract<Entry, { kind: "single" }>;

/** The id of the In front section; its rows carry frontRowPrefix, since the same rows also sit in their sections. */
export const inFrontSectionId = "in-front";

/** Put before the ids of In front rows, which would otherwise repeat a row id of the category sections. */
export const frontRowPrefix = "front:";

/** In front lists at most this many rows: it is a shortcut to the app's bindings, not their list. */
const maxInFront = 6;

/** Same key elsewhere lists at most this many bindings. */
export const maxElsewhere = 8;

const statusIds: readonly StatusFilter[] = ["conditional", "untriggerable", "shadowed"];

const keyboardIcon: IconSpec = { kind: "icon", name: "Keyboard" };
const layersIcon: IconSpec = { kind: "icon", name: "Layers" };

/** Lookups the views need per model, built once: models are immutable, so a WeakMap keeps them alive just as long. */
interface ViewIndex {
  sectionById: Map<string, Section>;
  sectionOrder: Map<string, number>;
  /** The section each binding is shown in, by binding id. */
  sectionOf: Map<string, Section>;
  /** The single entry of each binding that isn't a family member, by binding id. */
  singleOf: Map<string, SingleEntry>;
  entriesOf: Map<string, Entry[]>;
  familyEntryOf: Map<string, Extract<Entry, { kind: "family" }>>;
  /** Display order of the bindings: section by section, families in place, members in source order. */
  position: Map<string, number>;
  /** Member titles, cut on first use. */
  titles: Map<string, TitleParts>;
}

const indexes = new WeakMap<Model, ViewIndex>();

function viewIndex(model: Model): ViewIndex {
  let index = indexes.get(model);
  if (index) return index;
  const sectionById = new Map(model.sections.map((section) => [section.id, section]));
  index = {
    sectionById,
    sectionOrder: new Map(model.sections.map((section, order) => [section.id, order])),
    sectionOf: new Map(),
    singleOf: new Map(),
    entriesOf: new Map(),
    familyEntryOf: new Map(),
    position: new Map(),
    titles: new Map(),
  };
  for (const entry of model.entries) {
    const list = index.entriesOf.get(entry.sectionId);
    if (list) list.push(entry);
    else index.entriesOf.set(entry.sectionId, [entry]);
    const section = sectionById.get(entry.sectionId);
    const bindings = entry.kind === "single" ? [entry.binding] : entry.family.members.map((member) => member.binding);
    if (entry.kind === "single") index.singleOf.set(entry.binding.id, entry);
    else index.familyEntryOf.set(entry.family.id, entry);
    for (const binding of bindings) {
      index.position.set(binding.id, index.position.size);
      if (section) index.sectionOf.set(binding.id, section);
    }
  }
  indexes.set(model, index);
  return index;
}

// ---------------------------------------------------------------------------------------------
// Filters
// ---------------------------------------------------------------------------------------------

/**
 * Reads a dropdown value ("section:rule:5", "set:mods:left_command+hyper", "status:shadowed"). A value
 * the dropdown doesn't list falls back to all, because a controlled dropdown must contain its value:
 * an unknown id, a status no binding has, or an area with one section, which becomes that section.
 */
export function parseFilter(value: string, model: Model): Filter {
  const colon = value.indexOf(":");
  const kind = colon === -1 ? value : value.slice(0, colon);
  const id = colon === -1 ? "" : value.slice(colon + 1);
  switch (kind) {
    case "area": {
      const sections = model.sections.filter((section) => section.areaId === id);
      if (sections.length >= 2) return { kind: "area", id };
      if (sections.length === 1) return { kind: "section", id: sections[0].id };
      break;
    }
    case "section":
      if (viewIndex(model).sectionById.has(id)) return { kind: "section", id };
      break;
    case "set":
      if (model.sets.some((set) => set.id === id)) return { kind: "set", id };
      break;
    case "status":
      if (isStatus(id) && model.bindings.some(statusPredicate(id))) return { kind: "status", id };
      break;
  }
  return { kind: "all" };
}

/** The dropdown value of a filter: "all", or the kind and id joined by a colon. */
export function filterValue(filter: Filter): string {
  return filter.kind === "all" ? "all" : `${filter.kind}:${filter.id}`;
}

/**
 * A filter's name for the search placeholder and the `more` row: "All Shortcuts", the area
 * ("OmniWM"), the section title, the set label ("Hyper ⌥") or the status ("Shadowed").
 */
export function filterTitle(filter: Filter, model: Model): string {
  switch (filter.kind) {
    case "all":
      return "All Shortcuts";
    case "area":
      return model.sections.find((section) => section.areaId === filter.id)?.area ?? filter.id;
    case "section":
      return viewIndex(model).sectionById.get(filter.id)?.title ?? filter.id;
    case "set":
      return model.sets.find((set) => set.id === filter.id)?.label ?? filter.id;
    case "status":
      return statusTitle(filter.id, model);
  }
}

/** Whether a binding passes a filter: its area, section, modifier set or status. */
export function filterPredicate(filter: Filter, model: Model): (b: Binding) => boolean {
  switch (filter.kind) {
    case "all":
      return () => true;
    case "area": {
      const { sectionOf } = viewIndex(model);
      return (b) => sectionOf.get(b.id)?.areaId === filter.id;
    }
    case "section": {
      const { sectionOf } = viewIndex(model);
      return (b) => sectionOf.get(b.id)?.id === filter.id;
    }
    case "set":
      return (b) => b.setId === filter.id;
    case "status":
      return statusPredicate(filter.id);
  }
}

/**
 * The filter dropdown: All Shortcuts; Categories, one item per section in list order with an
 * "All <Area>" item before the first section of each area that has two or more; Modifiers, the sets
 * in keyboard-map order with a circle in their tag color (layers get the Layers icon); Status, only
 * the statuses some binding has. Every title ends in its binding count.
 */
export function dropdownModel(model: Model, ctx: FormatContext): DropdownSection[] {
  const dropdown: DropdownSection[] = [
    { items: [{ value: "all", title: `All Shortcuts · ${model.bindings.length}`, icon: keyboardIcon }] },
  ];

  const categories: DropdownItem[] = [];
  const seenAreas = new Set<string>();
  for (const section of model.sections) {
    if (!seenAreas.has(section.areaId)) {
      seenAreas.add(section.areaId);
      const area = model.sections.filter((other) => other.areaId === section.areaId);
      if (area.length >= 2) {
        const count = area.reduce((sum, other) => sum + other.bindingCount, 0);
        categories.push({
          value: `area:${section.areaId}`,
          title: `All ${section.area} · ${count}`,
          icon: areaIcon(area),
        });
      }
    }
    categories.push({
      value: `section:${section.id}`,
      title: `${section.title} · ${section.bindingCount}`,
      icon: sectionIcon(section),
    });
  }
  if (categories.length > 0) dropdown.push({ title: "Categories", items: categories });

  const modifiers = model.sets.map((set): DropdownItem => {
    const color = setColor(set.id, ctx);
    const icon: IconSpec = set.layer ? layersIcon : { kind: "icon", name: "Circle", ...(color ? { tint: color } : {}) };
    return { value: `set:${set.id}`, title: `${set.label} · ${set.count}`, icon };
  });
  if (modifiers.length > 0) dropdown.push({ title: "Modifiers", items: modifiers });

  const status = statusIds.flatMap((id): DropdownItem[] => {
    const count = model.bindings.filter(statusPredicate(id)).length;
    return count > 0
      ? [{ value: `status:${id}`, title: `${statusTitle(id, model)} · ${count}`, icon: statusIcons[id] }]
      : [];
  });
  if (status.length > 0) dropdown.push({ title: "Status", items: status });
  return dropdown;
}

// ---------------------------------------------------------------------------------------------
// Browse
// ---------------------------------------------------------------------------------------------

/**
 * The list without a query. All and area filters show the category sections with families
 * collapsed, All with the In front section first. Section, set and status filters expand
 * the families: every member that passes takes its family's place as its own row, so a filter is a
 * cheat sheet ("Emoji layer" lists all 34 emoji). Sections without rows are left out.
 */
export function browseSections(model: Model, filter: Filter, launch: LaunchInfo): ViewSection[] {
  const valid = parseFilter(filterValue(filter), model);
  const index = viewIndex(model);
  const sections: ViewSection[] = [];

  if (valid.kind === "all" || valid.kind === "area") {
    if (valid.kind === "all") {
      const front = inFrontSection(model, launch);
      if (front) sections.push(front);
    }
    for (const section of model.sections) {
      if (valid.kind === "area" && section.areaId !== valid.id) continue;
      const rows = (index.entriesOf.get(section.id) ?? []).map(entryRow);
      if (rows.length > 0) sections.push(viewSection(section, rows, section.bindingCount));
    }
    return sections;
  }

  const passes = filterPredicate(valid, model);
  for (const section of model.sections) {
    const rows = (index.entriesOf.get(section.id) ?? []).flatMap((entry): Row[] => {
      if (entry.kind === "single") return passes(entry.binding) ? [entryRow(entry)] : [];
      return entry.family.members
        .filter((member) => passes(member.binding))
        .map((member) => memberRow(model, entry.family, member));
    });
    if (rows.length > 0) sections.push(viewSection(section, rows, rows.length));
  }
  return sections;
}

/**
 * The list the keyboard map's Show These Shortcuts pushes: one section of the set's bindings with
 * families expanded, in keyboard order (number row, top, home, bottom, then the keys outside the
 * block), titled "Hyper ⌥ · 41 shortcuts · 7 free", and a final Free keys row when any key is free.
 */
export function setSections(model: Model, setId: string): ViewSection[] {
  const set = model.sets.find((candidate) => candidate.id === setId);
  if (!set) return [];
  const bindings = model.bindings.filter((binding) => binding.setId === setId).sort(keyboardOrder(model));
  const rows: Row[] = bindings.map((binding) => bindingRow(model, binding));
  const free = setUsage(model, set).free;
  if (free.length > 0) rows.push({ kind: "free-keys", id: `free-keys:${setId}`, setId, keys: free });
  const title = `${set.label} · ${countText(bindings.length, "shortcut")} · ${free.length} free`;
  return [{ id: `set:${setId}`, title, rows }];
}

/**
 * The search field's placeholder: what can be typed under All ("Search 296 shortcuts: what they
 * do, apps, or keys like “hyper f”"), else the filter's name ("Search OmniWM › App management…").
 */
export function searchPlaceholder(model: Model, filter: Filter): string {
  const valid = parseFilter(filterValue(filter), model);
  if (valid.kind !== "all") return `Search ${filterTitle(valid, model)}…`;
  const example = model.hyper ? `${model.hyper.name.toLowerCase()} f` : "cmd f";
  return `Search ${countText(model.bindings.length, "shortcut")}: what they do, apps, or keys like “${example}”`;
}

/**
 * Up to `limit` other bindings on the same trigger key under other modifiers or layers, for the
 * detail pane, as bindingsOnKeys lists them.
 */
export function sameKeyElsewhere(model: Model, binding: Binding, limit: number): Binding[] {
  const skip = (other: Binding) => other.id === binding.id || other.setId === binding.setId;
  return bindingsOnKeys(model, triggerCodes(binding), skip).slice(0, limit);
}

/**
 * The bindings on any of these key codes but those `skip` names, for the Same key elsewhere lists.
 * Shadowed bindings are left out, since Karabiner never runs them. They come in the order of a key
 * answer: fewer modifiers first (Hyper counts as one, layers last), then section order.
 */
export function bindingsOnKeys(model: Model, codes: string[], skip: (binding: Binding) => boolean): Binding[] {
  const found = new Set<Binding>();
  for (const code of codes) {
    for (const binding of model.byKey.get(code) ?? []) {
      if (binding.shadowedBy === undefined && !skip(binding)) found.add(binding);
    }
  }
  return [...found].sort(keyAnswerOrder(model));
}

/**
 * The order of the bindings on one key: fewer modifiers first, the detected Hyper counting
 * as one and layers last, then section order, then display order.
 */
export function keyAnswerOrder(model: Model): (a: Binding, b: Binding) => number {
  const { sectionOf, sectionOrder, position } = viewIndex(model);
  const sectionRank = (binding: Binding) => sectionOrder.get(sectionOf.get(binding.id)?.id ?? "") ?? Infinity;
  return (a, b) =>
    modifierWeight(a, model) - modifierWeight(b, model) ||
    sectionRank(a) - sectionRank(b) ||
    (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity);
}

/** Keyboard order: where the bindings' keys sit (see keymap.ts keyRank), then display order. */
export function keyboardOrder(model: Model): (a: Binding, b: Binding) => number {
  const { position } = viewIndex(model);
  return (a, b) =>
    keyRank(a, model.layout) - keyRank(b, model.layout) ||
    (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity);
}

/** "1 shortcut", "5 shortcuts": a count with its noun. */
export function countText(count: number, noun: string): string {
  return `${count} ${pluralize(noun, count)}`;
}

/** The section a binding is shown in. */
export function bindingSection(model: Model, binding: Binding): Section | undefined {
  return viewIndex(model).sectionOf.get(binding.id);
}

/** A family's entry, which holds its cut title and backs its collapsed row. */
export function familyEntry(model: Model, family: Family): Extract<Entry, { kind: "family" }> | undefined {
  return viewIndex(model).familyEntryOf.get(family.id);
}

/**
 * The concrete row of a binding: a `member` row for a family member, else its `single` row. Search,
 * In front and the set list show bindings this way.
 */
export function bindingRow(model: Model, binding: Binding): Row {
  const family = model.memberOf.get(binding.id);
  const member = family?.members.find((candidate) => candidate.binding.id === binding.id);
  if (family && member) return memberRow(model, family, member);
  const entry = viewIndex(model).singleOf.get(binding.id);
  if (entry) return entryRow(entry);
  // Every binding is in an entry; this only guards a model built by hand.
  const text = shortTitle(binding.description, model.qualifiers);
  return entryRow({ kind: "single", id: binding.id, sectionId: "", order: -1, binding, text });
}

/** A member's own row, titled from its own description: "Focus the Firefox window focused last". */
export function memberRow(model: Model, family: Family, member: Member): Row {
  const { titles } = viewIndex(model);
  let text = titles.get(member.binding.id);
  if (!text) {
    text = shortTitle(member.binding.description, model.qualifiers);
    titles.set(member.binding.id, text);
  }
  return { kind: "member", id: `member:${member.binding.id}`, family, member, text };
}

/** An entry as browse shows it under All: a single binding, or its family collapsed into one row. */
export function entryRow(entry: Entry): Row {
  return entry.kind === "single"
    ? { kind: "single", id: `single:${entry.binding.id}`, entry }
    : { kind: "family", id: `family:${entry.family.id}`, entry };
}

// ---------------------------------------------------------------------------------------------
// In front
// ---------------------------------------------------------------------------------------------

/**
 * The bindings for the app in front when the command opened: those whose frontmost-app condition it
 * meets, and the family members whose value or bundle ID is that app. Hidden when the app is
 * unknown or is Tinycast itself, which says nothing about where the user came from.
 */
function inFrontSection(model: Model, launch: LaunchInfo): ViewSection | undefined {
  const front = launch.front;
  if (!front || isTinycast(front)) return undefined;
  const app = frontAppInfo(front, launch.apps);
  // Bindings that only work in the app come first: this is the one place they can be triggered from.
  const conditional = model.bindings.filter((binding) => meetsFrontCondition(binding, front, launch.apps));
  const members = model.bindings.filter(
    (binding) => !conditional.includes(binding) && memberIsApp(model, binding, front, app),
  );
  const matching = [...conditional, ...members];
  if (matching.length === 0) return undefined;
  const rows = matching.slice(0, maxInFront).map((binding): Row => {
    const row = bindingRow(model, binding);
    return { ...row, id: `${frontRowPrefix}${row.id}` };
  });
  return {
    id: inFrontSectionId,
    title: `${front.name} (in front)`,
    subtitle: countText(matching.length, "shortcut"),
    rows,
  };
}

function isTinycast(front: FrontApp): boolean {
  return front.bundleId === tinycastBundleId || (!front.bundleId && front.name === "Tinycast");
}

function frontAppInfo(front: FrontApp, apps: AppIndex): AppInfo | undefined {
  return (front.bundleId ? apps.byBundleId.get(front.bundleId) : undefined) ?? apps.byName.get(front.name);
}

/** A frontmost_application_if that the app meets; an `_unless` binding works nearly everywhere, so it isn't the app's. */
function meetsFrontCondition(binding: Binding, front: FrontApp, apps: AppIndex): boolean {
  if (binding.conditions.length === 0) return false;
  const requirement = appRequirement(binding.contexts, apps);
  return requirement !== undefined && !requirement.unless && checkFront(requirement, front) === "ok";
}

function memberIsApp(model: Model, binding: Binding, front: FrontApp, app: AppInfo | undefined): boolean {
  const member = model.memberOf.get(binding.id)?.members.find((candidate) => candidate.binding.id === binding.id);
  if (!member) return false;
  if (member.value === front.name) return true;
  if (front.bundleId && member.actionValue === front.bundleId) return true;
  return app !== undefined && member.value === app.name;
}

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

function viewSection(section: Section, rows: Row[], count: number): ViewSection {
  return { id: section.id, title: section.title, subtitle: countText(count, "shortcut"), rows };
}

function isStatus(id: string): id is StatusFilter {
  return (statusIds as readonly string[]).includes(id);
}

function statusPredicate(id: StatusFilter): (b: Binding) => boolean {
  switch (id) {
    case "conditional":
      return (b) => b.conditions.length > 0;
    case "untriggerable":
      return (b) => !b.run.ok;
    case "shadowed":
      return (b) => b.shadowedBy !== undefined;
  }
}

/**
 * "App-specific" when every conditional binding depends on the app in front, as on most configs;
 * "Conditional" once other conditions (a variable, a device) are among them.
 */
function statusTitle(id: StatusFilter, model: Model): string {
  if (id === "untriggerable") return "Can't be triggered";
  if (id === "shadowed") return "Shadowed";
  const conditional = model.bindings.filter(statusPredicate("conditional"));
  const appOnly = conditional.every((binding) =>
    binding.conditions.every((condition) => condition.type.startsWith("frontmost_application_")),
  );
  return appOnly ? "App-specific" : "Conditional";
}

const statusIcons: Record<StatusFilter, IconSpec> = {
  conditional: { kind: "icon", name: "AppWindow" },
  untriggerable: { kind: "icon", name: "MinusCircle", tint: "secondary" },
  shadowed: { kind: "icon", name: "Warning", tint: "red" },
};

/** An area's icon: the app of one of its sections, else Layers for an area of layers, else a keyboard. */
function areaIcon(sections: Section[]): IconSpec {
  const withApp = sections.find((section) => section.areaAppPath);
  if (withApp) return sectionIcon(withApp);
  return sections.every((section) => section.kind === "layer") ? layersIcon : keyboardIcon;
}

/**
 * How many modifiers a binding needs: each Hyper-like key counts as one, folded as its tag folds it
 * (a side-less Hyper modifier included), and layer bindings go last.
 */
function modifierWeight(binding: Binding, model: Model): number {
  if (binding.combo.layer) return 1000;
  const { folded, rest } = foldHypers(binding.combo.mandatory, model.hypers);
  return folded.length + rest.length;
}

import { escapeMarkdown as escape } from "./describe";
import {
  bundleRegexApp,
  comboParts,
  familyComboParts,
  formatContextOf,
  layerLabel,
  pathNameOfRegex,
  shadowedPress,
  shadowingTrigger,
} from "./format";
import { keyLabel } from "./keys";
import { keymapBody, keymapMarkdown, setUsage } from "./keymap";
import { queryCombo } from "./query";
import { renderTemplate } from "./templates";
import { capitalize, clauses, compressValues, shortTitle } from "./text";
import { appRequirement, checkFront } from "./trigger/safety";
import { bindingSection } from "./view";
import type {
  AppIndex,
  Binding,
  ComboParts,
  ComboQuery,
  Condition,
  DetailView,
  Family,
  FormatContext,
  LaunchInfo,
  Layer,
  MetadataItem,
  Model,
  Row,
} from "./types";

// The detail pane of every row kind: an overview of what a shortcut does, not of how karabiner.json
// spells it out. The markdown holds the description and what only the pane can say (that Karabiner
// never runs a binding, a family's values, what the Hyper key means, a keyboard map); the metadata
// holds the shortcut and where it works. Every text from karabiner.json is escaped, so a `|` in a
// value can't break a table.

/** What rowDetail needs besides the key labels. */
export interface DetailContext extends FormatContext {
  apps: AppIndex;
}

type Tag = Extract<MetadataItem, { kind: "tags" }>["tags"][number];

/** A family's member table stops here; the pane is narrow and the picker lists them all anyway. */
const maxTableRows = 40;

/** Karabiner's default for basic.simultaneous_threshold_milliseconds, which a simlayer uses. */
const defaultSimultaneousMs = 50;
const simultaneousParameter = "basic.simultaneous_threshold_milliseconds";

/**
 * The detail pane of a row. Single and member rows say that Karabiner never runs them when it
 * doesn't, then give their description (clauses as bullets, a member's value in bold); the Hyper key
 * adds what Hyper means. Family rows give the template, the values and how variants differ; free,
 * free-keys, layer and more rows say what they stand for. The metadata is the shortcut, the apps it
 * works in and its device.
 */
export function rowDetail(row: Row, model: Model, launch: LaunchInfo, ctx: DetailContext): DetailView {
  switch (row.kind) {
    case "single":
      return bindingDetail(row.entry.binding, model, launch, ctx);
    case "member":
      return bindingDetail(row.member.binding, model, launch, ctx, row.member.value);
    case "family":
      return familyDetail(row.entry.family, launch, ctx);
    case "free":
      return freeDetail(row.combo, row.where, model, ctx);
    case "free-keys":
      return freeKeysDetail(row.setId, row.keys, model);
    case "layer":
      return layerDetail(row.layer, model);
    case "more":
      return {
        markdown: escape(`The filter (${row.filterTitle}) hides these matches. ↵ searches all shortcuts.`),
        metadata: [],
      };
  }
}

// ---------------------------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------------------------

function bindingDetail(
  binding: Binding,
  model: Model,
  launch: LaunchInfo,
  ctx: DetailContext,
  value?: string,
): DetailView {
  const blocks: string[] = [];
  const shadowed = shadowedLine(binding, model, ctx);
  if (shadowed) blocks.push(shadowed);
  blocks.push(descriptionBlock(binding.description, value));
  if (model.hyper?.bindingId === binding.id) blocks.push(hyperBlock(binding, model, ctx));
  return {
    markdown: blocks.join("\n\n"),
    metadata: placeMetadata(comboParts(binding.combo, ctx), binding.contexts, binding.device, launch, ctx.apps),
  };
}

/** "**Karabiner never runs this:** … takes Hyper F first." for a shadowed binding. */
function shadowedLine(binding: Binding, model: Model, ctx: DetailContext): string | undefined {
  if (binding.shadowedBy === undefined) return undefined;
  const other = model.byId.get(binding.shadowedBy);
  const name = other ? shadowerName(other, binding, model) : (shadowingTrigger(binding, model) ?? "another binding");
  return `**Karabiner never runs this:** ${escape(name)} takes ${escape(shadowedPress(binding, ctx))} first.`;
}

/** The rule that wins, by its section title; the binding's own short title when both are in one section. */
function shadowerName(other: Binding, binding: Binding, model: Model): string {
  const section = bindingSection(model, other);
  if (section && section.id !== bindingSection(model, binding)?.id) return section.title;
  return `“${shortTitle(other.description, model.qualifiers).title}”`;
}

/**
 * What the Hyper key means for every other row. When modifiers held with it add to it, a real
 * binding shows how ("For example, **Hyper ⌘ A** is ⇪ Caps Lock + left ⌘ + A."), instead of a list
 * of those modifiers, which the author's own description tends to give already.
 */
function hyperBlock(binding: Binding, model: Model, ctx: DetailContext): string {
  const hyper = model.hyper!;
  const key = keyLabel(hyper.key, ctx.layout);
  const text = `Every **${escape(hyper.name)}** shortcut here means: hold ${escape(key)} and press the rest.`;
  // Only the modifiers its optional list lets through can be held with it.
  if (binding.combo.optional.length === 0) return text;
  // A letter key reads best as the example, so one is preferred over ⏎ or an arrow.
  const candidates = model.bindings.filter(
    (other) => /^mods:[^+]+\+hyper$/.test(other.setId) && other.combo.key.type === "key_code" && !other.shadowedBy,
  );
  const example =
    candidates.find((other) => /^[A-Z]$/.test(comboParts(other.combo, ctx).key)) ?? candidates[0] ?? undefined;
  if (!example) return text;
  const parts = comboParts(example.combo, ctx);
  return `${text} For example, **${escape(parts.text)}** is ${escape(parts.physical)}.`;
}

/**
 * The metadata of a binding or family: the shortcut as the row's colored tag shows it, the apps it
 * works in (or doesn't) when an app condition limits it, and the device it belongs to.
 */
function placeMetadata(
  parts: ComboParts,
  contexts: Condition[][],
  device: string | undefined,
  launch: LaunchInfo,
  apps: AppIndex,
): MetadataItem[] {
  const tag: Tag = parts.color ? { text: parts.text, color: parts.color } : { text: parts.text };
  const items: MetadataItem[] = [{ kind: "tags", title: "Shortcut", tags: [tag] }];
  const onlyIn = onlyInItem(contexts, launch, apps);
  if (onlyIn) items.push(onlyIn);
  if (device) items.push({ kind: "label", title: "Device", text: device });
  return items;
}

/**
 * The apps a binding works in (or doesn't, for `_unless`), with their icons, and an orange tag when
 * the app in front at launch doesn't fit. Undefined for a binding that works in any app.
 */
function onlyInItem(contexts: Condition[][], launch: LaunchInfo, apps: AppIndex): MetadataItem | undefined {
  const requirement = appRequirement(contexts, apps);
  if (!requirement) return undefined;
  const named = requirement.contexts.flat().filter((condition) => condition.unless === requirement.unless);
  const tags: Tag[] = [];
  const seen = new Set<string>();
  const add = (tag: Tag) => {
    if (seen.has(tag.text)) return;
    seen.add(tag.text);
    tags.push(tag);
  };
  for (const regex of named.flatMap((condition) => condition.bundleIds)) {
    const { name, app } = bundleRegexApp(regex, apps);
    add(app ? { text: name, icon: { kind: "app", path: app.path } } : { text: name });
  }
  for (const regex of named.flatMap((condition) => condition.filePaths)) add({ text: pathNameOfRegex(regex) });

  const front = launch.front;
  if (front && checkFront(requirement, front) === "mismatch") {
    add({
      text: requirement.unless
        ? `Doesn't work in ${front.name}`
        : `${requirement.name} isn't in front: Tinycast opened over ${front.name}`,
      color: "orange",
    });
  }
  return { kind: "tags", title: requirement.unless ? "Not in" : "Only in", tags };
}

// ---------------------------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------------------------

function familyDetail(family: Family, launch: LaunchInfo, ctx: DetailContext): DetailView {
  const blocks = [descriptionBlock(familyText(family)), valuesBlock(family, ctx)];
  const variants = variantsBlock(family);
  if (variants) blocks.push(variants);

  const first = family.members[0]?.binding;
  // Members merged from one rule usually share their app condition; only then is it the family's.
  const contexts = JSON.stringify(first?.contexts ?? []);
  const shared = family.members.every((member) => JSON.stringify(member.binding.contexts) === contexts);
  // Grouping keeps devices apart, so the first member's device is every member's.
  const metadata = placeMetadata(
    familyComboParts(family, ctx),
    first && shared ? first.contexts : [],
    first?.device,
    launch,
    ctx.apps,
  );
  return { markdown: blocks.join("\n\n"), metadata };
}

/**
 * The values of a family: one line when they are the keys' labels ("**Workspaces on their own
 * keys:** 1–9, 0, A–Z, Ä, Ö, Ü"), else a two-column table named after the placeholder ("| Key |
 * App |") or, for a table family, after the template's verb ("| Key | Paste |"). Members with
 * different modifiers get their whole shortcut in the Key column.
 */
function valuesBlock(family: Family, ctx: FormatContext): string {
  const values = family.members.map((member) => member.value);
  const plural = capitalize(family.plural);
  if (family.keyRelation === "identical") {
    return `**${escape(plural)} on their own keys:** ${escape(compressValues(values))}`;
  }
  if (family.keyRelation === "mostly") {
    const exceptions = family.members
      .filter((member) => comboParts(member.binding.combo, ctx).key.toLowerCase() !== member.value.toLowerCase())
      .map((member) => `${member.value} on ${comboParts(member.binding.combo, ctx).key}`);
    const suffix = exceptions.length > 0 ? ` (${exceptions.join(", ")})` : "";
    return `**${escape(plural)}, mostly on their own keys:** ${escape(compressValues(values) + suffix)}`;
  }

  const column = family.table ? templateVerb(family) : titleCase(family.placeholder);
  const multiShape = new Set(family.members.map((member) => member.binding.setId)).size > 1;
  const rows = family.members.slice(0, maxTableRows).map((member) => {
    const parts = comboParts(member.binding.combo, ctx);
    return `| ${escape(multiShape ? parts.text : parts.key)} | ${escape(member.value)} |`;
  });
  const table = [`| Key | ${escape(column)} |`, "| --- | --- |", ...rows].join("\n");
  const more = family.members.length - maxTableRows;
  return more > 0 ? `${table}\n\n… and ${more} more` : table;
}

function variantsBlock(family: Family): string | undefined {
  const variants = family.members.filter((member) => member.variant);
  if (variants.length === 0) return undefined;
  const lines = variants.map((member) => {
    const note = member.note;
    const text =
      note?.kind === "inserted"
        ? note.text
        : capitalize(note?.kind === "differs" ? note.description : member.binding.description);
    return `- **${escape(member.value)}:** ${escape(text)}`;
  });
  const values = variants.map((member) => escape(member.value)).join(", ");
  return `**Different for ${values}:**\n\n${lines.join("\n")}`;
}

/** The template with ‹placeholder› in each slot: "focus the ‹app› window focused last, …". */
function familyText(family: Family): string {
  return capitalize(renderTemplate(family.template, family.placeholder));
}

/** The verb a table family's template starts with ("paste ‹›" → "Paste"), else its placeholder. */
function templateVerb(family: Family): string {
  const verb = /^\s*([\p{L}]+)\s*$/u.exec(family.template.parts[0] ?? "")?.[1];
  return verb ? capitalize(verb) : titleCase(family.placeholder);
}

// ---------------------------------------------------------------------------------------------
// Free, free keys, layers
// ---------------------------------------------------------------------------------------------

/**
 * A free combo in one sentence, saying where it is free when bindings take it only under some
 * conditions ("Outside UTM, no Karabiner shortcut uses \<."), and that macOS or apps may still use it.
 */
function freeDetail(q: ComboQuery, where: string | undefined, model: Model, ctx: DetailContext): DetailView {
  const parts = comboParts(queryCombo(q, model), ctx);
  const name = escape(q.canonical || parts.text);
  const unused = where
    ? `${escape(capitalize(where))}, no Karabiner shortcut uses ${name}.`
    : `No Karabiner shortcut uses ${name}.`;
  const tag: Tag = parts.color ? { text: parts.text, color: parts.color } : { text: parts.text };
  return {
    markdown: `${unused} macOS or apps may still use it.`,
    metadata: [{ kind: "tags", title: "Shortcut", tags: [tag] }],
  };
}

/** The keyboard map of the set, or the free keys alone for a set no binding uses. */
function freeKeysDetail(setId: string, keys: string[], model: Model): DetailView {
  const set = model.sets.find((candidate) => candidate.id === setId);
  if (!set) return { markdown: `**Free:** ${keys.map((key) => escape(key)).join(" ")}`, metadata: [] };
  return { markdown: keymapMarkdown(setUsage(model, set), model), metadata: [] };
}

/** How to use the layer ("Hold S, then press a key, or press both within 300 ms.") and its keyboard map. */
function layerDetail(layer: Layer, model: Model): DetailView {
  const ctx = formatContextOf(model);
  const both = layer.kind === "simlayer" ? `, or press both within ${layerThreshold(layer, model)} ms` : "";
  const blocks = [escape(`${capitalize(layerLabel(layer, ctx))}, then press a key${both}.`)];
  const set = model.sets.find((candidate) => candidate.layer?.variable === layer.variable);
  if (set) blocks.push(keymapBody(setUsage(model, set), model.layout));
  return { markdown: blocks.join("\n\n"), metadata: [] };
}

function layerThreshold(layer: Layer, model: Model): number {
  return layer.thresholdMs ?? model.parameters[simultaneousParameter] ?? defaultSimultaneousMs;
}

// ---------------------------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------------------------

/**
 * The description as a paragraph, or as bullets when it has two or more top-level "; " clauses.
 * Each occurrence of the member's value that stands as its own word is bold.
 */
function descriptionBlock(description: string, value?: string): string {
  const parts = clauses(description);
  if (parts.length >= 2) return parts.map((clause) => `- ${withBoldValue(capitalize(clause), value)}`).join("\n");
  return withBoldValue(capitalize(description.trim()), value);
}

function withBoldValue(text: string, value: string | undefined): string {
  if (!value) return escape(text);
  let out = "";
  let from = 0;
  let at = text.indexOf(value);
  while (at !== -1) {
    const end = at + value.length;
    if (!isWordChar(text[at - 1]) && !isWordChar(text[end])) {
      out += `${escape(text.slice(from, at))}**${escape(value)}**`;
      from = end;
      at = text.indexOf(value, end);
    } else {
      at = text.indexOf(value, at + 1);
    }
  }
  return out + escape(text.slice(from));
}

function isWordChar(char: string | undefined): boolean {
  return char !== undefined && /[\p{L}\p{N}]/u.test(char);
}

function titleCase(text: string): string {
  return text.replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toUpperCase());
}

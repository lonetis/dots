import { describeCommand, describeOutputs, escapeMarkdown, type CommandView } from "./describe";
import { isInternalEvent, outputLists, shellCommands } from "./events";
import {
  bundleRegexApp,
  comboParts,
  conditionText,
  familyComboParts,
  formatContextOf,
  layerLabel,
  modifierText,
  optionalText,
  pathNameOfRegex,
  shadowedPress,
  shadowingTrigger,
} from "./format";
import { sectionIcon } from "./icons";
import { keyLabel } from "./keys";
import { keymapBody, keymapMarkdown, setUsage } from "./keymap";
import { queryCombo } from "./query";
import { layerTitle } from "./sections";
import { renderTemplate } from "./templates";
import { capitalize, clauses, compressValues, lowerFirst, shortTitle } from "./text";
import { appRequirement, checkFront, frontVerdict, needsConfirmation } from "./trigger/safety";
import { bindingSection, bindingsOnKeys, countText, familyEntry, maxElsewhere, sameKeyElsewhere } from "./view";
import type {
  AppIndex,
  Binding,
  ComboParts,
  ComboQuery,
  Condition,
  DetailView,
  Entry,
  Family,
  FormatContext,
  FreeWhere,
  LaunchInfo,
  Layer,
  Member,
  MetadataItem,
  Model,
  Row,
  Section,
  TagColor,
  TitleParts,
} from "./types";

// The detail pane of every row kind: markdown with what to press, what it does and how it runs,
// and metadata stacked below it. Every text from karabiner.json goes through escapeMarkdown, so a `|`
// in a value can't break a table and a backtick can't open a code span.

/** What rowDetail needs besides the key labels. */
export interface DetailContext extends FormatContext {
  apps: AppIndex;
  /** The Ask Before Triggering preference; without it the default, which asks before risky shortcuts. */
  confirm?: "risky" | "always" | "never";
  /** The value last triggered in each family, by family id, for the family row's ⌘↵ hint. */
  lastValues?: ReadonlyMap<string, string>;
}

type FamilyEntry = Extract<Entry, { kind: "family" }>;
type Tag = Extract<MetadataItem, { kind: "tags" }>["tags"][number];

/** A family's member table stops here; the pane is narrow and the picker lists them all anyway. */
const maxTableRows = 40;

/** Karabiner's default for basic.simultaneous_threshold_milliseconds, which a simlayer uses. */
const defaultSimultaneousMs = 50;
const simultaneousParameter = "basic.simultaneous_threshold_milliseconds";

/**
 * The detail pane of a row. Single and member rows describe their binding: a problem line if
 * Karabiner never runs it or it can't be triggered, `## <combo>`, the description (clauses as
 * bullets, a member's value in bold), notes, what it runs, the same key under other modifiers, and
 * metadata from Shortcut to Not checked. Family rows show the template, the values and variants and
 * the action template; free, free-keys, layer and more rows say what they stand for.
 */
export function rowDetail(row: Row, model: Model, launch: LaunchInfo, ctx: DetailContext): DetailView {
  switch (row.kind) {
    case "single":
      return bindingDetail(row.entry.binding, row.entry.text, model, launch, ctx);
    case "member":
      return bindingDetail(row.member.binding, row.text, model, launch, ctx, row);
    case "family":
      return familyDetail(row.entry, model, launch, ctx, row.matches);
    case "free":
      return freeDetail(row.combo, row.where, model, ctx);
    case "free-keys":
      return freeKeysDetail(row.setId, row.keys, model);
    case "layer":
      return layerDetail(row.layer, row.section, model);
    case "more":
      return {
        markdown: `## ${countText(row.count, "more match")}\n\n${escape(`They are outside ${row.filterTitle}. ↵ searches all shortcuts.`)}`,
        metadata: [],
      };
  }
}

/**
 * The Karabiner `from` of a free combo, as JSON: the key (or the chord's keys) and the mandatory
 * modifiers, Hyper spelled out. A layer press is wrapped with the layer's variable_if condition,
 * since the key alone isn't the press. For the free row's code block and its Copy action.
 */
export function freeFromJson(q: ComboQuery, model: Model): string {
  const combo = queryCombo(q, model);
  const from: Record<string, unknown> =
    combo.key.type === "simultaneous"
      ? { simultaneous: combo.key.codes.map((code) => ({ key_code: code })) }
      : { key_code: combo.key.type === "none" ? "" : combo.key.code };
  if (combo.mandatory.length > 0) from.modifiers = { mandatory: combo.mandatory };
  if (!combo.layer) return JSON.stringify(from, null, 2);
  const conditions = [{ type: "variable_if", name: combo.layer.variable, value: combo.layer.on }];
  return JSON.stringify({ from, conditions }, null, 2);
}

// ---------------------------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------------------------

function bindingDetail(
  binding: Binding,
  text: TitleParts,
  model: Model,
  launch: LaunchInfo,
  ctx: DetailContext,
  member?: { family: Family; member: Member },
): DetailView {
  const parts = comboParts(binding.combo, ctx);
  const commands = shellCommands(binding.manipulator);
  const views = commands.map((command) => describeCommand(command, ctx.apps));
  const blocks: string[] = [...problemLines(binding, model, ctx), `## ${heading(parts.text)}`];

  blocks.push(descriptionBlock(withoutQualifier(binding.description, text.qualifier), member?.member.value));
  if (model.hyper?.bindingId === binding.id) blocks.push(hyperBlock(binding, model, ctx));

  const notes: string[] = [];
  if (text.qualifier) notes.push(qualifierNote(text.qualifier));
  if (binding.run.ok) notes.push(...binding.run.notes.map((note) => escape(sentence(note))));
  if (views.some((view) => view.needsAutomation)) notes.push("Needs Automation for System Events, asked once.");
  if (binding.synthesized) notes.push("_No description in karabiner.json; generated from what it sends._");
  if (notes.length > 0) blocks.push(quote(notes));

  const outputs = isShellOnly(binding)
    ? views.flatMap((view) => (view.summary ? [view.summary] : []))
    : describeOutputs(binding, { ...ctx, parameters: model.parameters });
  if (outputs.length === 1) blocks.push(escape(outputs[0]));
  // A different bullet starts a new list, so these don't merge with the description's bullets above.
  else if (outputs.length > 1) blocks.push(outputs.map((line) => `* ${escape(line)}`).join("\n"));
  blocks.push(...views.map(commandBlock));

  const elsewhere = sameKeyElsewhere(model, binding, maxElsewhere);
  if (elsewhere.length > 0) blocks.push(elsewhereBlock(elsewhere, model, ctx));

  return { markdown: blocks.join("\n\n"), metadata: bindingMetadata(binding, parts, model, launch, ctx, member) };
}

function problemLines(binding: Binding, model: Model, ctx: DetailContext): string[] {
  const lines: string[] = [];
  if (binding.shadowedBy !== undefined) {
    const other = model.byId.get(binding.shadowedBy);
    const name = other ? shadowerName(other, binding, model) : (shadowingTrigger(binding, model) ?? "another binding");
    const press = shadowedPress(binding, ctx);
    lines.push(`**Karabiner never runs this:** ${escape(name)} takes ${escape(press)} first.`);
  }
  if (!binding.run.ok) {
    // The reason continues the bold lead-in, so it keeps its lower-case start.
    lines.push(`**Can't be triggered from here:** ${escape(binding.run.reason.trim().replace(/\.+$/, ""))}.`);
  }
  return lines;
}

/** The rule that wins, by its section title; the binding's own short title when both are in one section. */
function shadowerName(other: Binding, binding: Binding, model: Model): string {
  const section = bindingSection(model, other);
  if (section && section.id !== bindingSection(model, binding)?.id) return section.title;
  return `“${shortTitle(other.description, model.qualifiers).title}”`;
}

/** What the Hyper key means for every other row, with a real binding as the example. */
function hyperBlock(binding: Binding, model: Model, ctx: DetailContext): string {
  const hyper = model.hyper!;
  const key = keyLabel(hyper.key, ctx.layout);
  let text = `Every **${escape(hyper.name)}** shortcut here means: hold ${escape(key)} and press the rest.`;
  const adds = addedModifiers(binding.combo.optional);
  if (!adds) return text;
  text += ` ${adds} held with ${escape(key)} add to it`;
  // A letter key reads best as the example, so one is preferred over ⏎ or an arrow.
  const candidates = model.bindings.filter(
    (other) => /^mods:[^+]+\+hyper$/.test(other.setId) && other.combo.key.type === "key_code" && !other.shadowedBy,
  );
  const example =
    candidates.find((other) => /^[A-Z]$/.test(comboParts(other.combo, ctx).key)) ?? candidates[0] ?? undefined;
  if (!example) return `${text}.`;
  const parts = comboParts(example.combo, ctx);
  return `${text}: **${escape(parts.text)}** is ${escape(parts.physical)}.`;
}

/**
 * The modifiers a key's optional list lets through, written as tags and the Keys line write them
 * ("⌃⌥⇧⌘", "right ⌘"), or "Any modifiers" for `any`.
 */
function addedModifiers(optional: string[]): string | undefined {
  if (optional.includes("any")) return "Any modifiers";
  return modifierText(optional) || undefined;
}

function bindingMetadata(
  binding: Binding,
  parts: ComboParts,
  model: Model,
  launch: LaunchInfo,
  ctx: DetailContext,
  member?: { family: Family; member: Member },
): MetadataItem[] {
  const items: MetadataItem[] = [shortcutItem(parts)];
  const optional = optionalText(binding.combo);
  items.push(label("Keys", optional ? `${parts.physical} · ${optional}` : parts.physical));
  const section = bindingSection(model, binding);
  if (section) items.push({ kind: "label", title: "Section", text: sectionPath(section), icon: sectionIcon(section) });
  if (binding.combo.layer) items.push(label("Layer", layerText(binding.combo.layer, binding, model, ctx)));
  const onlyIn = onlyInItem(binding.contexts, launch, ctx.apps);
  if (onlyIn) items.push(onlyIn);
  const tapOrHold = outputLists(binding.manipulator).some(
    (list) => (list.slot === "to_if_alone" || list.slot === "to_if_held_down") && list.events.length > 0,
  );
  if (tapOrHold) {
    const lines = describeOutputs(binding, { ...ctx, parameters: model.parameters });
    if (lines.length > 0) items.push(label("Tap / Hold", lines.join(" · ")));
  }
  items.push(triggerItem(binding, launch, ctx));
  if (member) {
    const index = member.family.members.indexOf(member.member);
    const title = familyEntry(model, member.family)?.text.title ?? familyText(member.family);
    items.push(label("Family", `${index + 1} of ${member.family.members.length} · ${title}`));
  }
  items.push(label("Source", sourceText(binding)));
  const notChecked = conditionText(
    binding.contexts
      .map((conditions) => conditions.filter((condition) => !isAppCondition(condition)))
      .filter((conditions) => conditions.length > 0),
    ctx.apps,
  );
  if (notChecked) items.push(label("Not checked", notChecked));
  return items;
}

/**
 * "symbols: hold S, then 1, or both within 300 ms", "open: hold Hyper O, then G"; the threshold is
 * the manipulator's, the layer's or the profile's.
 */
function layerText(layer: Layer, binding: Binding, model: Model, ctx: FormatContext): string {
  const key = comboParts({ ...binding.combo, layer: undefined, mandatory: [] }, ctx).key;
  const text = `${layer.variable}: ${layerLabel(layer, ctx)}, then ${key}`;
  if (layer.kind !== "simlayer") return text;
  const ms = binding.manipulator.parameters?.[simultaneousParameter] ?? layerThreshold(layer, model);
  return `${text}, or both within ${ms} ms`;
}

function layerThreshold(layer: Layer, model: Model): number {
  return layer.thresholdMs ?? model.parameters[simultaneousParameter] ?? defaultSimultaneousMs;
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

/** Yes, Asks first, Switches to UTM first, or No with the reason: what the Trigger action will do. */
function triggerItem(binding: Binding, launch: LaunchInfo, ctx: DetailContext): MetadataItem {
  const no = (reason: string): MetadataItem => ({
    kind: "tags",
    title: "Trigger",
    tags: [{ text: "No", color: "red" }, { text: sentence(reason, false) }],
  });
  if (!binding.run.ok) return no(capitalize(binding.run.reason));
  const verdict = frontVerdict(binding.contexts, launch);
  if (verdict.kind === "refuse") return no(verdict.title);
  const tags: Tag[] = [];
  if (verdict.kind === "activate") {
    tags.push({
      text: `Switches to ${verdict.app.name} first`,
      color: "yellow",
      icon: { kind: "app", path: verdict.app.path },
    });
  }
  if (needsConfirmation(binding, ctx.confirm ?? "risky")) tags.push({ text: "Asks first", color: "orange" });
  if (tags.length === 0) tags.push({ text: "Yes", color: "green" });
  return { kind: "tags", title: "Trigger", tags };
}

/**
 * Where the binding is in karabiner.json, verbatim so it can be searched for: "omniwm: app
 * management · manipulator 7", "fn_function_keys · entry 1", with the device for device entries.
 */
function sourceText(binding: Binding): string {
  if (binding.source === "rule") return `${binding.ruleName} · manipulator ${binding.manipulatorIndex + 1}`;
  const device = binding.device ? `device ${binding.device} · ` : "";
  return `${device}${binding.source} · entry ${binding.manipulatorIndex + 1}`;
}

/**
 * Other bindings on the same key, one line each: the combo in bold, a middle dot, then the title.
 * Tinycast draws inline code without a background, so a code chip would run into the title.
 */
function elsewhereBlock(bindings: Binding[], model: Model, ctx: DetailContext): string {
  const lines = bindings.map((other) => {
    const combo = escape(comboParts(other.combo, ctx).text);
    return `- **${combo}** · ${escape(shortTitle(other.description, model.qualifiers).title)}`;
  });
  return `**Same key elsewhere**\n\n${lines.join("\n")}`;
}

// ---------------------------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------------------------

function familyDetail(
  entry: FamilyEntry,
  model: Model,
  launch: LaunchInfo,
  ctx: DetailContext,
  matches?: Member[],
): DetailView {
  const family = entry.family;
  const parts = familyComboParts(family, ctx);
  const blocks = [`## ${heading(parts.text)}`];
  blocks.push(descriptionBlock(withoutQualifier(familyText(family), entry.text.qualifier)));

  const first = family.members.find((member) => !member.variant) ?? family.members[0];
  const action =
    family.actionTemplate &&
    first &&
    isShellOnly(first.binding) &&
    shellCommands(first.binding.manipulator).length === 1
      ? describeCommand(renderTemplate(family.actionTemplate, family.placeholder), ctx.apps)
      : undefined;
  const notes: string[] = [];
  if (entry.text.qualifier) notes.push(qualifierNote(entry.text.qualifier));
  if (action?.needsAutomation) notes.push("Needs Automation for System Events, asked once.");
  if (notes.length > 0) blocks.push(quote(notes));

  if (matches && matches.length > 0) {
    blocks.push(`**${matches.length} match:** ${matches.map((member) => escape(member.value)).join(", ")}`);
  }
  blocks.push(valuesBlock(family, ctx));
  const variants = variantsBlock(family);
  if (variants) blocks.push(variants);

  if (action) {
    if (action.summary) blocks.push(escape(action.summary));
    blocks.push(commandBlock(action));
  } else if (first) {
    const lines = describeOutputs(first.binding, { ...ctx, parameters: model.parameters });
    const example = lowerFirst(lines.join(" · "));
    if (lines.length > 0) blocks.push(`For example, **${escape(first.value)}**: ${escape(example)}`);
  }

  const variantCount = family.members.filter((member) => member.variant).length;
  const items: MetadataItem[] = [shortcutItem(parts)];
  items.push(
    label("Members", `${family.members.length} ${family.plural}${variantCount > 0 ? ` (${variantCount} differ)` : ""}`),
  );
  const section = model.sections.find((candidate) => candidate.id === family.sectionId);
  if (section) items.push({ kind: "label", title: "Section", text: sectionPath(section), icon: sectionIcon(section) });
  // Members merged from one rule usually share their app condition; only then is it the family's.
  const contexts = JSON.stringify(first?.binding.contexts ?? []);
  if (first && family.members.every((member) => JSON.stringify(member.binding.contexts) === contexts)) {
    const onlyIn = onlyInItem(first.binding.contexts, launch, ctx.apps);
    if (onlyIn) items.push(onlyIn);
  }
  const last = ctx.lastValues?.get(family.id);
  const lastKnown = last !== undefined && family.members.some((member) => member.value === last);
  items.push(label("Trigger", `↵ picks one${lastKnown ? `, ⌘↵ triggers ${last} again` : ""}`));
  return { markdown: blocks.join("\n\n"), metadata: items };
}

/**
 * The values of a family: one line when they are the keys' labels ("**39 workspaces, each on its
 * own key:** 1–9, 0, A–Z, Ä, Ö, Ü"), else a two-column table named after the placeholder ("| Key |
 * App |") or, for a table family, after the template's verb ("| Key | Paste |"). Members with
 * different modifiers get their whole shortcut in the Key column.
 */
function valuesBlock(family: Family, ctx: FormatContext): string {
  const values = family.members.map((member) => member.value);
  const count = `${family.members.length} ${family.plural}`;
  if (family.keyRelation === "identical") {
    return `**${escape(count)}, each on its own key:** ${escape(compressValues(values))}`;
  }
  if (family.keyRelation === "mostly") {
    const exceptions = family.members
      .filter((member) => comboParts(member.binding.combo, ctx).key.toLowerCase() !== member.value.toLowerCase())
      .map((member) => `${member.value} on ${comboParts(member.binding.combo, ctx).key}`);
    const suffix = exceptions.length > 0 ? ` (${exceptions.join(", ")})` : "";
    return `**${escape(count)}, nearly all on their own key:** ${escape(compressValues(values) + suffix)}`;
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
 * A free combo: where it is free, if only under some conditions ("In UTM, bindings use \< (\<);
 * outside UTM, no binding in **Default profile** does."), its Karabiner `from`, and the bindings on
 * its key under other modifiers.
 */
function freeDetail(q: ComboQuery, where: FreeWhere | undefined, model: Model, ctx: DetailContext): DetailView {
  const combo = queryCombo(q, model);
  const parts = comboParts(combo, ctx);
  const name = q.canonical || parts.text;
  const profile = `**${escape(model.profile)}**`;
  const keys = `${escape(name)} (${escape(parts.physical)})`;
  const lead = where
    ? `${escape(capitalize(where.taken))}, bindings use ${keys}; ${escape(where.free)}, no binding in ${profile} does.`
    : `No binding in ${profile} uses ${keys}.`;
  const blocks = [
    `## ${heading(`${name} is free${where ? ` ${where.free}` : ""}`)}`,
    `${lead} Only Karabiner's rules are checked: macOS or apps may still use it.`,
    codeBlock(freeFromJson(q, model), "json"),
  ];

  const codes = q.chord ?? (q.key ? [q.key] : []);
  const elsewhere = bindingsOnKeys(model, codes, () => false).slice(0, maxElsewhere);
  if (elsewhere.length > 0) blocks.push(elsewhereBlock(elsewhere, model, ctx));
  return { markdown: blocks.join("\n\n"), metadata: [shortcutItem(parts), label("Keys", parts.physical)] };
}

function freeKeysDetail(setId: string, keys: string[], model: Model): DetailView {
  const set = model.sets.find((candidate) => candidate.id === setId);
  const free = label("Free", countText(keys.length, "key"));
  if (!set) {
    return { markdown: `## Free keys\n\n${keys.map((key) => escape(key)).join(" ")}`, metadata: [free] };
  }
  const tag: Tag = set.color ? { text: set.label, color: set.color } : { text: set.label };
  return {
    markdown: keymapMarkdown(setUsage(model, set), model),
    metadata: [{ kind: "tags", title: "Modifiers", tags: [tag] }, free],
  };
}

function layerDetail(layer: Layer, section: Section | undefined, model: Model): DetailView {
  const ctx = formatContextOf(model);
  // A layer without bindings has no section, so it reads as its section would.
  const count = section?.bindingCount ?? 0;
  const blocks = [`## ${heading(section?.title ?? layerTitle(layer, ctx))}`];
  const hold = layerLabel(layer, ctx);
  const both = layer.kind === "simlayer" ? `, or press both within ${layerThreshold(layer, model)} ms` : "";
  blocks.push(escape(`${capitalize(hold)}, then press a key${both}. ${countText(count, "shortcut")}.`));
  const set = model.sets.find((candidate) => candidate.layer?.variable === layer.variable);
  if (set) blocks.push(keymapBody(setUsage(model, set), model.layout));
  const metadata: MetadataItem[] = [label("Layer", `${layer.variable}: ${hold}`)];
  if (section)
    metadata.push({ kind: "label", title: "Section", text: sectionPath(section), icon: sectionIcon(section) });
  metadata.push(label("Shortcuts", String(count)));
  return { markdown: blocks.join("\n\n"), metadata };
}

// ---------------------------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------------------------

/** Plain text made literal in markdown. */
function escape(text: string): string {
  return escapeMarkdown(text, "table");
}

/** Heading text: escaped, and `#` too, which a heading would otherwise take as its closing sequence. */
function heading(text: string): string {
  return escape(text).replace(/#/g, "\\#");
}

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

/** The description without the shared prefix the row shows as its qualifier ("niri only: "). */
function withoutQualifier(description: string, qualifier: string | undefined): string {
  const text = description.trim();
  if (!qualifier || !text.toLowerCase().startsWith(`${qualifier.toLowerCase()}:`)) return text;
  return text.slice(qualifier.length + 1).trim();
}

function qualifierNote(qualifier: string): string {
  return `Marked “${escape(qualifier)}” in its description.`;
}

/**
 * Notes as quotes, one paragraph each. Tinycast only takes a line starting with "> " as a quote, so
 * a bare ">" between them would show as text.
 */
function quote(notes: string[]): string {
  return notes.map((note) => `> ${note}`).join("\n\n");
}

/** A fenced code block whose fence is longer than any backtick run inside, so the text can't close it. */
function codeBlock(text: string, language = ""): string {
  const longest = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longest + 1));
  return `${fence}${language}\n${text}\n${fence}`;
}

/** A shell command as the pane shows it: the display form in a code block, the variables as chips below. */
function commandBlock(view: CommandView): string {
  const block = codeBlock(view.display);
  if (view.env.length === 0) return block;
  return `${block}\n\n${view.env.map(([name, value]) => escapeMarkdown(`${name}=${value}`, "inline")).join(" ")}`;
}

/** The first letter capitalized and one full stop at the end. */
function sentence(text: string, withStop = true): string {
  const trimmed = capitalize(text.trim().replace(/\.+$/, ""));
  return withStop ? `${trimmed}.` : trimmed;
}

function titleCase(text: string): string {
  return text.replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toUpperCase());
}

// ---------------------------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------------------------

function label(title: string, text: string, color?: TagColor): MetadataItem {
  return color ? { kind: "label", title, text, color } : { kind: "label", title, text };
}

/** The combo as the row's colored tag shows it. */
function shortcutItem(parts: ComboParts): MetadataItem {
  const tag: Tag = parts.color ? { text: parts.text, color: parts.color } : { text: parts.text };
  return { kind: "tags", title: "Shortcut", tags: [tag] };
}

/** "OmniWM › App management", "Layers › Emoji layer · hold . (period)", "General". */
function sectionPath(section: Section): string {
  if (section.title === section.area || section.title.startsWith(`${section.area} › `)) return section.title;
  return `${section.area} › ${section.title}`;
}

function isAppCondition(condition: Condition): boolean {
  return typeof condition?.type === "string" && condition.type.startsWith("frontmost_application_");
}

// ---------------------------------------------------------------------------------------------
// Outputs
// ---------------------------------------------------------------------------------------------

/**
 * True when a binding only runs shell commands from its plain `to`: its code blocks then say it
 * all, and only a recognized summary is worth a line above them.
 */
function isShellOnly(binding: Binding): boolean {
  const lists = outputLists(binding.manipulator).filter((list) => list.events.length > 0);
  if (lists.some((list) => list.slot !== "to")) return false;
  const acting = (lists[0]?.events ?? []).filter((event) => !isInternalEvent(event));
  return acting.length > 0 && acting.every((event) => typeof event.shell_command === "string");
}

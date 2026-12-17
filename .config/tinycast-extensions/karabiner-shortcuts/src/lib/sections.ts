import { appForCommand, appForConditions, appInText, compactName } from "./apps";
import { shellCommands, toEvents } from "./events";
import { layerName, layerTrigger } from "./format";
import { keyLabel, keyName } from "./keys";
import { capitalize } from "./text";
import type { AppIndex, AppInfo, Binding, FormatContext, Hyper, Layer, Layout, Section } from "./types";

// Sections and areas: a section is one rule, in the user's own order, titled from the rule's
// name. Nothing here knows the live config: the separator, the 80 % layer share and the pooling of
// small unnamed rules are generic.

/** A rule name with a short head and a separator: "omniwm: app management", "Simlayer - emoji", "Browser — Tabs". */
const separatorPattern = /^(.{1,24}?)\s*(:|\s[-–—›/]\s)\s*(.+)$/;

/** A head that ends a shortcut rather than naming an area: "Ctrl +" in "Ctrl + / to toggle comments". */
const shortcutHead = /\+$/;

/** A head that is a modifier before a dash or slash key: "Cmd" in "Cmd - to zoom out". */
const modifierHead = /\b(?:ctrl|control|cmd|command|alt|opt|option|shift|fn)$/i;

/** The share of a rule's bindings one layer needs before the rule counts as that layer's section. */
const layerShare = 0.8;

/** Rules without a separator and at most this many rows are pooled into General. */
const maxPooledRows = 2;

/** The section that pools small rules without a separator. */
export const generalSectionId = "general";
/** The synthetic section of the fn function keys. */
export const fnSectionId = "fn";
/** The synthetic section of the simple modifications. */
export const simpleSectionId = "simple";

const generalArea = "General";
const layersArea = "Layers";
const fnArea = "Function keys";
const simpleArea = "Simple modifications";

/** What deriveSections works from; rowsPerRule counts a family as one row. */
export interface SectionInput {
  bindings: Binding[];
  /** The rows (families and singles) of each rule, by rule index; decides whether a small rule is pooled. */
  rowsPerRule: Map<number, number>;
  layers: Layer[];
  layout: Layout;
  /** The Hyper-like keys, so a layer's trigger modifiers read "hold Hyper O". */
  hypers: Hyper[];
  /** Gives an area its proper case: text.makeCaser. */
  caser: (word: string) => string;
  apps: AppIndex;
}

/** What deriveSections gives: the sections and where each rule's bindings go. */
export interface SectionLayout {
  /** In display order: the rules' sections in rule order (General where its first rule sits), then the synthetic ones. */
  sections: Section[];
  /** The section id of every rule that has bindings, by rule index. */
  sectionOfRule: Map<number, string>;
}

/**
 * Splits a rule name at its separator into the area head and the topic: "omniwm: app management"
 * gives area "omniwm" and topic "app management". A name without a separator is all topic, and so
 * is one whose "separator" is a key of a shortcut: "Ctrl + / to toggle comments".
 */
export function splitRuleName(name: string): { area?: string; topic: string } {
  const match = separatorPattern.exec(name.trim());
  if (!match) return { topic: name.trim() };
  const head = match[1].trim();
  if (shortcutHead.test(head) || (match[2] !== ":" && modifierHead.test(head))) return { topic: name.trim() };
  return { area: match[1], topic: match[3] };
}

/**
 * The sections of a profile, one per rule with bindings; the first of these that applies wins:
 * - a rule where at least 80 % of the bindings need one layer is that layer's section in the Layers
 *   area, "Emoji layer · hold . (period)";
 * - a rule name with a separator gives area and topic, "OmniWM › App management";
 * - a rule named after an installed app it is about is a section of that app's area, "Tinycast";
 * - a rule without one and with 1–2 rows is pooled into General, which sits where its first rule sits;
 * - a rule without one and with 3 or more rows gets a section of its own in the General area.
 * Function keys and simple modifications follow as sections of their own. Section ids depend only
 * on the rule's index ("rule:5"), so a filter survives a reload.
 */
export function deriveSections(input: SectionInput): SectionLayout {
  const byRule = new Map<number, Binding[]>();
  let hasFn = false;
  let hasSimple = false;
  for (const binding of input.bindings) {
    if (binding.source === "fn_function_keys") {
      hasFn = true;
    } else if (binding.source === "simple_modifications") {
      hasSimple = true;
    } else {
      const list = byRule.get(binding.ruleIndex);
      if (list) list.push(binding);
      else byRule.set(binding.ruleIndex, [binding]);
    }
  }

  const layerByVariable = new Map(input.layers.map((layer) => [layer.variable, layer]));
  const ctx: FormatContext = { layout: input.layout, hypers: input.hypers };
  const sections: Section[] = [];
  const sectionOfRule = new Map<number, string>();
  let general: Section | undefined;
  for (const ruleIndex of [...byRule.keys()].sort((a, b) => a - b)) {
    const bindings = byRule.get(ruleIndex)!;
    // A binding's rule name is the rule's trimmed description, or "Rule 4" for a rule without one.
    const name = bindings[0].ruleName;
    const split = splitRuleName(name);
    const layer = dominantLayer(bindings, layerByVariable);
    const rows = input.rowsPerRule.get(ruleIndex) ?? bindings.length;
    const namedApp = split.area === undefined ? appAbout(name, bindings, input.apps) : undefined;

    if (layer) {
      const section = layerSection(ruleIndex, layer, split, ctx);
      // Two rules of one layer without separators would both be titled after the layer's variable.
      if (sections.some((other) => other.title === section.title)) {
        section.title = `${capitalize(name)} · hold ${layerKeysTitle(layer, ctx)}`;
      }
      sections.push(section);
    } else if (split.area !== undefined) {
      const area = input.caser(split.area);
      sections.push({
        id: ruleSectionId(ruleIndex),
        areaId: areaIdOf(area, ruleIndex),
        area,
        ...areaApp(split.area, bindings, input.apps),
        title: `${area} › ${capitalize(split.topic)}`,
        kind: "rule",
        ruleIndexes: [ruleIndex],
      });
    } else if (namedApp) {
      sections.push({
        id: ruleSectionId(ruleIndex),
        areaId: areaIdOf(namedApp.name, ruleIndex),
        area: namedApp.name,
        areaAppPath: namedApp.path,
        title: namedApp.name,
        kind: "rule",
        ruleIndexes: [ruleIndex],
      });
    } else if (rows <= maxPooledRows) {
      if (!general) {
        general = syntheticSection(generalSectionId, generalArea, "general");
        sections.push(general);
      }
      general.ruleIndexes.push(ruleIndex);
      sectionOfRule.set(ruleIndex, general.id);
      continue;
    } else {
      sections.push({
        id: ruleSectionId(ruleIndex),
        areaId: areaIdOf(generalArea, ruleIndex),
        area: generalArea,
        title: capitalize(name),
        kind: "rule",
        ruleIndexes: [ruleIndex],
      });
    }
    sectionOfRule.set(ruleIndex, sections[sections.length - 1].id);
  }

  if (hasFn) sections.push(syntheticSection(fnSectionId, fnArea, "fn"));
  if (hasSimple) sections.push(syntheticSection(simpleSectionId, simpleArea, "simple"));
  return { sections, sectionOfRule };
}

/**
 * The section a binding is shown in: function keys and simple modifications have synthetic sections
 * (their rule index is -1), rule bindings their rule's.
 */
export function sectionIdOf(binding: Binding, sectionOfRule: Map<number, string>): string | undefined {
  if (binding.source === "fn_function_keys") return fnSectionId;
  if (binding.source === "simple_modifications") return simpleSectionId;
  return sectionOfRule.get(binding.ruleIndex);
}

/**
 * How a layer's trigger reads in a section title: as in its tag ("Hyper O", "⇪ O", "F+D"), with the
 * key's name after a punctuation key, whose symbol alone is easy to miss ("hold , (comma)").
 * Special keys keep their glyph alone ("hold ␣").
 */
export function layerKeysTitle(layer: Layer, ctx: FormatContext): string {
  return layerTrigger(layer, ctx, (code) => {
    const label = keyLabel(code, ctx.layout);
    const name = keyName(code, ctx.layout);
    return isPunctuation(label) && name !== label ? `${label} (${name})` : label;
  });
}

/**
 * How a layer is titled: "Nav layer · hold ⇥". Its name is the rule's topic when given, else its
 * variable, and "layer" is said once.
 */
export function layerTitle(layer: Layer, ctx: FormatContext, topic?: string): string {
  return `${layerName(layer, topic)} · hold ${layerKeysTitle(layer, ctx)}`;
}

function ruleSectionId(ruleIndex: number): string {
  return `rule:${ruleIndex}`;
}

/**
 * The layer most of a rule's bindings need, if it reaches the 80 % share. A karabiner.ts layer()
 * trigger kept for its tap output counts toward its own layer: without it, a small layer with a tap
 * key would fall short of its own rule.
 */
function dominantLayer(bindings: Binding[], layers: Map<string, Layer>): Layer | undefined {
  const counts = new Map<string, { layer: Layer; count: number }>();
  const add = (layer: Layer) => {
    const entry = counts.get(layer.variable) ?? { layer, count: 0 };
    entry.count++;
    counts.set(layer.variable, entry);
  };
  for (const binding of bindings) {
    const layer = binding.combo.layer ?? triggeredLayer(binding, layers);
    if (layer) add(layer);
  }
  let best: { layer: Layer; count: number } | undefined;
  for (const entry of counts.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  return best && best.count >= layerShare * bindings.length ? best.layer : undefined;
}

/**
 * The layer a binding turns on from its own rule, when it is that layer's trigger key: it sets the
 * layer's variable to the value that turns the layer on.
 */
function triggeredLayer(binding: Binding, layers: Map<string, Layer>): Layer | undefined {
  for (const event of toEvents(binding.manipulator.to)) {
    const variable = event.set_variable;
    const layer = variable ? layers.get(variable.name) : undefined;
    if (layer && layer.ruleIndex === binding.ruleIndex && sameValue(layer.on, variable!.value)) return layer;
  }
  return undefined;
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || JSON.stringify(a) === JSON.stringify(b);
}

function layerSection(
  ruleIndex: number,
  layer: Layer,
  split: { area?: string; topic: string },
  ctx: FormatContext,
): Section {
  // Without a separator the rule name may say anything; the layer's variable names the layer.
  return {
    id: ruleSectionId(ruleIndex),
    areaId: areaIdOf(layersArea, ruleIndex),
    area: layersArea,
    title: layerTitle(layer, ctx, split.area !== undefined ? split.topic : undefined),
    kind: "layer",
    ruleIndexes: [ruleIndex],
    layer,
  };
}

function syntheticSection(id: string, area: string, kind: Section["kind"]): Section {
  return {
    id,
    areaId: areaIdOf(area, -1),
    area,
    title: area,
    kind,
    ruleIndexes: [],
  };
}

/**
 * An area's id: its name in lower case with dashes, "omniwm", "function-keys". Rules whose heads
 * read the same share an area, and the id is readable in a filter value ("area:omniwm").
 */
function areaIdOf(area: string, ruleIndex: number): string {
  const slug = area
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `rule-${ruleIndex}`;
}

/**
 * The installed app an area head names, matched without case and spaces, for the area's icon; only
 * when one of the rule's bindings is about it (its description names it, a command runs it, or a
 * condition needs it in front), since "home: row mods" isn't about the Home app.
 */
function areaApp(head: string, bindings: Binding[], apps: AppIndex): { areaAppPath?: string } {
  const app = appAbout(head, bindings, apps);
  return app ? { areaAppPath: app.path } : {};
}

/** The installed app a name means, matched without case and spaces, when one of the bindings is about it. */
function appAbout(name: string, bindings: Binding[], apps: AppIndex): AppInfo | undefined {
  const app = apps.byCompact.get(compactName(name));
  if (!app) return undefined;
  const isApp = (candidate: AppInfo | undefined) => candidate !== undefined && candidate.name === app.name;
  const about = bindings.some(
    (binding) =>
      isApp(appInText(binding.description, apps)) ||
      binding.contexts.some((conditions) => isApp(appForConditions(conditions, apps))) ||
      shellCommands(binding.manipulator).some((command) => isApp(appForCommand(command, apps))),
  );
  return about ? app : undefined;
}

/** A key label that is a single punctuation mark or ASCII/Latin-1 symbol, not a glyph such as ␣ or ←. */
function isPunctuation(label: string): boolean {
  const chars = [...label];
  return chars.length === 1 && /[\p{P}\p{S}]/u.test(label) && label.codePointAt(0)! < 0x2000;
}

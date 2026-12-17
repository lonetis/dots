import { appForBundleRegex, literalBundleId } from "./apps";
import { keyLabel, keyName, modifierGlyph, modifierOrder, parseModifier } from "./keys";
import { capitalize, compressValues, graphemes, splitEmojiLabel } from "./text";
import type {
  AppIndex,
  AppInfo,
  Binding,
  Combo,
  ComboParts,
  Condition,
  Family,
  FormatContext,
  Hyper,
  Layer,
  LayerTrigger,
  Layout,
  Member,
  Model,
  Modifier,
  ModifierKind,
  Section,
  TagColor,
} from "./types";

// How combos, modifier sets, family values and conditions are written. Every string here is what
// the user reads or copies, so they follow one set of rules: Hyper folded in, Apple's order, sides
// only where they matter.

/** The id of a set without modifiers or layer. */
export const noModifierSetId = "none";

/**
 * The format context of a model: its layout, the primary Hyper and every Hyper-like key, so tags
 * fold a Meh key next to the Hyper. Built here so no caller forgets the second part.
 */
export function formatContextOf(model: Pick<Model, "layout" | "hyper" | "hypers">): FormatContext {
  return { layout: model.layout, ...(model.hyper ? { hyper: model.hyper } : {}), hypers: model.hypers };
}

/** The pseudo modifier name a set id uses for the detected Hyper. */
const hyperName = "hyper";

/**
 * A stable id for the modifier set or layer a combo needs: `layer:symbols` for a layer binding,
 * `mods:left_command+hyper` for modifiers, `none` without either. The primary Hyper folds into
 * `hyper`, and the other names are canonical and sorted: a side-less name is written as the left one
 * (`command` → `left_command`), which reaches the same bindings, and aliases as Karabiner's main
 * names (`left_alt` → `left_option`), so one press is one set. Bindings with the same id share a
 * tag color, a filter and a keyboard map.
 */
export function setIdOf(combo: Combo, hyper?: Hyper): string {
  if (combo.layer) return `layer:${combo.layer.variable}`;
  const { folded, rest } = foldHypers(combo.mandatory, hyper ? [hyper] : []);
  const names = [...new Set(rest.map(canonicalName))].sort();
  if (folded.length > 0) names.push(hyperName);
  return names.length > 0 ? `mods:${names.join("+")}` : noModifierSetId;
}

/**
 * The label of a modifier set: "Hyper ⌥", "right ⌘", "No modifier", and "hold S" for a layer. A
 * layer id names only the variable, so its keys come from `layers`; without it the label is
 * "symbols layer".
 */
export function setLabel(setId: string, ctx: FormatContext, layers: Layer[] = []): string {
  const parsed = parseSetId(setId);
  if (parsed.kind === "none") return "No modifier";
  if (parsed.kind === "layer") {
    const layer = layers.find((candidate) => candidate.variable === parsed.variable);
    return layer ? layerLabel(layer, ctx) : `${parsed.variable} layer`;
  }
  if (parsed.hyper && !ctx.hyper) return ["Hyper", modifierText(parsed.names)].filter(Boolean).join(" ");
  return modifierLabel([...(parsed.hyper ? ctx.hyper!.modifiers : []), ...parsed.names], ctx);
}

/**
 * Modifier names as a tag writes them: the Hyper-like keys folded in by name, largest first, then
 * the rest as glyphs: "Hyper ⌘", "Meh", "right ⌥⌘". Empty for no modifiers.
 */
export function modifierLabel(names: string[], ctx: FormatContext): string {
  const { folded, rest } = foldHypers(names, hypersOf(ctx));
  return [...folded.map((hyper) => hyper.name), modifierText(rest)].filter(Boolean).join(" ");
}

/**
 * Splits Hyper-like keys off a binding's mandatory modifiers, in the order given (largest first):
 * each folds when every modifier it produces is held. A held name covers a Hyper modifier of its
 * kind on the same side, and a side-less one covers either side, as in Karabiner's own matching; a
 * side-less Hyper modifier counts as the left one, the key Karabiner posts for it. `rest` is what
 * no Hyper took, without `any`.
 */
export function foldHypers(mandatory: string[], hypers: Hyper[]): { folded: Hyper[]; rest: string[] } {
  let rest = mandatory.filter((name) => name !== "any");
  const folded: Hyper[] = [];
  for (const hyper of hypers) {
    const left = takeHyper(rest, hyper);
    if (left) {
      folded.push(hyper);
      rest = left;
    }
  }
  return { folded, rest };
}

/** The names left after the Hyper's modifiers took theirs, the same side first; undefined when one finds none. */
function takeHyper(names: string[], hyper: Hyper): string[] | undefined {
  if (hyper.modifiers.length === 0) return undefined;
  const rest = [...names];
  for (const name of hyper.modifiers) {
    const wanted = parseModifier(name);
    if (!wanted) return undefined;
    const side = wanted.side === "any" && wanted.kind !== "fn" && wanted.kind !== "caps_lock" ? "left" : wanted.side;
    const held = rest.map(parseModifier);
    let index = held.findIndex((modifier) => modifier?.kind === wanted.kind && modifier.side === side);
    if (index < 0) index = held.findIndex((modifier) => modifier?.kind === wanted.kind && modifier.side === "any");
    if (index < 0) return undefined;
    rest.splice(index, 1);
  }
  return rest;
}

/** A modifier name as set ids write it: sided names by their main name, side-less ones as the left key. */
function canonicalName(name: string): string {
  const modifier = parseModifier(name);
  if (!modifier) return name;
  if (modifier.kind === "fn" || modifier.kind === "caps_lock") return modifier.kind;
  return `${modifier.side === "any" ? "left" : modifier.side}_${modifier.kind}`;
}

/** The Hyper-like keys to fold, largest first: every one when the context has them, else the primary. */
function hypersOf(ctx: FormatContext): Hyper[] {
  return ctx.hypers ?? (ctx.hyper ? [ctx.hyper] : []);
}

/** Colors by the modifier kinds a set adds (to Hyper, or to nothing without one), sides ignored. */
const kindColors: Record<string, TagColor> = {
  "": "blue",
  command: "orange",
  option: "green",
  control: "magenta",
  shift: "yellow",
  "option+command": "purple",
  "shift+command": "red",
};

/**
 * The tag color of a modifier set, from a fixed table so colors never shift when bindings change.
 * With a Hyper, only sets that contain it are colored, by the kinds they add: none blue, ⌘
 * orange, ⌥ green, ⌃ magenta, ⇧ yellow, ⌥⌘ purple, ⇧⌘ red. Without one, the same table applies
 * to the set's own kinds. Layers, bare keys and other combinations have no color.
 */
export function setColor(setId: string, ctx: FormatContext): TagColor | undefined {
  const parsed = parseSetId(setId);
  if (parsed.kind !== "mods") return undefined;
  if (ctx.hyper && !parsed.hyper) return undefined;
  const kinds = sortedKinds(parsed.names.map(parseModifier).filter((modifier) => modifier !== undefined));
  const key = kinds.join("+");
  // A set of only unknown names has no kinds, which isn't Hyper alone.
  if (key === "" && !parsed.hyper) return undefined;
  return kindColors[key];
}

/**
 * How a combo is written: the tag text ("Hyper ⌘", "right ⌥⌘", "hold S"), the key label, both as
 * the text Copy Shortcut copies and the query parser reads back, the tag color, and the keys to
 * press spelled out ("⇪ Caps Lock + left ⌘ + F"). Optional modifiers never show here; see
 * optionalText.
 */
export function comboParts(combo: Combo, ctx: FormatContext): ComboParts {
  return formatCombo(combo, ctx, triggerKeyLabel(combo, ctx.layout));
}

/**
 * What the binding that shadows this one takes first, for "Karabiner never runs this: … takes <it>
 * first": the combo, or "the layer's trigger" when the binding never runs because its layer never
 * turns on. That binding sits on the trigger's key, so naming the layer's combo would mislead.
 */
export function shadowedPress(binding: Pick<Binding, "combo" | "shadowedBy">, ctx: FormatContext): string {
  const takenBy = binding.combo.layer?.takenBy;
  if (takenBy !== undefined && takenBy === binding.shadowedBy) return "the layer's trigger";
  return comboParts(binding.combo, ctx).text;
}

/**
 * The layer trigger that shadows a binding, named for "Karabiner never runs this: the Nav layer's
 * trigger takes … first", with the layer named as the list titles it (layerNameIn). A trigger that
 * types nothing when tapped is no binding, so `shadowedBy` names its manipulator (see bindings.ts
 * markShadowed) and no binding has that id.
 */
export function shadowingTrigger(
  binding: Pick<Binding, "shadowedBy">,
  model: Pick<Model, "layers" | "sections">,
): string | undefined {
  const layer = model.layers.find((candidate) =>
    candidate.triggers?.some((trigger) => manipulatorId(trigger) === binding.shadowedBy),
  );
  return layer ? `the ${layerNameIn(layer, model.sections)}'s trigger` : undefined;
}

/**
 * A layer's name, "Nav layer": the rule's topic when given, else its variable, with "layer" said
 * once. A layer's section title starts with it (sections.ts layerTitle).
 */
export function layerName(layer: Layer, topic?: string): string {
  const raw = topic ?? layer.variable.replace(/[-_]+/g, " ");
  return `${capitalize(raw.replace(/\s+layer$/i, "").trim() || raw.trim())} layer`;
}

/**
 * A layer's name as the list titles it: the head of its section's title, which may name it after
 * its rule, else layerName, as the Layer row of a layer without a section of its own does.
 */
export function layerNameIn(layer: Layer, sections: Section[]): string {
  const section = sections.find((candidate) => candidate.layer?.variable === layer.variable);
  return section?.title.split(" · hold ")[0] ?? layerName(layer);
}

/** The id of the manipulator at this place among the rules, "r5.m12", which is its binding's id when it has one. */
export function manipulatorId(place: Pick<LayerTrigger, "ruleIndex" | "manipulatorIndex">): string {
  return `r${place.ruleIndex}.m${place.manipulatorIndex}`;
}

/**
 * How a family's trigger is written: the key becomes ‹workspace› when the values are the key
 * labels, else ‹key›. Members with different modifier shapes get no tag; the key text then lists
 * the shapes, at most two: "‹key› / ⇧ ‹key›".
 */
export function familyComboParts(family: Family, ctx: FormatContext): ComboParts {
  const placeholder = `‹${family.keyRelation === "identical" ? family.placeholder : "key"}›`;
  const shapes = new Map<string, ComboParts>();
  for (const member of family.members) {
    const parts = formatCombo(member.binding.combo, ctx, placeholder);
    if (!shapes.has(parts.text)) shapes.set(parts.text, parts);
  }
  const all = [...shapes.values()];
  if (all.length <= 1) {
    return all[0] ?? { modifiers: "", key: placeholder, text: placeholder, physical: placeholder };
  }
  const listed = all.slice(0, 2);
  const more = all.length > 2 ? " / …" : "";
  const key = listed.map((parts) => parts.text).join(" / ") + more;
  const physical = listed.map((parts) => parts.physical).join(" / ") + more;
  return { modifiers: "", key, text: key, physical };
}

/**
 * What optional modifiers allow, for the detail: "also with ⇧", or "any modifiers may be held"
 * for `optional: any`. Undefined without optional modifiers.
 */
export function optionalText(combo: Combo): string | undefined {
  if (combo.optional.includes("any")) return "any modifiers may be held";
  const modifiers = combo.optional.map(parseModifier).filter((modifier) => modifier !== undefined);
  if (modifiers.length === 0) return undefined;
  return `also with ${modifierSymbols(modifiers)}`;
}

/** The longest preview; the UI truncates further, but a 39-value preview needn't cross the bridge whole. */
const previewLength = 160;

/**
 * A family's values in one line: ranges such as "1–9, 0, A–Z, Ä, Ö, Ü" when the values
 * are the key labels, with exceptions as "(10 on 0)" when most are; "A Activity Monitor · B Burp
 * Suite" pairs otherwise; bare glyphs for a table of more than 12 one-glyph values. Variants add
 * "· 7, 8, 9 differ".
 */
export function valuePreview(family: Family, ctx: FormatContext): string {
  const values = family.members.map((member) => member.value);
  let items: string[];
  let separator = " · ";
  if (family.keyRelation === "identical" || family.keyRelation === "mostly") {
    let text = compressValues(values);
    if (family.keyRelation === "mostly") {
      const exceptions = family.members
        .filter((member) => !valueIsKey(member, ctx.layout))
        .map((member) => `${member.value} on ${memberKeyLabel(member, ctx.layout)}`);
      if (exceptions.length > 0) text += ` (${exceptions.join(", ")})`;
    }
    items = [text];
  } else {
    const glyphs = values.map((value) => splitEmojiLabel(value).glyph);
    if (family.table && family.members.length > 12 && glyphs.every((glyph) => graphemes(glyph).length === 1)) {
      items = glyphs;
      separator = " ";
    } else {
      items = memberKeys(family.members, ctx).map((key, index) => {
        const value = values[index];
        return key === value ? value : `${key} ${value}`;
      });
    }
  }
  const variants = family.members.filter((member) => member.variant).map((member) => member.value);
  const suffix = variants.length > 0 ? ` · ${variants.join(", ")} differ` : "";
  return cut(items, separator, previewLength - [...suffix].length) + suffix;
}

/**
 * The conditions of a binding as a short tag: "in UTM", "in Safari, Google Chrome +1" over every
 * merged context, "not in Safari" for an `_unless`. Bundle ID regexes that are a literal `^id$`
 * become the installed app's name; any other regex is shown without its anchors. Other condition
 * types follow the apps ("when mode = 1"). Undefined when there are no conditions.
 */
export function conditionText(contexts: Condition[][], apps: AppIndex): string | undefined {
  const inApps: string[] = [];
  const notInApps: string[] = [];
  const others: string[] = [];
  for (const conditions of contexts) {
    for (const condition of conditions) {
      if (condition.type.startsWith("frontmost_application_")) {
        const target = condition.type.endsWith("_unless") ? notInApps : inApps;
        for (const regex of condition.bundle_identifiers ?? []) addOnce(target, bundleRegexApp(regex, apps).name);
        for (const regex of condition.file_paths ?? []) addOnce(target, pathNameOfRegex(regex));
      } else {
        addOnce(others, otherConditionText(condition));
      }
    }
  }
  const parts: string[] = [];
  if (inApps.length > 0) parts.push(`in ${listShort(inApps)}`);
  if (notInApps.length > 0) parts.push(`not in ${listShort(notInApps)}`);
  if (others.length > 0) parts.push(listShort(others));
  return parts.length > 0 ? parts.join(" · ") : undefined;
}

/**
 * The text of a key event a binding sends: "⌥ 5", "⇧ 8", "⌃⌥⇧⌘ F19". Modifiers in Apple's
 * order as glyphs; sides are dropped, since apps only see the kinds. A modifier key only adds to
 * the modifiers sent with it, so that event reads as the whole set, sides as tags write them:
 * "R⌥⌘", "right ⌃⌥⇧⌘".
 */
export function keyEventText(keyCode: string, modifiers: string[] | string | undefined, layout: Layout): string {
  const names = modifiers === undefined ? [] : typeof modifiers === "string" ? [modifiers] : modifiers;
  if (parseModifier(keyCode)) return modifierText([keyCode, ...names]);
  const kinds = sortedKinds(names.map(parseModifier).filter((modifier) => modifier !== undefined));
  const glyphs = kinds.map(modifierGlyph).join("");
  const label = keyLabel(keyCode, layout);
  return glyphs ? `${glyphs} ${label}` : label;
}

/**
 * A layer as a tag: "hold S", "hold A/B" for several trigger keys, "hold Hyper O" with the
 * trigger's modifiers, "hold F+D" for keys held together, and "hold ⇪ O" for a layer whose trigger
 * works within another layer.
 */
export function layerLabel(layer: Layer, ctx: FormatContext): string {
  return `hold ${layerTrigger(layer, ctx, (code) => keyLabel(code, ctx.layout))}`;
}

/**
 * How a layer's trigger reads, with each key written by `label`: the parent layer's trigger first,
 * then the modifiers, then the keys ("A/B", or "F+D" for keys held together).
 */
export function layerTrigger(layer: Layer, ctx: FormatContext, label: (code: string) => string): string {
  const parent = layer.parent ? layerTrigger(layer.parent, ctx, label) : "";
  const keys = layer.keys.map(label).join(layer.kind === "together" ? "+" : "/");
  return [parent, modifierLabel(layer.modifiers ?? [], ctx), keys].filter(Boolean).join(" ");
}

/** The keys to hold for a layer, spelled out: "⇪ Caps Lock + O", "F and D together", "S or D". */
function layerPhysical(layer: Layer, ctx: FormatContext): string {
  const parts = layer.parent ? [layerPhysical(layer.parent, ctx)] : [];
  parts.push(...physicalModifiers(layer.modifiers ?? [], ctx));
  const keys = layer.keys.map((code) => keyLabel(code, ctx.layout));
  parts.push(layer.kind === "together" ? `${keys.join(" and ")} together` : keys.join(" or "));
  return parts.join(" + ");
}

// ---------------------------------------------------------------------------------------------
// Combos
// ---------------------------------------------------------------------------------------------

function formatCombo(combo: Combo, ctx: FormatContext, key: string): ComboParts {
  const mods = modifierLabel(combo.mandatory, ctx);
  const modifiers = combo.layer ? [layerLabel(combo.layer, ctx), mods].filter(Boolean).join(" ") : mods;
  const text = modifiers ? `${modifiers} ${key}` : key;
  const color = setColor(setIdOf(combo, ctx.hyper), ctx);

  const pressed = physicalModifiers(combo.mandatory, ctx);
  pressed.push(
    combo.key.type === "simultaneous"
      ? `${combo.key.codes.map((code) => keyLabel(code, ctx.layout)).join(" and ")} together`
      : key,
  );
  let physical = pressed.join(" + ");
  const layer = combo.layer;
  if (layer) {
    physical = `hold ${layerPhysical(layer, ctx)}, then ${physical}`;
    const plain = !layer.parent && !layer.modifiers?.length;
    if (layer.kind === "simlayer" && plain && layer.keys.length > 0 && combo.key.type !== "simultaneous") {
      physical += ` (or press ${keyLabel(layer.keys[0], ctx.layout)} and ${key} together)`;
    }
  }
  return color ? { modifiers, key, text, color, physical } : { modifiers, key, text, physical };
}

/** Modifier names as the keys to press: each folded Hyper-like key by its key, then the rest in Apple's order. */
function physicalModifiers(names: string[], ctx: FormatContext): string[] {
  const { folded, rest } = foldHypers(names, hypersOf(ctx));
  const modifiers = rest.map(parseModifier).filter((modifier) => modifier !== undefined);
  return [...folded.map((hyper) => hyperKeyText(hyper, ctx.layout)), ...sortModifiers(modifiers).map(physicalModifier)];
}

function triggerKeyLabel(combo: Combo, layout: Layout): string {
  const key = combo.key;
  switch (key.type) {
    case "simultaneous":
      return key.codes.map((code) => keyLabel(code, layout)).join(" + ");
    case "none":
      return "no key";
    case "any":
      return anyKeyLabels[key.code] ?? "any key";
    default:
      return keyLabel(key.code, layout);
  }
}

const anyKeyLabels: Record<string, string> = {
  key_code: "any key",
  consumer_key_code: "any media key",
  pointing_button: "any mouse button",
};

/** "⇪ Caps Lock", or just "F19" when the key's name adds nothing to its label. */
function hyperKeyText(hyper: Hyper, layout: Layout): string {
  const label = keyLabel(hyper.key, layout);
  const name = keyName(hyper.key, layout);
  if (name.toLowerCase() === label.toLowerCase()) return label;
  return `${label} ${name.replace(/\b\p{L}/gu, (letter) => letter.toUpperCase())}`;
}

function physicalModifier(modifier: Modifier): string {
  const glyph = modifierGlyph(modifier.kind);
  return modifier.side === "any" ? glyph : `${modifier.side} ${glyph}`;
}

/**
 * Modifiers as one glyph run in Apple's order. Left and side-less ones are plain; when every one
 * is on the right the run says so once ("right ⌥⌘"), otherwise each right one gets an R ("⌥R⌘").
 */
export function modifierSymbols(modifiers: Modifier[]): string {
  if (modifiers.length === 0) return "";
  const sorted = sortModifiers(modifiers);
  if (sorted.every((modifier) => modifier.side === "right")) {
    return `right ${sorted.map((modifier) => modifierGlyph(modifier.kind)).join("")}`;
  }
  return sorted.map((modifier) => (modifier.side === "right" ? "R" : "") + modifierGlyph(modifier.kind)).join("");
}

/** Karabiner modifier names as modifierSymbols writes them; names that aren't modifiers are left out. */
export function modifierText(names: string[]): string {
  return modifierSymbols(names.map(parseModifier).filter((modifier) => modifier !== undefined));
}

/** Modifiers in Apple's order of kinds (fn ⌃ ⌥ ⇧ ⌘), left before side-less before right within a kind. */
export function sortModifiers(modifiers: Modifier[]): Modifier[] {
  const sideOrder = { left: 0, any: 1, right: 2 };
  return [...modifiers].sort(
    (a, b) => modifierOrder.indexOf(a.kind) - modifierOrder.indexOf(b.kind) || sideOrder[a.side] - sideOrder[b.side],
  );
}

function sortedKinds(modifiers: Modifier[]): ModifierKind[] {
  return modifierOrder.filter((kind) => modifiers.some((modifier) => modifier.kind === kind));
}

type ParsedSetId =
  { kind: "none" } | { kind: "layer"; variable: string } | { kind: "mods"; hyper: boolean; names: string[] };

function parseSetId(setId: string): ParsedSetId {
  if (setId.startsWith("layer:")) return { kind: "layer", variable: setId.slice("layer:".length) };
  if (!setId.startsWith("mods:")) return { kind: "none" };
  const names = setId.slice("mods:".length).split("+").filter(Boolean);
  return { kind: "mods", hyper: names.includes(hyperName), names: names.filter((name) => name !== hyperName) };
}

// ---------------------------------------------------------------------------------------------
// Families
// ---------------------------------------------------------------------------------------------

function memberKeyLabel(member: Member, layout: Layout): string {
  const key = member.binding.combo.key;
  if (key.type === "simultaneous") return key.codes.map((code) => keyLabel(code, layout)).join(" + ");
  if (key.type === "none") return "";
  return keyLabel(key.code, layout);
}

function valueIsKey(member: Member, layout: Layout): boolean {
  return memberKeyLabel(member, layout).toLowerCase() === member.value.toLowerCase();
}

/**
 * Each member's key for a "K V" pair: the label, after the modifiers that member holds beyond
 * those every member shares, glued on as in "⇧´".
 */
function memberKeys(members: Member[], ctx: FormatContext): string[] {
  const [first = [], ...others] = members.map((member) => member.binding.combo.mandatory);
  const common = first.filter((name) => others.every((names) => names.includes(name)));
  const layers = new Set(members.map((member) => member.binding.combo.layer?.variable ?? ""));
  return members.map((member) => {
    const combo = member.binding.combo;
    const { folded, rest } = foldHypers(
      combo.mandatory.filter((name) => !common.includes(name)),
      hypersOf(ctx),
    );
    const mods = [...folded.map((hyper) => `${hyper.name} `), modifierText(rest)].join("");
    const layer = layers.size > 1 && combo.layer ? `${layerLabel(combo.layer, ctx)} ` : "";
    return `${layer}${mods}${memberKeyLabel(member, ctx.layout)}`;
  });
}

/** Joins items until the next one would pass the limit, then ends with an ellipsis. */
function cut(items: string[], separator: string, limit: number): string {
  let text = "";
  for (const [index, item] of items.entries()) {
    const next = index === 0 ? item : `${text}${separator}${item}`;
    if ([...next].length > limit && index > 0) return `${text}${separator}…`;
    text = next;
  }
  return [...text].length > limit ? `${[...text].slice(0, limit - 1).join("")}…` : text;
}

// ---------------------------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------------------------

function addOnce(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}

/** "Safari, Google Chrome +1": two names, then how many more. */
export function listShort(names: string[]): string {
  return names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} +${names.length - 2}`;
}

/**
 * What a bundle_identifiers regex names: the installed app of a literal bundle ID (appForBundleRegex),
 * and the name every text shows for it, which is the app's name, else the bundle ID, else the regex
 * without its anchors.
 */
export function bundleRegexApp(regex: string, apps: AppIndex): { name: string; app?: AppInfo } {
  const app = appForBundleRegex(regex, apps);
  return app ? { name: app.name, app } : { name: literalBundleId(regex) ?? unanchor(regex) };
}

/** The app a file_paths regex names: "^/Applications/UTM\.app/" → "UTM"; other regexes without their anchors. */
export function pathNameOfRegex(regex: string): string {
  const text = unanchor(regex);
  const app = /([^/]+)\.app(?:\/|$)/.exec(text);
  return app ? app[1] : text;
}

function unanchor(regex: string): string {
  return regex.replace(/^\^/, "").replace(/\$$/, "").replace(/\\(.)/g, "$1");
}

function otherConditionText(condition: Condition): string {
  const negated = condition.type.endsWith("_unless");
  if (condition.type.startsWith("variable_")) {
    return `when ${String(condition.name ?? "?")} ${negated ? "≠" : "="} ${JSON.stringify(condition.value)}`;
  }
  if (condition.type.startsWith("device_")) {
    return negated ? "not on some devices" : "on some devices";
  }
  if (condition.type.startsWith("input_source_")) {
    return negated ? "not with some input sources" : "with some input sources";
  }
  if (condition.type.startsWith("keyboard_type_")) {
    const types = Array.isArray(condition.keyboard_types) ? condition.keyboard_types.join("/") : "some";
    return `${negated ? "not on" : "on"} ${types} keyboards`;
  }
  return condition.type.replaceAll("_", " ");
}

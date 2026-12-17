import { escapeMarkdown } from "./describe";
import { layerNameIn } from "./format";
import { keyboardRows, keyLabel } from "./keys";
import { layerTriggerCombo, passesThrough, pressMatches, pressOfSet } from "./press";
import type { Binding, Combo, Layout, Model, ModifierSet, SetUsage } from "./types";

// The keyboard map: for each modifier set and layer, which keys of the main block are used,
// used only under a condition, or free. Free is decided by press.ts, the same test search uses, so
// a key Karabiner would catch through optional modifiers or `any` is never called free.

/** Keys outside the main block in the order "Also used" lists them: the big keys, then arrows and navigation. */
const outsideOrder = [
  "return_or_enter",
  "spacebar",
  "tab",
  "delete_or_backspace",
  "delete_forward",
  "escape",
  "caps_lock",
  "left_arrow",
  "right_arrow",
  "up_arrow",
  "down_arrow",
  "home",
  "end",
  "page_up",
  "page_down",
  ...Array.from({ length: 24 }, (_, index) => `f${index + 1}`),
];

/** How far each row of the map is indented, in characters, so the rows stagger like the keys. */
const rowOffsets: Record<Layout, number[]> = { de: [0, 2, 3, 1], us: [0, 2, 3, 4] };

/** Usages per model, computed once: the keyboard map shows every set, and setSections asks again for one. */
const usages = new WeakMap<Model, Map<string, SetUsage>>();

/** How the keys of every modifier set and layer are used, in the order of model.sets. */
export function usageBySet(model: Model): SetUsage[] {
  return model.sets.map((set) => setUsage(model, set));
}

/**
 * How one set's keys are used. A key is used when a binding of the set is on it (each key of a
 * chord of the set too), when a binding of another set catches the set's press there through
 * optional modifiers or `any` (Karabiner would run it), when a binding outside layers runs while
 * the set's layer is held (press.ts passesThrough), or when a layer's trigger takes the press,
 * which leaves the key used with no binding on it. Shadowed bindings never run, and a chord never
 * catches a single press of another set, so neither makes a key used there; the binding that
 * shadows one takes its press, so it counts. A layer's own hold key is never free.
 */
export function setUsage(model: Model, set: ModifierSet): SetUsage {
  let cache = usages.get(model);
  if (!cache) {
    cache = new Map();
    usages.set(model, cache);
  }
  const cached = cache.get(set.id);
  if (cached) return cached;

  const block = keyboardRows(model.layout).flat();
  const inBlock = new Set(block);
  const holdKeys = set.layer?.keys ?? [];
  const used = new Map<string, Binding[]>();
  const add = (code: string, binding: Binding) => {
    const list = used.get(code);
    if (!list) used.set(code, [binding]);
    else if (!list.includes(binding)) list.push(binding);
  };

  for (const binding of model.bindings) {
    if (binding.setId !== set.id || binding.shadowedBy !== undefined) continue;
    const key = binding.combo.key;
    // `from.any: "key_code"` takes every key; any media key or mouse button takes none of the block.
    const codes = key.type === "any" ? (key.code === "key_code" ? block : []) : triggerCodes(binding);
    for (const code of codes) add(code, binding);
  }

  const press = pressOfSet(set.id, model.hyper);
  // A layer's bindings are reached through any of its keys; a modifier set's never through a layer.
  const layerKeys: (string | undefined)[] = set.layer ? set.layer.keys : [undefined];
  const outsideToo = set.layer !== undefined && passesThrough(set.layer);
  const reaches = (combo: Combo, code: string) =>
    layerKeys.some((layerKey) => pressMatches(press, combo, code, layerKey)) ||
    (outsideToo && pressMatches(press, combo, code));
  for (const binding of model.bindings) {
    const key = binding.combo.key;
    if (binding.setId === set.id || binding.shadowedBy !== undefined) continue;
    if (key.type === "simultaneous" || key.type === "none") continue;
    const codes = key.type === "any" ? block : [key.code];
    for (const code of codes) if (reaches(binding.combo, code)) add(code, binding);
  }

  // A layer trigger such as Hyper O takes its press although no binding is on it. Under a held
  // layer only its sublayers' triggers do: karabiner.ts guards a trigger against other layers. A
  // trigger with conditions of its own, such as an app, takes it only where they hold.
  const anyContext = new Set<string>();
  for (const layer of model.layers) {
    for (const key of layer.keys) {
      const trigger = layerTriggerCombo(layer, key);
      if (!trigger || !layerKeys.some((layerKey) => pressMatches(press, trigger, key, layerKey))) continue;
      if (!used.has(key)) used.set(key, []);
      const places = layer.triggers?.filter((place) => place.key === key) ?? [];
      if (places.length === 0 || places.some((place) => place.conditions === undefined)) anyContext.add(key);
    }
  }

  const conditionalOnly = new Set<string>();
  for (const [code, bindings] of used) {
    if (!anyContext.has(code) && bindings.every((binding) => binding.conditions.length > 0)) conditionalOnly.add(code);
  }

  const usage: SetUsage = {
    set,
    used,
    conditionalOnly,
    free: block
      .filter((code) => !used.has(code) && !holdKeys.includes(code))
      .map((code) => keyLabel(code, model.layout)),
    outsideBlock: [...used.keys()]
      .filter((code) => !inBlock.has(code) && !holdKeys.includes(code))
      .sort((a, b) => keyboardRank(a, model.layout) - keyboardRank(b, model.layout))
      .map((code) => keyLabel(code, model.layout)),
  };
  if (holdKeys.length > 0) usage.holdKey = holdKeys[0];
  cache.set(set.id, usage);
  return usage;
}

/** How many keys of the main block a set uses and leaves free; the layer's hold keys count as neither. */
export function usageCounts(usage: SetUsage, layout: Layout): { used: number; free: number; total: number } {
  const hold = holdKeysOf(usage);
  const block = keyboardRows(layout)
    .flat()
    .filter((code) => !hold.has(code));
  const used = block.filter((code) => usage.used.has(code)).length;
  return { used, free: block.length - used, total: block.length };
}

/**
 * The map of the main block as the text inside a fenced code block, one line per keyboard row:
 * `[X]` used, `(X)` used only under an app or other condition, `{X}` the layer's hold key, ` · `
 * free, and `«X»` a highlighted key. German gets the ISO block, US the ANSI one, with the rows
 * staggered like the keys. Only ASCII and Latin-1 go inside, since other glyphs may come from a
 * fallback font of another width, and every line is padded to the same length.
 */
export function renderMap(usage: SetUsage, layout: Layout, highlight?: Set<string>): string {
  const hold = holdKeysOf(usage);
  const offsets = rowOffsets[layout] ?? rowOffsets.us;
  const lines = keyboardRows(layout).map((row, index) => {
    const cells = row.map((code) => {
      const label = cellLabel(code, layout);
      if (highlight?.has(code)) return `«${label}»`;
      if (hold.has(code)) return `{${label}}`;
      if (!usage.used.has(code)) return " · ";
      return usage.conditionalOnly.has(code) ? `(${label})` : `[${label}]`;
    });
    return " ".repeat(offsets[index] ?? 0) + cells.join("");
  });
  const width = Math.max(...lines.map((line) => [...line].length));
  return lines.map((line) => line + " ".repeat(width - [...line].length)).join("\n");
}

/**
 * A set's whole keyboard-map detail: "## Hyper ⌘ · 30 of 48 keys used", then keymapBody.
 */
export function keymapMarkdown(usage: SetUsage, model: Model, highlight?: Set<string>): string {
  const { used, total } = usageCounts(usage, model.layout);
  const heading = `## ${escapeMarkdown(setTitle(usage.set, model), "table")} · ${used} of ${total} keys used`;
  return `${heading}\n\n${keymapBody(usage, model.layout, highlight)}`;
}

/**
 * The map in a code block, the free keys of the main block ("**Free:** ^ 1 2 …"), the used keys
 * outside it ("**Also used:** ⏎ ␣ ← →") and a legend for the cells that need one.
 */
export function keymapBody(usage: SetUsage, layout: Layout, highlight?: Set<string>): string {
  const labels = (list: string[]) => list.map((label) => escapeMarkdown(label, "table")).join(" ");
  const parts = [`\`\`\`\n${renderMap(usage, layout, highlight)}\n\`\`\``];
  parts.push(`**Free:** ${usage.free.length > 0 ? labels(usage.free) : "none"}`);
  if (usage.outsideBlock.length > 0) parts.push(`**Also used:** ${labels(usage.outsideBlock)}`);
  const legend: string[] = [];
  const blockCodes = new Set(keyboardRows(layout).flat());
  if ([...usage.conditionalOnly].some((code) => blockCodes.has(code))) legend.push("`(X)` only under a condition");
  if ([...holdKeysOf(usage)].some((code) => blockCodes.has(code))) legend.push("`{X}` the layer's hold key");
  if (highlight && [...highlight].some((code) => blockCodes.has(code))) legend.push("`«X»` this shortcut's key");
  if (legend.length > 0) parts.push(`_${legend.join(" · ")}_`);
  return parts.join("\n\n");
}

/**
 * A set's title in the keyboard map: its label ("Hyper ⌥"), and for a layer the layer's name after
 * it as the list titles it ("hold ␣ · Space fn layer", see format.ts layerNameIn).
 */
export function setTitle(set: ModifierSet, model: Model): string {
  return set.layer ? `${set.label} · ${layerNameIn(set.layer, model.sections)}` : set.label;
}

/** The key codes a binding is found under: its key, or each key of a chord. */
export function triggerCodes(binding: Binding): string[] {
  const key = binding.combo.key;
  if (key.type === "simultaneous") return [...new Set(key.codes)];
  if (key.type === "none") return [];
  return [key.code];
}

/** Where a binding's key sits in keyboard order (see keyboardRank); a chord sorts by its key nearest the top left. */
export function keyRank(binding: Binding, layout: Layout): number {
  const ranks = triggerCodes(binding).map((code) => keyboardRank(code, layout));
  return ranks.length > 0 ? Math.min(...ranks) : Infinity;
}

/**
 * A key's place in keyboard order: the main block row by row (number row, top, home, bottom), then
 * the keys outside it (⏎ ␣ ⇥ ⌫ …, arrows, F-keys), then everything else.
 */
export function keyboardRank(code: string, layout: Layout): number {
  const rows = keyboardRows(layout);
  for (const [row, codes] of rows.entries()) {
    const column = codes.indexOf(code);
    if (column >= 0) return row * 100 + column;
  }
  const outside = outsideOrder.indexOf(code);
  return outside >= 0 ? 1000 + outside : 2000;
}

function holdKeysOf(usage: SetUsage): Set<string> {
  return new Set([...(usage.set.layer?.keys ?? []), ...(usage.holdKey ? [usage.holdKey] : [])]);
}

/** One character for a cell: the key's label when it is a single ASCII or Latin-1 character, else "?". */
function cellLabel(code: string, layout: Layout): string {
  const label = keyLabel(code, layout);
  return label.length === 1 && label.charCodeAt(0) >= 0x20 && label.charCodeAt(0) <= 0xff ? label : "?";
}

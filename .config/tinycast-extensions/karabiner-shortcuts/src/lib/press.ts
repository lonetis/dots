import { parseModifier, sideBesideHyper } from "./keys";
import type { Binding, Combo, ComboQuery, Hyper, Layer, LayerTrigger, Model, Modifier } from "./types";

// Which bindings a press reaches, by Karabiner's own rules: every mandatory modifier held, every
// other held modifier covered by a mandatory or optional name, and the key; of the bindings that
// match, the first in rule order runs. Search, Free rows and the keyboard map share these
// functions, so a key Karabiner would catch is never called free.

/** What a combo query reaches, each list in rule order. */
export interface ComboMatches {
  /** The bindings Karabiner runs for one of the query's presses, where their conditions hold. */
  applied: Binding[];
  /** Bindings a press matches that never run for it, because an earlier binding or layer trigger takes it first. */
  overridden: Binding[];
  /** The layers whose trigger one of the presses reaches before an earlier binding takes it. */
  layers: Layer[];
}

/**
 * The concrete presses a combo query stands for: each a list of Karabiner modifier names with their
 * side. Hyper expands to its own modifiers. A side-less extra modifier whose kind Hyper already
 * holds on one side gets the other side ("cmd hyper 1" is Hyper plus left ⌘); any other side-less
 * modifier gives one press per side, so "⌃⌥ K" is four presses. fn and caps lock have no sides.
 * The query's `hyper` flag is ignored without a detected Hyper, since there is nothing to expand.
 */
export function pressesFor(q: ComboQuery, hyper?: Hyper): string[][] {
  const activeHyper = q.hyper ? hyper : undefined;
  let presses: string[][] = [activeHyper ? [...activeHyper.modifiers] : []];
  for (const modifier of q.modifiers) {
    const options = sideOptions(modifier, activeHyper);
    if (options.length === 0) continue;
    presses = presses.flatMap((press) => options.map((name) => (press.includes(name) ? press : [...press, name])));
  }
  const seen = new Set<string>();
  return presses.filter((press) => {
    const key = [...press].sort().join("+");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Whether a binding's `from` accepts a press: every mandatory modifier is held (a side-less one
 * such as `shift` is satisfied by either side), every other held modifier is covered by a
 * mandatory or optional name (a side-less name covers both sides, `any` covers all), and the key
 * matches when `keyCode` is given (an `any: key_code` binding catches every key). Mandatory `any`
 * accepts whatever is held. With `layerKey`, the binding must belong to a layer that key turns on;
 * without it, layer bindings never match, since their layer isn't held. Bindings outside layers
 * that run while a layer is held as well are the caller's (passesThrough). Chords are left to
 * comboMatches.
 */
export function pressMatches(press: string[], combo: Combo, keyCode?: string, layerKey?: string): boolean {
  if (!layerMatches(combo, layerKey)) return false;
  if (keyCode !== undefined && !keyMatches(combo, keyCode)) return false;
  return modifiersMatch(press, combo, true);
}

/**
 * Whether a binding's mandatory modifiers are exactly the press, optional modifiers ignored: the
 * bindings a modifiers-only query lists ("every binding with exactly that set"). The key is ignored.
 * With `layerKey` only the bindings of the layer that key turns on count, without it only those
 * outside layers.
 */
export function pressEquals(press: string[], combo: Combo, layerKey?: string): boolean {
  return layerMatches(combo, layerKey) && modifiersMatch(press, combo, false);
}

/**
 * Whether bindings outside layers run while this layer is on, ahead of its own when they come first
 * in rule order. Holding a `layer()` key or keys held together only sets a variable, so every press
 * goes through Karabiner's first match as usual. A simlayer's press is its key and the layer key
 * together, which the layer's own simultaneous manipulator catches before any single-key binding.
 */
export function passesThrough(layer: Layer): boolean {
  return layer.kind !== "simlayer";
}

/**
 * The bindings and layers a combo query reaches. Karabiner runs the first manipulator in rule order
 * that matches, so for each press the bindings it matches (pressMatches; for a chord, those pressing
 * the same keys together) apply up to the first one without conditions; a conditional one before it
 * applies only where its conditions hold, so the walk goes on past it. The rules and each device's
 * simple modifications are tried apart (scopeOf), so each scope has its own first match: a device's
 * simple modification still applies on that device when a rule takes the press. Every later match
 * is overridden, and so is a shadowed binding. A layer's trigger is reached unless it never runs
 * (LayerTrigger.takenBy), an unconditional rule or trigger before it takes the press, or a simple
 * modification of the profile remaps its key; under a held layer only its sublayers' triggers are,
 * since karabiner.ts guards a trigger against other layers. A reached trigger that needs no condition
 * takes the press from every rule binding and trigger after it, as an unconditional binding would;
 * one with conditions turns its layer on only where they hold. The query names a key or a chord:
 * matchSet answers a modifiers-only one.
 */
export function comboMatches(q: ComboQuery, model: Model): ComboMatches {
  const presses = pressesFor(q, model.hyper);
  const candidates = comboCandidates(q, model);
  const triggers = q.chord || q.key === undefined ? [] : layerTriggersOn(q.key, model);
  const layerKey = q.layerKey;
  const outsideToo =
    layerKey !== undefined && model.layers.some((layer) => layer.keys.includes(layerKey) && passesThrough(layer));
  const reaches = (press: string[], combo: Combo, keyCode?: string) =>
    pressMatches(press, combo, keyCode, layerKey) || (outsideToo && pressMatches(press, combo, keyCode));
  const matched = new Set<Binding>();
  const applied = new Set<Binding>();
  const layers = new Set<Layer>();
  for (const press of presses) {
    // The unconditional binding that took the press, by scope, and the bindings up to it.
    const taken = new Map<string, Binding>();
    const reached: Binding[] = [];
    for (const binding of candidates) {
      const hit = q.chord
        ? chordMatches(binding.combo, q.chord) && reaches(press, binding.combo)
        : reaches(press, binding.combo, q.key);
      if (!hit) continue;
      matched.add(binding);
      const scope = scopeOf(binding);
      if (taken.has(scope) || binding.shadowedBy !== undefined) continue;
      reached.push(binding);
      if (binding.contexts.some((conditions) => conditions.length === 0)) taken.set(scope, binding);
    }
    const rule = taken.get(ruleScope);
    // The first trigger without conditions that the press reaches, in rule order. A trigger is no
    // binding when it types nothing when tapped, but Karabiner runs it all the same, so no rule binding
    // or trigger after it gets the press. A conditional one runs only where its conditions hold, so the
    // walk goes on past it, as it does past a conditional binding.
    let first: LayerTrigger | undefined;
    for (const { layer, combo, at } of triggers) {
      if (taken.has(profileSimpleScope) || at?.takenBy !== undefined) continue;
      if (at && [rule, first].some((earlier) => earlier && runsBefore(earlier, at))) continue;
      if (!pressMatches(press, combo, q.key, layerKey)) continue;
      layers.add(layer);
      if (at && at.conditions === undefined) first ??= at;
    }
    for (const binding of reached) {
      if (!first || scopeOf(binding) !== ruleScope || !runsBefore(first, binding)) applied.add(binding);
    }
  }
  return {
    applied: candidates.filter((binding) => applied.has(binding)),
    overridden: candidates.filter((binding) => matched.has(binding) && !applied.has(binding)),
    layers: model.layers.filter((layer) => layers.has(layer)),
  };
}

/** The bindings Karabiner runs for a combo query, in rule order (see comboMatches). */
export function matchCombo(q: ComboQuery, model: Model): Binding[] {
  return comboMatches(q, model).applied;
}

/**
 * The bindings whose modifier set or layer is exactly the query's, in source order and without
 * shadowed ones: the list of a modifiers-only answer ("hyper ctrl", "hold s"). The query's key, if
 * any, is ignored.
 */
export function matchSet(q: ComboQuery, model: Model): Binding[] {
  const presses = pressesFor(q, model.hyper);
  return model.bindings.filter(
    (binding) => !binding.shadowedBy && presses.some((press) => pressEquals(press, binding.combo, q.layerKey)),
  );
}

/**
 * The layers whose trigger a combo query presses before an earlier binding takes the press
 * (comboMatches). Without a key, those whose trigger modifiers are exactly a press (pressEquals),
 * as a modifiers-only answer lists its bindings, pressed with the trigger's key. A sublayer's
 * trigger is pressed with its parent layer held. Chords press no trigger.
 */
export function matchLayers(q: ComboQuery, model: Model): Layer[] {
  if (q.chord) return [];
  if (q.key !== undefined) return comboMatches(q, model).layers;
  const presses = pressesFor(q, model.hyper);
  return model.layers.filter((layer) =>
    layer.keys.some((key) => {
      const trigger = layerTriggerCombo(layer, key);
      return (
        trigger !== undefined &&
        presses.some((press) => pressEquals(press, trigger, q.layerKey)) &&
        comboMatches({ ...q, key }, model).layers.includes(layer)
      );
    }),
  );
}

/**
 * The combo that turns a layer on through one of its keys: the key with the trigger's mandatory and
 * optional modifiers, under the parent layer for a sublayer. A karabiner.ts `layer()` trigger
 * catches that press even when no binding is on it, so it is never free. Undefined for a simlayer or
 * keys held together, which catch the key only together with another one.
 */
export function layerTriggerCombo(layer: Layer, key: string): Combo | undefined {
  if (layer.kind !== "layer") return undefined;
  return {
    key: { type: "key_code", code: key },
    mandatory: layer.modifiers ?? [],
    optional: layer.optionalModifiers ?? [],
    ...(layer.parent ? { layer: layer.parent } : {}),
  };
}

/**
 * Which bindings compete for a press: Karabiner tries the rules, and the simple modifications and
 * function keys of the profile and of each device, each on their own, so only bindings of one scope
 * can take a press from each other.
 */
export function scopeOf(binding: Pick<Binding, "source" | "device">): string {
  return binding.source === "rule" ? "rule" : `${binding.source}@${binding.device ?? "profile"}`;
}

/** Where a manipulator sits among the rules: a rule binding's or a layer trigger's place. */
export type RulePlace = Pick<LayerTrigger, "ruleIndex" | "manipulatorIndex">;

/** Whether one manipulator of the rules comes before another in rule order, so Karabiner tries it first. */
export function runsBefore(a: RulePlace, b: RulePlace): boolean {
  return a.ruleIndex < b.ruleIndex || (a.ruleIndex === b.ruleIndex && a.manipulatorIndex < b.manipulatorIndex);
}

/** Compares manipulators of the rules for sorting them into rule order, the order Karabiner tries them in. */
export function byRuleOrder(a: RulePlace, b: RulePlace): number {
  return a.ruleIndex - b.ruleIndex || a.manipulatorIndex - b.manipulatorIndex;
}

/**
 * The press a modifier set id stands for (see format.ts setIdOf): its modifier names, with `hyper`
 * expanded to the detected Hyper's modifiers. Empty for No modifier and for layers, whose bindings
 * are reached through the layer key instead.
 */
export function pressOfSet(setId: string, hyper?: Hyper): string[] {
  if (!setId.startsWith("mods:")) return [];
  return setId
    .slice("mods:".length)
    .split("+")
    .filter(Boolean)
    .flatMap((name) => (name === "hyper" ? (hyper?.modifiers ?? []) : [name]));
}

/** The names a side-less or sided modifier can stand for, given the Hyper it is added to. */
function sideOptions(modifier: Modifier, hyper?: Hyper): string[] {
  const { kind } = modifier;
  if (kind === "fn" || kind === "caps_lock") return [kind];
  const side = sideBesideHyper(modifier, hyper);
  if (side === "held") return [];
  return side === "any" ? [`left_${kind}`, `right_${kind}`] : [`${side}_${kind}`];
}

function layerMatches(combo: Combo, layerKey?: string): boolean {
  return layerKey === undefined ? !combo.layer : (combo.layer?.keys.includes(layerKey) ?? false);
}

const ruleScope = scopeOf({ source: "rule" });

/** The scope of the profile's simple modifications, which remap a key before any rule sees it. */
const profileSimpleScope = scopeOf({ source: "simple_modifications" });

/** A layer trigger on a key: its combo, and where it sits unless its layer was made up without its rules. */
interface TriggerOnKey {
  layer: Layer;
  combo: Combo;
  at?: LayerTrigger;
}

/**
 * The layer triggers on a key in rule order. A layer made up without its rules has no place for its
 * trigger, which counts as tried first. Only `layer()` triggers count: a simlayer's keys turn it on
 * only together.
 */
function layerTriggersOn(key: string, model: Model): TriggerOnKey[] {
  const triggers = model.layers.flatMap((layer): TriggerOnKey[] => {
    const combo = layer.keys.includes(key) ? layerTriggerCombo(layer, key) : undefined;
    if (!combo) return [];
    if (!layer.triggers) return [{ layer, combo }];
    return layer.triggers.filter((trigger) => trigger.key === key).map((at) => ({ layer, combo, at }));
  });
  return triggers.sort((a, b) =>
    a.at && b.at ? byRuleOrder(a.at, b.at) : Number(Boolean(a.at)) - Number(Boolean(b.at)),
  );
}

function keyMatches(combo: Combo, keyCode: string): boolean {
  const key = combo.key;
  if (key.type === "simultaneous" || key.type === "none") return false;
  // `from.any: "key_code"` catches every key of the keyboard.
  if (key.type === "any") return key.code === "key_code";
  return key.code === keyCode;
}

function chordMatches(combo: Combo, codes: string[]): boolean {
  const key = combo.key;
  if (key.type !== "simultaneous" || key.codes.length !== codes.length) return false;
  return codes.every((code) => key.codes.includes(code));
}

function compatible(a: Modifier, b: Modifier): boolean {
  return a.kind === b.kind && (a.side === b.side || a.side === "any" || b.side === "any");
}

/**
 * Karabiner's modifier test. Each mandatory modifier takes one held modifier (the same side first),
 * so one held ⌘ never counts for two. Karabiner then clears every flag that a mandatory or optional
 * name covers, so a held modifier left over is fine when such a name covers it: a side-less
 * `command` covers both sides, `any` covers all. Without `allowOptional` nothing may be left over,
 * since the binding's set must be exactly the press. An unknown mandatory name can't be held, so it
 * never matches.
 */
function modifiersMatch(press: string[], combo: Combo, allowOptional: boolean): boolean {
  // Karabiner accepts whatever is held, even nothing, when mandatory has `any`.
  if (allowOptional && combo.mandatory.includes("any")) return true;
  const remaining = press.map(parseModifier).filter((modifier) => modifier !== undefined);
  for (const name of combo.mandatory) {
    if (name === "any") continue;
    const required = parseModifier(name);
    if (!required) return false;
    let index = remaining.findIndex((held) => held.kind === required.kind && held.side === required.side);
    if (index < 0) index = remaining.findIndex((held) => compatible(held, required));
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  if (remaining.length === 0) return true;
  if (!allowOptional) return false;
  if (combo.optional.includes("any")) return true;
  const covering = [...combo.mandatory, ...combo.optional].map(parseModifier).filter((name) => name !== undefined);
  return remaining.every((held) => covering.some((name) => compatible(held, name)));
}

/**
 * The bindings worth testing for a query, in rule order: those on its key or the chord's first key,
 * and the any-key bindings; none without a key.
 */
function comboCandidates(q: ComboQuery, model: Model): Binding[] {
  const code = q.chord?.[0] ?? q.key;
  if (code === undefined) return [];
  const onKey = model.byKey.get(code) ?? [];
  const anyKey = (model.byKey.get("key_code") ?? []).filter((binding) => binding.combo.key.type === "any");
  if (anyKey.length === 0) return onKey;
  const candidates = new Set([...onKey, ...anyKey]);
  return model.bindings.filter((binding) => candidates.has(binding));
}

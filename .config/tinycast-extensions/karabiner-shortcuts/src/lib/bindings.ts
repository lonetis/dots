import { cleanEvents, eventField, keyFieldOf, keyFields, outputEvents, outputLists, toEvents, toList } from "./events";
import type { OutputEvent, OutputSlot } from "./events";
import { commandPhrase } from "./describe";
import { keyEventText, manipulatorId, modifierText, setIdOf } from "./format";
import { isObject, strings } from "./json";
import { keyLabel, parseModifier } from "./keys";
import { byRuleOrder, layerTriggerCombo, passesThrough, pressMatches, runsBefore, scopeOf } from "./press";
import { triggerability } from "./trigger/plan";
import type {
  AppIndex,
  Binding,
  BindingSource,
  Combo,
  Condition,
  Device,
  FromEvent,
  Hyper,
  KeyField,
  KeySpec,
  Layer,
  LayerTrigger,
  Layout,
  Manipulator,
  Profile,
  Rule,
  SimpleModification,
  ToEvent,
  TriggerKey,
} from "./types";

// Turns a profile into bindings: one per thing the user can press. A simlayer binding exists twice
// in karabiner.json (the variable_if manipulator and the simultaneous "twin" that turns the layer
// on with the same key); both are shown once, through the variable_if manipulator.

/** What extraction needs beside the profile: key labels and app names for generated descriptions. */
export interface ExtractContext {
  layout: Layout;
  apps: AppIndex;
}

/**
 * How the manipulators of the enabled rules were accounted for:
 * twins + layerTriggers + merged + malformed + rule bindings = manipulators.
 */
export interface ExtractionCounts {
  /** Manipulators of enabled rules, malformed ones included. */
  manipulators: number;
  /** Simlayer twins folded into their variable_if partner. */
  twins: number;
  /** karabiner.ts layer() trigger manipulators dropped (one kept for its to_if_alone isn't counted). */
  layerTriggers: number;
  /** Copies in other apps merged into an earlier binding's contexts. */
  merged: number;
  /** Entries that aren't manipulator objects, skipped with a warning. */
  malformed: number;
  /** Rules with `enabled: false`, skipped entirely. */
  disabledRules: number;
}

/** The bindings of a profile and what was found along the way. */
export interface Extraction {
  bindings: Binding[];
  /**
   * The profile's rules in the shape extraction read them (see normalizeRules): every later stage
   * works from these, never from the raw ones.
   */
  rules: Rule[];
  layers: Layer[];
  /** The primary Hyper-like key: the one named Hyper if there is one, else the largest. */
  hyper?: Hyper;
  /** Every Hyper-like key, in folding order: most modifiers first. */
  hypers: Hyper[];
  /** The profile's complex_modifications.parameters. */
  parameters: Record<string, number>;
  warnings: string[];
  counts: ExtractionCounts;
  /** The id of every manipulator shown through another binding (twins, merged copies) → that binding's id. */
  aliases: Map<string, string>;
}

/** A Hyper found in the rules, with the place of the manipulator that defines it (its binding id comes later). */
export type DetectedHyper = Omit<Hyper, "bindingId"> & { ruleIndex: number; manipulatorIndex: number };

/** Modifier kinds that have a left and a right key. */
const sidedKinds = new Set(["command", "option", "control", "shift"]);

// ---------------------------------------------------------------------------------------------
// Hyper and layers
// ---------------------------------------------------------------------------------------------

/**
 * Finds Hyper-style keys generically: a manipulator that turns a single key into one modifier key
 * plus at least two more modifiers, all of different kinds. Karabiner posts a side-less modifier of a
 * `to` as the left one, so the modifiers are kept with their side (`option` becomes `left_option`).
 * ⌘⌥⌃⇧ is "Hyper", that plus fn "Super Hyper" (karabiner.ts's name), ⌃⌥⇧ "Meh", anything else is
 * named after the key. Keys that produce the same modifiers count once. The list is in folding
 * order: most modifiers first, then source order, since folding the largest set reads best. F19 +
 * ⌘⌥⌃⇧ isn't one: f19 isn't a modifier key. Takes the rules as normalizeRules gives them.
 */
export function detectHypers(rules: Rule[], layout: Layout = "us"): DetectedHyper[] {
  const found: DetectedHyper[] = [];
  forEachManipulator(rules, (m, ruleIndex, manipulatorIndex) => {
    const key = m.from?.key_code;
    if (m.type !== "basic" || !key || m.from?.simultaneous || m.to?.length !== 1) return;
    const output = m.to[0];
    const target = output.key_code;
    const extra = toList(output.modifiers);
    if (!target || !parseModifier(target) || extra.length < 2) return;
    const parsed = [target, ...extra].map(parseModifier);
    if (parsed.some((modifier) => modifier === undefined)) return;
    const kinds = new Set(parsed.map((modifier) => modifier!.kind));
    if (kinds.size !== parsed.length) return;
    const modifiers = parsed.map((modifier) => {
      const { kind, side } = modifier!;
      return sidedKinds.has(kind) ? `${side === "any" ? "left" : side}_${kind}` : kind;
    });
    const signature = [...modifiers].sort().join("+");
    if (found.some((hyper) => [...hyper.modifiers].sort().join("+") === signature)) return;
    const has = (...wanted: string[]) => wanted.every((kind) => kinds.has(kind as never));
    const name =
      kinds.size === 4 && has("command", "option", "control", "shift")
        ? "Hyper"
        : kinds.size === 5 && has("command", "option", "control", "shift", "fn")
          ? "Super Hyper"
          : kinds.size === 3 && has("control", "option", "shift")
            ? "Meh"
            : keyLabel(key, layout);
    found.push({ key, modifiers, name, ruleIndex, manipulatorIndex });
  });
  // A stable sort keeps source order among keys of one size.
  return found.sort((a, b) => b.modifiers.length - a.modifiers.length);
}

/**
 * The variables that layers turn on, with their trigger keys:
 * - a simlayer (karabiner.ts `simlayer()`): a simultaneous manipulator whose `to` sets the variable
 *   and whose key-up events set it back, with a variable_if partner on its last key; every key but
 *   the last is a trigger key;
 * - keys held together (karabiner.ts `duoLayer()`): the same without a partner; every key is a
 *   trigger key, held at once;
 * - a hold-key layer (karabiner.ts `layer()`, `hyperLayer()`): a single key whose `to` sets the
 *   variable and whose `to_after_key_up` sets it back. Its mandatory modifiers are part of the press.
 * A layer is a variable and the value that turns it on: a key that sets the variable to another
 * value doesn't join it. A trigger that needs another layer on (mxstbr's sublayers) gets that layer
 * as its parent. Variables starting with `__` are karabiner.ts internals, not layers. Takes the rules
 * as normalizeRules gives them.
 */
export function detectLayers(rules: Rule[]): Layer[] {
  interface Trigger {
    variable: { name: string; value?: unknown };
    keys: string[];
    m: Manipulator;
    ruleIndex: number;
    manipulatorIndex: number;
  }
  const triggers: Trigger[] = [];
  // Which keys run while a variable has a value: a simlayer twin's partner sits on its last key.
  const conditioned = new Set<string>();
  forEachManipulator(rules, (m, ruleIndex, manipulatorIndex) => {
    if (m.type !== "basic") return;
    const key = m.from && !m.from.simultaneous ? keyOf(m.from)?.code : undefined;
    for (const condition of m.conditions ?? []) {
      if (key && condition.type === "variable_if") conditioned.add(variableKey(condition.name, condition.value, key));
    }
    const turnsOn = (m.to ?? []).filter((e) => e.set_variable && !e.set_variable.name.startsWith("__"));
    if (turnsOn.length === 0) return;
    const simultaneous = m.from?.simultaneous;
    const offEvents = [...toEvents(m.from?.simultaneous_options?.to_after_key_up), ...(m.to_after_key_up ?? [])];
    for (const event of turnsOn) {
      const variable = event.set_variable!;
      if (!offEvents.some((off) => off.set_variable?.name === variable.name)) continue;
      if (simultaneous && simultaneous.length >= 2) {
        const keys = simultaneous.map((spec) => keyOf(spec)?.code ?? "");
        triggers.push({ variable, keys, m, ruleIndex, manipulatorIndex });
      } else if (!simultaneous && m.from?.key_code) {
        triggers.push({ variable, keys: [m.from.key_code], m, ruleIndex, manipulatorIndex });
      }
    }
  });

  // Every trigger's variable becomes a layer, so these are the layer variables a trigger's conditions may guard.
  const layerVariables = new Set(triggers.map((trigger) => trigger.variable.name));
  const layers = new Map<string, Layer>();
  const firstTrigger = new Map<Layer, Manipulator>();
  for (const { variable, keys, m, ruleIndex, manipulatorIndex } of triggers) {
    const last = keys[keys.length - 1];
    const kind: Layer["kind"] =
      keys.length === 1
        ? "layer"
        : conditioned.has(variableKey(variable.name, variable.value, last))
          ? "simlayer"
          : "together";
    let layer = layers.get(variable.name);
    if (layer && !sameValue(layer.on, variable.value)) continue;
    if (!layer) {
      layer = { variable: variable.name, on: variable.value, kind, keys: [], ruleIndex };
      const modifiers = toList(m.from?.modifiers?.mandatory).filter((name) => name !== "any");
      if (modifiers.length > 0) layer.modifiers = modifiers;
      const optional = toList(m.from?.modifiers?.optional);
      if (optional.length > 0) layer.optionalModifiers = optional;
      layers.set(variable.name, layer);
      firstTrigger.set(layer, m);
    }
    const conditions = triggerConditions(m, layerVariables);
    for (const key of kind === "simlayer" ? keys.slice(0, -1) : keys) {
      if (!key) continue;
      if (!layer.keys.includes(key)) layer.keys.push(key);
      (layer.triggers ??= []).push({
        key,
        ruleIndex,
        manipulatorIndex,
        ...(conditions.length > 0 ? { conditions } : {}),
      });
    }
    const threshold = m.parameters?.["basic.simultaneous_threshold_milliseconds"];
    if (kind !== "layer" && layer.thresholdMs === undefined && typeof threshold === "number") {
      layer.thresholdMs = threshold;
    }
  }

  for (const [layer, m] of firstTrigger) {
    const parent = (m.conditions ?? [])
      .map((condition) => (condition.type === "variable_if" ? layers.get(String(condition.name)) : undefined))
      .find((candidate) => candidate && candidate !== layer && sameValue(candidate.on, findValue(m, candidate)));
    // A parent chain that leads back to the layer would never end when it is written out.
    if (parent && !ancestors(parent).includes(layer)) layer.parent = parent;
  }
  return [...layers.values()];
}

/** The value a manipulator's variable_if condition asks of a layer's variable. */
function findValue(m: Manipulator, layer: Layer): unknown {
  return m.conditions?.find((c) => c.type === "variable_if" && c.name === layer.variable)?.value;
}

function ancestors(layer: Layer): Layer[] {
  const chain: Layer[] = [];
  for (let current: Layer | undefined = layer; current && !chain.includes(current); current = current.parent) {
    chain.push(current);
  }
  return chain;
}

function variableKey(name: unknown, value: unknown, key: string): string {
  return `${String(name)}\u0000${canonicalJson(value)}\u0000${key}`;
}

// ---------------------------------------------------------------------------------------------
// Extraction
// ---------------------------------------------------------------------------------------------

/**
 * Every binding of a profile, in Karabiner's order: the enabled rules' manipulators, then the
 * function keys and simple modifications of the profile and of each device Karabiner doesn't ignore.
 * The rules are normalized first (normalizeRules). Simlayer twins are folded into their variable_if
 * partner, karabiner.ts layer() triggers are dropped unless they type something when tapped, and
 * copies of a binding that differ only in their condition values (the same shortcut in two apps)
 * become one binding with several contexts. Each binding gets its modifier set, its trigger plans
 * and, when earlier bindings take every press it has, the id of the first of them in `shadowedBy`.
 */
export function extractBindings(profile: Profile, ctx: ExtractContext): Extraction {
  const rawRules = profile.complex_modifications?.rules;
  const rules = normalizeRules(rawRules);
  const parameters = numbersOf(profile.complex_modifications?.parameters);
  const layers = detectLayers(rules);
  const layerByVariable = new Map(layers.map((layer) => [layer.variable, layer]));
  const warnings: string[] = [];
  const counts: ExtractionCounts = {
    manipulators: 0,
    twins: 0,
    layerTriggers: 0,
    merged: 0,
    malformed: 0,
    disabledRules: 0,
  };
  const aliases = new Map<string, string>();
  const drafts: Draft[] = [];

  rules.forEach((rule, ruleIndex) => {
    if (!isObject(rule)) {
      warnings.push(`Rule ${ruleIndex + 1} isn't an object and was skipped.`);
      return;
    }
    if (rule.enabled === false) {
      counts.disabledRules++;
      return;
    }
    const ruleName = ruleTitle(rule, ruleIndex);
    // normalizeRules keeps every index, so the raw rule holds each manipulator at the same place.
    const originals = rawRules?.[ruleIndex]?.manipulators ?? [];
    (rule.manipulators ?? []).forEach((m, manipulatorIndex) => {
      counts.manipulators++;
      const id = manipulatorId({ ruleIndex, manipulatorIndex });
      if (!isObject(m)) {
        counts.malformed++;
        warnings.push(`“${ruleName}”: manipulator ${manipulatorIndex + 1} isn't an object and was skipped.`);
        return;
      }
      const partner = twinPartner(m, ruleIndex, rules, layerByVariable);
      if (partner) {
        counts.twins++;
        aliases.set(id, partner);
        return;
      }
      const trigger = layerTriggerOf(m, layerByVariable);
      if (trigger && !tapsSomething(m)) {
        counts.layerTriggers++;
        return;
      }
      const place = { id, ruleIndex, manipulatorIndex, ruleName, original: originals[manipulatorIndex] };
      drafts.push(ruleDraft(m, place, layerByVariable, trigger, ctx));
    });
  });

  const triggers = triggerContenders(layers);
  const draftIds = new Set(drafts.map((draft) => draft.id));
  const bare = triggers.filter((trigger) => !draftIds.has(trigger.id));
  const ruleBindings = mergeContexts(drafts, bare, aliases, counts);
  const extra = profileExtras(profile, ctx, warnings);
  const hypers = detectHypers(rules, ctx.layout).map(({ ruleIndex, manipulatorIndex, ...hyper }): Hyper => {
    const id = manipulatorId({ ruleIndex, manipulatorIndex });
    return { ...hyper, bindingId: aliases.get(id) ?? id };
  });
  const hyper = hypers.find((candidate) => candidate.name === "Hyper") ?? hypers[0];

  const bindings = [...ruleBindings, ...extra].map((draft): Binding => ({
    ...draft,
    setId: setIdOf(draft.combo, hyper),
    run: triggerability(draft.manipulator),
  }));
  markShadowed(bindings, layers, triggers);
  return { bindings, rules, layers, hyper, hypers, parameters, warnings, counts, aliases };
}

/**
 * The rules with every manipulator in a shape no later stage has to doubt, since a hand-written
 * karabiner.json may hold anything that parses: event lists as arrays of event objects (cleanEvents),
 * modifier lists of strings, conditions that are objects with a string type and string bundle IDs
 * and paths, and descriptions only when they are strings. Fields that are absent stay absent, and
 * entries that aren't objects stay where they are, so indexes and ids don't move.
 */
export function normalizeRules(rules: unknown): Rule[] {
  if (!Array.isArray(rules)) return [];
  return rules.map((rule: unknown) => {
    if (!isObject(rule)) return rule as Rule;
    const clean: Rule = { ...(rule as Rule) };
    if (typeof clean.description !== "string") delete clean.description;
    clean.manipulators = Array.isArray(clean.manipulators)
      ? clean.manipulators.map((m) => (isObject(m) ? normalizeManipulator(m) : m))
      : [];
    return clean;
  });
}

function normalizeManipulator(raw: Manipulator): Manipulator {
  const m: Manipulator = { ...raw };
  if (typeof m.description !== "string") delete m.description;
  if ("from" in m) {
    if (isObject(m.from)) m.from = normalizeFrom(m.from);
    else delete m.from;
  }
  for (const slot of ["to", "to_if_alone", "to_if_held_down", "to_after_key_up"] as const) {
    if (slot in m) m[slot] = cleanEvents(m[slot]);
  }
  if ("to_delayed_action" in m) {
    const delayed: unknown = m.to_delayed_action;
    if (isObject(delayed)) {
      const clean = { ...(delayed as NonNullable<Manipulator["to_delayed_action"]>) };
      if ("to_if_invoked" in clean) clean.to_if_invoked = cleanEvents(clean.to_if_invoked);
      if ("to_if_canceled" in clean) clean.to_if_canceled = cleanEvents(clean.to_if_canceled);
      m.to_delayed_action = clean;
    } else {
      delete m.to_delayed_action;
    }
  }
  if ("conditions" in m) m.conditions = cleanConditions(m.conditions);
  if ("parameters" in m) m.parameters = numbersOf(m.parameters);
  return m;
}

function normalizeFrom(raw: FromEvent): FromEvent {
  const from: FromEvent = { ...raw };
  for (const field of [...keyFields, "any"] as const) {
    if (field in from && typeof from[field] !== "string") delete from[field];
  }
  if ("modifiers" in from) {
    const modifiers: unknown = from.modifiers;
    if (isObject(modifiers)) {
      const { mandatory, optional } = modifiers as { mandatory?: unknown; optional?: unknown };
      from.modifiers = {
        ...(mandatory !== undefined ? { mandatory: toList(mandatory) } : {}),
        ...(optional !== undefined ? { optional: toList(optional) } : {}),
      };
    } else {
      delete from.modifiers;
    }
  }
  if ("simultaneous" in from) {
    if (Array.isArray(from.simultaneous)) from.simultaneous = from.simultaneous.filter(isObject);
    else delete from.simultaneous;
  }
  if ("simultaneous_options" in from) {
    const options: unknown = from.simultaneous_options;
    if (isObject(options)) {
      const clean = { ...(options as NonNullable<FromEvent["simultaneous_options"]>) };
      if ("to_after_key_up" in clean) clean.to_after_key_up = cleanEvents(clean.to_after_key_up);
      from.simultaneous_options = clean;
    } else {
      delete from.simultaneous_options;
    }
  }
  return from;
}

/** Conditions as objects with a string type; their bundle IDs and file paths as lists of strings. */
function cleanConditions(value: unknown): Condition[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((condition): condition is Condition => isObject(condition) && typeof condition.type === "string")
    .map((condition) => {
      const clean: Condition = { ...condition };
      if ("bundle_identifiers" in clean) clean.bundle_identifiers = strings(clean.bundle_identifiers);
      if ("file_paths" in clean) clean.file_paths = strings(clean.file_paths);
      return clean;
    });
}

/** A binding before its modifier set and trigger plans are worked out. */
type Draft = Omit<Binding, "setId" | "run" | "shadowedBy">;

/** Where a manipulator sits, and the object karabiner.json has there. */
interface Place {
  id: string;
  ruleIndex: number;
  manipulatorIndex: number;
  ruleName: string;
  original: Manipulator;
}

function ruleDraft(
  m: Manipulator,
  place: Place,
  layerByVariable: Map<string, Layer>,
  trigger: Layer | undefined,
  ctx: ExtractContext,
): Draft {
  const own = ownDescription(m);
  if (m.type !== "basic") {
    const conditions = m.conditions ?? [];
    return {
      ...place,
      source: "rule",
      description: own ?? synthesizeDescription(m, ctx),
      synthesized: own === undefined,
      combo: { key: { type: "none", reason: `a ${m.type} manipulator has no key` }, mandatory: [], optional: [] },
      conditions,
      contexts: [conditions],
      manipulator: m,
      action: JSON.stringify(m),
      actionSig: String(m.type),
    };
  }

  const layerCondition = findLayerCondition(m, layerByVariable);
  const layer = layerCondition ? layerByVariable.get(layerCondition.name!) : undefined;
  const conditions = trigger
    ? triggerConditions(m, layerByVariable)
    : (m.conditions ?? []).filter((c) => c !== layerCondition);
  const events = outputEvents(m).filter(({ event }) => !isLayerVariableEvent(event, layerByVariable));

  let description = own ?? synthesizeDescription(m, ctx);
  if (own === undefined && trigger) {
    description = `tap for ${keysOrPhrase(m.to_if_alone ?? [], ctx)}, hold for the ${trigger.variable} layer`;
  }

  return {
    ...place,
    source: "rule",
    description,
    synthesized: own === undefined,
    combo: comboOf(m.from, layer),
    conditions,
    contexts: [conditions],
    manipulator: m,
    action: actionText(events),
    actionSig: actionSignature(events),
  };
}

/**
 * The manipulator's own description, trimmed; undefined when it has none or only one of
 * karabiner.ts's internal ones, which start with "__" like its internal variables. karabiner.ts's
 * mapDoubleTap appends "__support__manipulator" to the description of its second-tap manipulator
 * (giving just that when there was none), so the marker is cut off first.
 */
function ownDescription(m: Manipulator): string | undefined {
  const text = m.description?.replace(/__support__manipulator$/, "").trim();
  return text && !text.startsWith("__") ? text : undefined;
}

/**
 * Bindings identical in everything but their condition values become one binding whose contexts
 * list each copy's conditions. A copy with the same conditions as one already held is a true
 * duplicate: it stays a binding of its own, which markShadowed then flags. So does a copy that
 * competes with a binding or a bare layer trigger between the two (one takes a press of the other):
 * merged, it would move ahead of that one and change which of them Karabiner runs.
 */
function mergeContexts(
  drafts: Draft[],
  bare: TriggerContender[],
  aliases: Map<string, string>,
  counts: ExtractionCounts,
): Draft[] {
  const out: Draft[] = [];
  const seen = new Map<string, Draft>();
  for (const draft of drafts) {
    const key = JSON.stringify([
      draft.ruleIndex,
      draft.combo.key,
      draft.combo.mandatory,
      draft.combo.optional,
      draft.combo.layer?.variable ?? null,
      draft.description,
      draft.action,
      draft.conditions.map((c) => [c.type, c.name ?? null]),
    ]);
    const held = seen.get(key);
    const conditions = canonicalConditions(draft.conditions);
    if (
      held &&
      draft.conditions.length > 0 &&
      !held.contexts.some((c) => canonicalConditions(c) === conditions) &&
      !competesBetween(held, draft, out, bare)
    ) {
      held.contexts.push(draft.conditions);
      aliases.set(draft.id, held.id);
      counts.merged++;
      continue;
    }
    if (!held) seen.set(key, draft);
    out.push(draft);
  }
  // A twin whose partner was merged into another binding is shown through that binding.
  for (const [twin, partner] of aliases) {
    const target = aliases.get(partner);
    if (target) aliases.set(twin, target);
  }
  return out;
}

/** Whether a binding or a bare layer trigger between a held copy and a later one competes with the later one. */
function competesBetween(held: Draft, draft: Draft, out: Draft[], bare: TriggerContender[]): boolean {
  const between: Contender[] = [
    ...out.slice(out.indexOf(held) + 1),
    ...bare.filter((trigger) => runsBefore(held, trigger) && runsBefore(trigger, draft)),
  ];
  return between.some((rival) => competes(rival, draft));
}

// ---------------------------------------------------------------------------------------------
// Shadowing: Karabiner runs the first manipulator that matches
// ---------------------------------------------------------------------------------------------

/** What first-match needs of a binding or draft. */
type Contender = Pick<Binding, "source" | "device" | "combo" | "contexts">;

/**
 * A karabiner.ts layer() trigger as first-match sees it: its press, in the contexts its own
 * conditions allow (LayerTrigger.conditions). One that types nothing when tapped is no binding, but
 * Karabiner tries it in rule order all the same.
 */
interface TriggerContender extends Contender {
  /** Its manipulator's id, which is its binding's when it types something when tapped. */
  id: string;
  ruleIndex: number;
  manipulatorIndex: number;
  /** The layer it turns on. */
  turnsOn: Layer;
  /** The trigger as its layer keeps it, which gets its `takenBy`. */
  trigger: LayerTrigger;
}

/**
 * Every layer() trigger, in rule order. A simlayer and keys held together have none: their keys
 * turn the layer on only together.
 */
function triggerContenders(layers: Layer[]): TriggerContender[] {
  return layers
    .flatMap((layer) =>
      (layer.triggers ?? []).flatMap((trigger): TriggerContender[] => {
        const combo = layerTriggerCombo(layer, trigger.key);
        if (!combo) return [];
        const { ruleIndex, manipulatorIndex } = trigger;
        const contexts = [trigger.conditions ?? []];
        const id = manipulatorId(trigger);
        return [{ id, source: "rule", combo, contexts, ruleIndex, manipulatorIndex, turnsOn: layer, trigger }];
      }),
    )
    .sort(byRuleOrder);
}

/**
 * Flags bindings Karabiner never reaches. It applies the first manipulator whose key, modifiers and
 * conditions match, in rule order, so a later binding is shadowed when every press it has is taken
 * by earlier ones (takesPress): each side of a side-less modifier, in each of its contexts. The
 * binding that takes its first press is the one named. An earlier binding must also accept every
 * optional modifier the later one does (a bare tab doesn't shadow a tab with any modifiers). A
 * layer trigger that types nothing when tapped takes presses as well, in its own contexts, though it
 * is no binding, and is named by its manipulator's id. Simple modifications of the whole profile
 * apply before any rule, so a rule on a key they remap never fires either. Last, the bindings of a
 * layer that never turns on (markDeadLayers).
 */
function markShadowed(bindings: Binding[], layers: Layer[], triggers: TriggerContender[]): void {
  const remapped = new Map<string, string>();
  for (const binding of bindings) {
    if (binding.source === "simple_modifications" && !binding.device && binding.combo.key.type === "key_code") {
      if (!remapped.has(binding.combo.key.code)) remapped.set(binding.combo.key.code, binding.id);
    }
  }

  // Each bare trigger that runs goes where Karabiner tries it: before the first rule binding after it.
  const walk: (Binding | TriggerContender)[] = [...bindings];
  for (const trigger of markTakenTriggers(triggers, bindings, remapped)) {
    const at = walk.findIndex((item) => item.source !== "rule" || runsBefore(trigger, item));
    walk.splice(at === -1 ? walk.length : at, 0, trigger);
  }
  const position = new Map(walk.map((item, index) => [item, index]));
  const earlierOnKey = new Map<string, (Binding | TriggerContender)[]>();
  for (const item of walk) {
    const signature = keySignature(item.combo.key);
    const presses = minimalPresses(item.combo);
    if (!("turnsOn" in item) && item.combo.key.type !== "none" && presses) {
      const binding = item;
      const candidates = [...(earlierOnKey.get(signature) ?? []), ...(earlierOnKey.get(anyKeyOf(binding)) ?? [])]
        .filter((earlier) => coversOptional(earlier.combo.optional, binding.combo.optional))
        .sort((a, b) => position.get(a)! - position.get(b)!);
      const holders = binding.contexts.flatMap((context) =>
        presses.map((press) => candidates.find((earlier) => takesPress(earlier, binding, context, press))),
      );
      if (holders.length > 0 && holders.every((holder) => holder !== undefined)) {
        binding.shadowedBy = holders[0]!.id;
      }
    }
    earlierOnKey.set(signature, [...(earlierOnKey.get(signature) ?? []), item]);
  }

  for (const binding of bindings) {
    if (binding.source !== "rule" || binding.shadowedBy) continue;
    const key = binding.combo.key;
    const codes = key.type === "key_code" ? [key.code] : key.type === "simultaneous" ? key.codes : [];
    const by = codes.map((code) => remapped.get(code)).find((id) => id !== undefined);
    if (by) binding.shadowedBy = by;
  }
  markDeadLayers(bindings, layers);
}

/**
 * Flags the bindings of a layer that never turns on: every trigger is taken before it runs
 * (markTakenTriggers). The layer names what takes its first trigger in `takenBy`, and its bindings
 * are shadowed by that one.
 */
function markDeadLayers(bindings: Binding[], layers: Layer[]): void {
  for (const layer of layers) {
    const triggers = layer.triggers ?? [];
    if (triggers.length === 0 || triggers.some((trigger) => trigger.takenBy === undefined)) continue;
    layer.takenBy = triggers[0].takenBy;
    for (const binding of bindings) {
      if (binding.combo.layer === layer && binding.shadowedBy === undefined) binding.shadowedBy = layer.takenBy;
    }
  }
}

/**
 * Works out, in rule order, which layer triggers never run, and names in each one's `takenBy` what
 * takes it first: a simple modification of the profile that remaps its key, or the first of the
 * earlier bindings and running triggers that take every press it has in its contexts. Returns the
 * running triggers that type nothing when tapped; the others are bindings of their own.
 */
function markTakenTriggers(
  triggers: TriggerContender[],
  bindings: Binding[],
  remapped: Map<string, string>,
): TriggerContender[] {
  const ids = new Set(bindings.map((binding) => binding.id));
  const earlierRules = bindings.filter((binding) => binding.source === "rule");
  const running: TriggerContender[] = [];
  for (const contender of triggers) {
    const { trigger, combo } = contender;
    if (remapped.has(trigger.key)) {
      trigger.takenBy = remapped.get(trigger.key);
      continue;
    }
    const earlier = [...earlierRules, ...running]
      .filter((item) => runsBefore(item, trigger) && coversOptional(item.combo.optional, combo.optional))
      .sort(byRuleOrder);
    const holders = (minimalPresses(combo) ?? []).map((press) =>
      earlier.find((item) => takesPress(item, contender, contender.contexts[0], press)),
    );
    if (holders.length > 0 && holders.every((holder) => holder !== undefined)) trigger.takenBy = holders[0]!.id;
    else if (!ids.has(contender.id)) running.push(contender);
  }
  return running;
}

/** The key signature under which an `any` binding that catches this binding's key is filed. */
function anyKeyOf(binding: Binding): string {
  const key = binding.combo.key;
  return key.type === "none" || key.type === "simultaneous" || key.type === "any" ? "" : `any:${key.type}`;
}

/**
 * Whether Karabiner, trying an earlier binding first, runs it for a press of a later one: the same
 * scope (rules, or the same device's simple modifications), the same key (or `any` of its kind), no
 * layer or the later one's layer (a binding outside layers runs while a layer is held, except for
 * a simlayer's own press, see press.ts passesThrough), the modifiers accepted (press.ts
 * pressMatches), and one of its contexts asking for no more than the later binding's context does.
 * karabiner.ts guards a layer trigger against other layers, so one takes no press made under a
 * layer but its parent.
 */
function takesPress(earlier: Contender, later: Contender, laterContext: Condition[], press: string[]): boolean {
  if (scopeOf(earlier) !== scopeOf(later) || !catchesKey(earlier.combo.key, later.combo.key)) return false;
  const layer = earlier.combo.layer;
  if (layer && layer.variable !== later.combo.layer?.variable) return false;
  if (!layer && later.combo.layer && !passesThrough(later.combo.layer)) return false;
  if ("turnsOn" in earlier && layer?.variable !== later.combo.layer?.variable) return false;
  if (!pressMatches(press, { ...earlier.combo, layer: undefined })) return false;
  const wanted = new Set(laterContext.map(canonicalCondition));
  return earlier.contexts.some((context) => context.every((condition) => wanted.has(canonicalCondition(condition))));
}

/** Whether either of two bindings takes a press of the other, so their order decides which one runs. */
function competes(a: Contender, b: Contender): boolean {
  const takesSome = (earlier: Contender, later: Contender) =>
    (minimalPresses(later.combo) ?? []).some((press) =>
      later.contexts.some((context) => takesPress(earlier, later, context, press)),
    );
  return takesSome(a, b) || takesSome(b, a);
}

/**
 * The concrete presses that reach a combo with nothing optional held: a side-less mandatory modifier
 * gives one press with its left and one with its right key. Undefined when a mandatory name isn't a
 * modifier, as nothing can press it.
 */
function minimalPresses(combo: Combo): string[][] | undefined {
  let presses: string[][] = [[]];
  for (const name of combo.mandatory) {
    if (name === "any") continue;
    const modifier = parseModifier(name);
    if (!modifier) return undefined;
    const names =
      modifier.side === "any" && sidedKinds.has(modifier.kind)
        ? [`left_${modifier.kind}`, `right_${modifier.kind}`]
        : [name];
    presses = presses.flatMap((press) => names.map((option) => [...press, option]));
  }
  return presses;
}

function catchesKey(earlier: TriggerKey, later: TriggerKey): boolean {
  if (earlier.type === "none" || later.type === "none") return false;
  if (earlier.type === "simultaneous" || later.type === "simultaneous") {
    return earlier.type === later.type && keySignature(earlier) === keySignature(later);
  }
  if (earlier.type === "any") {
    return earlier.code === later.type || (later.type === "any" && later.code === earlier.code);
  }
  return earlier.type === later.type && earlier.code === later.code;
}

/**
 * Whether an earlier binding's optional modifiers accept every press a later one's do: `any`
 * accepts all, and a side-less `shift` accepts `left_shift` and `right_shift`.
 */
function coversOptional(earlier: string[], later: string[]): boolean {
  if (earlier.includes("any")) return true;
  return later.every(
    (name) => name !== "any" && (earlier.includes(name) || earlier.includes(name.replace(/^(left|right)_/, ""))),
  );
}

// ---------------------------------------------------------------------------------------------
// Function keys and simple modifications
// ---------------------------------------------------------------------------------------------

const extraSources: { field: "fn_function_keys" | "simple_modifications"; ruleName: string; idPart: string }[] = [
  { field: "fn_function_keys", ruleName: "Function keys", idPart: "fn" },
  { field: "simple_modifications", ruleName: "Simple modifications", idPart: "simple" },
];

/**
 * The function keys, then the simple modifications, each of the profile first and then of every
 * device in order. Ignored devices are left out: Karabiner doesn't touch their keys at all.
 */
function profileExtras(profile: Profile, ctx: ExtractContext, warnings: string[]): Draft[] {
  const devices: Device[] = Array.isArray(profile.devices) ? profile.devices : [];
  const drafts: Draft[] = [];
  for (const { field, ruleName, idPart } of extraSources) {
    const owners: { prefix: string; device?: string; list: unknown }[] = [{ prefix: "", list: profile[field] }];
    devices.forEach((device, index) => {
      if (isObject(device) && !device.ignore) {
        owners.push({ prefix: `dev${index}.`, device: deviceName(device), list: device[field] });
      }
    });
    for (const owner of owners) {
      simpleModifications(owner.list).forEach((modification, index) => {
        const id = `${owner.prefix}${idPart}.${index}`;
        const key = modification.from ? keyOf(modification.from) : undefined;
        if (!key) {
          warnings.push(
            `${ruleName}: entry ${index + 1}${owner.device ? ` of device ${owner.device}` : ""} has no key.`,
          );
          return;
        }
        drafts.push(extraDraft(modification, key, { id, ruleName, index, device: owner.device, field }, ctx));
      });
    }
  }
  return drafts;
}

function extraDraft(
  modification: SimpleModification,
  key: { type: KeyField | "any"; code: string },
  where: { id: string; ruleName: string; index: number; device?: string; field: BindingSource },
  ctx: ExtractContext,
): Draft {
  const to = cleanEvents(modification.to);
  const from: FromEvent = { [key.type]: key.code, modifiers: { optional: ["any"] } };
  // The engine plans manipulators, so a simple modification gets the one Karabiner itself builds:
  // the key, with any modifiers held, sends the `to` events.
  const manipulator: Manipulator = { type: "basic", from, to };
  const events = to.map((event): OutputEvent => ({ slot: "to", event }));
  return {
    id: where.id,
    source: where.field,
    ruleIndex: -1,
    manipulatorIndex: where.index,
    ruleName: where.ruleName,
    ...(where.device ? { device: where.device } : {}),
    description: synthesizeDescription({ from: modification.from, to }, ctx),
    synthesized: true,
    combo: { key, mandatory: [], optional: ["any"] },
    conditions: [],
    contexts: [[]],
    manipulator,
    original: manipulator,
    action: actionText(events),
    actionSig: actionSignature(events),
  };
}

/** Simple modifications are an array of `{from, to}` today; very old configs wrote `{"caps_lock": "escape"}`. */
function simpleModifications(list: unknown): SimpleModification[] {
  if (Array.isArray(list)) return list.filter(isObject) as SimpleModification[];
  if (isObject(list)) {
    return Object.entries(list as Record<string, unknown>)
      .filter(([, to]) => typeof to === "string")
      .map(([from, to]) => ({ from: { key_code: from }, to: [{ key_code: to as string }] }));
  }
  return [];
}

/** "1133:50475", the way Karabiner's settings name a device; "2007:*" when it names no product. */
function deviceName(device: Device): string {
  const { vendor_id: vendor, product_id: product } = device.identifiers ?? {};
  return `${vendor ?? "*"}:${product ?? "*"}`;
}

// ---------------------------------------------------------------------------------------------
// Pieces of a manipulator
// ---------------------------------------------------------------------------------------------

function keySignature(key: TriggerKey): string {
  if (key.type === "simultaneous") return `simultaneous:${[...key.codes].sort().join(",")}`;
  if (key.type === "none") return `none:${key.reason}`;
  return `${key.type}:${key.code}`;
}

/** Conditions in a form that ignores their order, their key order and their descriptions. */
function canonicalConditions(conditions: Condition[]): string {
  return conditions.map(canonicalCondition).sort().join(",");
}

/** A condition in a form that ignores its key order and its description. */
function canonicalCondition(condition: Condition): string {
  const rest: Record<string, unknown> = { ...condition };
  delete rest.description;
  return canonicalJson(rest);
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (isObject(value)) {
    const entries = Object.keys(value as object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function comboOf(from: FromEvent | undefined, layer: Layer | undefined): Combo {
  const simultaneous = Array.isArray(from?.simultaneous) ? from.simultaneous : undefined;
  let key: TriggerKey;
  if (simultaneous && simultaneous.length > 0) {
    key = { type: "simultaneous", codes: simultaneous.map((spec) => keyOf(spec)?.code ?? "?") };
  } else {
    key = (from && keyOf(from)) ?? { type: "none", reason: "it names no key to press" };
  }
  return {
    key,
    mandatory: toList(from?.modifiers?.mandatory),
    optional: toList(from?.modifiers?.optional),
    ...(layer ? { layer } : {}),
  };
}

/** The key of a `from` or of a simultaneous entry, by whichever field names it. */
function keyOf(spec: KeySpec & { any?: string }): { type: KeyField | "any"; code: string } | undefined {
  if (!isObject(spec)) return undefined;
  for (const field of keyFields) {
    const code = spec[field];
    if (typeof code === "string") return { type: field, code };
  }
  if (typeof spec.any === "string") return { type: "any", code: spec.any };
  return undefined;
}

/**
 * The variable_if partner of a simlayer twin, or undefined when the manipulator isn't a twin. A twin
 * is a simultaneous press whose `to` turns a layer on; its partner is the manipulator on its last
 * key that runs while that layer is on, looked for in the twin's own rule first.
 */
function twinPartner(
  m: Manipulator,
  ruleIndex: number,
  rules: Rule[],
  layerByVariable: Map<string, Layer>,
): string | undefined {
  const simultaneous = m.from?.simultaneous;
  if (m.type !== "basic" || !Array.isArray(simultaneous) || simultaneous.length < 2) return undefined;
  const layerEvent = (m.to ?? []).find((event) => isLayerOnEvent(event, layerByVariable));
  if (!layerEvent) return undefined;
  const layer = layerByVariable.get(layerEvent.set_variable!.name)!;
  const second = keyOf(simultaneous[simultaneous.length - 1])?.code;
  if (second === undefined) return undefined;

  const order = [ruleIndex, ...rules.map((_, index) => index).filter((index) => index !== ruleIndex)];
  for (const index of order) {
    const rule = rules[index];
    if (!isObject(rule) || rule.enabled === false || !Array.isArray(rule.manipulators)) continue;
    const found = rule.manipulators.findIndex(
      (t) =>
        isObject(t) &&
        t !== m &&
        t.type === "basic" &&
        !t.from?.simultaneous &&
        t.from !== undefined &&
        keyOf(t.from)?.code === second &&
        findLayerCondition(t, layerByVariable)?.name === layer.variable,
    );
    if (found !== -1) return manipulatorId({ ruleIndex: index, manipulatorIndex: found });
  }
  return undefined;
}

/** The layer a karabiner.ts layer() trigger turns on while its key is held, if it is one. */
function layerTriggerOf(m: Manipulator, layerByVariable: Map<string, Layer>): Layer | undefined {
  if (m.type !== "basic" || m.from?.simultaneous) return undefined;
  const on = (m.to ?? []).find((event) => isLayerOnEvent(event, layerByVariable));
  if (!on) return undefined;
  const off = (m.to_after_key_up ?? []).some((event) => isLayerVariableEvent(event, layerByVariable));
  return off ? layerByVariable.get(on.set_variable!.name) : undefined;
}

/** Whether a layer trigger also types something when tapped, which makes it worth a row. */
function tapsSomething(m: Manipulator): boolean {
  return (m.to_if_alone ?? []).some((event) => event.set_variable === undefined);
}

function isLayerOnEvent(event: ToEvent, layerByVariable: Map<string, Layer>): boolean {
  const variable = event.set_variable;
  const layer = variable && layerByVariable.get(variable.name);
  return Boolean(layer && sameValue(layer.on, variable!.value));
}

/** set_variable events that only drive layers: the layer variables and karabiner.ts's `__` ones. */
function isLayerVariableEvent(event: ToEvent, layerByVariable: Map<string, Layer>): boolean {
  const name = event.set_variable?.name;
  return name !== undefined && isLayerOwnVariable(name, layerByVariable);
}

function isLayerOwnVariable(name: unknown, layerVariables: { has(name: string): boolean }): boolean {
  return typeof name === "string" && (layerVariables.has(name) || name.startsWith("__"));
}

/**
 * The conditions a layer() trigger runs under (LayerTrigger.conditions): its own, without the
 * variable conditions on layer variables and karabiner.ts's `__` ones. Those guard it against its own
 * or another layer being on, or ask for its parent: state, not the context it works in.
 */
function triggerConditions(m: Manipulator, layerVariables: { has(name: string): boolean }): Condition[] {
  return (m.conditions ?? []).filter(
    (condition) => !isVariableCondition(condition) || !isLayerOwnVariable(condition.name, layerVariables),
  );
}

function isVariableCondition(condition: Condition): boolean {
  return condition.type === "variable_if" || condition.type === "variable_unless";
}

/** The condition that makes a manipulator a layer binding: variable_if on a layer's variable and value. */
function findLayerCondition(m: Manipulator, layerByVariable: Map<string, Layer>): Condition | undefined {
  return m.conditions?.find((condition) => {
    if (condition.type !== "variable_if" || typeof condition.name !== "string") return false;
    const layer = layerByVariable.get(condition.name);
    return layer !== undefined && sameValue(layer.on, condition.value);
  });
}

/** All output events as text, one per line: shell commands verbatim, `key mods+code`, `set v=x`, JSON otherwise. */
function actionText(events: OutputEvent[]): string {
  return events.map(({ slot, event }) => (slot === "to" ? "" : `${slot}: `) + eventText(event)).join("\n");
}

function eventText(event: ToEvent): string {
  if (event.shell_command !== undefined) return event.shell_command;
  const field = keyFieldOf(event);
  if (field) return `key ${[...toList(event.modifiers), event[field]].join("+")}`;
  if (event.set_variable) return `set ${event.set_variable.name}=${JSON.stringify(event.set_variable.value)}`;
  return JSON.stringify(event);
}

/**
 * The kinds of the output events, each slot named once per run of events in it: "to:shell",
 * "to:key,key", "to_if_held_down:key,to_after_key_up:key".
 */
function actionSignature(events: OutputEvent[]): string {
  const parts: string[] = [];
  let previous: OutputSlot | undefined;
  for (const { slot, event } of events) {
    parts.push(slot === previous ? eventKind(event) : `${slot}:${eventKind(event)}`);
    previous = slot;
  }
  return parts.join(",");
}

function eventKind(event: ToEvent): string {
  if (event.shell_command !== undefined) return "shell";
  if (keyFieldOf(event)) return "key";
  return eventField(event) ?? "other";
}

// ---------------------------------------------------------------------------------------------
// Descriptions for bindings without one
// ---------------------------------------------------------------------------------------------

/**
 * A description generated from what a binding sends, for manipulators without one and for function
 * keys and simple modifications, which never have one: "run omniwmctl command focus left", "send ⌥ 5",
 * "open Firefox", "paste “❤️”", "open https://…", "turn on symbols", "sleep the Mac", "⇪ acts as ⎋".
 * Lower case like the descriptions in karabiner.json, so titles treat both alike.
 */
export function synthesizeDescription(m: Manipulator | SimpleModification, ctx: ExtractContext): string {
  if (!("type" in m)) return simpleDescription(m, ctx);
  if (m.type !== "basic") return `${String(m.type).replace(/_/g, " ")} manipulator`;

  const lists = new Map(outputLists(m).map(({ slot, events }) => [slot, events]));
  const list = (slot: OutputSlot) => lists.get(slot) ?? [];
  const effective = (slot: OutputSlot) => list(slot).filter((event) => event.set_variable === undefined);
  const parts: string[] = [];
  const to = effective("to");
  if (to.length > 0) parts.push(eventsPhrase(to, ctx));
  const alone = effective("to_if_alone");
  if (alone.length > 0) parts.push(`tap for ${keysOrPhrase(alone, ctx)}`);
  const held = effective("to_if_held_down");
  if (held.length > 0) parts.push(`hold for ${keysOrPhrase(held, ctx)}`);
  const afterUp = effective("to_after_key_up");
  if (afterUp.length > 0) parts.push(`${eventsPhrase(afterUp, ctx)} when the key comes up`);
  const delayed = effective("to_delayed_action.to_if_invoked");
  if (delayed.length > 0) parts.push(`${eventsPhrase(delayed, ctx)} after a delay`);
  if (parts.length > 0) return parts.join("; ");

  const variables = [...list("to"), ...list("to_if_alone"), ...list("to_if_held_down")].filter((e) => e.set_variable);
  if (variables.length > 0) return variables.map((event) => variablePhrase(event.set_variable!)).join(", ");
  return "do nothing";
}

/** "⇪ acts as ⎋" for a key that becomes another key, the output's own phrase otherwise ("sleep the Mac"). */
function simpleDescription(modification: SimpleModification, ctx: ExtractContext): string {
  const from = modification.from ? keyOf(modification.from) : undefined;
  const fromLabel = from ? keyLabel(from.code, ctx.layout) : "the key";
  const to = toEvents(modification.to);
  const meaningful = to.filter((event) => event.key_code !== "vk_none");
  if (meaningful.length === 0) return `${fromLabel} is disabled`;
  if (meaningful.every(isKeyEvent)) return `${fromLabel} acts as ${keysText(meaningful, ctx)}`;
  return eventsPhrase(meaningful, ctx);
}

/** For tap and hold outputs: the keys alone ("tap for ⇥"), else the outputs' phrase ("hold for run …"). */
function keysOrPhrase(events: ToEvent[], ctx: ExtractContext): string {
  const meaningful = events.filter((event) => event.set_variable === undefined);
  if (meaningful.length > 0 && meaningful.every(isKeyEvent)) return keysText(meaningful, ctx);
  return eventsPhrase(meaningful, ctx);
}

/** One output list as a phrase: runs of key events become one "send …", every other event its own phrase. */
function eventsPhrase(events: ToEvent[], ctx: ExtractContext): string {
  const phrases: string[] = [];
  let keys: ToEvent[] = [];
  const flush = () => {
    if (keys.length === 0) return;
    const real = keys.filter((event) => event.key_code !== "vk_none");
    phrases.push(real.length > 0 ? `send ${keysText(real, ctx)}` : "do nothing");
    keys = [];
  };
  for (const event of events) {
    if (isKeyEvent(event)) {
      keys.push(event);
      continue;
    }
    flush();
    phrases.push(otherEventPhrase(event, ctx));
  }
  flush();
  return phrases.join(", then ");
}

function isKeyEvent(event: ToEvent): boolean {
  return keyFieldOf(event) !== undefined;
}

/**
 * "⌥ 5", "⇧ 8, ␣"; a key that only adds modifiers to modifiers is written as the set, sides
 * included as tags write them ("right ⌃⌥⇧⌘", "R⌥⌘").
 */
function keysText(events: ToEvent[], ctx: ExtractContext): string {
  return events
    .map((event) => {
      const field = keyFieldOf(event)!;
      const code = event[field]!;
      return keyEventText(code, toList(event.modifiers), ctx.layout);
    })
    .join(", ");
}

const softwareFunctionPhrases: Record<string, string> = {
  iokit_power_management_sleep_system: "sleep the Mac",
  set_mouse_cursor_position: "move the pointer",
  cg_event_double_click: "double-click",
  frontmost_application_history_index: "switch to the app used before",
};

function otherEventPhrase(event: ToEvent, ctx: ExtractContext): string {
  if (event.shell_command !== undefined) return commandPhrase(event.shell_command, ctx.apps);
  if (event.set_variable) return variablePhrase(event.set_variable);
  if (event.software_function && isObject(event.software_function)) {
    const [name, options] = Object.entries(event.software_function)[0] ?? ["", undefined];
    if (name === "open_application") return `open ${applicationName(options, ctx)}`;
    return softwareFunctionPhrases[name] ?? name.replace(/_/g, " ");
  }
  if (event.select_input_source !== undefined) {
    const source = event.select_input_source as { input_source_id?: string; language?: string };
    const id = source?.input_source_id?.replace(/^\^|\$$/g, "").replace(/\\\./g, ".");
    const name = id ? id.slice(id.lastIndexOf(".") + 1) : source?.language?.replace(/^\^|\$$/g, "");
    return name ? `switch the input source to ${name}` : "switch the input source";
  }
  if (event.mouse_key !== undefined) {
    const mouse = (event.mouse_key ?? {}) as Record<string, unknown>;
    if (mouse.x !== undefined || mouse.y !== undefined) return "move the pointer";
    if (mouse.vertical_wheel !== undefined || mouse.horizontal_wheel !== undefined) return "scroll";
    return "change the pointer speed";
  }
  if (event.sticky_modifier !== undefined && isObject(event.sticky_modifier)) {
    const [name, mode] = Object.entries(event.sticky_modifier as Record<string, unknown>)[0] ?? ["", ""];
    return `${mode === "toggle" ? "toggle" : "make"} ${modifierText([name]) || name} sticky`;
  }
  if (event.set_notification_message !== undefined) {
    const text = (event.set_notification_message as { text?: string })?.text;
    return text ? `show “${text}”` : "hide a notification";
  }
  if (event.send_user_command !== undefined) return "send a user command";
  const kind = eventKind(event);
  return `send ${kind.replace(/_/g, " ")}`;
}

function variablePhrase(variable: { name: string; value?: unknown }): string {
  if (variable.value === 1 || variable.value === true) return `turn on ${variable.name}`;
  if (variable.value === 0 || variable.value === false) return `turn off ${variable.name}`;
  return `set ${variable.name} to ${JSON.stringify(variable.value) ?? "nothing"}`;
}

/** The app of software_function.open_application: its installed name, else the bundle ID or file name. */
function applicationName(options: unknown, ctx: ExtractContext): string {
  const { bundle_identifier: bundleId, file_path: path } = (isObject(options) ? options : {}) as {
    bundle_identifier?: string;
    file_path?: string;
  };
  if (bundleId) return ctx.apps.byBundleId.get(bundleId)?.name ?? bundleId;
  if (path) return appBaseName(path);
  return "an app";
}

function appBaseName(path: string): string {
  return path
    .replace(/\/+$/, "")
    .slice(path.replace(/\/+$/, "").lastIndexOf("/") + 1)
    .replace(/\.app$/i, "");
}

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

/** Calls back for every manipulator of every enabled rule, with the indexes ids are made from. */
function forEachManipulator(
  rules: Rule[],
  callback: (m: Manipulator, ruleIndex: number, manipulatorIndex: number) => void,
): void {
  rules.forEach((rule, ruleIndex) => {
    if (!isObject(rule) || rule.enabled === false || !Array.isArray(rule.manipulators)) return;
    rule.manipulators.forEach((m, manipulatorIndex) => {
      if (isObject(m)) callback(m, ruleIndex, manipulatorIndex);
    });
  });
}

/** A rule's name as every stage shows it: its description trimmed, or "Rule 4" for a rule without one. */
function ruleTitle(rule: Rule, index: number): string {
  const description = typeof rule.description === "string" ? rule.description.trim() : "";
  return description || `Rule ${index + 1}`;
}

/** The number fields of a parameters object; anything else holds none. */
function numbersOf(value: unknown): Record<string, number> {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter((entry): entry is [string, number] => typeof entry[1] === "number"),
  );
}

function sameValue(a: unknown, b: unknown): boolean {
  return a === b || canonicalJson(a) === canonicalJson(b);
}

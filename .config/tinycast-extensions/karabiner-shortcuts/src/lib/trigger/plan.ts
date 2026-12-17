import { eventField, isInternalEvent, keyFields, outputLists, toList, type OutputSlot } from "../events";
import type { KeyPress, Manipulator, Result, Step, ToEvent, Triggerability, TriggerPlan, Variant } from "../types";
import {
  implicitFlags,
  lookup,
  mediaKeys,
  modifierFlags,
  modifierKeys,
  modifierMask,
  nonCoalesced,
  specialKeys,
  virtualKeyCodes,
} from "./keycodes";
import { shQuote } from "./script";

/** The output lists that can be triggered, in the order their plans are offered before sorting. */
const outputs: { variant: Variant; field: OutputSlot; title: string }[] = [
  { variant: "press", field: "to", title: "Trigger" },
  { variant: "alone", field: "to_if_alone", title: "Trigger Tap" },
  { variant: "held", field: "to_if_held_down", title: "Trigger Hold" },
  { variant: "afterUp", field: "to_after_key_up", title: "Trigger Tap" },
];

/**
 * Condition types that need no note: trigger() checks the frontmost app itself (safety.ts), and a layer's
 * variable doesn't matter once its output runs directly.
 */
const handledConditions = new Set([
  "frontmost_application_if",
  "frontmost_application_unless",
  "variable_if",
  "variable_unless",
]);

/**
 * The key fields a plan can send: all but pointing_button, since posting a mouse button isn't a
 * keystroke. Such an event names its kind in the reason instead.
 */
const sendableKeyFields = keyFields.filter((field) => field !== "pointing_button");

/**
 * Every way a manipulator's outputs can be run from the UI, most useful first, or why it can't be. It
 * ignores conditions apart from a note for the types nothing checks: trigger() checks the frontmost app,
 * and a layer's variable doesn't matter once the output runs directly. `set_variable` and notification
 * events are dropped, because they only drive Karabiner's own state.
 */
export function triggerability(m: Manipulator): Triggerability {
  if (m.type !== "basic") {
    return { ok: false, reason: `${m.type} manipulators can't be triggered from here` };
  }

  const notes: string[] = [];
  // Karabiner rejects other shapes, but a hand-edited file may still have them, and one odd
  // manipulator mustn't break the whole list.
  const conditions = Array.isArray(m.conditions) ? m.conditions : [];
  for (const type of new Set(conditions.map((condition) => condition?.type))) {
    if (typeof type === "string" && !handledConditions.has(type)) notes.push(`the ${type} condition isn't checked`);
  }

  const lists = new Map(outputLists(m).map(({ slot, events }) => [slot, events]));
  const plans: TriggerPlan[] = [];
  const failures: { field: OutputSlot; reason: string }[] = [];
  const dropped = new Set<string>();
  for (const { variant, field, title } of outputs) {
    const events = (lists.get(field) ?? []).filter((event) => {
      const internal = isInternalEvent(event);
      if (internal) dropped.add(event.set_variable !== undefined ? "variable" : "notification");
      return !internal;
    });
    if (events.length === 0) continue;
    const steps = stepsFor(events);
    if (steps.ok) plans.push({ variant, title, steps: steps.value });
    else failures.push({ field, reason: steps.error });
  }

  const delayedEvents = [
    ...(lists.get("to_delayed_action.to_if_invoked") ?? []),
    ...(lists.get("to_delayed_action.to_if_canceled") ?? []),
  ];
  const hasDelayed = delayedEvents.length > 0;
  if (plans.length === 0) {
    return { ok: false, reason: failures[0]?.reason ?? emptyReason(dropped, hasDelayed) };
  }
  if (hasDelayed) notes.push("to_delayed_action isn't run: only the immediate output is triggered");
  for (const { field, reason } of failures) notes.push(`${field} isn't triggered: ${reason}`);

  // An output that only repeats the trigger key (tab → tab) is the least interesting one.
  plans.sort((a, b) => Number(isIdentity(m, a)) - Number(isIdentity(m, b)));
  // Two tap plans (to_if_alone and to_after_key_up) would share a title, so the key-up one says so.
  if (plans.some((plan) => plan.variant === "alone")) {
    for (const plan of plans) if (plan.variant === "afterUp") plan.title = "Trigger Key Up";
  }
  return { ok: true, plans, notes };
}

/** Why a manipulator without any output that can run is not triggerable. */
function emptyReason(dropped: Set<string>, hasDelayed: boolean): string {
  if (dropped.has("variable")) return "only switches a layer or a variable";
  if (dropped.has("notification")) return "only shows a Karabiner notification";
  if (hasDelayed) return "only has a to_delayed_action, which can't be triggered from here";
  return "has no output: it only blocks the key";
}

function isIdentity(m: Manipulator, plan: TriggerPlan): boolean {
  const [step] = plan.steps;
  return (
    plan.steps.length === 1 &&
    step.kind === "keys" &&
    step.presses.length === 1 &&
    step.presses[0].keyCode === m.from?.key_code &&
    (step.presses[0].flags & modifierMask) === 0
  );
}

/** The steps of one output list, or the reason the first event that can't be reproduced gives. */
function stepsFor(events: ToEvent[]): Result<Step[], string> {
  if (events.every((event) => event.key_code !== undefined && modifierKeys.has(event.key_code))) {
    return { ok: false, error: "turns a key into modifiers, which do nothing on their own" };
  }
  const steps: Step[] = [];
  for (const event of events) {
    const step = stepFor(event);
    if (!step.ok) return step;
    const last = steps.at(-1);
    // Consecutive key events go into one keys step, so a sequence (UTM's ` then space) is one JXA run.
    if (step.value.kind === "keys" && last?.kind === "keys") last.presses.push(...step.value.presses);
    else steps.push(step.value);
  }
  return { ok: true, value: steps };
}

function stepFor(event: ToEvent): Result<Step, string> {
  if (event.shell_command !== undefined) {
    return { ok: true, value: { kind: "shell", command: event.shell_command } };
  }
  const keyField = sendableKeyFields.find((field) => typeof event[field] === "string");
  if (keyField) return keyStep(event[keyField]!, event);
  const openApplication = event.software_function?.open_application as
    { bundle_identifier?: unknown; file_path?: unknown } | undefined;
  if (typeof openApplication?.bundle_identifier === "string") {
    return {
      ok: true,
      value: { kind: "open", bundleId: openApplication.bundle_identifier, keyCode: "open_application" },
    };
  }
  if (typeof openApplication?.file_path === "string") {
    return { ok: true, value: { kind: "shell", command: `open ${shQuote(openApplication.file_path)}` } };
  }
  const kind = eventField(event) ?? "empty";
  return { ok: false, error: `${kind} events can't be triggered from here` };
}

function keyStep(keyCode: string, event: ToEvent): Result<Step, string> {
  const special = lookup(specialKeys, keyCode);
  if (special && "open" in special) return { ok: true, value: { kind: "open", bundleId: special.open, keyCode } };
  if (special && "shell" in special) return { ok: true, value: { kind: "shell", command: special.shell } };
  if (special) return { ok: false, error: special.unsupported };
  if (mediaKeys.has(keyCode)) return { ok: false, error: `the media key ${keyCode} can't be sent from here` };

  const code = lookup(virtualKeyCodes, keyCode);
  if (code === undefined) return { ok: false, error: `the key ${keyCode} has no macOS key code` };
  const modifiers = toList(event.modifiers);
  let flags = nonCoalesced | implicitFlags(keyCode);
  for (const modifier of modifiers) {
    const bits = lookup(modifierFlags, modifier);
    if (bits === undefined) return { ok: false, error: `the modifier ${modifier} is unknown` };
    flags |= bits;
  }
  const press: KeyPress = { keyCode, code, flags, holdMs: event.hold_down_milliseconds ?? 0 };
  return { ok: true, value: { kind: "keys", presses: [press] } };
}

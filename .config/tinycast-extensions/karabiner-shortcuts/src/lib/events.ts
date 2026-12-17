import { isObject } from "./json";
import type { KeyField, Manipulator, ToEvent } from "./types";

// A manipulator's output events, read one way everywhere. karabiner.json may give an event list as
// one object instead of an array, and a hand-written list may hold null or a number; Karabiner
// itself accepts the single object. Every reader goes through toEvents, so no shape that parses
// can make a walk over the outputs throw.

/** The fields that name the key of an event, in the order they are looked for. */
export const keyFields: readonly KeyField[] = [
  "key_code",
  "consumer_key_code",
  "pointing_button",
  "apple_vendor_keyboard_key_code",
  "apple_vendor_top_case_key_code",
];

/** Fields that modify an output event rather than being one, so they never name its kind. */
const eventAttributes: ReadonlySet<string> = new Set([
  "modifiers",
  "lazy",
  "repeat",
  "halt",
  "hold_down_milliseconds",
  "description",
]);

/** Where an output list sits in a manipulator, in the order Karabiner runs them. */
export type OutputSlot =
  | "to"
  | "to_if_alone"
  | "to_if_held_down"
  | "to_after_key_up"
  | "to_delayed_action.to_if_invoked"
  | "to_delayed_action.to_if_canceled";

/** One output list of a manipulator. */
export interface OutputList {
  slot: OutputSlot;
  events: ToEvent[];
}

/** One output event with the list it sits in. */
export interface OutputEvent {
  slot: OutputSlot;
  event: ToEvent;
}

const topSlots = ["to", "to_if_alone", "to_if_held_down", "to_after_key_up"] as const;
const delayedSlots = ["to_if_invoked", "to_if_canceled"] as const;

/** An event list as an array of event objects: a single object becomes a list of one, anything else is dropped. */
export function toEvents(value: unknown): ToEvent[] {
  if (Array.isArray(value)) return value.filter(isEvent);
  return isEvent(value) ? [value] : [];
}

/** The manipulator's output lists that are present, in Karabiner's order, each as an array of event objects. */
export function outputLists(m: Manipulator): OutputList[] {
  const lists: OutputList[] = [];
  for (const slot of topSlots) {
    if (m[slot] !== undefined) lists.push({ slot, events: toEvents(m[slot]) });
  }
  const delayed: unknown = m.to_delayed_action;
  if (isEvent(delayed)) {
    for (const part of delayedSlots) {
      const list = (delayed as Record<string, unknown>)[part];
      if (list !== undefined) lists.push({ slot: `to_delayed_action.${part}`, events: toEvents(list) });
    }
  }
  return lists;
}

/** Every output event of the manipulator with its list, in Karabiner's order. */
export function outputEvents(m: Manipulator): OutputEvent[] {
  return outputLists(m).flatMap(({ slot, events }) => events.map((event) => ({ slot, event })));
}

/** Every shell command among the manipulator's outputs, in Karabiner's order of the lists. */
export function shellCommands(m: Manipulator): string[] {
  return outputEvents(m).flatMap(({ event }) => (typeof event.shell_command === "string" ? [event.shell_command] : []));
}

/** The field that names what an event does ("shell_command", "mouse_key"): its first field that isn't an attribute. */
export function eventField(event: ToEvent): string | undefined {
  return Object.keys(event).find((field) => !eventAttributes.has(field));
}

/** The field that names an event's key, if it is a key event. */
export function keyFieldOf(event: ToEvent): KeyField | undefined {
  return keyFields.find((field) => typeof event[field] === "string");
}

/**
 * An event list made safe for every later reader: toEvents, then in each event only string key
 * fields and shell commands, a modifier list of strings, and a set_variable with a string name.
 * Other fields are kept as they are.
 */
export function cleanEvents(value: unknown): ToEvent[] {
  return toEvents(value).map(cleanEvent);
}

function cleanEvent(event: ToEvent): ToEvent {
  const clean: Record<string, unknown> = { ...event };
  for (const field of [...keyFields, "shell_command"]) {
    if (field in clean && typeof clean[field] !== "string") delete clean[field];
  }
  if ("modifiers" in clean) clean.modifiers = toList(clean.modifiers);
  const variable = clean.set_variable;
  if ("set_variable" in clean && !(isEvent(variable) && typeof (variable as { name?: unknown }).name === "string")) {
    delete clean.set_variable;
  }
  if ("software_function" in clean && !isEvent(clean.software_function)) delete clean.software_function;
  return clean as ToEvent;
}

/** Variable switches and Karabiner's own notifications only drive Karabiner's state, so nothing outside it sees them. */
export function isInternalEvent(event: ToEvent): boolean {
  return event.set_variable !== undefined || event.set_notification_message !== undefined;
}

/** A modifier list as strings: Karabiner also takes a single name, and anything else holds none. */
export function toList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string");
  return typeof value === "string" ? [value] : [];
}

function isEvent(value: unknown): value is ToEvent {
  return isObject(value);
}

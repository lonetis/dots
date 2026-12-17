import { describe, expect, it } from "vitest";
import {
  cleanEvents,
  eventField,
  isInternalEvent,
  keyFieldOf,
  outputEvents,
  outputLists,
  shellCommands,
  toEvents,
  toList,
} from "../src/lib/events";
import type { Manipulator } from "../src/lib/types";

/** A manipulator with whatever a hand-written karabiner.json may hold in its output fields. */
function odd(fields: Record<string, unknown>): Manipulator {
  return { type: "basic", from: { key_code: "a" }, ...fields } as Manipulator;
}

describe("toEvents", () => {
  it("reads an array, a single object as a list of one, and drops everything that isn't an event", () => {
    expect(toEvents([{ key_code: "a" }, null, 5, "x", [], { shell_command: "b" }])).toEqual([
      { key_code: "a" },
      { shell_command: "b" },
    ]);
    expect(toEvents({ key_code: "a" })).toEqual([{ key_code: "a" }]);
    expect(toEvents("a")).toEqual([]);
    expect(toEvents(null)).toEqual([]);
    expect(toEvents(undefined)).toEqual([]);
  });
});

describe("outputLists and outputEvents", () => {
  it("walks every output list in Karabiner's order, whatever shape each list has", () => {
    const m = odd({
      to_delayed_action: { to_if_canceled: [{ key_code: "e" }], to_if_invoked: { key_code: "d" } },
      to_after_key_up: [null],
      to_if_held_down: { key_code: "c" },
      to_if_alone: "x",
      to: [null, { key_code: "b" }],
    });
    expect(outputLists(m)).toEqual([
      { slot: "to", events: [{ key_code: "b" }] },
      { slot: "to_if_alone", events: [] },
      { slot: "to_if_held_down", events: [{ key_code: "c" }] },
      { slot: "to_after_key_up", events: [] },
      { slot: "to_delayed_action.to_if_invoked", events: [{ key_code: "d" }] },
      { slot: "to_delayed_action.to_if_canceled", events: [{ key_code: "e" }] },
    ]);
    expect(outputEvents(m).map(({ slot, event }) => `${slot}:${event.key_code}`)).toEqual([
      "to:b",
      "to_if_held_down:c",
      "to_delayed_action.to_if_invoked:d",
      "to_delayed_action.to_if_canceled:e",
    ]);
  });

  it("leaves out lists that are absent and a to_delayed_action that isn't an object", () => {
    expect(outputLists(odd({ to_delayed_action: [1, 2] }))).toEqual([]);
    expect(outputLists(odd({ to_delayed_action: null }))).toEqual([]);
  });
});

describe("shellCommands", () => {
  it("finds the string commands of every list, single objects included", () => {
    const m = odd({
      to: [null, { shell_command: "one" }, { shell_command: 5 }],
      to_after_key_up: { shell_command: "two" },
      to_delayed_action: { to_if_invoked: [{ shell_command: "three" }] },
    });
    expect(shellCommands(m)).toEqual(["one", "two", "three"]);
  });
});

describe("cleanEvents", () => {
  it("keeps only string keys and commands, string modifiers and a set_variable with a string name", () => {
    expect(
      cleanEvents([
        { key_code: 5, shell_command: null, modifiers: { x: 1 } },
        { key_code: "b", modifiers: "left_shift", lazy: true },
        { set_variable: { value: 1 } },
        { set_variable: { name: "mode", value: 1 } },
        { software_function: null },
      ]),
    ).toEqual([
      { modifiers: [] },
      { key_code: "b", modifiers: ["left_shift"], lazy: true },
      {},
      { set_variable: { name: "mode", value: 1 } },
      {},
    ]);
  });
});

describe("toList and keyFieldOf", () => {
  it("reads a modifier list, a single name, or nothing", () => {
    expect(toList(["left_shift", 1, "command"])).toEqual(["left_shift", "command"]);
    expect(toList("fn")).toEqual(["fn"]);
    expect(toList({ mandatory: ["fn"] })).toEqual([]);
  });

  it("names the field of a key event, in the order Karabiner looks", () => {
    expect(keyFieldOf({ consumer_key_code: "play_or_pause" })).toBe("consumer_key_code");
    expect(keyFieldOf({ pointing_button: "button1" })).toBe("pointing_button");
    expect(keyFieldOf({ shell_command: "x" })).toBeUndefined();
  });
});

describe("eventField and isInternalEvent", () => {
  it("names an event by its first field that isn't an attribute", () => {
    expect(eventField({ modifiers: ["left_command"], key_code: "a" })).toBe("key_code");
    expect(eventField({ lazy: true, mouse_key: { x: 1 } } as never)).toBe("mouse_key");
    expect(eventField({ repeat: false })).toBeUndefined();
  });

  it("calls variable switches and notifications internal, and nothing else", () => {
    expect(isInternalEvent({ set_variable: { name: "v", value: 1 } })).toBe(true);
    expect(isInternalEvent({ set_notification_message: { id: "x", text: "" } } as never)).toBe(true);
    expect(isInternalEvent({ shell_command: "true" })).toBe(false);
  });
});

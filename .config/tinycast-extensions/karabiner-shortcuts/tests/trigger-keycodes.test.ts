import { describe, expect, it } from "vitest";
import {
  implicitFlags,
  lookup,
  modifierFlags,
  modifierKeys,
  numericPad,
  secondaryFn,
  specialKeys,
  virtualKeyCodes,
} from "../src/lib/trigger/keycodes";

describe("keycodes", () => {
  it("maps the keys whose code differs between layouts by position", () => {
    expect(virtualKeyCodes.z).toBe(0x06);
    expect(virtualKeyCodes.y).toBe(0x10);
    expect(virtualKeyCodes.non_us_backslash).toBe(0x0a);
    expect(virtualKeyCodes.grave_accent_and_tilde).toBe(0x32);
  });

  it("keeps every code within the 7-bit virtual key range", () => {
    for (const code of Object.values(virtualKeyCodes)) expect(code).toBeLessThanOrEqual(0x7f);
  });

  it("knows a key code for every modifier key", () => {
    for (const key of modifierKeys) expect(lookup(virtualKeyCodes, key)).toBeTypeOf("number");
  });

  it("gives side-less modifiers the left bit", () => {
    expect(modifierFlags.command).toBe(modifierFlags.left_command);
    expect(modifierFlags.control).toBe(0x040001);
    expect(modifierFlags.right_control).toBe(0x042000);
    expect(modifierFlags.right_option).toBe(0x080040);
  });

  it("adds the flags real presses carry", () => {
    expect(implicitFlags("left_arrow")).toBe(secondaryFn | numericPad);
    expect(implicitFlags("f19")).toBe(secondaryFn);
    expect(implicitFlags("f21")).toBe(0);
    expect(implicitFlags("page_down")).toBe(secondaryFn);
    expect(implicitFlags("keypad_5")).toBe(numericPad);
    expect(implicitFlags("a")).toBe(0);
  });

  it("only finds a table's own entries", () => {
    expect(lookup(virtualKeyCodes, "constructor")).toBeUndefined();
    expect(lookup(specialKeys, "toString")).toBeUndefined();
    expect(lookup(specialKeys, "mission_control")).toEqual({ open: "com.apple.exposelauncher" });
  });
});

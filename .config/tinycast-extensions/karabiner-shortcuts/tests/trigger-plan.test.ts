import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nonCoalesced, numericPad, secondaryFn } from "../src/lib/trigger/keycodes";
import { triggerability } from "../src/lib/trigger/plan";
import type { KarabinerConfig, Manipulator, Triggerability, TriggerPlan } from "../src/lib/types";

const config = JSON.parse(readFileSync(join(__dirname, "fixtures/karabiner.json"), "utf8")) as KarabinerConfig;
const rules = config.profiles?.[0].complex_modifications?.rules ?? [];
const manipulators = rules.flatMap((rule) => rule.manipulators ?? []);

const basic = (fields: Partial<Manipulator>): Manipulator => ({ type: "basic", from: { key_code: "a" }, ...fields });

function plansOf(run: Triggerability): TriggerPlan[] {
  if (!run.ok) throw new Error(`not triggerable: ${run.reason}`);
  return run.plans;
}

function reasonOf(run: Triggerability): string {
  if (run.ok) throw new Error("triggerable");
  return run.reason;
}

function find(description: RegExp): Manipulator {
  const found = manipulators.find((m) => description.test(m.description ?? ""));
  if (!found) throw new Error(`no manipulator matches ${description}`);
  return found;
}

describe("triggerability on the fixture", () => {
  it("classifies every manipulator", () => {
    const counts: Record<string, number> = {};
    for (const m of manipulators) {
      const run = triggerability(m);
      const app = (m.conditions ?? []).some((c) => c.type === "frontmost_application_if");
      const kind = !run.ok
        ? "not triggerable"
        : run.plans.length > 1
          ? "tap/hold"
          : run.plans[0].steps.every((step) => step.kind === "shell")
            ? "shell"
            : app
              ? "keys in UTM"
              : "keys";
      counts[kind] = (counts[kind] ?? 0) + 1;
    }
    expect(manipulators).toHaveLength(372);
    expect(counts).toEqual({ shell: 327, keys: 38, "keys in UTM": 5, "tap/hold": 1, "not triggerable": 1 });
  });

  it("has no notes, since the only conditions are variables and the frontmost app", () => {
    expect(
      manipulators.flatMap((m) => {
        const run = triggerability(m);
        return run.ok ? run.notes : [];
      }),
    ).toEqual([]);
  });

  it("refuses only the Hyper key, which outputs modifiers", () => {
    const refused = manipulators.filter((m) => !triggerability(m).ok);
    expect(refused).toHaveLength(1);
    expect(refused[0].from?.key_code).toBe("caps_lock");
    expect(reasonOf(triggerability(refused[0]))).toBe("turns a key into modifiers, which do nothing on their own");
  });

  it("offers the tab rule's hold (mission control) before its tap (⇥)", () => {
    const plans = plansOf(triggerability(find(/^tap for ⇥/)));
    expect(plans.map((plan) => [plan.variant, plan.title])).toEqual([
      ["held", "Trigger Hold"],
      ["afterUp", "Trigger Tap"],
    ]);
    expect(plans[0].steps).toEqual([
      { kind: "open", bundleId: "com.apple.exposelauncher", keyCode: "mission_control" },
    ]);
    expect(plans[1].steps).toEqual([
      { kind: "keys", presses: [{ keyCode: "tab", code: 0x30, flags: nonCoalesced, holdMs: 0 }] },
    ]);
  });

  it("posts the launcher's F19 with all four left modifiers and the F-key flag", () => {
    const m = manipulators.find((x) => x.to?.[0]?.key_code === "f19");
    expect(m).toBeDefined();
    expect(plansOf(triggerability(m!))[0].steps).toEqual([
      { kind: "keys", presses: [{ keyCode: "f19", code: 0x50, flags: 0x9e012b, holdMs: 0 }] },
    ]);
  });

  it("merges a key sequence into one keys step", () => {
    const steps = plansOf(triggerability(find(/^type \^ in the guest/)))[0].steps;
    expect(steps).toEqual([
      {
        kind: "keys",
        presses: [
          { keyCode: "grave_accent_and_tilde", code: 0x32, flags: nonCoalesced, holdMs: 0 },
          { keyCode: "spacebar", code: 0x31, flags: nonCoalesced, holdMs: 0 },
        ],
      },
    ]);
  });

  it("runs a simlayer twin's output without its set_variable", () => {
    const twin = manipulators.find(
      (m) => m.from?.simultaneous && m.to?.some((e) => e.set_variable) && m.to?.some((e) => e.shell_command),
    );
    expect(twin).toBeDefined();
    const steps = plansOf(triggerability(twin!))[0].steps;
    expect(steps).toHaveLength(1);
    expect(steps[0].kind).toBe("shell");
  });

  it("adds the flags real arrow presses carry", () => {
    const arrow = manipulators.find((m) => m.to?.[0]?.key_code === "up_arrow");
    expect(arrow).toBeDefined();
    const step = plansOf(triggerability(arrow!))[0].steps[0];
    expect(step.kind === "keys" && step.presses[0].flags).toBe(nonCoalesced | secondaryFn | numericPad);
  });
});

describe("triggerability on synthetic manipulators", () => {
  it("runs a shell command verbatim", () => {
    expect(plansOf(triggerability(basic({ to: [{ shell_command: "echo 'hi'\nexit 1" }] })))).toEqual([
      { variant: "press", title: "Trigger", steps: [{ kind: "shell", command: "echo 'hi'\nexit 1" }] },
    ]);
  });

  it("takes modifiers as a string or a list, sided or not, and the hold time", () => {
    const steps = plansOf(
      triggerability(
        basic({
          to: [
            { key_code: "m", modifiers: "command" },
            { key_code: "5", modifiers: ["right_option", "shift"], hold_down_milliseconds: 40 },
          ],
        }),
      ),
    )[0].steps;
    expect(steps).toEqual([
      {
        kind: "keys",
        presses: [
          { keyCode: "m", code: 0x2e, flags: nonCoalesced | 0x100008, holdMs: 0 },
          { keyCode: "5", code: 0x17, flags: nonCoalesced | 0x080040 | 0x020002, holdMs: 40 },
        ],
      },
    ]);
  });

  it("keeps a shell step between two key steps apart", () => {
    const steps = plansOf(
      triggerability(basic({ to: [{ key_code: "a" }, { shell_command: "true" }, { key_code: "b" }] })),
    )[0].steps;
    expect(steps.map((step) => step.kind)).toEqual(["keys", "shell", "keys"]);
  });

  it("replaces keys that aren't keyboard keys", () => {
    expect(plansOf(triggerability(basic({ to: [{ consumer_key_code: "volume_increment" }] })))[0].steps[0].kind).toBe(
      "shell",
    );
    expect(plansOf(triggerability(basic({ to: [{ apple_vendor_keyboard_key_code: "launchpad" }] })))[0].steps).toEqual([
      { kind: "open", bundleId: "com.apple.apps.launcher", keyCode: "launchpad" },
    ]);
  });

  it("opens an app of software_function open_application", () => {
    const byId = basic({
      to: [{ software_function: { open_application: { bundle_identifier: "com.apple.Safari" } } }],
    });
    expect(plansOf(triggerability(byId))[0].steps).toEqual([
      { kind: "open", bundleId: "com.apple.Safari", keyCode: "open_application" },
    ]);
    const byPath = basic({
      to: [{ software_function: { open_application: { file_path: "/Applications/It's.app" } } }],
    });
    expect(plansOf(triggerability(byPath))[0].steps).toEqual([
      { kind: "shell", command: "open '/Applications/It'\\''s.app'" },
    ]);
  });

  it.each([
    [{ to: [{ set_variable: { name: "layer", value: 1 } }] }, "only switches a layer or a variable"],
    [{ to: [{ set_notification_message: { id: "x", text: "y" } }] }, "only shows a Karabiner notification"],
    [{ to: [] }, "has no output: it only blocks the key"],
    [
      { to_delayed_action: { to_if_invoked: [{ key_code: "a" }] } },
      "only has a to_delayed_action, which can't be triggered from here",
    ],
    [
      { to: [{ software_function: { iokit_power_management_sleep_system: {} } }] },
      "software_function events can't be triggered from here",
    ],
    [{ to: [{ mouse_key: { x: 10 } }] }, "mouse_key events can't be triggered from here"],
    [{ to: [{ pointing_button: "button1" }] }, "pointing_button events can't be triggered from here"],
    [{ to: [{ sticky_modifier: { left_shift: "toggle" } }] }, "sticky_modifier events can't be triggered from here"],
    [{ to: [{ select_input_source: { language: "de" } }] }, "select_input_source events can't be triggered from here"],
    [{ to: [{ consumer_key_code: "play_or_pause" }] }, "the media key play_or_pause can't be sent from here"],
    [{ to: [{ key_code: "vk_none" }] }, "vk_none sends nothing"],
    [{ to: [{ key_code: "dashboard" }] }, "Dashboard no longer exists in macOS"],
    [{ to: [{ key_code: "f21" }] }, "the key f21 has no macOS key code"],
    [{ to: [{ key_code: "constructor" }] }, "the key constructor has no macOS key code"],
    [{ to: [{ key_code: "a", modifiers: ["hyper"] }] }, "the modifier hyper is unknown"],
    [
      { to: [{ key_code: "left_shift" }, { key_code: "left_command" }] },
      "turns a key into modifiers, which do nothing on their own",
    ],
  ] as [Partial<Manipulator>, string][])("refuses %j", (fields, reason) => {
    expect(reasonOf(triggerability(basic(fields)))).toBe(reason);
  });

  it("survives fields of the wrong shape", () => {
    const odd = { type: "basic", to: "a", to_if_alone: [null], conditions: [null] } as unknown as Manipulator;
    expect(reasonOf(triggerability(odd))).toBe("has no output: it only blocks the key");
  });

  it("reads an output list given as one object, as Karabiner does, and skips null entries", () => {
    const odd = {
      type: "basic",
      from: { key_code: "a" },
      to: { shell_command: "echo hi" },
      to_if_alone: [null, { key_code: "b", modifiers: "left_command" }],
      to_delayed_action: { to_if_invoked: { key_code: "c" } },
    } as unknown as Manipulator;
    const run = triggerability(odd);
    expect(plansOf(run).map((plan) => [plan.variant, plan.steps.map((step) => step.kind)])).toEqual([
      ["press", ["shell"]],
      ["alone", ["keys"]],
    ]);
    expect(run.ok && run.notes).toEqual(["to_delayed_action isn't run: only the immediate output is triggered"]);
  });

  it("names a pointing button's kind, as it can't post one", () => {
    expect(reasonOf(triggerability(basic({ to: [{ pointing_button: "button1" }] })))).toBe(
      "pointing_button events can't be triggered from here",
    );
  });

  it("refuses manipulators that aren't basic", () => {
    expect(reasonOf(triggerability({ type: "mouse_motion_to_scroll", from: {} }))).toBe(
      "mouse_motion_to_scroll manipulators can't be triggered from here",
    );
  });

  it("notes conditions nobody checks, but not variables or the frontmost app", () => {
    const run = triggerability(
      basic({
        to: [{ key_code: "a" }],
        conditions: [
          { type: "variable_if", name: "layer", value: 1 },
          { type: "frontmost_application_if", bundle_identifiers: ["^com\\.apple\\.Safari$"] },
          { type: "device_if", identifiers: [{ vendor_id: 1 }] },
          { type: "device_if", identifiers: [{ vendor_id: 2 }] },
        ],
      }),
    );
    expect(run.ok && run.notes).toEqual(["the device_if condition isn't checked"]);
  });

  it("runs the immediate part of a delayed action and notes it", () => {
    const run = triggerability(
      basic({ to: [{ key_code: "a" }], to_delayed_action: { to_if_invoked: [{ key_code: "b" }] } }),
    );
    expect(plansOf(run)).toHaveLength(1);
    expect(run.ok && run.notes).toEqual(["to_delayed_action isn't run: only the immediate output is triggered"]);
  });

  it("offers the tap of a dual-role key and notes that its modifier part isn't triggered", () => {
    const run = triggerability(
      basic({
        from: { key_code: "caps_lock" },
        to: [{ key_code: "left_control" }],
        to_if_alone: [{ key_code: "escape" }],
      }),
    );
    expect(plansOf(run).map((plan) => plan.title)).toEqual(["Trigger Tap"]);
    expect(run.ok && run.notes).toEqual([
      "to isn't triggered: turns a key into modifiers, which do nothing on their own",
    ]);
  });

  it("names a key-up plan apart from a tap plan", () => {
    const run = triggerability(
      basic({ to: [{ key_code: "d" }], to_if_alone: [{ key_code: "b" }], to_after_key_up: [{ key_code: "c" }] }),
    );
    expect(plansOf(run).map((plan) => plan.title)).toEqual(["Trigger", "Trigger Tap", "Trigger Key Up"]);
  });

  it("puts an output that only repeats the trigger key last, but not one with modifiers", () => {
    const identity = triggerability(
      basic({ from: { key_code: "tab" }, to_if_alone: [{ key_code: "tab" }], to_if_held_down: [{ key_code: "x" }] }),
    );
    expect(plansOf(identity).map((plan) => plan.variant)).toEqual(["held", "alone"]);
    const withModifier = triggerability(
      basic({
        from: { key_code: "tab" },
        to_if_alone: [{ key_code: "tab", modifiers: ["left_command"] }],
        to_if_held_down: [{ key_code: "x" }],
      }),
    );
    expect(plansOf(withModifier).map((plan) => plan.variant)).toEqual(["alone", "held"]);
  });
});

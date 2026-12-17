import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { triggerability } from "../src/lib/trigger/plan";
import { logPath, trigger, type TriggerRequest } from "../src/lib/trigger/run";
import type { AppInfo, Binding, LaunchInfo, Manipulator, TriggerPlan } from "../src/lib/types";

// spawn is replaced by a fake child that only records the script, so nothing is ever executed; the
// recorded scripts are only parsed with `sh -n`.

const mocks = vi.hoisted(() => ({
  events: [] as string[],
  confirm: true,
  alerts: [] as { title: string; message?: string; primaryAction?: { title: string; style?: string } }[],
  spawned: [] as { command: string; args: string[]; options: Record<string, unknown> }[],
  spawnError: undefined as string | undefined,
  /** A child that never reports its start, as if the event got lost. */
  silent: false,
  pid: 4242 as number | undefined,
  supportPath: "" as unknown,
}));

vi.mock("@raycast/api", () => ({
  Alert: { ActionStyle: { Default: "DEFAULT", Destructive: "DESTRUCTIVE", Cancel: "CANCEL" } },
  Toast: { Style: { Success: "SUCCESS", Failure: "FAILURE", Animated: "ANIMATED" } },
  environment: {
    get supportPath() {
      return mocks.supportPath;
    },
  },
  showToast: async (options: { style: string; title: string; message?: string }) => {
    mocks.events.push(`toast ${options.style} ${options.title}: ${options.message}`);
  },
  confirmAlert: async (options: (typeof mocks.alerts)[number]) => {
    mocks.events.push("confirm");
    mocks.alerts.push(options);
    return mocks.confirm;
  },
  closeMainWindow: async (options: unknown) => {
    mocks.events.push(`closeMainWindow ${JSON.stringify(options)}`);
  },
  popToRoot: async (options: unknown) => {
    mocks.events.push(`popToRoot ${JSON.stringify(options)}`);
  },
}));

vi.mock("node:child_process", async (importOriginal) => {
  const { EventEmitter } = await import("node:events");
  return {
    ...(await importOriginal<typeof import("node:child_process")>()),
    spawn: (command: string, args: string[], options: Record<string, unknown>) => {
      mocks.events.push("spawn");
      mocks.spawned.push({ command, args, options });
      const child = Object.assign(new EventEmitter(), {
        pid: mocks.spawnError ? undefined : mocks.pid,
        unref: () => undefined,
      });
      queueMicrotask(() => {
        if (mocks.silent) return;
        if (mocks.spawnError) child.emit("error", new Error(mocks.spawnError));
        else child.emit("spawn");
      });
      return child;
    },
  };
});

vi.mock("../src/lib/trigger/environment", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/lib/trigger/environment")>()),
  karabinerEnvironment: () => ({ HOME: "/Users/test", PATH: "/usr/bin:/bin" }),
}));

const utm: AppInfo = { name: "UTM", path: "/Applications/UTM.app", bundleId: "com.utmapp.UTM" };
const safariFront = { name: "Safari", bundleId: "com.apple.Safari", path: "/Applications/Safari.app" };

function launch(apps: AppInfo[] = [utm], front: LaunchInfo["front"] = safariFront): LaunchInfo {
  return {
    front,
    apps: {
      apps,
      byBundleId: new Map(apps.map((app) => [app.bundleId ?? "", app])),
      byName: new Map(apps.map((app) => [app.name, app])),
      byCompact: new Map(apps.map((app) => [app.name.toLowerCase(), app])),
      signature: "",
    },
  };
}

function binding(m: Manipulator, overrides: Partial<Binding> = {}): Binding {
  return {
    id: "r1.m2",
    source: "rule",
    ruleIndex: 1,
    manipulatorIndex: 2,
    ruleName: "test",
    description: m.description ?? "",
    synthesized: false,
    combo: { key: { type: "key_code", code: m.from?.key_code ?? "a" }, mandatory: [], optional: [] },
    setId: "",
    conditions: m.conditions ?? [],
    contexts: [m.conditions ?? []],
    manipulator: m,
    action: "",
    actionSig: "",
    run: triggerability(m),
    original: m,
    ...overrides,
  };
}

function request(b: Binding, overrides: Partial<TriggerRequest> = {}): TriggerRequest {
  const plan: TriggerPlan = b.run.ok ? b.run.plans[0] : { variant: "press", title: "Trigger", steps: [] };
  return {
    binding: b,
    plan,
    label: "Close the focused window",
    combo: "Hyper ⌃ W",
    mode: { repeat: 1, delayMs: 0 },
    launch: launch(),
    confirm: "risky",
    ...overrides,
  };
}

const remember = { rememberValue: vi.fn(async () => undefined) };

const shellBinding = (description = "focus the window on the left") =>
  binding({
    type: "basic",
    description,
    from: { key_code: "h" },
    to: [{ shell_command: "omniwmctl command focus left" }],
  });

const utmBinding = binding({
  type: "basic",
  description: "type ° in the guest",
  from: { key_code: "non_us_backslash" },
  to: [{ key_code: "grave_accent_and_tilde", modifiers: ["left_shift"] }],
  conditions: [{ type: "frontmost_application_if", bundle_identifiers: ["^com\\.utmapp\\.UTM$"] }],
});

const closeAndPop = ['closeMainWindow {"clearRootSearch":true}', 'popToRoot {"clearSearchBar":true}'];

function script(): string {
  return mocks.spawned[0].args[1];
}

beforeEach(() => {
  mocks.events.length = 0;
  mocks.alerts.length = 0;
  mocks.spawned.length = 0;
  mocks.confirm = true;
  mocks.spawnError = undefined;
  mocks.silent = false;
  mocks.pid = 4242;
  vi.useRealTimers();
  mocks.supportPath = join(tmpdir(), "karabiner-shortcuts-run-test");
  remember.rememberValue.mockClear();
});

describe("trigger", () => {
  it("starts the script detached with Karabiner's environment, then closes the window", async () => {
    await trigger(request(shellBinding()), remember);
    expect(mocks.events).toEqual(["spawn", ...closeAndPop]);
    const { command, args, options } = mocks.spawned[0];
    expect(command).toBe("/bin/sh");
    expect(args[0]).toBe("-c");
    expect(options).toEqual({
      detached: true,
      stdio: "ignore",
      env: { HOME: "/Users/test", PATH: "/usr/bin:/bin" },
      cwd: "/",
    });
    expect(script()).toContain("target='com.apple.Safari'");
    expect(script()).toContain("step /bin/sh -c 'omniwmctl command focus left'");
    expect(script()).toContain(`log='${join(tmpdir(), "karabiner-shortcuts-run-test", "trigger.log")}'`);
    expect(spawnSync("/bin/sh", ["-n"], { input: script() }).status).toBe(0);
  });

  it("names the combo and the short title in the script's notifications", async () => {
    await trigger(request(shellBinding()), remember);
    expect(script()).toContain("label='Hyper ⌃ W · Close the focused window'");
    mocks.spawned.length = 0;
    await trigger(request(shellBinding(), { combo: undefined }), remember);
    expect(script()).toContain("label='Close the focused window'");
  });

  it("passes the mode on to the script", async () => {
    await trigger(request(shellBinding(), { mode: { repeat: 2, delayMs: 3000 } }), remember);
    expect(script()).toMatch(/sleep 0\.2\n {2}steps\n/);
    expect(script()).toContain("sleep 3\n");
  });

  it("doesn't wait for Tinycast itself", async () => {
    await trigger(
      request(shellBinding(), { launch: launch([utm], { name: "Tinycast", bundleId: "com.abueammar.tinycast" }) }),
      remember,
    );
    expect(script()).toContain("target=''");
  });

  it("refuses a binding that can't be triggered", async () => {
    const hyper = binding({
      type: "basic",
      from: { key_code: "caps_lock" },
      to: [{ key_code: "right_command", modifiers: ["right_option", "right_control", "right_shift"] }],
    });
    await trigger(request(hyper, { combo: "⇪" }), remember);
    expect(mocks.events).toEqual([
      "toast FAILURE Can't trigger ⇪: turns a key into modifiers, which do nothing on their own",
    ]);
  });

  it("switches to the app a binding needs", async () => {
    await trigger(request(utmBinding), remember);
    expect(mocks.events).toEqual(["spawn", ...closeAndPop]);
    expect(script()).toContain("target='com.utmapp.UTM'");
    expect(script()).toContain('step /usr/bin/open -b "$target"');
  });

  it("runs a binding that needs an app directly when the app is in front", async () => {
    await trigger(
      request(utmBinding, { launch: launch([utm], { name: "UTM", bundleId: "com.utmapp.UTM" }) }),
      remember,
    );
    expect(script()).not.toContain("/usr/bin/open -b");
  });

  it("refuses a binding whose app it can't switch to", async () => {
    await trigger(request(utmBinding, { launch: launch([]) }), remember);
    expect(mocks.events).toEqual(["toast FAILURE Only works in com.utmapp.UTM: Tinycast was opened over Safari"]);
  });

  it("asks before a risky binding, naming the app it acts on", async () => {
    await trigger(request(shellBinding("close the focused window through its close button")), remember);
    expect(mocks.events).toEqual(["confirm", "spawn", ...closeAndPop]);
    expect(mocks.alerts[0]).toEqual({
      title: "Trigger Hyper ⌃ W?",
      message: "Close the focused window · acts on Safari",
      primaryAction: { title: "Trigger", style: "DESTRUCTIVE" },
    });
  });

  it("stops when the dialog is cancelled", async () => {
    mocks.confirm = false;
    await trigger(request(shellBinding("close the focused window")), remember);
    expect(mocks.events).toEqual(["confirm"]);
  });

  it("asks always or never, as the preference says", async () => {
    await trigger(request(shellBinding("close the focused window"), { confirm: "never" }), remember);
    expect(mocks.events[0]).toBe("spawn");
    mocks.events.length = 0;
    await trigger(request(shellBinding(), { confirm: "always" }), remember);
    expect(mocks.events[0]).toBe("confirm");
  });

  it("marks only a destructive binding's button red when it always asks", async () => {
    await trigger(request(shellBinding(), { confirm: "always", label: "Focus left" }), remember);
    await trigger(request(shellBinding("close the focused window"), { confirm: "always" }), remember);
    expect(mocks.alerts.map((alert) => alert.primaryAction?.style)).toEqual(["DEFAULT", "DESTRUCTIVE"]);
  });

  it("asks before a binding whose generated description hides that it quits", async () => {
    const quit = binding(
      { type: "basic", from: { key_code: "q" }, to: [{ key_code: "q", modifiers: ["command"] }] },
      { description: "send ⌘ Q", synthesized: true },
    );
    await trigger(request(quit, { label: "Send ⌘ Q" }), remember);
    expect(mocks.events).toEqual(["confirm", "spawn", ...closeAndPop]);
    expect(mocks.alerts[0].primaryAction).toEqual({ title: "Trigger", style: "DESTRUCTIVE" });
  });

  it("warns that a shadowed binding never runs", async () => {
    await trigger(
      request(shellBinding(), {
        binding: { ...shellBinding(), shadowedBy: "r0.m1" },
        shadowed: { by: "Focus left", press: "Hyper ⌃ W" },
      }),
      remember,
    );
    expect(mocks.alerts).toEqual([
      {
        title: "Trigger Hyper ⌃ W?",
        message: "Karabiner never runs this: Focus left takes Hyper ⌃ W first. Trigger its output anyway?",
        primaryAction: { title: "Trigger", style: "DEFAULT" },
      },
    ]);
    expect(mocks.events).toEqual(["confirm", "spawn", ...closeAndPop]);
  });

  it("says a binding of a layer that never turns on loses the layer's trigger", async () => {
    const shadowed = { ...shellBinding(), shadowedBy: "r0.m1" };
    await trigger(
      request(shellBinding(), { binding: shadowed, shadowed: { by: "Mail", press: "the layer's trigger" } }),
      remember,
    );
    expect(mocks.alerts[0].message).toBe(
      "Karabiner never runs this: Mail takes the layer's trigger first. Trigger its output anyway?",
    );
  });

  it("stores the family value before the script starts", async () => {
    remember.rememberValue.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      mocks.events.push("remembered");
    });
    await trigger(request(shellBinding(), { remember: { familyId: "f1", value: "Firefox" } }), remember);
    expect(remember.rememberValue).toHaveBeenCalledWith("f1", "Firefox");
    expect(mocks.events).toEqual(["remembered", "spawn", ...closeAndPop]);
  });

  it("keeps the window open when the script can't start", async () => {
    mocks.spawnError = "spawn /bin/sh ENOENT";
    await trigger(request(shellBinding()), remember);
    expect(mocks.events).toEqual(["spawn", "toast FAILURE Couldn't run the shortcut: spawn /bin/sh ENOENT"]);
  });
});

describe("trigger's start timeout", () => {
  it("goes ahead after 2 s when the process has a pid", async () => {
    vi.useFakeTimers();
    mocks.silent = true;
    const done = trigger(request(shellBinding()), remember);
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect(mocks.events).toEqual(["spawn", ...closeAndPop]);
  });

  it("gives up after 2 s when the process never started", async () => {
    vi.useFakeTimers();
    mocks.silent = true;
    mocks.pid = 0;
    const done = trigger(request(shellBinding()), remember);
    await vi.advanceTimersByTimeAsync(2000);
    await done;
    expect(mocks.events).toEqual([
      "spawn",
      "toast FAILURE Couldn't run the shortcut: the shell didn't start within 2 seconds",
    ]);
  });
});

describe("logPath", () => {
  it("is in the support folder, or in the temp folder without one", () => {
    mocks.supportPath = "/Users/test/support";
    expect(logPath()).toBe("/Users/test/support/trigger.log");
    mocks.supportPath = undefined;
    expect(logPath()).toBe(join(tmpdir(), "karabiner-shortcuts", "trigger.log"));
  });
});

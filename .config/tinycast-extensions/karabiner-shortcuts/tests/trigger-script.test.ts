import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { triggerability } from "../src/lib/trigger/plan";
import { jxaKeys, shQuote, triggerScript, type ScriptOptions } from "../src/lib/trigger/script";
import type { KarabinerConfig, Step, TriggerPlan } from "../src/lib/types";

// Only dry-run scripts are executed, and only with the harmless shell steps below; the scripts of real
// bindings are only parsed with `sh -n`.

const plan = (...steps: Step[]): TriggerPlan => ({ variant: "press", title: "Trigger", steps });
const shell = (command: string): Step => ({ kind: "shell", command });
const keys: Step = { kind: "keys", presses: [{ keyCode: "m", code: 0x2e, flags: 0x100108, holdMs: 0 }] };
const open: Step = { kind: "open", bundleId: "com.apple.exposelauncher", keyCode: "mission_control" };
const tinycast = "com.abueammar.tinycast";

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "karabiner-shortcuts-test-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function options(overrides: Partial<ScriptOptions> = {}): ScriptOptions {
  return {
    label: "Test binding",
    bindingId: "r1.m2",
    repeat: 1,
    gapMs: 200,
    delayMs: 0,
    logPath: join(directory, "logs", "trigger.log"),
    notifyAfterSeconds: 5,
    jxaKeys,
    focusTimeoutMs: 300,
    activateTimeoutMs: 300,
    ...overrides,
  };
}

/** Runs a dry-run script with /bin/sh: what its stubs printed, its exit status and how long it took. */
function runDry(p: TriggerPlan, overrides: Partial<ScriptOptions> = {}, front?: string) {
  const script = triggerScript(p, options({ ...overrides, dryRun: true }));
  const env: Record<string, string> = { PATH: "/usr/bin:/bin", HOME: directory, TMPDIR: directory };
  if (front !== undefined) env.KS_DRY_FRONT = front;
  const started = Date.now();
  const result = spawnSync("/bin/sh", ["-c", script], { env, encoding: "utf8", timeout: 20_000 });
  return {
    lines: result.stdout.split("\n").filter(Boolean),
    status: result.status,
    ms: Date.now() - started,
  };
}

function syntaxError(script: string): string {
  const result = spawnSync("/bin/sh", ["-n"], { input: script, encoding: "utf8" });
  return result.status === 0 ? "" : result.stderr;
}

function logLines(): string[][] {
  const path = join(directory, "logs", "trigger.log");
  return existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => line.split("\t"))
    : [];
}

describe("shQuote", () => {
  it.each(["", "plain", "it's", "''", "a'b'c", "line\nbreak", '$HOME `id` \\ "q" $(echo x)', "emoji ❤️ ünï ‹›"])(
    "round-trips %j through /bin/sh",
    (value) => {
      const result = spawnSync("/bin/sh", ["-c", `printf '%s' ${shQuote(value)}`], { encoding: "utf8" });
      expect(result.stdout).toBe(value);
    },
  );
});

describe("triggerScript syntax", () => {
  const plans = [
    plan(shell("echo 'a' && echo \"b\"")),
    plan(keys),
    plan(open),
    plan(shell("true"), keys, open),
    plan(),
  ];
  const modes: Partial<ScriptOptions>[] = [];
  for (const repeat of [1, 2] as const)
    for (const delayMs of [0, 3000])
      for (const activate of [undefined, "com.utmapp.UTM"])
        for (const target of [undefined, "com.apple.Safari"])
          for (const notifyAfterSeconds of [5, Infinity])
            for (const dryRun of [false, true])
              modes.push({ repeat, delayMs, activate, target, notifyAfterSeconds, dryRun });

  it(`parses in all ${plans.length * modes.length} combinations of steps and modes`, () => {
    // One `sh -n` per plan over the scripts of all modes: it only parses, so `exit` doesn't stop it.
    for (const p of plans) {
      const scripts = modes.map((mode) => triggerScript(p, options(mode)));
      expect(syntaxError(scripts.join("\n")), JSON.stringify(p.steps)).toBe("");
    }
  });

  it("parses for every plan of every fixture manipulator", () => {
    const config = JSON.parse(readFileSync(join(__dirname, "fixtures/karabiner.json"), "utf8")) as KarabinerConfig;
    const scripts: string[] = [];
    for (const rule of config.profiles?.[0].complex_modifications?.rules ?? []) {
      for (const m of rule.manipulators ?? []) {
        const run = triggerability(m);
        if (!run.ok) continue;
        for (const p of run.plans) {
          scripts.push(
            triggerScript(p, options({ label: m.description ?? "", repeat: 2, target: "com.apple.Safari" })),
          );
        }
      }
    }
    expect(scripts.length).toBe(372);
    // `sh -n` only parses, so one run over all of them checks each one; `exit` doesn't stop parsing.
    expect(syntaxError(scripts.join("\n"))).toBe("");
  });

  it("puts each value into the script quoted", () => {
    const script = triggerScript(plan(shell("echo hi")), options({ label: "it's $HOME", target: "com.apple.Safari" }));
    expect(script).toContain(`label='it'\\''s $HOME'`);
    expect(script).toContain("target='com.apple.Safari'");
    expect(script).toContain("step /bin/sh -c 'echo hi'");
    expect(script).not.toContain("3>&1");
  });

  it("posts keys with osascript and the JXA program, and opens with open -b", () => {
    const script = triggerScript(plan(keys, open), options());
    expect(script).toContain(`step /usr/bin/osascript -l JavaScript -e ${shQuote(jxaKeys)} '[{"keyCode":"m","code":46`);
    expect(script).toContain("step /usr/bin/open -b 'com.apple.exposelauncher'");
  });

  it("switches apps only once Tinycast has given up the focus", () => {
    const script = triggerScript(plan(keys), options({ activate: "com.utmapp.UTM" }));
    expect(script).toContain(`sleep 0.15\nwait_front '' 6\nstep /usr/bin/open -b "$target"\n`);
  });

  it("waits for the modifiers to come up only before System Events key presses", () => {
    const paste = shell(`osascript -e 'tell application "System Events" to keystroke "v" using command down'`);
    expect(triggerScript(plan(paste), options())).toContain("  wait_modifiers\n  steps\n");
    expect(triggerScript(plan(paste), options())).toContain("CGEventSourceFlagsState");
    expect(triggerScript(plan(shell("omniwmctl command focus left"), keys), options())).not.toContain(
      "  wait_modifiers\n",
    );
  });
});

describe("jxaKeys", () => {
  it("is valid JavaScript", () => {
    expect(() => new Function(jxaKeys)).not.toThrow();
  });

  it("checks that it may post before it posts, since CGEventPost drops the events silently", () => {
    expect(jxaKeys).toContain("ObjC.bindFunction('CGPreflightPostEventAccess', ['bool', []]);");
    expect(jxaKeys.indexOf("$.CGPreflightPostEventAccess()")).toBeLessThan(jxaKeys.indexOf("$.CGEventPost("));
  });

  it("fails with a message that gets the Accessibility hint", () => {
    const message = /throw new Error\('([^']+)'\)/.exec(jxaKeys)?.[1] ?? "";
    // What osascript writes to stderr when run() throws.
    const stderr = `execution error: Error: Error: ${message} (-2700)`;
    const { lines, status } = runDry(plan(shell(`echo ${shQuote(stderr)} >&2; exit 1`)));
    expect(status).toBe(1);
    expect(lines).toEqual([
      `notify Karabiner Shortcuts: Test binding failed ${stderr}`,
      "Allow Tinycast in Privacy & Security → Accessibility",
    ]);
  });
});

describe("triggerScript in a dry run", () => {
  it("runs the steps in order and a command byte for byte", () => {
    const { lines, status } = runDry(
      plan(shell("printf '%s\\n' \"it's \\$HOME\" >&3"), keys, open, shell("echo two >&3")),
      {},
      "com.example.front",
    );
    expect(status).toBe(0);
    expect(lines).toEqual([
      "it's $HOME",
      'keys [{"keyCode":"m","code":46,"flags":1048840,"holdMs":0}]',
      "open -b com.apple.exposelauncher",
      "two",
    ]);
  });

  it("runs the steps twice with the gap between them", () => {
    const { lines, ms } = runDry(plan(shell("echo run >&3")), { repeat: 2, gapMs: 400 });
    expect(lines).toEqual(["run", "gap 0.4", "run"]);
    expect(ms).toBeGreaterThanOrEqual(400);
  });

  it("still runs the second time when the first run failed", () => {
    const { lines, status } = runDry(plan(shell("echo run >&3; exit 4")), { repeat: 2, gapMs: 0 });
    expect(lines.filter((line) => line === "run")).toHaveLength(2);
    expect(status).toBe(4);
  });

  it("waits for the delay before the steps", () => {
    const { lines, ms } = runDry(plan(shell("echo run >&3")), { delayMs: 500, target: "com.apple.Safari" });
    expect(lines).toEqual(["delay 0.5", "run"]);
    expect(ms).toBeGreaterThanOrEqual(500);
  });

  it("starts at once when the target is in front", () => {
    // Waiting for the focus would take the whole 15 s, far more than a busy machine adds to the start.
    const target = "com.apple.Safari";
    const { lines, ms } = runDry(plan(shell("echo run >&3")), { target, focusTimeoutMs: 15_000 }, target);
    expect(lines).toEqual(["run"]);
    expect(ms).toBeLessThan(5000);
  });

  it("runs the steps anyway once the wait for focus times out", () => {
    const { lines, ms } = runDry(plan(shell("echo run >&3")), { focusTimeoutMs: 300 }, tinycast);
    expect(lines).toEqual(["run"]);
    expect(ms).toBeGreaterThanOrEqual(450);
    expect(runDry(plan(keys), { target: "com.apple.Safari" }, "com.apple.finder").lines).toEqual([
      'keys [{"keyCode":"m","code":46,"flags":1048840,"holdMs":0}]',
    ]);
  });

  it("skips keys and pastes and reports it when Tinycast keeps the focus", () => {
    const { lines, status } = runDry(plan(keys), { target: "com.apple.Safari" }, tinycast);
    expect(status).toBe(1);
    expect(lines).toEqual(["notify Karabiner Shortcuts: Test binding failed Tinycast kept the focus"]);
    const paste = shell(`echo pasted >&3 # tell application "System Events" to keystroke "v" using command down`);
    expect(runDry(plan(paste), {}, tinycast).lines).toEqual([
      "notify Karabiner Shortcuts: Test binding failed Tinycast kept the focus",
    ]);
    expect(runDry(plan(keys), { delayMs: 100 }, tinycast).lines).toEqual([
      "delay 0.1",
      "notify Karabiner Shortcuts: Test binding failed Tinycast kept the focus",
    ]);
  });

  it("sends keys after the delay when another app got the focus in the meantime", () => {
    // The wait polls six times, then the check after the delay sees Safari.
    const fronts = [...Array(6).fill(tinycast), "com.apple.Safari"].join(" ");
    const { lines, status } = runDry(plan(keys), { delayMs: 100 }, fronts);
    expect(status).toBe(0);
    expect(lines).toEqual(["delay 0.1", 'keys [{"keyCode":"m","code":46,"flags":1048840,"holdMs":0}]']);
  });

  it("brings the app to the front first", () => {
    const { lines, status } = runDry(plan(keys), { activate: "com.utmapp.UTM" }, "com.utmapp.UTM");
    expect(status).toBe(0);
    expect(lines[0]).toBe("open -b com.utmapp.UTM");
    expect(lines[1]).toMatch(/^keys /);
  });

  it("skips the steps and reports it when the app loses the focus right away", () => {
    const fronts = `${tinycast} com.apple.Safari com.utmapp.UTM com.apple.Safari`;
    const { lines, status } = runDry(plan(keys), { activate: "com.utmapp.UTM" }, fronts);
    expect(status).toBe(1);
    expect(lines).toEqual([
      "open -b com.utmapp.UTM",
      "notify Karabiner Shortcuts: Test binding failed com.utmapp.UTM lost the focus",
    ]);
  });

  it("skips the steps and reports it when the app doesn't come to the front", () => {
    const { lines, status } = runDry(plan(shell("echo run >&3")), { activate: "com.utmapp.UTM" }, "com.apple.Safari");
    expect(status).toBe(1);
    expect(lines).toEqual([
      "open -b com.utmapp.UTM",
      "notify Karabiner Shortcuts: Test binding failed Couldn't bring com.utmapp.UTM to the front",
    ]);
    expect(logLines().map((fields) => fields.slice(1, 3).concat(fields[4]))).toEqual([
      ["r1.m2", "1", "Couldn't bring com.utmapp.UTM to the front"],
    ]);
  });

  it("reports a failure with its last stderr line and a hint, logs it and removes the temp file", () => {
    const failing =
      "echo 'first line' >&2; echo >&2; echo 'osascript: Not authorized to send Apple events (-1743)' >&2; exit 3";
    const { lines, status } = runDry(plan(shell(failing)));
    expect(status).toBe(3);
    expect(lines).toEqual([
      "notify Karabiner Shortcuts: Test binding failed osascript: Not authorized to send Apple events (-1743)",
      "Allow Tinycast to control System Events: Privacy & Security → Automation",
    ]);
    const log = logLines();
    expect(log).toHaveLength(1);
    expect(log[0][0]).toMatch(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    const [, id, exitStatus, seconds, message] = log[0];
    expect([id, exitStatus, message]).toEqual(["r1.m2", "3", "osascript: Not authorized to send Apple events (-1743)"]);
    // Whole seconds of the clock, so a run that crosses into the next second logs 1 however short it was.
    expect(seconds).toMatch(/^\d+$/);
    expect(readdirSync(directory).filter((name) => name.startsWith("karabiner-shortcuts."))).toEqual([]);
  });

  it.each([
    ["execution error: Not authorized to send Apple events to System Events. (-1743)", "Automation"],
    ["System Events got an error: osascript is not allowed to send keystrokes. (1002)", "Accessibility"],
    ["/bin/sh: line 1: omniwmctl: command not found", "karabiner_environment"],
    ["omniwm-helper: no display 41002", undefined],
    ["Error: profile: not found", undefined],
    ["exit -17430", undefined],
  ])("gives the hint for %j: %s", (message, part) => {
    const { lines } = runDry(plan(shell(`echo ${shQuote(message)} >&2; exit 1`)), { target: "com.apple.Safari" });
    expect(lines[0]).toBe(`notify Karabiner Shortcuts: Test binding failed ${message}`);
    expect(lines.slice(1)).toEqual(part ? [expect.stringContaining(part)] : []);
  });

  it("reports the step that failed, not an earlier step's warning", () => {
    const warn = shell("echo 'warning: cache is stale' >&2; true");
    expect(runDry(plan(warn, shell("exit 3"))).lines).toEqual([
      "notify Karabiner Shortcuts: Test binding failed exit code 3",
    ]);
    const { lines, status } = runDry(plan(warn, shell("echo boom >&2; exit 3"), shell("echo later >&2; exit 4")));
    expect(status).toBe(3);
    expect(lines).toEqual(["notify Karabiner Shortcuts: Test binding failed boom"]);
  });

  it("reports the first failure of two runs with its own exit code", () => {
    const marker = shQuote(join(directory, "ran"));
    const command = `[ -e ${marker} ] && { echo second >&2; exit 5; }; touch ${marker}; echo first >&2; exit 4`;
    const { lines, status } = runDry(plan(shell(command)), { repeat: 2, gapMs: 0 });
    expect(status).toBe(4);
    expect(lines).toEqual(["gap 0", "notify Karabiner Shortcuts: Test binding failed first"]);
  });

  it("waits for the modifiers once before the steps that press keys through System Events", () => {
    const paste = shell(`echo pasted >&3 # tell application "System Events" to keystroke "v" using command down`);
    expect(runDry(plan(paste), { repeat: 2, gapMs: 0 }).lines).toEqual(["wait modifiers", "pasted", "gap 0", "pasted"]);
  });

  it("falls back to the exit code and keeps the log line to five fields", () => {
    expect(runDry(plan(shell("exit 3"))).lines).toEqual([
      "notify Karabiner Shortcuts: Test binding failed exit code 3",
    ]);
    runDry(plan(shell("printf 'a\\tb\\n' >&2; exit 2")));
    const log = logLines();
    expect(log.at(-1)).toHaveLength(5);
    expect(log.at(-1)?.[4]).toBe("a b");
  });

  it("reports a success only when it took long enough", () => {
    expect(runDry(plan(shell("true"))).lines).toEqual([]);
    // Whole seconds of the clock, so a run that crosses into the next second reports 1 however short it was.
    expect(runDry(plan(shell("true")), { notifyAfterSeconds: 0 }).lines).toEqual([
      expect.stringMatching(/^notify Karabiner Shortcuts: Test binding finished after \d+ s$/),
    ]);
    expect(logLines()).toEqual([]);
  });
});

import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Alert, closeMainWindow, confirmAlert, environment, popToRoot, showToast, Toast } from "@raycast/api";
import { errorMessage } from "../text";
import type { Binding, FrontApp, LaunchInfo, TriggerPlan } from "../types";
import { karabinerEnvironment, trimLog } from "./environment";
import { frontVerdict, isDestructive, needsConfirmation } from "./safety";
import { jxaKeys, tinycastBundleId, triggerScript } from "./script";

/** How a binding is triggered: once or twice, and now or after a delay. */
export interface TriggerMode {
  repeat: 1 | 2;
  delayMs: 0 | 3000;
}

/** One trigger: the binding, the plan the action chose, and how and where to run it. */
export interface TriggerRequest {
  binding: Binding;
  plan: TriggerPlan;
  /** What the binding does: the short title. The dialog shows it; the notifications put the combo before it. */
  label: string;
  mode: TriggerMode;
  launch: LaunchInfo;
  confirm: "risky" | "always" | "never";
  /** Stored before the window closes, for a family member: the family's last used value. */
  remember?: { familyId: string; value: string };
  /** The combo as the UI writes it ("Hyper ⌃ W"), for the dialog title, the toasts and the notifications. */
  combo?: string;
  /**
   * For a shadowed binding's dialog: the label of the binding Karabiner runs instead and what it takes
   * first (format.shadowedPress: the combo, or the layer's trigger).
   */
  shadowed?: { by: string; press: string };
}

/** What trigger() needs from the UI's stored state. */
export interface TriggerDeps {
  rememberValue(familyId: string, value: string): Promise<void>;
}

/** The pause between the two runs of Trigger Twice: short enough for "press again within …". */
export const repeatGapMs = 200;

/** A run that takes at least this long (hold D + K's rebuild) reports that it finished. */
export const notifyAfterSeconds = 5;

/** Tinycast's shim starts the process a microtask later; this only guards against it never answering. */
const spawnTimeoutMs = 2000;

/**
 * Where the detached script appends a line for each failure: the extension's support folder, or a folder
 * in the temp directory when the host doesn't provide one.
 */
export function logPath(): string {
  const support = typeof environment.supportPath === "string" ? environment.supportPath : "";
  return support ? join(support, "trigger.log") : join(tmpdir(), "karabiner-shortcuts", "trigger.log");
}

/**
 * Runs a binding's outputs, while the window is still open: refuse what can't work, switch to the app the
 * binding needs or ask first where needed, remember the family value, start the detached script, and only
 * then close the window. Everything after the window closes is the script's job, because the command's
 * JavaScript ends with it. Failures before that are shown as a toast and leave the window open.
 */
export async function trigger(request: TriggerRequest, deps: TriggerDeps): Promise<void> {
  const { binding, plan, label, mode, launch } = request;
  const combo = request.combo ?? label;
  try {
    if (!binding.run.ok) {
      await fail(`Can't trigger ${combo}`, binding.run.reason);
      return;
    }

    const verdict = frontVerdict(binding.contexts, launch);
    if (verdict.kind === "refuse") {
      await fail(verdict.title, verdict.message);
      return;
    }
    const activate = verdict.kind === "activate" ? verdict.bundleId : undefined;

    if (needsConfirmation(binding, request.confirm)) {
      const other = request.shadowed?.by ?? "another shortcut";
      const press = request.shadowed?.press ?? combo;
      const confirmed = await confirmAlert({
        title: `Trigger ${combo}?`,
        message: binding.shadowedBy
          ? `Karabiner never runs this: ${other} takes ${press} first. Trigger its output anyway?`
          : [label, actsOn(launch, mode, activate)].filter(Boolean).join(" · "),
        primaryAction: {
          title: "Trigger",
          // Red only for what looks destructive, so "Always" doesn't make every dialog look dangerous.
          style: isDestructive(binding) ? Alert.ActionStyle.Destructive : Alert.ActionStyle.Default,
        },
      });
      if (!confirmed) return;
    }

    if (request.remember) {
      try {
        await deps.rememberValue(request.remember.familyId, request.remember.value);
      } catch (error) {
        // The last used value is a convenience; it doesn't stop the trigger.
        console.error(`Couldn't store the last value: ${errorMessage(error)}`);
      }
    }

    const log = logPath();
    trimLog(log);
    const script = triggerScript(plan, {
      // A notification arrives after the window is gone, so it names the combo as well.
      label: request.combo ? `${request.combo} · ${label}` : label,
      bindingId: binding.id,
      target: activate ?? frontTarget(launch.front),
      activate,
      repeat: mode.repeat,
      gapMs: repeatGapMs,
      delayMs: mode.delayMs,
      logPath: log,
      notifyAfterSeconds,
      jxaKeys,
    });
    await start(script, karabinerEnvironment());
  } catch (error) {
    await fail("Couldn't run the shortcut", errorMessage(error));
    return;
  }
  await closeMainWindow({ clearRootSearch: true });
  await popToRoot({ clearSearchBar: true });
}

/** The bundle ID the script waits for, unless the app is unknown or is Tinycast itself. */
function frontTarget(front: FrontApp | undefined): string | undefined {
  return front?.bundleId && front.bundleId !== tinycastBundleId ? front.bundleId : undefined;
}

/** "acts on Safari": the app the binding's output reaches, for the confirmation. */
function actsOn(launch: LaunchInfo, mode: TriggerMode, activate: string | undefined): string | undefined {
  if (mode.delayMs > 0) return `acts on the app in front after ${mode.delayMs / 1000} seconds`;
  const name = activate
    ? (launch.apps.byBundleId.get(activate)?.name ?? activate)
    : frontTarget(launch.front) && launch.front?.name;
  return name ? `acts on ${name}` : undefined;
}

/**
 * Starts the script detached, with stdout ignored (Tinycast only detaches then), and waits for it to
 * have started, since closing the window first could end the JavaScript before the process exists.
 */
function start(script: string, env: Record<string, string>): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn("/bin/sh", ["-c", script], { detached: true, stdio: "ignore", env, cwd: "/" });
    const timer = setTimeout(() => {
      // A pid means the process runs even if the start event got lost. Tinycast's shim sets pid to 0
      // until the process has started, and to undefined when it couldn't start.
      if (child.pid) resolve();
      else reject(new Error("the shell didn't start within 2 seconds"));
    }, spawnTimeoutMs);
    child.once("spawn", () => {
      clearTimeout(timer);
      resolve();
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.unref();
  });
}

async function fail(title: string, message: string): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message });
}

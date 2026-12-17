import type {
  AppIndex,
  AppInfo,
  Binding,
  Condition,
  FrontApp,
  KeyPress,
  LaunchInfo,
  Step,
  TriggerPlan,
} from "../types";
import { literalBundleId } from "../apps";
import { bundleRegexApp, listShort, pathNameOfRegex } from "../format";
import { strings } from "../json";
import { command, control, modifierMask, option } from "./keycodes";
import { tinycastBundleId } from "./script";

/** Descriptions of bindings that close, quit, delete or rebuild something: they ask before they run. */
const riskyPattern =
  /^(close|quit|kill|delete|remove|trash|empty|erase|reset|shut ?down|restart|log ?out|sleep|update)\b|\bevery (other )?window\b|\brebuild\b/i;

/** Shell commands that end processes, delete files, quit or close something, or stop or sleep the Mac. */
const riskyCommand =
  /\b(kill|killall|pkill|rm|rmdir|shutdown|reboot|halt)\b|\bpmset\s+sleepnow\b|\b(quit|close|log ?out|restart|shut ?down)\b/i;

/** One frontmost_application_if or _unless condition. */
export interface AppCondition {
  unless: boolean;
  bundleIds: string[];
  filePaths: string[];
}

/** Which app has to be in front, or must not be, for a binding to work. */
export interface AppRequirement {
  /** True when every app condition is a frontmost_application_unless: the binding works everywhere else. */
  unless: boolean;
  /** The first literal bundle ID of an installed app the binding works in: Switch to… brings it to the front. */
  bundleId?: string;
  /** The app of `bundleId`. */
  app?: AppInfo;
  /** The apps it works in (or doesn't), for messages: "UTM", "Safari, Google Chrome". */
  name: string;
  /** The app conditions of each context: the binding works when every condition of one context holds. */
  contexts: AppCondition[][];
}

/** Whether triggering can go ahead from the app in front, has to switch apps first, or is refused. */
export type FrontVerdict =
  | { kind: "ok" }
  | { kind: "activate"; bundleId: string; app: AppInfo }
  | { kind: "refuse"; title: string; message: string };

/** Whether a description says the binding closes, quits, removes or rebuilds something. */
export function isRisky(description: string): boolean {
  return riskyPattern.test(description.trim());
}

/**
 * Whether a binding looks destructive, which the default preference asks about and the dialog marks. The
 * author's description decides when there is one. A generated description always starts with send, run,
 * open or paste, so then the outputs decide: ⌘Q, ⌘W, ⌘⌫, ⌥⌘⎋, or a command such as killall or rm.
 */
export function isDestructive(binding: Binding): boolean {
  if (isRisky(binding.description)) return true;
  return binding.synthesized && binding.run.ok && binding.run.plans.some((plan) => plan.steps.some(isRiskyStep));
}

/** Whether triggering a binding asks first: a shadowed binding always does, the rest as the preference says. */
export function needsConfirmation(binding: Binding, confirm: "risky" | "always" | "never"): boolean {
  if (binding.shadowedBy !== undefined || confirm === "always") return true;
  return confirm === "risky" && isDestructive(binding);
}

/**
 * The app requirement of a binding's contexts (the conditions of each merged copy), or undefined when one
 * context has no app condition, since the binding then works in any app.
 */
export function appRequirement(contexts: Condition[][], apps: AppIndex): AppRequirement | undefined {
  const parsed = contexts.map((conditions) =>
    conditions
      .filter((c) => c?.type === "frontmost_application_if" || c?.type === "frontmost_application_unless")
      .map((c): AppCondition => ({
        unless: c.type === "frontmost_application_unless",
        bundleIds: strings(c.bundle_identifiers),
        filePaths: strings(c.file_paths),
      })),
  );
  if (parsed.length === 0 || parsed.some((conditions) => conditions.length === 0)) return undefined;

  const all = parsed.flat();
  const positive = all.filter((condition) => !condition.unless);
  const unless = positive.length === 0;
  const named = unless ? all : positive;

  let bundleId: string | undefined;
  let app: AppInfo | undefined;
  const names: string[] = [];
  for (const regex of named.flatMap((condition) => condition.bundleIds)) {
    // Named as the condition tags name it, so the toast and the row agree.
    const found = bundleRegexApp(regex, apps);
    if (found.app && !unless && !bundleId) {
      bundleId = literalBundleId(regex);
      app = found.app;
    }
    names.push(found.name);
  }
  names.push(...named.flatMap((condition) => condition.filePaths.map(pathNameOfRegex)));
  return { unless, bundleId, app, name: listShort([...new Set(names)]), contexts: parsed };
}

/**
 * Whether the app in front when the command opened satisfies the requirement. "unknown" when the app
 * isn't known or is Tinycast itself, which happens when the window took focus, or when the requirement
 * needs a bundle ID or path the app info lacks.
 */
export function checkFront(req: AppRequirement, front?: FrontApp): "ok" | "mismatch" | "unknown" {
  if (!front || front.bundleId === tinycastBundleId || (!front.bundleId && !front.path)) return "unknown";
  // Three-valued logic: undefined is "can't tell". A context holds when all its conditions do, and
  // the binding works when any context holds.
  const contextStates = req.contexts.map((conditions) => all(conditions.map((c) => conditionHolds(c, front))));
  const state = any(contextStates);
  return state === undefined ? "unknown" : state ? "ok" : "mismatch";
}

/**
 * What triggering a binding with these contexts does about the app in front: go ahead, switch to the
 * (literal, installed) app it needs first, or refuse with a toast. A binding that needs an app is
 * refused when the app in front is unknown, because outside that app its key does something else.
 */
export function frontVerdict(contexts: Condition[][], launch: LaunchInfo): FrontVerdict {
  const req = appRequirement(contexts, launch.apps);
  if (!req) return { kind: "ok" };
  const state = checkFront(req, launch.front);
  if (state === "ok") return { kind: "ok" };
  if (req.unless) {
    // Such a binding works in nearly every app, so only a known excluded app refuses it.
    return state === "unknown"
      ? { kind: "ok" }
      : {
          kind: "refuse",
          title: `Doesn't work in ${launch.front?.name ?? req.name}`,
          message: openedOver(launch.front),
        };
  }
  if (req.bundleId && req.app) return { kind: "activate", bundleId: req.bundleId, app: req.app };
  return { kind: "refuse", title: `Only works in ${req.name}`, message: openedOver(launch.front) };
}

/** The trigger action's title for a plan: "Trigger Hold", or "Switch to UTM and Trigger" when it switches apps. */
export function triggerTitle(plan: TriggerPlan, verdict: FrontVerdict): string {
  return verdict.kind === "activate" ? `Switch to ${verdict.app.name} and ${plan.title}` : plan.title;
}

function isRiskyStep(step: Step): boolean {
  if (step.kind === "shell") return riskyCommand.test(step.command);
  return step.kind === "keys" && step.presses.some(isRiskyPress);
}

/**
 * Q, W or ⌫ with ⌘ (quit, log out, close, move to the Trash) but without ⌃, since ⌃⌘Q locks the screen,
 * and ⌥⌘⎋, which opens Force Quit.
 */
function isRiskyPress(press: KeyPress): boolean {
  const flags = press.flags & modifierMask;
  if ((flags & command) === 0 || (flags & control) !== 0) return false;
  if (press.keyCode === "escape") return (flags & option) !== 0;
  return press.keyCode === "q" || press.keyCode === "w" || press.keyCode === "delete_or_backspace";
}

function conditionHolds(condition: AppCondition, front: FrontApp): boolean | undefined {
  const checks = [
    ...condition.bundleIds.map((regex) => matches(regex, front.bundleId)),
    ...condition.filePaths.map((regex) => matches(regex, front.path)),
  ];
  const matched = any(checks);
  return matched === undefined ? undefined : matched !== condition.unless;
}

/** Whether a Karabiner regex matches a value; undefined when the value is unknown. An invalid regex never matches. */
function matches(regex: string, value: string | undefined): boolean | undefined {
  if (value === undefined) return undefined;
  try {
    return new RegExp(regex).test(value);
  } catch {
    return false;
  }
}

function all(states: (boolean | undefined)[]): boolean | undefined {
  if (states.includes(false)) return false;
  return states.includes(undefined) ? undefined : true;
}

function any(states: (boolean | undefined)[]): boolean | undefined {
  if (states.includes(true)) return true;
  return states.includes(undefined) ? undefined : false;
}

function openedOver(front: FrontApp | undefined): string {
  return front && front.bundleId !== tinycastBundleId
    ? `Tinycast was opened over ${front.name}`
    : "Tinycast couldn't tell which app is in front";
}

import { appForBundleId, appForCommand } from "./apps";
import { eventField, isInternalEvent, keyFieldOf, outputLists, type OutputSlot } from "./events";
import { keyEventText } from "./format";
import { baseName, executableIn, shellWords, splitEnv, topLevelParts } from "./shell";
import { capitalize, lowerFirst } from "./text";
import type { AppIndex, Binding, FormatContext, ToEvent, TriggerPlan, Variant } from "./types";

// What a binding's outputs do, in words, and how its shell commands are shown. The recognizers know
// shell syntax (shell.ts), `open`, System Events and karabiner.ts's paste template, but no particular
// tool: a helper the extension has never heard of gets a plain "Runs …" instead of a wrong guess.
// The detail pane's summaries and the descriptions generated for bindings without one come from the
// same recognizers, so both say the same about a command.

/** A shell command as the detail pane shows it. */
export interface CommandView {
  /** What it does in words, only when that says more than the command itself: "Opens Firefox". */
  summary?: string;
  /**
   * The command without its `VAR='…'` prefix, path-like executables cut to their base name, and a
   * line break before each top-level ` || ` and ` && `, since the pane's code blocks don't wrap.
   */
  display: string;
  /** The variables of the prefix, in order. */
  env: [string, string][];
  /** It scripts System Events, which needs Tinycast to be allowed Automation for it (asked once). */
  needsAutomation: boolean;
}

/** What describeOutputs needs besides the key labels: app names and Karabiner's timing parameters. */
export interface OutputContext extends FormatContext {
  apps: AppIndex;
  /** The profile's complex_modifications.parameters; a manipulator's own parameters win. */
  parameters: Record<string, number>;
}

/**
 * karabiner.ts's clipboard paste (`toPaste`): it saves the clipboard, sets it to the text, has
 * System Events press ⌘V and restores the clipboard. The text is inserted unescaped. Its whitespace
 * and the pause before the restore vary between versions and hand-written copies.
 */
const pasteTemplate = new RegExp(
  String.raw`^osascript -e '\s*set prev to the clipboard\s*set the clipboard to "([\s\S]*)"\s*` +
    String.raw`tell application "System Events"\s*keystroke "v" using command down[\s\S]*` +
    String.raw`set the clipboard to prev\s*'$`,
);

/** A System Events keystroke of plain text; with `using` modifiers it is a shortcut, not typing. */
const keystrokeText = /\bkeystroke\s+"((?:[^"\\]|\\.)*)"(?!\s+using\b)/;

/** Scripting System Events needs Tinycast to be allowed Automation for it. */
const systemEvents = /\btell\s+(?:application|app)\s+(?:"System Events"|id\s+"com\.apple\.systemevents")/i;

/** `open` options that change how, but not what, it opens. */
const harmlessOpenFlags = /^-[gjnFW]+$/;

const joiners: Record<string, string> = { "||": ", or else ", "&&": ", then " };

/** Summaries cut their quoted values here; the code block below them holds the whole text. */
const maxValueLength = 60;

/** A command without a summary is quoted in describeOutputs and generated descriptions up to here. */
const maxCommandLength = 80;

/**
 * What a recognized command does, worded once: the verb and its object, and how, which only the
 * detail pane's summary says ("Pastes “x” through the clipboard …"); a generated description is the
 * verb and the object alone ("paste “x”").
 */
interface Action {
  verb: "paste" | "type" | "open";
  object: string;
  how?: string;
}

/** How the detail pane shows a shell command: summary, display form and variable prefix. Nothing is run. */
export function describeCommand(raw: string, apps: AppIndex): CommandView {
  const { env, command } = splitEnv(raw);
  return {
    summary: summarizeCommand(command, apps),
    display: displayCommand(command),
    env,
    needsAutomation: systemEvents.test(raw),
  };
}

/**
 * One line per output list of the binding: "Sends ⌥ 5", or for a tap/hold key "Hold 500 ms: opens
 * Mission Control" and "Tap: sends ⇥", which the tap/hold metadata joins with " · ". The lists keep
 * Karabiner's order, except that those the trigger engine can run follow its plans, so the line of
 * the Trigger action (⌘↵ in the list, ↵ in the picker) comes first. A line gets a prefix only when
 * the binding has more than its plain `to`. Variable switches are left out unless they are all a
 * binding does.
 */
export function describeOutputs(binding: Binding, ctx: OutputContext): string[] {
  const m = binding.manipulator;
  const lists = new Map(outputLists(m).map(({ slot, events }) => [slot, events]));
  const eventsOf = (variant: Variant) => lists.get(outputSlots[variant]) ?? [];
  const plans = binding.run.ok ? binding.run.plans : [];
  const inSlotOrder = variantOrder.filter((variant) => eventsOf(variant).length > 0);
  // Every plan has a list here, so the planned slots take the plans' variants one for one.
  const planned = plans.map((plan) => plan.variant).filter((variant) => inSlotOrder.includes(variant));
  let next = 0;
  const present = inSlotOrder.map((variant) =>
    plans.some((plan) => plan.variant === variant) ? planned[next++] : variant,
  );
  const acting = present.filter((variant) => eventsOf(variant).some((event) => !isInternalEvent(event)));
  const shown = acting.length > 0 ? acting : present;
  const invoked = lists.get("to_delayed_action.to_if_invoked") ?? [];
  const canceled = lists.get("to_delayed_action.to_if_canceled") ?? [];
  const plain = shown.length === 1 && shown[0] === "press" && invoked.length + canceled.length === 0;
  const held = parameter(m.parameters, ctx, "basic.to_if_held_down_threshold_milliseconds", 500);

  const lines = shown.map((variant) => {
    const plan = plans.find((p) => p.variant === variant);
    const text = eventsText(eventsOf(variant), plan, ctx, acting.length === 0);
    return plain ? capitalize(text) : `${variantPrefix(variant, eventsOf, held)}: ${text}`;
  });
  if (invoked.length > 0) {
    const delay = parameter(m.parameters, ctx, "basic.to_delayed_action_delay_milliseconds", 500);
    lines.push(`After ${delay} ms: ${eventsText(invoked, undefined, ctx, false)}`);
  }
  if (canceled.length > 0) lines.push(`If another key follows: ${eventsText(canceled, undefined, ctx, false)}`);
  return lines;
}

/**
 * Makes text literal in markdown. `table` backslash-escapes what inline markdown gives a meaning,
 * pipes included, for a table cell or any other plain text. `inline` returns the text as a whole
 * inline code span, delimiters included: backslashes are literal in code spans, so a backtick
 * inside is handled with a longer fence instead. A code span can't hold `|` in a table row. Line
 * breaks become ⏎ in both, since one would end the paragraph or the table row.
 */
export function escapeMarkdown(text: string, where: "table" | "inline"): string {
  const flat = text.replace(/\r\n|\r|\n/g, "⏎");
  if (where === "table") return flat.replace(/[\\`*_[\]<>|~&]/g, "\\$&");
  if (flat === "") return "` `";
  const longestRun = Math.max(0, ...(flat.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longestRun + 1);
  // CommonMark strips one space from each side of a code span that has both, and a backtick at
  // either end would merge with the fence, so both get a space that the renderer removes again.
  const pad = /^`|`$/.test(flat) || /^ [\s\S]*\S[\s\S]* $/.test(flat) ? " " : "";
  return `${fence}${pad}${flat}${pad}${fence}`;
}

/**
 * A shell command as a generated description, lower case like the ones in karabiner.json: what
 * describeCommand's summary recognizes, as "paste “❤️”" or "open Firefox", else "run <command>"
 * without its variable prefix, with the executable's folders cut off, only its first line, and cut
 * at 80 characters.
 */
export function commandPhrase(raw: string, apps: AppIndex): string {
  const { command } = splitEnv(raw);
  const action = recognize(command, apps);
  if (action) return `${action.verb} ${action.object}`;
  const lines = command.split("\n");
  const text = shortenExecutable(lines[0].trim()).replace(/\s+/g, " ");
  const clipped = clip(text, maxCommandLength);
  return `run ${clipped === text && lines.length > 1 ? `${text} …` : clipped}`;
}

/**
 * The text a command pastes through karabiner.ts's clipboard template, with its shell and
 * AppleScript escapes undone: `it'\''s` and `\"` read as `it's` and `"`.
 */
export function pastedText(command: string): string | undefined {
  const match = pasteTemplate.exec(command.trim());
  return match ? unescapeAppleScript(unescapeShellQuotes(match[1])) : undefined;
}

/** The plain text a command types through a System Events keystroke, which isn't a shortcut. */
export function typedText(command: string): string | undefined {
  if (!systemEvents.test(command)) return undefined;
  const match = keystrokeText.exec(command);
  return match ? unescapeAppleScript(unescapeShellQuotes(match[1])) : undefined;
}

// ---------------------------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------------------------

function summarizeCommand(command: string, apps: AppIndex): string | undefined {
  // The whole command first: a paste template whose text broke the shell quoting still reads right.
  const whole = recognize(command, apps);
  if (whole) return summaryOf(whole);

  const { parts, operators } = topLevelParts(command);
  // A lone command would only be repeated, and `a && b || c` doesn't read as a plain list.
  const first = operators[0]?.text;
  const joiner = first !== undefined && operators.every((op) => op.text === first) ? joiners[first] : undefined;
  if (!joiner) return undefined;
  const phrases: string[] = [];
  for (const part of parts) {
    const action = recognize(part.text, apps);
    const phrase = action ? summaryOf(action) : genericSummary(part.text);
    if (phrase === undefined) return undefined;
    phrases.push(phrases.length === 0 ? phrase : lowerFirst(phrase));
  }
  return phrases.join(joiner);
}

/** What a command does when that says more than the command itself: pasting, typing and opening. */
function recognize(part: string, apps: AppIndex): Action | undefined {
  const pasted = pastedText(part);
  if (pasted !== undefined) {
    return {
      verb: "paste",
      object: `“${clip(oneLine(pasted))}”`,
      how: "through the clipboard (System Events ⌘V), then restores it",
    };
  }
  const typed = typedText(part);
  if (typed !== undefined) return { verb: "type", object: `“${clip(oneLine(typed))}”`, how: "through System Events" };

  const words = shellWords(part);
  if (words && words.length > 0 && baseName(words[0]) === "open") return openAction(part, words.slice(1), apps);
  return undefined;
}

/** "Pastes “x” through the clipboard …", "Opens Firefox": the action as the detail pane's summary. */
function summaryOf(action: Action): string {
  return [`${capitalize(action.verb)}s`, action.object, action.how].filter(Boolean).join(" ");
}

/**
 * `open -b ID`, `open -a App`, `open /path/App.app` and `open [-g] [-u] '<url>'`; other options are
 * left unexplained.
 */
function openAction(part: string, args: string[], apps: AppIndex): Action | undefined {
  let app: string | undefined;
  const targets: string[] = [];
  for (let index = 0; index < args.length; index++) {
    const arg = args[index];
    if (arg === "-b" || arg === "-a" || arg === "-u") {
      const value = args[++index];
      if (value === undefined) return undefined;
      if (arg === "-b") app = appForBundleId(value, apps)?.name ?? value;
      else if (arg === "-a") app = appName(value);
      else targets.push(value);
    } else if (arg === "--args") {
      break;
    } else if (harmlessOpenFlags.test(arg)) {
      continue;
    } else if (arg.startsWith("-")) {
      return undefined;
    } else {
      targets.push(arg);
    }
  }
  // An app bundle opened by its path opens that app.
  const bundle = !app && targets.length === 1 && /\.app\/?$/i.test(targets[0]);
  if (bundle) return { verb: "open", object: appName(targets[0]) };
  if (targets.length === 0) return app ? { verb: "open", object: app } : undefined;
  const handler = app ?? (targets.some(isUrl) ? appForCommand(part, apps)?.name : undefined);
  return { verb: "open", object: `${targets.join(", ")}${handler ? ` in ${handler}` : ""}` };
}

/** "/Applications/Visual Studio Code.app/" → "Visual Studio Code". */
function appName(path: string): string {
  return baseName(path.replace(/\/+$/, "")).replace(/\.app$/i, "");
}

/** "Runs <executable> <args>" for a one-line command with literal arguments only. */
function genericSummary(part: string): string | undefined {
  if (part.includes("\n")) return undefined;
  const words = shellWords(part);
  return words && words.length > 0 ? `Runs ${shortenExecutable(part)}` : undefined;
}

function displayCommand(command: string): string {
  const { parts, operators } = topLevelParts(command);
  const edits: { start: number; end: number; text: string }[] = [];
  for (const part of parts) {
    const executable = executableIn(command.slice(part.start, part.end));
    if (executable && isPathLike(executable.word)) {
      const start = part.start + executable.start;
      edits.push({ start, end: start + executable.word.length, text: baseName(executable.word) });
    }
  }
  for (const op of operators) {
    if ((op.text === "||" || op.text === "&&") && command[op.start - 1] === " " && command[op.end] === " ") {
      edits.push({ start: op.start - 1, end: op.start, text: "\n" });
    }
  }
  // From the end, so earlier positions stay valid.
  edits.sort((a, b) => b.start - a.start);
  let display = command;
  for (const edit of edits) display = display.slice(0, edit.start) + edit.text + display.slice(edit.end);
  return display;
}

function shortenExecutable(part: string): string {
  const executable = executableIn(part);
  if (!executable || !isPathLike(executable.word)) return part;
  const end = executable.start + executable.word.length;
  return part.slice(0, executable.start) + baseName(executable.word) + part.slice(end);
}

function isPathLike(word: string): boolean {
  return word.includes("/") && !word.endsWith("/");
}

function isUrl(target: string): boolean {
  return /^[A-Za-z][A-Za-z0-9+.-]*:/.test(target);
}

/** Inside a single-quoted shell string, `'\''` and `'"'"'` are how a quote gets in. */
function unescapeShellQuotes(text: string): string {
  return text.replace(/'(?:\\'|"'")'/g, "'");
}

function unescapeAppleScript(text: string): string {
  const escapes: Record<string, string> = { n: "\n", t: "\t", r: "\r" };
  return text.replace(/\\([\\"ntr])/g, (_, char: string) => escapes[char] ?? char);
}

// ---------------------------------------------------------------------------------------------
// Output events
// ---------------------------------------------------------------------------------------------

const outputSlots: Record<Variant, OutputSlot> = {
  press: "to",
  alone: "to_if_alone",
  held: "to_if_held_down",
  afterUp: "to_after_key_up",
};

const variantOrder: Variant[] = ["press", "alone", "held", "afterUp"];

function variantPrefix(variant: Variant, eventsOf: (variant: Variant) => ToEvent[], held: number): string {
  if (variant === "held") return `Hold ${held} ms`;
  if (variant === "alone") return "Tap";
  if (variant === "afterUp") {
    // With a hold output and no to_if_alone, the key-up output is what a tap gives.
    return eventsOf("held").length > 0 && eventsOf("alone").length === 0 ? "Tap" : "On release";
  }
  return "Press";
}

/** A Karabiner timing parameter: the manipulator's own, else the profile's, else Karabiner's default. */
function parameter(
  own: Record<string, number> | undefined,
  ctx: OutputContext,
  name: string,
  fallback: number,
): number {
  return own?.[name] ?? ctx.parameters[name] ?? fallback;
}

/** One output list in words, verbs in lower case: "sends <, then ␣", "runs omniwmctl command focus left". */
function eventsText(
  events: ToEvent[],
  plan: TriggerPlan | undefined,
  ctx: OutputContext,
  includeInternal: boolean,
): string {
  const phrases: string[] = [];
  let keys: string[] = [];
  const flush = () => {
    if (keys.length > 0) phrases.push(`sends ${keys.join(", then ")}`);
    keys = [];
  };
  for (const event of events) {
    if (!includeInternal && isInternalEvent(event)) continue;
    const field = keyFieldOf(event);
    if (field) {
      const keyCode = event[field]!;
      // The trigger engine opens an app for keys like mission_control; say what it opens.
      const open = plan?.steps.find((step) => step.kind === "open" && step.keyCode === keyCode);
      if (open?.kind === "open") {
        flush();
        phrases.push(`opens ${appForBundleId(open.bundleId, ctx.apps)?.name ?? snakeToTitle(keyCode)}`);
      } else {
        keys.push(keyEventText(keyCode, event.modifiers, ctx.layout));
      }
      continue;
    }
    flush();
    phrases.push(otherEventText(event, ctx));
  }
  flush();
  return phrases.join(", then ");
}

function otherEventText(event: ToEvent, ctx: OutputContext): string {
  if (event.shell_command !== undefined) {
    const view = describeCommand(event.shell_command, ctx.apps);
    return lowerFirst(view.summary ?? `Runs ${clip(view.display.replace(/\s*\n\s*/g, " "), maxCommandLength)}`);
  }
  const software = event.software_function;
  if (software) {
    const open = software.open_application as { bundle_identifier?: unknown; file_path?: unknown } | undefined;
    if (typeof open?.bundle_identifier === "string") {
      return `opens ${appForBundleId(open.bundle_identifier, ctx.apps)?.name ?? open.bundle_identifier}`;
    }
    if (typeof open?.file_path === "string") return `opens ${appName(open.file_path)}`;
    return `runs software_function ${Object.keys(software).join(", ")}`;
  }
  if (event.set_variable) return `sets ${event.set_variable.name} to ${JSON.stringify(event.set_variable.value)}`;
  if (event.set_notification_message !== undefined) return "shows a Karabiner notification";
  const kind = eventField(event) ?? "nothing";
  return `sends ${kind}`;
}

// ---------------------------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------------------------

function oneLine(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "⏎");
}

function clip(text: string, max = maxValueLength): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

/** "mission_control" → "Mission Control". */
function snakeToTitle(code: string): string {
  return code
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

import { appForBundleId, appForCommand } from "./apps";
import { baseName, executableIn, shellWords, stripEnv, topLevelParts } from "./shell";
import { capitalize, lowerFirst } from "./text";
import type { AppIndex } from "./types";

// What a binding's shell commands do, in words. The recognizers know shell syntax (shell.ts), `open`,
// System Events and karabiner.ts's paste template, but no particular tool: a helper the extension has
// never heard of gets a plain "Runs …" instead of a wrong guess. The summaries search indexes and
// the descriptions generated for bindings without one come from the same recognizers, so both say
// the same about a command.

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

/** AppleScript that scripts System Events, which a typing keystroke goes through. */
const systemEvents = /\btell\s+(?:application|app)\s+(?:"System Events"|id\s+"com\.apple\.systemevents")/i;

/** `open` options that change how, but not what, it opens. */
const harmlessOpenFlags = /^-[gjnFW]+$/;

const joiners: Record<string, string> = { "||": ", or else ", "&&": ", then " };

/** Summaries and generated descriptions cut their quoted values here. */
const maxValueLength = 60;

/** A command without a summary is quoted in generated descriptions up to here. */
const maxCommandLength = 80;

/**
 * What a recognized command does, worded once: the verb and its object, and how, which only the
 * summary says ("Pastes “x” through the clipboard …"); a generated description is the verb and the
 * object alone ("paste “x”").
 */
interface Action {
  verb: "paste" | "type" | "open";
  object: string;
  how?: string;
}

/**
 * What a shell command does in words, only when that says more than the command itself: "Opens
 * Firefox", "Pastes “❤️” through the clipboard (System Events ⌘V), then restores it", "Runs
 * omniwm-helper cycle …, or else opens Firefox". Nothing is run.
 */
export function commandSummary(raw: string, apps: AppIndex): string | undefined {
  return summarizeCommand(stripEnv(raw), apps);
}

/**
 * Makes text literal in markdown: backslash-escapes what inline markdown gives a meaning, pipes
 * included, so it is safe in a table cell too. Line breaks become ⏎, since one would end the
 * paragraph or the table row.
 */
export function escapeMarkdown(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "⏎").replace(/[\\`*_[\]<>|~&]/g, "\\$&");
}

/**
 * A shell command as a generated description, lower case like the ones in karabiner.json: what
 * commandSummary recognizes, as "paste “❤️”" or "open Firefox", else "run <command>"
 * without its variable prefix, with the executable's folders cut off, only its first line, and cut
 * at 80 characters.
 */
export function commandPhrase(raw: string, apps: AppIndex): string {
  const command = stripEnv(raw);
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

/** "Pastes “x” through the clipboard …", "Opens Firefox": the action as a summary. */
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
// Text
// ---------------------------------------------------------------------------------------------

function oneLine(text: string): string {
  return text.replace(/\r\n|\r|\n/g, "⏎");
}

function clip(text: string, max = maxValueLength): string {
  const chars = Array.from(text);
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : text;
}

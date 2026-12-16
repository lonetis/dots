import { homedir } from "node:os";
import type { ScriptArgument } from "./header";

/** Output beyond this many characters is cut from the front, keeping the latest lines. */
export const outputLimit = 100_000;

// eslint-disable-next-line no-control-regex -- matching terminal escape codes is the point
const ansiEscape = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

/** Turns raw terminal output into plain text: no colors, and a carriage return overwrites its line. */
export function cleanOutput(raw: string): string {
  return raw
    .replace(ansiEscape, "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.slice(line.lastIndexOf("\r") + 1))
    .join("\n");
}

export function appendLimited(output: string, chunk: string): { output: string; truncated: boolean } {
  const combined = output + chunk;
  if (combined.length <= outputLimit) {
    return { output: combined, truncated: false };
  }
  const cut = combined.indexOf("\n", combined.length - outputLimit);
  return { output: combined.slice(cut === -1 ? combined.length - outputLimit : cut + 1), truncated: true };
}

/** A fenced code block that the text can't close early, however many backticks it contains. */
export function codeBlock(text: string): string {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${text.replace(/\n+$/, "")}\n${fence}`;
}

export function lastLine(text: string): string | undefined {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .at(-1);
}

export function formatDuration(milliseconds: number): string {
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  if (milliseconds < 60_000) return `${(milliseconds / 1000).toFixed(1)} s`;
  const minutes = Math.floor(milliseconds / 60_000);
  return `${minutes} min ${Math.round((milliseconds % 60_000) / 1000)} s`;
}

/** Quotes a word for POSIX shells only when it needs it. */
export function shellQuote(word: string): string {
  return /^[\w@%+=:,./-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`;
}

/** The terminal command that runs the script with these values; secrets become `<name>` placeholders. */
export function commandLine(path: string, argumentsOfScript: ScriptArgument[], values: string[]): string {
  const home = homedir();
  const shownPath = path.startsWith(`${home}/`) ? `~/${shellQuote(path.slice(home.length + 1))}` : shellQuote(path);
  const words = argumentsOfScript.map((argument, index) =>
    argument.secret && values[index] ? `<${argument.name}>` : shellQuote(values[index] ?? ""),
  );
  while (words.length > 0 && words.at(-1) === "''") {
    words.pop();
  }
  return [shownPath, ...words].join(" ");
}

export function displayValue(argument: ScriptArgument, value: string): string {
  if (value === "") return "—";
  return argument.secret ? "••••••••" : value;
}

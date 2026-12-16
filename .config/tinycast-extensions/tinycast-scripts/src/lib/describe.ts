import type { ScriptArgument } from "./header";
import { displayValue } from "./output";

export interface Describable {
  id: string;
  path: string;
  title: string;
  header: { description?: string; arguments: ScriptArgument[] };
}

/** `preshared-key` → `Preshared key` */
export function argumentTitle(argument: ScriptArgument): string {
  const words = argument.name.replace(/[-_]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * How to run the script on the terminal: `<required>` and `[optional]` arguments in order. Only
 * the file name, as a full path doesn't fit the detail pane, whose code blocks don't wrap.
 */
export function usageLine(script: Describable): string {
  const words = script.header.arguments.map(({ name, optional }) => (optional ? `[${name}]` : `<${name}>`));
  return [script.id, ...words].join(" ");
}

/** The title of an argument step, with the values picked so far: `Burp Chrome › canary › Profile`. */
export function stepTitle(script: Describable, values: string[]): string {
  const picked = values.map((value, index) => displayValue(script.header.arguments[index], value));
  const current = script.header.arguments[values.length];
  return [script.title, ...picked, ...(current ? [argumentTitle(current)] : [])].join(" › ");
}

/** The detail pane of a script: its problems, description, terminal usage and arguments. */
export function scriptMarkdown(script: Describable, problems: string[]): string {
  const parts: string[] = [`## ${script.title}`];

  if (problems.length > 0) {
    parts.push(`**Can't run, fix the header first:**\n\n${problems.map((problem) => `- ${problem}`).join("\n")}`);
  }
  if (script.header.description) {
    parts.push(script.header.description);
  }
  parts.push(`\`\`\`\n${usageLine(script)}\n\`\`\``);

  for (const argument of script.header.arguments) {
    const flags = [argument.optional && "optional", argument.secret && "secret", customNote(argument)].filter(Boolean);
    let block = `**${argument.name}**${flags.length > 0 ? ` _(${flags.join(", ")})_` : ""}`;
    if (argument.description) {
      block += `\n\n${argument.description}`;
    }
    if (argument.values.length > 0) {
      const values = argument.values.map(
        ({ value, description }) => `- \`${value}\`${description ? ` — ${description}` : ""}`,
      );
      block += `\n\n${values.join("\n")}`;
    }
    if (argument.valuesCommand !== undefined) {
      block += `\n\nValues from \`${argument.valuesCommand}\``;
    }
    parts.push(block);
  }
  return parts.join("\n\n");
}

function customNote(argument: ScriptArgument): string | false {
  if (argument.secret) return false;
  if (argument.values.length === 0 && argument.valuesCommand === undefined) return "any value";
  return argument.custom && "or any value";
}

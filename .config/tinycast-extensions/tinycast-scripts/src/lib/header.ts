// Parses the metadata header of a script: the comment lines right after the shebang, up to the
// first line that isn't a comment. Kept free of Raycast imports so it runs in unit tests.

type OutputMode = "view" | "hud";

export interface ScriptValue {
  value: string;
  description?: string;
}

export interface ScriptArgument {
  name: string;
  description?: string;
  optional: boolean;
  /** Typed values are allowed besides the listed ones; always true for an argument without any. */
  custom: boolean;
  secret: boolean;
  values: ScriptValue[];
  /** A shell command whose output lines list more values, run when the argument's step opens. */
  valuesCommand?: string;
}

export interface IconSpec {
  source: string;
  color?: string;
}

export interface ScriptHeader {
  title?: string;
  description?: string;
  icon?: IconSpec;
  output: OutputMode;
  arguments: ScriptArgument[];
  /** At least one tag was found, so the file was written for this extension. */
  hasTags: boolean;
  errors: string[];
}

const outputModes: readonly OutputMode[] = ["view", "hud"];
const argumentFlags = ["optional", "custom", "secret"] as const;

const commentLine = /^\s*(?:#|\/\/)/;
const tagLine = /^\s*(?:#|\/\/)\s*@(\S+)(?:\s+(.*?))?\s*$/;
const argumentSpec = /^([A-Za-z][\w-]*)\s*(?:\(([^)]*)\))?\s*(?::\s*(.*))?$/;

export function parseHeader(text: string): ScriptHeader {
  const header: ScriptHeader = { output: "view", arguments: [], hasTags: false, errors: [] };
  const descriptionLines: string[] = [];
  const lines = text.split(/\r?\n/);
  const start = lines[0]?.startsWith("#!") ? 1 : 0;

  for (let index = start; index < lines.length && commentLine.test(lines[index]); index++) {
    const match = tagLine.exec(lines[index]);
    if (!match) {
      continue;
    }
    header.hasTags = true;
    const [, tag, rawValue = ""] = match;
    const fail = (message: string) => header.errors.push(`line ${index + 1}: ${message}`);

    switch (tag) {
      case "title":
        if (header.title !== undefined) fail("@title is set twice");
        else if (!rawValue) fail("@title needs a text");
        else header.title = rawValue;
        break;
      case "description":
        if (rawValue) descriptionLines.push(rawValue);
        break;
      case "icon":
        parseIcon(rawValue, header, fail);
        break;
      case "output":
        if (outputModes.includes(rawValue as OutputMode)) header.output = rawValue as OutputMode;
        else fail(`@output must be ${outputModes.join(" or ")}, not '${rawValue}'`);
        break;
      case "arg":
        parseArgument(rawValue, header, fail);
        break;
      case "value":
        parseValue(rawValue, header, fail);
        break;
      case "values-from":
        parseValuesCommand(rawValue, header, fail);
        break;
      default:
        fail(`unknown tag @${tag}`);
    }
  }

  if (descriptionLines.length > 0) {
    header.description = descriptionLines.join(" ");
  }
  for (const argument of header.arguments) {
    if (argument.values.length === 0 && argument.valuesCommand === undefined) {
      argument.custom = true;
    }
  }
  return header;
}

function parseIcon(rawValue: string, header: ScriptHeader, fail: (message: string) => void) {
  const [source, color, ...rest] = rawValue.split(/\s+/).filter(Boolean);
  if (!source) fail("@icon needs an icon name or an emoji");
  else if (rest.length > 0) fail("@icon takes an icon and an optional color, nothing more");
  else if (header.icon) fail("@icon is set twice");
  else header.icon = { source, color };
}

function parseArgument(rawValue: string, header: ScriptHeader, fail: (message: string) => void) {
  const match = argumentSpec.exec(rawValue);
  if (!match) {
    fail(`@arg must be '<name> [(flags)] [: description]', not '${rawValue}'`);
    return;
  }
  const [, name, rawFlags = "", description] = match;
  if (header.arguments.some((argument) => argument.name === name)) {
    fail(`argument '${name}' is declared twice`);
    return;
  }

  const flags = rawFlags
    .split(",")
    .map((flag) => flag.trim())
    .filter(Boolean);
  const unknown = flags.filter((flag) => !(argumentFlags as readonly string[]).includes(flag));
  if (unknown.length > 0) {
    fail(`unknown flag ${unknown.join(", ")} on '${name}' (use ${argumentFlags.join(", ")})`);
  }
  if (flags.includes("secret") && flags.includes("custom")) {
    fail(`secret argument '${name}' can't be custom: it has no values to pick`);
  }

  header.arguments.push({
    name,
    description: description || undefined,
    optional: flags.includes("optional"),
    custom: flags.includes("custom"),
    secret: flags.includes("secret"),
    values: [],
  });
}

function parseValue(rawValue: string, header: ScriptHeader, fail: (message: string) => void) {
  const argument = header.arguments.at(-1);
  if (!argument) {
    fail("@value must follow the @arg it belongs to");
    return;
  }
  if (argument.secret) {
    fail(`secret argument '${argument.name}' can't have values`);
    return;
  }

  const parsed = splitFirstWord(rawValue);
  if ("error" in parsed) {
    fail(parsed.error);
    return;
  }
  if (argument.values.some((existing) => existing.value === parsed.word)) {
    fail(`value '${parsed.word}' of '${argument.name}' is listed twice`);
    return;
  }
  argument.values.push({ value: parsed.word, description: parsed.rest || undefined });
}

function parseValuesCommand(rawValue: string, header: ScriptHeader, fail: (message: string) => void) {
  const argument = header.arguments.at(-1);
  if (!argument) fail("@values-from must follow the @arg it belongs to");
  else if (argument.secret) fail(`secret argument '${argument.name}' can't have values`);
  else if (argument.valuesCommand !== undefined) fail(`'${argument.name}' has @values-from twice`);
  else if (!rawValue) fail("@values-from needs a command");
  else argument.valuesCommand = rawValue;
}

/** Splits off the first word, which may be double-quoted to contain spaces (`\"` and `\\` escape). */
export function splitFirstWord(text: string): { word: string; rest: string } | { error: string } {
  if (!text) {
    return { error: "@value needs a value" };
  }
  if (!text.startsWith('"')) {
    const [word] = text.split(/\s/, 1);
    return { word, rest: text.slice(word.length).trim() };
  }

  let word = "";
  for (let index = 1; index < text.length; index++) {
    const char = text[index];
    if (char === "\\" && index + 1 < text.length) {
      word += text[++index];
    } else if (char === '"') {
      if (!word) return { error: "@value can't be empty; mark the argument optional instead" };
      return { word, rest: text.slice(index + 1).trim() };
    } else {
      word += char;
    }
  }
  return { error: `unterminated quote in '${text}'` };
}

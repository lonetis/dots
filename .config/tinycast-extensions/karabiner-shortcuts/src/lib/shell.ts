// The shell syntax every reader of a shell_command shares: variable assignments in front of a
// command, the top-level parts of a command line, literal words and the executable. Nothing here
// knows a particular tool; describe.ts and apps.ts build on it.

/** A top-level operator of a command line: `||`, `&&`, `;`, `|`, `&` or a line break. */
export interface Operator {
  start: number;
  end: number;
  text: string;
}

/** A simple command or pipeline between two top-level operators. */
export interface Part {
  start: number;
  end: number;
  /** The part without surrounding whitespace. */
  text: string;
}

/**
 * One variable assignment in front of a command (`A=1`, `B='x y'`, `C="$HOME"/bin`): its value is
 * quoted, bare or pieces of both glued together, and whitespace follows it.
 */
const assignment = /^([A-Za-z_][A-Za-z0-9_]*)=((?:'[^']*'|"(?:[^"\\]|\\.)*"|[^\s'"\\])*)\s+/;

/** The variable assignments a command starts with, their values unquoted, and the command after them. */
export function splitEnv(raw: string): { env: [string, string][]; command: string } {
  const env: [string, string][] = [];
  let rest = raw.trimStart();
  for (let match = assignment.exec(rest); match; match = assignment.exec(rest)) {
    env.push([match[1], unquote(match[2])]);
    rest = rest.slice(match[0].length);
  }
  return { env, command: rest.trim() };
}

/**
 * The command's lists and pipelines split at `||`, `&&`, `;`, `|`, `&` and line breaks outside
 * quotes, backticks and parentheses, so the lines of a quoted AppleScript stay one part.
 */
export function topLevelParts(command: string): { parts: Part[]; operators: Operator[] } {
  const operators = topLevelOperators(command);
  const parts: Part[] = [];
  let start = 0;
  for (const boundary of [...operators, { start: command.length, end: command.length, text: "" }]) {
    parts.push({ start, end: boundary.start, text: command.slice(start, boundary.start).trim() });
    start = boundary.end;
  }
  return { parts, operators };
}

function topLevelOperators(command: string): Operator[] {
  const operators: Operator[] = [];
  let quote: string | undefined;
  let depth = 0;
  for (let index = 0; index < command.length; index++) {
    const char = command[index];
    if (quote === "'") {
      if (char === "'") quote = undefined;
      continue;
    }
    if (char === "\\") {
      index++;
      continue;
    }
    if (quote) {
      if (char === quote) quote = undefined;
      continue;
    }
    if (char === "'" || char === '"' || char === "`") {
      quote = char;
    } else if (char === "(") {
      depth++;
    } else if (char === ")") {
      depth = Math.max(0, depth - 1);
    } else if (depth > 0) {
      continue;
    } else if (char === "#" && (index === 0 || /\s/.test(command[index - 1]))) {
      // A comment runs to the end of the line; its words are no command.
      const end = command.indexOf("\n", index);
      index = (end === -1 ? command.length : end) - 1;
    } else if ((char === "|" || char === "&") && command[index + 1] === char) {
      operators.push({ start: index, end: index + 2, text: char + char });
      index++;
    } else if (
      char === "&" &&
      (command[index - 1] === ">" || command[index - 1] === "<" || command[index + 1] === ">")
    ) {
      // `2>&1` and `&>` redirect output; they don't end a command.
      continue;
    } else if (char === ";" || char === "|" || char === "&" || char === "\n") {
      operators.push({ start: index, end: index + 1, text: char });
    }
  }
  return operators;
}

/**
 * The words of a command whose arguments are literal, quotes removed; undefined when the shell
 * would expand, redirect or substitute something, since reading more into it would be a guess.
 */
export function shellWords(part: string): string[] | undefined {
  const words: string[] = [];
  let word: string | undefined;
  for (let index = 0; index < part.length; index++) {
    const char = part[index];
    if (/\s/.test(char)) {
      if (word !== undefined) words.push(word);
      word = undefined;
    } else if (char === "'") {
      const end = part.indexOf("'", index + 1);
      if (end === -1) return undefined;
      word = (word ?? "") + part.slice(index + 1, end);
      index = end;
    } else if (char === '"') {
      let text = "";
      let end = index + 1;
      for (; end < part.length && part[end] !== '"'; end++) {
        if (part[end] === "$" || part[end] === "`") return undefined;
        if (part[end] === "\\" && end + 1 < part.length && '"\\$`'.includes(part[end + 1])) end++;
        text += part[end];
      }
      if (end >= part.length) return undefined;
      word = (word ?? "") + text;
      index = end;
    } else if (char === "\\") {
      if (index + 1 >= part.length) return undefined;
      word = (word ?? "") + part[++index];
    } else if ("$`()<>;|&".includes(char)) {
      return undefined;
    } else {
      word = (word ?? "") + char;
    }
  }
  if (word !== undefined) words.push(word);
  return words;
}

/** Where a part's executable is, past its variable assignments, when it is a plain unquoted word. */
export function executableIn(part: string): { start: number; word: string } | undefined {
  let start = part.length - part.trimStart().length;
  for (let match = assignment.exec(part.slice(start)); match; match = assignment.exec(part.slice(start))) {
    start += match[0].length;
  }
  const word = /^[^\s'"`$\\;|&()<>]+/.exec(part.slice(start));
  return word ? { start, word: word[0] } : undefined;
}

/** The last component of a path: "~/bin/tool" → "tool". */
export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** A shell word as the shell reads it: `"Visual Studio Code".app` is `Visual Studio Code.app`. */
function unquote(word: string): string {
  return word.replace(/'([^']*)'|"((?:[^"\\]|\\.)*)"/g, (_, single?: string, double?: string) =>
    single !== undefined ? single : (double ?? "").replace(/\\(.)/g, "$1"),
  );
}

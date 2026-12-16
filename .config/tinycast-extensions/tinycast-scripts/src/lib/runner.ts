import { execFile, spawn, type ChildProcess } from "node:child_process";
import { homedir } from "node:os";
import { StringDecoder } from "node:string_decoder";
import { promisify } from "node:util";
import { errorMessage } from "./catalog";

const execFileAsync = promisify(execFile);

/** A values command that takes longer is stopped, so a hung command can't block its step. */
const valuesTimeout = 30_000;

/** How long Stop waits after its SIGINT before it sends SIGTERM to a script that is still running. */
const stopGrace = 2_000;

export interface RunHandlers {
  onOutput: (chunk: string) => void;
  onExit: (code: number | null, signal: string | null) => void;
  onError: (message: string) => void;
}

export interface RunningScript {
  stop: () => void;
}

/**
 * Executes the file itself, so its shebang picks the interpreter, exactly as on the terminal. It
 * runs in the home folder, where relative paths in arguments make sense, with stdin closed.
 * stdout and stderr go to one stream in the order they arrive, like in a terminal.
 */
export function runScript(path: string, values: string[], handlers: RunHandlers): RunningScript {
  let finished = false;
  let escalation: ReturnType<typeof setTimeout> | undefined;
  const child = spawn(path, values, { cwd: homedir(), stdio: ["ignore", "pipe", "pipe"] });

  // A decoder per stream keeps a character split across two chunks intact.
  for (const stream of [child.stdout, child.stderr]) {
    const decoder = new StringDecoder("utf8");
    stream?.on("data", (chunk: Buffer | string) => {
      const text = typeof chunk === "string" ? chunk : decoder.write(chunk);
      if (text) handlers.onOutput(text);
    });
  }

  child.on("error", (error) => {
    if (!finished) {
      finished = true;
      handlers.onError(error.message);
    }
  });
  child.on("close", (code, signal) => {
    clearTimeout(escalation);
    if (!finished) {
      finished = true;
      handlers.onExit(code, signal);
    }
  });

  return {
    // Like ⌃C in a terminal: SIGINT reaches the script and every process it started, so a child
    // that holds the output open (git clone, sleep) ends with it. Jobs a script starts with `&`
    // ignore SIGINT, so a launcher's background watcher outlives Stop, as it outlives ⌃C.
    stop: () => {
      if (finished || escalation) {
        return;
      }
      void signalTree(child, "INT");
      escalation = setTimeout(() => {
        if (!finished) void signalTree(child, "TERM");
      }, stopGrace);
    },
  };
}

export interface ProcessEntry {
  pid: number;
  ppid: number;
}

/** Reads the output of `ps -A -o pid=,ppid=`. */
export function parseProcessTable(output: string): ProcessEntry[] {
  return output.split("\n").flatMap((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
    return match ? [{ pid: Number(match[1]), ppid: Number(match[2]) }] : [];
  });
}

/**
 * A process and all its descendants, each child before its parent, so a script doesn't react to a
 * child's end by starting its next command before its own signal arrives. Empty when the process
 * isn't in the table.
 */
export function processTree(table: ProcessEntry[], root: number): number[] {
  if (!table.some(({ pid }) => pid === root)) {
    return [];
  }
  const children = new Map<number, number[]>();
  for (const { pid, ppid } of table) {
    if (pid !== ppid) {
      children.set(ppid, [...(children.get(ppid) ?? []), pid]);
    }
  }
  const tree: number[] = [];
  const visit = (pid: number) => {
    for (const child of children.get(pid) ?? []) visit(child);
    tree.push(pid);
  };
  visit(root);
  return tree;
}

/** Sends a signal to the script and its descendants as they are now. */
async function signalTree(child: ChildProcess, signal: "INT" | "TERM"): Promise<void> {
  let tree: number[] = [];
  if (child.pid !== undefined) {
    try {
      const { stdout } = await execFileAsync("/bin/ps", ["-A", "-o", "pid=,ppid="]);
      tree = processTree(parseProcessTable(String(stdout)), child.pid);
    } catch (error) {
      console.error(`Couldn't list the processes of the script: ${errorMessage(error)}`);
    }
  }
  if (tree.length === 0) {
    child.kill(`SIG${signal}`);
    return;
  }
  try {
    await execFileAsync("/bin/kill", [`-${signal}`, ...tree.map(String)]);
  } catch (error) {
    // kill also fails when a process ended after ps listed it; it still signals the others.
    console.error(`kill -${signal} ${tree.join(" ")}: ${errorMessage(error)}`);
  }
}

/**
 * Runs a `@values-from` command with `sh -c`, where `$0` is the script and `$1`, `$2`, … are the
 * values picked for the arguments before this one, as the script itself will get them. Like the
 * script, it runs in the home folder. Resolves to its stdout; rejects with its last stderr line.
 */
export async function runValuesCommand(command: string, scriptPath: string, previous: string[]): Promise<string> {
  try {
    const { stdout } = await execFileAsync("/bin/sh", ["-c", command, scriptPath, ...previous], {
      cwd: homedir(),
      timeout: valuesTimeout,
      maxBuffer: 16 * 1024 * 1024,
    });
    return String(stdout);
  } catch (error) {
    const stderr = String((error as { stderr?: unknown }).stderr ?? "").trim();
    const reason = stderr.split("\n").at(-1) || (error instanceof Error ? error.message : String(error));
    throw new Error(reason);
  }
}

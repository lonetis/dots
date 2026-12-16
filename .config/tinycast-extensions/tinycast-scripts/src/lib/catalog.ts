import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, extname, join } from "node:path";
import { parseHeader, type ScriptHeader } from "./header";

export interface Script {
  /** The file name, unique within the folder; also keys the argument history. */
  id: string;
  path: string;
  title: string;
  header: ScriptHeader;
  executable: boolean;
  /** Problems that keep the script from running: header errors or a missing executable bit. */
  errors: string[];
}

export interface Catalog {
  scripts: Script[];
  error?: string;
}

/** The header is at the top, so a large file (a compiled binary) needn't be read whole. */
const headerBytes = 64 * 1024;

export function expandHome(path: string): string {
  return path === "~" || path.startsWith("~/") ? join(homedir(), path.slice(1)) : path;
}

/**
 * Lists the scripts of a folder: every visible file that is executable or carries a header tag, so
 * a README next to the scripts stays out.
 */
export function scanScripts(directory: string): Catalog {
  let names: string[];
  try {
    names = readdirSync(directory);
  } catch (error) {
    return { scripts: [], error: `Can't read ${directory}: ${errorMessage(error)}` };
  }

  const scripts: Script[] = [];
  for (const name of names) {
    if (name.startsWith(".")) {
      continue;
    }
    const script = loadScript(join(directory, name), name);
    if (script && (script.executable || script.header.hasTags)) {
      scripts.push(script);
    }
  }
  scripts.sort((a, b) => a.title.localeCompare(b.title));
  return { scripts };
}

function loadScript(path: string, name: string): Script | undefined {
  let stats;
  try {
    stats = statSync(path);
  } catch {
    // Deleted between readdir and stat, or a dangling symlink: not a script.
    return undefined;
  }
  if (!stats.isFile()) {
    return undefined;
  }

  const executable = typeof stats.mode !== "number" || (stats.mode & 0o111) !== 0;

  let header: ScriptHeader;
  try {
    header = parseHeader(readStart(path));
  } catch (error) {
    header = { output: "view", arguments: [], hasTags: true, errors: [`can't read the file: ${errorMessage(error)}`] };
  }
  const errors = [...header.errors];
  if (!executable) {
    errors.push(`not executable: run chmod +x ${basename(path)}`);
  }
  return {
    id: name,
    path,
    title: header.title ?? basename(name, extname(name)),
    header,
    executable,
    errors,
  };
}

function readStart(path: string): string {
  const descriptor = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(headerBytes);
    const length = readSync(descriptor, buffer, 0, headerBytes, 0);
    return buffer.subarray(0, length).toString("utf8");
  } finally {
    closeSync(descriptor);
  }
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

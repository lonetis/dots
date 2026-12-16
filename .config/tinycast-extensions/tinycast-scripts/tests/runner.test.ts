import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseProcessTable, processTree, runScript } from "../src/lib/runner";

describe("parseProcessTable", () => {
  it("reads pid and parent pid per line and skips anything else", () => {
    expect(parseProcessTable("    1     0\n  412     1\n\nPID PPID\n 9000   412\n")).toEqual([
      { pid: 1, ppid: 0 },
      { pid: 412, ppid: 1 },
      { pid: 9000, ppid: 412 },
    ]);
  });
});

describe("processTree", () => {
  const table = [
    { pid: 0, ppid: 0 },
    { pid: 1, ppid: 0 },
    { pid: 10, ppid: 1 },
    { pid: 11, ppid: 10 },
    { pid: 12, ppid: 11 },
    { pid: 13, ppid: 10 },
    { pid: 20, ppid: 1 },
  ];

  it("lists the descendants, each child before its parent, and the process last", () => {
    expect(processTree(table, 10)).toEqual([12, 11, 13, 10]);
  });

  it("is empty for a process that isn't running", () => {
    expect(processTree(table, 99)).toEqual([]);
  });
});

describe("runScript", () => {
  let directory: string | undefined;
  const leftovers: number[] = [];

  afterEach(() => {
    for (const pid of leftovers.splice(0)) {
      if (isRunning(pid)) process.kill(pid, "SIGKILL");
    }
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  /** Runs a bash script until it prints a pid, then stops it and waits for its end. */
  async function runAndStop(
    body: string,
  ): Promise<{ pid: number; output: string; signal: string | null; stoppedFor: number }> {
    directory = mkdtempSync(join(tmpdir(), "tinycast-scripts-"));
    const path = join(directory, "script.sh");
    writeFileSync(path, `#!/bin/bash\n${body}\n`);
    chmodSync(path, 0o755);

    let output = "";
    return new Promise((resolve, reject) => {
      let pid: number | undefined;
      let stoppedAt = 0;
      const running = runScript(path, [], {
        onOutput: (chunk) => {
          output += chunk;
          const match = /^(\d+)$/m.exec(output);
          if (pid === undefined && match) {
            pid = Number(match[1]);
            leftovers.push(pid);
            stoppedAt = Date.now();
            running.stop();
          }
        },
        onExit: (_code, signal) => resolve({ pid: pid ?? 0, output, signal, stoppedFor: Date.now() - stoppedAt }),
        onError: reject,
      });
    });
  }

  it("stops the script together with the command it waits for", async () => {
    const { pid, output, signal } = await runAndStop("sh -c 'echo $$; exec sleep 30'\necho after");
    expect(signal).toBe("SIGINT");
    expect(output).not.toContain("after");
    expect(isRunning(pid)).toBe(false);
  });

  it("leaves background jobs running, as ⌃C in a terminal does", async () => {
    const { pid, signal } = await runAndStop('sleep 30 >/dev/null 2>&1 &\nsh -c "echo $!; exec sleep 30"');
    expect(signal).toBe("SIGINT");
    expect(isRunning(pid)).toBe(true);
  });

  // The trap comes before the pid, so SIGINT can't arrive before the script handles it. Stop's
  // grace of 2 seconds makes this test take that long.
  it("sends SIGTERM when the script outlives SIGINT", { timeout: 10_000 }, async () => {
    const { pid, output, signal, stoppedFor } = await runAndStop(
      "trap 'echo int' INT\necho $$\nwhile :; do sleep 0.1; done",
    );
    expect(signal).toBe("SIGTERM");
    expect(output).toContain("int");
    expect(stoppedFor).toBeGreaterThanOrEqual(1_900);
    expect(isRunning(pid)).toBe(false);
  });
});

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

import { Action, ActionPanel, closeMainWindow, Color, Detail, Icon, Keyboard, popToRoot, showHUD } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import type { Script } from "../lib/catalog";
import { argumentTitle } from "../lib/describe";
import { openInEditor } from "../lib/editor";
import {
  appendLimited,
  cleanOutput,
  codeBlock,
  commandLine,
  displayValue,
  formatDuration,
  lastLine,
  outputLimit,
} from "../lib/output";
import { runScript, type RunningScript } from "../lib/runner";

type Status =
  | { state: "running" }
  | { state: "exited"; code: number }
  | { state: "killed"; signal: string | null }
  | { state: "failed"; message: string };

/** Output is rendered at most this often while it streams, so a chatty script doesn't flood the UI. */
const renderInterval = 80;

/** Runs the script once mounted and on every Run Again, streaming its output. */
export function OutputView(props: {
  script: Script;
  values: string[];
  remember: (script: Script, values: string[]) => void;
}) {
  const { script, values, remember } = props;
  const [run, setRun] = useState(0);
  const [output, setOutput] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [status, setStatus] = useState<Status>({ state: "running" });
  const [startedAt, setStartedAt] = useState(Date.now);
  const [endedAt, setEndedAt] = useState<number>();
  const [now, setNow] = useState(Date.now);
  const running = useRef<RunningScript | undefined>(undefined);

  useEffect(() => {
    remember(script, values);
    // Leaving the view doesn't stop the script. After Escape it reports how it ended in a HUD.
    // Hiding Tinycast's window ends the whole command: the script still runs to its end, but
    // nothing is left to report it.
    let mounted = true;
    let buffer = "";
    let cut = false;
    let renderTimer: ReturnType<typeof setTimeout> | undefined;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const render = () => {
      renderTimer = undefined;
      setOutput(buffer);
      setTruncated(cut);
    };
    const finish = (next: Status) => {
      clearTimeout(renderTimer);
      clearInterval(clock);
      if (!mounted) {
        void reportInHUD(script, next, cleanOutput(buffer));
        return;
      }
      render();
      setEndedAt(Date.now());
      setStatus(next);
    };

    setOutput("");
    setTruncated(false);
    setStatus({ state: "running" });
    setStartedAt(Date.now());
    setEndedAt(undefined);

    running.current = runScript(script.path, values, {
      onOutput: (chunk) => {
        const appended = appendLimited(buffer, chunk);
        buffer = appended.output;
        cut ||= appended.truncated;
        if (mounted) renderTimer ??= setTimeout(render, renderInterval);
      },
      onExit: (code, signal) => finish(code === null ? { state: "killed", signal } : { state: "exited", code }),
      onError: (message) => finish({ state: "failed", message }),
    });

    return () => {
      mounted = false;
      clearTimeout(renderTimer);
      clearInterval(clock);
    };
  }, [run]);

  const text = cleanOutput(output);
  const isRunning = status.state === "running";

  useEffect(() => {
    if (script.header.output === "hud" && status.state === "exited" && status.code === 0) {
      void closeWithHUD(lastLine(text) ?? `${script.title} finished`);
    }
  }, [status]);

  return (
    <Detail
      navigationTitle={script.title}
      isLoading={isRunning}
      markdown={markdown(text, status, truncated)}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.TagList title="Status">
            <Detail.Metadata.TagList.Item {...statusTag(status)} />
          </Detail.Metadata.TagList>
          <Detail.Metadata.Label
            title="Duration"
            text={formatDuration((endedAt ?? Math.max(now, startedAt)) - startedAt)}
          />
          {script.header.arguments.length > 0 && <Detail.Metadata.Separator />}
          {script.header.arguments.map((argument, index) => (
            <Detail.Metadata.Label
              key={argument.name}
              title={argumentTitle(argument)}
              text={displayValue(argument, values[index] ?? "")}
            />
          ))}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Script" text={script.id} />
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Output" content={text} />
          {isRunning ? (
            <Action
              title="Stop Script"
              icon={Icon.Stop}
              style={Action.Style.Destructive}
              shortcut={{ modifiers: ["ctrl"], key: "c" }}
              onAction={() => running.current?.stop()}
            />
          ) : null}
          <Action
            title="Run Again"
            icon={Icon.Repeat}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={() => {
              running.current?.stop();
              setRun((count) => count + 1);
            }}
          />
          <Action.CopyToClipboard
            title="Copy Command"
            content={commandLine(script.path, script.header.arguments, values)}
            shortcut={Keyboard.Shortcut.Common.CopyName}
          />
          <Action
            title="Edit Script"
            icon={Icon.Pencil}
            shortcut={Keyboard.Shortcut.Common.Edit}
            onAction={() => openInEditor(script.path)}
          />
        </ActionPanel>
      }
    />
  );
}

/** How a run that outlived its view ended. A stopped run was stopped on purpose, so it stays quiet. */
async function reportInHUD(script: Script, status: Status, text: string) {
  const last = lastLine(text);
  if (status.state === "exited" && status.code === 0) {
    await showHUD(script.header.output === "hud" && last ? last : `${script.title} finished`);
  } else if (status.state === "exited") {
    await showHUD(`${script.title} failed with exit code ${status.code}${last ? `: ${last}` : ""}`);
  } else if (status.state === "failed") {
    await showHUD(`${script.title} couldn't start: ${status.message}`);
  }
}

/** Unlike Raycast's, Tinycast's showHUD leaves the window open, so it is closed explicitly. */
async function closeWithHUD(message: string) {
  await showHUD(message);
  await closeMainWindow();
  await popToRoot({ clearSearchBar: true });
}

function markdown(text: string, status: Status, truncated: boolean): string {
  const parts: string[] = [];
  if (status.state === "failed") {
    parts.push(`**Couldn't start the script:** ${status.message}`);
  }
  if (truncated) {
    parts.push(`_Only the last ${outputLimit.toLocaleString("en-US")} characters of the output are shown._`);
  }
  if (text.trim()) {
    parts.push(codeBlock(text));
  } else if (status.state === "running") {
    parts.push("_Waiting for output…_");
  } else if (status.state !== "failed") {
    parts.push("_No output_");
  }
  return parts.join("\n\n");
}

function statusTag(status: Status): { text: string; color: Color } {
  switch (status.state) {
    case "running":
      return { text: "Running", color: Color.Blue };
    case "exited":
      return status.code === 0
        ? { text: "Succeeded", color: Color.Green }
        : { text: `Failed with exit code ${status.code}`, color: Color.Red };
    case "killed":
      return { text: status.signal ? `Stopped (${status.signal})` : "Stopped", color: Color.Orange };
    case "failed":
      return { text: "Couldn't start", color: Color.Red };
  }
}

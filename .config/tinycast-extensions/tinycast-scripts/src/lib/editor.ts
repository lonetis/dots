import { getPreferenceValues, showToast, Toast } from "@raycast/api";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { errorMessage } from "./catalog";

const execFileAsync = promisify(execFile);

/**
 * Opens a script for editing. Never through `open <file>`: the default app of a .sh file can be
 * Terminal, which would run it instead.
 */
export async function openInEditor(path: string): Promise<void> {
  const { editor } = getPreferenceValues<Preferences>();
  const args = editor?.trim() ? ["-a", editor.trim(), path] : ["-t", path];
  try {
    await execFileAsync("open", args);
  } catch (error) {
    await showToast({ style: Toast.Style.Failure, title: "Couldn't open the script", message: errorMessage(error) });
  }
}

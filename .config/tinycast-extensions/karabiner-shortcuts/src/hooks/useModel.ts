import { environment, showToast, Toast } from "@raycast/api";
import { statSync } from "node:fs";
import { join } from "node:path";
import { useEffect } from "react";
import { expandHome, readConfigFile } from "../lib/config";
import { buildModel, groupingCacheKey } from "../lib/model";
import { errorMessage } from "../lib/text";
import type { AppIndex, ConfigError, Layout, Model } from "../lib/types";
import { countText } from "../lib/view";
import { launchStateStore, startRefresh, type LaunchState } from "./useLaunch";
import { readSettings } from "./preferences";
import { cache, createStore, useStore, type Store } from "./store";

// Reads karabiner.json and builds the model, with the family grouping from the Cache when the
// file, the settings and the apps are unchanged. The model is shared by every screen of the command
// and rebuilt when the background refresh changes the apps or the layout, or on ⌘R; the old rows stay
// on screen until the new model is there.

/** Why there is no model: the file's problem, or a crash while building from a file that was read fine. */
export type ModelError = ConfigError | { kind: "build-failed"; path: string; message: string };

/** Where the model is: being read and built, ready, or failed. */
export type ModelState =
  { status: "loading"; path: string } | { status: "ready"; model: Model } | { status: "error"; error: ModelError };

/** What useModel gives a screen. */
export interface ModelHandle {
  state: ModelState;
  /** Reads the file again and rebuilds, then confirms with a toast. */
  reload: () => void;
}

const groupingPrefix = "grouping:";
/** Points at the key last written, so a new grouping replaces the previous one instead of piling up. */
const currentGroupingKey = "grouping:current";

let store: Store<ModelState> | undefined;
/** What the shown model was built from: a refresh that changes either rebuilds it. */
let builtFrom: { apps: AppIndex; layout: Layout } | undefined;
let pending: ReturnType<typeof setTimeout> | undefined;
let warned = false;
let stamp: string | undefined;

/**
 * The model of karabiner.json, shared by every screen, and the ⌘R reload. It starts the launch
 * refresh itself, since a first launch without cached apps builds only once that refresh arrives.
 */
export function useModel(): ModelHandle {
  const state = useStore(modelStateStore());
  useEffect(startRefresh, []);
  return { state, reload };
}

/**
 * The module-level store. It is created on the first render: when the launch info and the cached
 * grouping are at hand, the model is built right away (a few milliseconds), so the first frame has
 * rows; otherwise the loading view shows while it is built.
 */
function modelStateStore(): Store<ModelState> {
  if (store) return store;
  const launch = launchStateStore();
  store = createStore<ModelState>({ status: "loading", path: expandHome(readSettings().configPath) });
  // A launch that isn't ready yet (no cached apps) builds once its refresh arrives.
  launch.subscribe(() => onLaunchChange(launch.get()));
  const state = launch.get();
  if (state.ready) build(state, "launch", true);
  return store;
}

function onLaunchChange(state: LaunchState): void {
  if (!state.ready) return;
  if (!builtFrom) {
    if (!pending) schedule("launch");
    return;
  }
  if (state.launch.apps !== builtFrom.apps || state.layout !== builtFrom.layout) schedule("refresh");
}

function reload(): void {
  schedule("reload");
}

/** Builds after the current render, so the loading view or the old rows are on screen meanwhile. */
function schedule(reason: "launch" | "refresh" | "reload"): void {
  clearTimeout(pending);
  pending = setTimeout(() => {
    pending = undefined;
    build(launchStateStore().get(), reason);
  }, 0);
}

/**
 * Reads the file and builds the model. With `onlyIfCached`, a build that would have to group anew
 * (a few hundred milliseconds) is scheduled instead, so the first render shows the loading view
 * meanwhile; the error view and a cached grouping need no wait.
 */
function build(launch: LaunchState, reason: "launch" | "refresh" | "reload", onlyIfCached = false): void {
  const modelStore = modelStateStore();
  try {
    const settings = readSettings();
    const file = readConfigFile(settings.configPath);
    if (!file.ok) {
      builtFrom = { apps: launch.launch.apps, layout: launch.layout };
      modelStore.set({ status: "error", error: file.error });
      if (reason === "reload") void failed(errorTitle(file.error), errorDescription(file.error));
      return;
    }
    const input = {
      file: file.value,
      profileName: settings.profile,
      layout: launch.layout,
      apps: launch.launch.apps,
      groupFamilies: settings.groupFamilies,
      buildStamp: buildStamp(),
    };
    const key = groupingCacheKey(input);
    const cached = cache.get(groupingPrefix + key);
    if (onlyIfCached && cached === undefined) {
      schedule(reason);
      return;
    }
    builtFrom = { apps: launch.launch.apps, layout: launch.layout };
    const result = buildModel({ ...input, cachedGrouping: cached });
    if (!result.ok) {
      modelStore.set({ status: "error", error: result.error });
      if (reason === "reload") void failed(errorTitle(result.error), errorDescription(result.error));
      return;
    }
    const { model, grouping } = result.value;
    if (grouping !== cached) storeGrouping(key, grouping);
    modelStore.set({ status: "ready", model });
    if (reason === "reload") {
      void showToast({ style: Toast.Style.Success, title: reloadedTitle(model) });
    } else if (!warned && model.warnings.length > 0) {
      warned = true;
      // The first build can run during the first render; the toast waits until it is done.
      setTimeout(() => void warn(model), 0);
    }
  } catch (error) {
    // A bug in a heuristic must not take the whole command down; the error view offers Reload.
    console.error(error);
    const failure: ModelError = {
      kind: "build-failed",
      path: expandHome(readSettings().configPath),
      message: errorMessage(error),
    };
    modelStore.set({ status: "error", error: failure });
    if (reason === "reload") void failed(errorTitle(failure), errorDescription(failure));
  }
}

/**
 * When the installed extension was built: every build writes its package.json next to the assets
 * folder, so a rebuilt extension never reuses a grouping cached by the code before it. Without it,
 * only the file, the settings and the apps key the grouping.
 */
function buildStamp(): string {
  if (stamp === undefined) {
    try {
      stamp = String(statSync(join(environment.assetsPath, "..", "package.json")).mtimeMs);
    } catch (error) {
      console.error(`Couldn't read the extension's build time: ${errorMessage(error)}`);
      stamp = "unknown";
    }
  }
  return stamp;
}

/** Stores the grouping under its key and drops the one stored before it. */
function storeGrouping(key: string, grouping: string): void {
  try {
    const previous = cache.get(currentGroupingKey);
    if (previous && previous !== key) cache.remove(groupingPrefix + previous);
    cache.set(groupingPrefix + key, grouping);
    cache.set(currentGroupingKey, key);
  } catch (error) {
    // The cache only makes the next launch faster.
    console.error(`Couldn't cache the grouping: ${errorMessage(error)}`);
  }
}

/** The toast after ⌘R: "Reloaded: 296 shortcuts", "Reloaded: 1 shortcut". */
export function reloadedTitle(model: Pick<Model, "bindings">): string {
  return `Reloaded: ${countText(model.bindings.length, "shortcut")}`;
}

/** The headline of a config error or a failed build, as the error view shows it. */
export function errorTitle(error: ModelError): string {
  switch (error.kind) {
    case "build-failed":
      return "Couldn't build the shortcuts";
    case "unreadable":
      return "Can't read karabiner.json";
    case "invalid-json":
      return "karabiner.json isn't valid JSON";
    case "no-profiles":
      return "No profiles in karabiner.json";
    case "no-such-profile":
      return `No profile named “${error.name}”`;
    case "empty":
      return `No shortcuts in “${error.profile}”`;
  }
}

/** The explanation below the headline: the path, the parser's message, the profiles there are. */
export function errorDescription(error: ModelError): string {
  switch (error.kind) {
    case "build-failed":
      // The file was read fine, so the likeliest culprit is the family grouping, which can be turned off.
      return `${error.path}: ${error.message}. Reload, or turn off Grouping in the preferences.`;
    case "unreadable":
      return `${error.path}: ${error.message}. Set the path in the preferences.`;
    case "invalid-json": {
      const where =
        error.line !== undefined
          ? ` (line ${error.line}${error.column !== undefined ? `, column ${error.column}` : ""})`
          : "";
      return `${error.path}${where}: ${error.message}`;
    }
    case "no-profiles":
      return `${error.path} has no profiles.`;
    case "no-such-profile":
      return `Profiles: ${error.available.join(", ") || "none"}. Change the Profile preference.`;
    case "empty":
      return `The profile has no rules, function keys or simple modifications. ${error.path}`;
  }
}

/** One toast for what extraction skipped, or for the profile shown because none is selected. */
async function warn(model: Model): Promise<void> {
  const [first, ...rest] = model.warnings;
  await showToast({
    // The profile notice alone is information, not a problem.
    style: model.profileFallback && rest.length === 0 ? Toast.Style.Success : Toast.Style.Failure,
    title: first,
    message: rest.length > 0 ? rest.join(" ") : undefined,
  });
}

async function failed(title: string, message: string): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message });
}

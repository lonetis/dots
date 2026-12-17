import { getApplications, getFrontmostApplication } from "@raycast/api";
import { execFile } from "node:child_process";
import { useEffect } from "react";
import { appIndex } from "../lib/apps";
import { layoutFromInputSource } from "../lib/keys";
import { errorMessage } from "../lib/text";
import type { AppIndex, AppInfo, FrontApp, LaunchInfo, Layout } from "../lib/types";
import { readSettings } from "./preferences";
import { cache, createStore, useStore, type Store } from "./store";

// What the command knows about the Mac when it opens: the app in front, the installed
// apps and the keyboard layout. Apps and layout come from the Cache at once and are refreshed in the
// background; the model rebuilds when the refresh changes them.

/** The launch info every screen shares, and whether the model can be built from it yet. */
export interface LaunchState {
  launch: LaunchInfo;
  layout: Layout;
  /** False until both the apps and the layout are known, from the Cache or from their first refresh. */
  ready: boolean;
}

const appsKey = "apps:v1";
const layoutKey = "layout:v1";

/** `defaults` answers in a few milliseconds; a hung one must not keep the layout unknown for long. */
const defaultsTimeoutMs = 3000;

let store: Store<LaunchState> | undefined;
let started = false;
/** Whether the apps and the layout have their first value, from the Cache or a finished refresh. */
let appsKnown = false;
let layoutKnown = false;

/**
 * The launch info for every screen of the command: the front app (read once), the installed apps and
 * the layout, with `ready` once the model can be built from them.
 */
export function useLaunch(): LaunchState {
  const launchStore = launchStateStore();
  useEffect(startRefresh, []);
  return useStore(launchStore);
}

/** The module-level store, created on first use from the Cache so the first render has it. */
export function launchStateStore(): Store<LaunchState> {
  if (!store) {
    const apps = cachedApps();
    const layout = fixedLayout() ?? cachedLayout();
    appsKnown = apps !== undefined;
    layoutKnown = layout !== undefined;
    store = createStore<LaunchState>({
      launch: { apps: appIndex(apps ?? []) },
      layout: layout ?? "us",
      ready: appsKnown && layoutKnown,
    });
  }
  return store;
}

/** Starts the background reads once per command; later screens find them running or done. */
export function startRefresh(): void {
  if (started) return;
  started = true;
  void refreshFront();
  void refreshApps();
  void refreshLayout();
}

async function refreshFront(): Promise<void> {
  try {
    const app = await getFrontmostApplication();
    update({ front: { name: app.name, bundleId: app.bundleId, path: app.path } });
  } catch (error) {
    // Without it, In front stays hidden and app-specific bindings switch apps or refuse: still correct.
    console.error(`Couldn't read the frontmost app: ${errorMessage(error)}`);
  }
}

async function refreshApps(): Promise<void> {
  try {
    const apps: AppInfo[] = (await getApplications()).map((app) => ({
      name: app.name,
      path: app.path,
      bundleId: app.bundleId,
    }));
    const text = JSON.stringify(apps);
    const changed = !appsKnown || text !== cache.get(appsKey);
    appsKnown = true;
    if (!changed) return;
    cache.set(appsKey, text);
    update({ apps: appIndex(apps) });
  } catch (error) {
    console.error(`Couldn't list the installed apps: ${errorMessage(error)}`);
    // Build without app names rather than never: they only improve icons, casing and families.
    appsKnown = true;
    update({});
  }
}

async function refreshLayout(): Promise<void> {
  if (fixedLayout()) return;
  try {
    const layout = layoutFromInputSource(await currentInputSource());
    layoutKnown = true;
    cache.set(layoutKey, layout);
    update({ layout });
  } catch (error) {
    console.error(`Couldn't read the keyboard layout: ${errorMessage(error)}`);
    // US labels name the keys by the positions Karabiner's key codes are named after.
    layoutKnown = true;
    update({});
  }
}

/** Applies a refresh, notifying the screens only when something changed. */
function update(change: { front?: FrontApp; apps?: AppIndex; layout?: Layout }): void {
  const launchStore = launchStateStore();
  const state = launchStore.get();
  const layout = change.layout ?? state.layout;
  const ready = appsKnown && layoutKnown;
  if (!change.front && !change.apps && layout === state.layout && ready === state.ready) return;
  const launch: LaunchInfo = {
    ...state.launch,
    ...(change.front ? { front: change.front } : {}),
    ...(change.apps ? { apps: change.apps } : {}),
  };
  launchStore.set({ launch, layout, ready });
}

/** The Key Labels preference, when it names a layout. */
function fixedLayout(): Layout | undefined {
  const { keyLabels } = readSettings();
  return keyLabels === "auto" ? undefined : keyLabels;
}

function cachedLayout(): Layout | undefined {
  const value = cache.get(layoutKey);
  return value === "de" || value === "us" ? value : undefined;
}

function cachedApps(): AppInfo[] | undefined {
  const text = cache.get(appsKey);
  if (!text) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    if (!Array.isArray(value)) return undefined;
    return value.filter(
      (app): app is AppInfo =>
        typeof app === "object" &&
        app !== null &&
        typeof app.name === "string" &&
        typeof app.path === "string" &&
        (app.bundleId === undefined || typeof app.bundleId === "string"),
    );
  } catch {
    return undefined;
  }
}

/** The ID of the current keyboard layout, such as "com.apple.keylayout.German". */
function currentInputSource(): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      "/usr/bin/defaults",
      ["read", "com.apple.HIToolbox", "AppleCurrentKeyboardLayoutInputSourceID"],
      { timeout: defaultsTimeoutMs },
      (error, stdout) => (error ? reject(error) : resolve(String(stdout).trim())),
    );
  });
}

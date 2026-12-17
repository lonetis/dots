// A stand-in for @raycast/api, for tests that call components as plain functions: every component
// is a marked function the tests read the props of, icons and colors are their names, and the
// functions with effects do nothing. Use it with vi.mock("@raycast/api", () => import("./fixtures/raycast")).

import { isValidElement, type ReactElement } from "react";

/** A Raycast component as the tests see it: a function that renders nothing, named for the tree walk. */
export interface HostComponent {
  (): null;
  hostName: string;
}

function host<T extends object>(name: string, members: T = {} as T): HostComponent & T {
  return Object.assign((): null => null, { hostName: name }, members);
}

/** Whether a component is one of these stand-ins rather than one of the extension's. */
function isHost(type: unknown): type is HostComponent {
  return typeof type === "function" && typeof (type as Partial<HostComponent>).hostName === "string";
}

/** A Raycast element of a rendered tree: which component, with its props. */
export interface HostElement {
  name: string;
  props: Record<string, unknown>;
}

/**
 * The Raycast elements of a tree with the given names, in order, found by calling the extension's
 * own components on the way down (which works for those without hooks) and looking into children.
 */
export function hostElements(node: unknown, names: readonly string[]): HostElement[] {
  if (Array.isArray(node)) return node.flatMap((child) => hostElements(child, names));
  if (!isValidElement<Record<string, unknown>>(node as object | null | undefined)) return [];
  const { type, props } = node as ReactElement<Record<string, unknown>>;
  if (isHost(type)) {
    return names.includes(type.hostName) ? [{ name: type.hostName, props }] : hostElements(props.children, names);
  }
  if (typeof type === "function") return hostElements((type as (props: unknown) => unknown)(props), names);
  return hostElements(props.children, names);
}

const names = new Proxy({} as Record<string, string>, { get: (_, name) => String(name) });

export const Icon = names;
export const Color = names;
export const Toast = { Style: { Success: "SUCCESS", Failure: "FAILURE", Animated: "ANIMATED" } };
export const Alert = { ActionStyle: { Default: "DEFAULT", Destructive: "DESTRUCTIVE", Cancel: "CANCEL" } };

export const Action = host("Action", {
  Push: host("Action.Push"),
  Open: host("Action.Open"),
  ShowInFinder: host("Action.ShowInFinder"),
});
export const ActionPanel = host("ActionPanel", { Section: host("ActionPanel.Section") });
export const List = host("List", {
  Item: host("List.Item", {
    Detail: host("List.Item.Detail", {
      Metadata: host("List.Item.Detail.Metadata", {
        Label: host("List.Item.Detail.Metadata.Label"),
        Separator: host("List.Item.Detail.Metadata.Separator"),
        TagList: host("List.Item.Detail.Metadata.TagList", { Item: host("List.Item.Detail.Metadata.TagList.Item") }),
      }),
    }),
  }),
  Section: host("List.Section"),
  EmptyView: host("List.EmptyView"),
  Dropdown: host("List.Dropdown", { Item: host("List.Dropdown.Item"), Section: host("List.Dropdown.Section") }),
});

export class Cache {
  private values = new Map<string, string>();
  get(key: string): string | undefined {
    return this.values.get(key);
  }
  has(key: string): boolean {
    return this.values.has(key);
  }
  set(key: string, value: string): void {
    this.values.set(key, value);
  }
  remove(key: string): void {
    this.values.delete(key);
  }
}

export const LocalStorage = {
  allItems: async () => ({}),
  getItem: async () => undefined,
  setItem: async () => undefined,
};
export const Clipboard = { copy: async () => undefined };
export const environment = {
  supportPath: "/tmp/karabiner-shortcuts-tests",
  assetsPath: "/tmp/karabiner-shortcuts-tests",
};

const nothing = async () => undefined;
export const showToast = nothing;
export const confirmAlert = async () => false;
export const closeMainWindow = nothing;
export const popToRoot = nothing;
export const clearSearchBar = nothing;
export const open = nothing;
export const showInFinder = nothing;
export const openExtensionPreferences = nothing;
export const getApplications = async () => [];
export const getFrontmostApplication = async () => ({ name: "Finder", bundleId: "com.apple.finder", path: "/" });
export const getPreferenceValues = () => ({});

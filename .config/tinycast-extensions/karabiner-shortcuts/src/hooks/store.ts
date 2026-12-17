import { Cache } from "@raycast/api";
import { useLayoutEffect, useState, useSyncExternalStore } from "react";

// Tinycast renders each pushed screen as a sibling of the command's root, so React context from the
// root never reaches them. The launch info, the model, the stored state and the navigation stack live
// in small module-level stores instead: every screen subscribes, so a reload or a ⌘D in a pushed
// screen updates them all.

/** A value that screens subscribe to; set() notifies them when it changes. */
export interface Store<T> {
  get(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}

/** One Cache for the extension. Each command gets a snapshot when it starts and sees its own writes. */
export const cache = new Cache();

/** A store holding `initial`, which notifies its subscribers only when set() gets a different value. */
export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** The store's current value; the component renders again whenever it changes. */
export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

/** The screens on the navigation stack, bottom first: the command's own and every pushed one. */
const screenStack = createStore<readonly object[]>([]);

/**
 * Whether the calling screen is on top of the navigation stack. Tinycast serializes every screen of
 * the stack on each update, so a covered screen leaves out its rows' actions and details, which
 * can't be used until a pop uncovers it. A screen joins the stack when it mounts and leaves it when
 * it unmounts.
 */
export function useOnTop(): boolean {
  const [screen] = useState(() => ({}));
  // A layout effect, so the screen below a pop gets its actions back in the same update.
  useLayoutEffect(() => {
    screenStack.set([...screenStack.get(), screen]);
    return () => screenStack.set(screenStack.get().filter((other) => other !== screen));
  }, [screen]);
  return isOnTop(useStore(screenStack), screen);
}

/** Whether a screen is on top of the stack; one that hasn't joined it yet is being pushed, so it is. */
export function isOnTop(stack: readonly object[], screen: object): boolean {
  return !stack.includes(screen) || stack[stack.length - 1] === screen;
}

import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useEffect } from "react";
import { errorMessage } from "../lib/text";
import { cache, createStore, useStore, type Store } from "./store";

// What outlives the command: whether the detail pane is shown (the Cache, read synchronously so the
// first frame has it) and the value last triggered in each family (LocalStorage, loaded once). The
// dropdown filter is deliberately not stored, so a forgotten filter never hides a result.

/** The state that outlives the command, with the functions that change it. */
export interface StoredState {
  showingDetail: boolean;
  toggleDetail: () => void;
  /** Shows the detail pane and never hides it: a row's first action, which a mere click runs too. */
  showDetail: () => void;
  /** The value last triggered in each family, by family id; empty until LocalStorage has been read. */
  lastValues: ReadonlyMap<string, string>;
  /** Stores a family's last value, awaited by the trigger before the window closes and ends the JavaScript. */
  rememberValue: (familyId: string, value: string) => Promise<void>;
}

interface Stored {
  showingDetail: boolean;
  lastValues: ReadonlyMap<string, string>;
}

const detailKey = "detail";
const lastPrefix = "last:";

let store: Store<Stored> | undefined;
let loading = false;

/** The detail flag and the families' last values, shared by every screen of the command. */
export function useStoredState(): StoredState {
  const stored = useStore(storedStore());
  useEffect(loadLastValues, []);
  return { ...stored, toggleDetail, showDetail, rememberValue };
}

function storedStore(): Store<Stored> {
  // The detail pane starts hidden: the list column is narrow while it shows.
  store ??= createStore<Stored>({ showingDetail: cache.get(detailKey) === "1", lastValues: new Map() });
  return store;
}

function toggleDetail(): void {
  setDetail(!storedStore().get().showingDetail);
}

function showDetail(): void {
  setDetail(true);
}

function setDetail(showingDetail: boolean): void {
  const state = storedStore().get();
  if (state.showingDetail === showingDetail) return;
  cache.set(detailKey, showingDetail ? "1" : "0");
  storedStore().set({ ...state, showingDetail });
}

async function rememberValue(familyId: string, value: string): Promise<void> {
  await LocalStorage.setItem(lastPrefix + familyId, value);
  const state = storedStore().get();
  storedStore().set({ ...state, lastValues: new Map([...state.lastValues, [familyId, value]]) });
}

/** Reads every `last:` item once per command, so pushed screens find them without waiting. */
function loadLastValues(): void {
  if (loading) return;
  loading = true;
  LocalStorage.allItems()
    .then((items) => {
      const loaded = new Map<string, string>();
      for (const [key, value] of Object.entries(items)) {
        if (key.startsWith(lastPrefix) && typeof value === "string") loaded.set(key.slice(lastPrefix.length), value);
      }
      const state = storedStore().get();
      // A value remembered meanwhile is newer than the stored one.
      storedStore().set({ ...state, lastValues: new Map([...loaded, ...state.lastValues]) });
    })
    .catch((error) => {
      void showToast({
        style: Toast.Style.Failure,
        title: "Couldn't load the last used values",
        message: errorMessage(error),
      });
    });
}

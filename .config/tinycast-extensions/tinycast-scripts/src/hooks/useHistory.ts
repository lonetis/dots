import { LocalStorage, showToast, Toast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";
import { errorMessage, type Script } from "../lib/catalog";
import { rememberValues, type ArgumentHistory } from "../lib/options";

const keyPrefix = "history:";

export interface History {
  /** Each script's recently used values, by script id; empty until LocalStorage has been read. */
  histories: Record<string, ArgumentHistory>;
  isLoading: boolean;
  remember: (script: Script, values: string[]) => void;
}

/**
 * Loaded once when the command opens, so the argument steps pushed later have it at hand without
 * waiting for LocalStorage and reordering their options after the first render.
 */
export function useHistory(): History {
  const [histories, setHistories] = useState<Record<string, ArgumentHistory>>({});
  const [isLoading, setIsLoading] = useState(true);
  const current = useRef(histories);

  useEffect(() => {
    LocalStorage.allItems()
      .then((items) => {
        const loaded: Record<string, ArgumentHistory> = {};
        for (const [key, value] of Object.entries(items)) {
          if (key.startsWith(keyPrefix) && typeof value === "string") {
            const parsed = parseHistory(value);
            if (parsed) loaded[key.slice(keyPrefix.length)] = parsed;
            else console.error(`Dropping unreadable history ${key}: ${value}`);
          }
        }
        current.current = loaded;
        setHistories(loaded);
      })
      .catch((error) => showFailure("Couldn't load recent values", error))
      .finally(() => setIsLoading(false));
  }, []);

  const remember = useCallback((script: Script, values: string[]) => {
    if (script.header.arguments.length === 0) {
      return;
    }
    const updated = rememberValues(script.header.arguments, current.current[script.id] ?? {}, values);
    current.current = { ...current.current, [script.id]: updated };
    setHistories(current.current);
    LocalStorage.setItem(keyPrefix + script.id, JSON.stringify(updated)).catch((error) =>
      showFailure("Couldn't save recent values", error),
    );
  }, []);

  return { histories, isLoading, remember };
}

function parseHistory(text: string): ArgumentHistory | undefined {
  try {
    const value: unknown = JSON.parse(text);
    const valid =
      typeof value === "object" &&
      value !== null &&
      Object.values(value).every((list) => Array.isArray(list) && list.every((item) => typeof item === "string"));
    return valid ? (value as ArgumentHistory) : undefined;
  } catch {
    return undefined;
  }
}

function showFailure(title: string, error: unknown) {
  void showToast({ style: Toast.Style.Failure, title, message: errorMessage(error) });
}

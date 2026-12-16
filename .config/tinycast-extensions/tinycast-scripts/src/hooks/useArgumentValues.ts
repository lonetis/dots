import { useEffect, useState } from "react";
import { errorMessage, type Script } from "../lib/catalog";
import type { ScriptArgument, ScriptValue } from "../lib/header";
import { runValuesCommand } from "../lib/runner";
import { mergeValues, parseValuesOutput } from "../lib/values";

export interface ArgumentValues {
  values: ScriptValue[];
  isLoading: boolean;
  error?: string;
  reload: () => void;
}

/**
 * Values listed by `@values-from` commands, by script, argument and the values picked before it.
 * It lives as long as the command, which Tinycast ends when its window hides: every launch lists
 * afresh, while going back and forth between steps doesn't run a command again.
 */
const cache = new Map<string, ScriptValue[]>();

/** The values of an argument step: the listed ones, then those its `@values-from` command prints. */
export function useArgumentValues(script: Script, argument: ScriptArgument, previous: string[]): ArgumentValues {
  const command = argument.valuesCommand;
  const key = JSON.stringify([script.path, argument.name, command, previous]);
  const [fromCommand, setFromCommand] = useState<ScriptValue[]>(() => cache.get(key) ?? []);
  const [isLoading, setIsLoading] = useState(command !== undefined && !cache.has(key));
  const [error, setError] = useState<string>();
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (command === undefined || (reloads === 0 && cache.has(key))) {
      return;
    }
    let active = true;
    setIsLoading(true);
    setError(undefined);
    runValuesCommand(command, script.path, previous)
      .then((output) => {
        const values = parseValuesOutput(output);
        cache.set(key, values);
        if (active) setFromCommand(values);
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [key, reloads]);

  return {
    values: mergeValues(argument.values, fromCommand),
    isLoading,
    error,
    reload: () => setReloads((count) => count + 1),
  };
}

import { getPreferenceValues } from "@raycast/api";

/** The extension's preferences with their defaults filled in, whatever Tinycast stored. */
export interface Settings {
  configPath: string;
  /** Empty for the selected profile. */
  profile: string;
  keyLabels: "auto" | "de" | "us";
  groupFamilies: boolean;
  confirm: "risky" | "always" | "never";
}

/** The manifest default, for an empty preference. */
const defaultConfigPath = "~/.config/karabiner/karabiner.json";

/**
 * The preferences, read afresh on every call since reading them is cheap. Empty text fields and
 * unknown dropdown values fall back to the manifest's defaults.
 */
export function readSettings(): Settings {
  const values = getPreferenceValues<Preferences>();
  const keyLabels = values.keyLabels === "de" || values.keyLabels === "us" ? values.keyLabels : "auto";
  const confirm = values.confirm === "always" || values.confirm === "never" ? values.confirm : "risky";
  return {
    configPath: values.configPath?.trim() || defaultConfigPath,
    profile: values.profile?.trim() ?? "",
    keyLabels,
    groupFamilies: values.groupFamilies !== false,
    confirm,
  };
}

/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Karabiner Config - The karabiner.json to read. Supports ~ for the home directory. It is only ever read. */
  "configPath": string,
  /** Profile - The profile to show. Empty: the selected profile. */
  "profile"?: string,
  /** Key Labels - Which keyboard's labels to show for the keys. */
  "keyLabels": "auto" | "de" | "us",
  /** Grouping - Show shortcuts that do the same for different apps, workspaces or values as one row with a placeholder. */
  "groupFamilies": boolean,
  /** Ask Before Triggering - When to ask before a shortcut is triggered. */
  "confirm": "risky" | "always" | "never"
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `search-shortcuts` command */
  export type SearchShortcuts = ExtensionPreferences & {}
  /** Preferences accessible in the `keyboard-map` command */
  export type KeyboardMap = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `search-shortcuts` command */
  export type SearchShortcuts = {}
  /** Arguments passed to the `keyboard-map` command */
  export type KeyboardMap = {}
}


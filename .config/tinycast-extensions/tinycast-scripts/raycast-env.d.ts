/// <reference types="@raycast/api">

/* 🚧 🚧 🚧
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 * 🚧 🚧 🚧 */

/* eslint-disable @typescript-eslint/ban-types */

type ExtensionPreferences = {
  /** Scripts Folder - The folder whose scripts are listed. Supports ~ for the home directory. */
  "scriptsDirectory": string,
  /** Editor - The app that Edit Script opens scripts in, by name or path as `open -a` takes it. Empty: the default text editor. */
  "editor"?: string
}

/** Preferences accessible in all the extension's commands */
declare type Preferences = ExtensionPreferences

declare namespace Preferences {
  /** Preferences accessible in the `run-script` command */
  export type RunScript = ExtensionPreferences & {}
}

declare namespace Arguments {
  /** Arguments passed to the `run-script` command */
  export type RunScript = {}
}


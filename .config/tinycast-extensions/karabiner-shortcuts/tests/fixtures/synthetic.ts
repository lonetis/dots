import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { appIndex } from "../../src/lib/apps";
import { buildModel, type BuildInput, type BuildOutput } from "../../src/lib/model";
import type {
  AppIndex,
  AppInfo,
  Condition,
  ConfigFile,
  Device,
  KarabinerConfig,
  Manipulator,
  Model,
  Profile,
  Rule,
  SimpleModification,
  ToEvent,
} from "../../src/lib/types";

// Builders for synthetic karabiner.json configs, shared by every test. The frozen fixture is the
// live config; the variants below change it the way the grouping stress tests do, and
// the small builders write configs from compact specs.

const fixturePath = fileURLToPath(new URL("karabiner.json", import.meta.url));

/** The modifiers the fixture's Hyper key (caps lock) produces. */
export const hyperModifiers = ["right_command", "right_option", "right_control", "right_shift"];

// ---------------------------------------------------------------------------------------------
// The fixture
// ---------------------------------------------------------------------------------------------

/** The frozen fixture's text, as readConfigFile would return it. */
export function fixtureText(): string {
  return readFileSync(fixturePath, "utf8");
}

/** A fresh copy of the fixture, safe to change. */
export function loadFixture(): KarabinerConfig {
  return JSON.parse(fixtureText()) as KarabinerConfig;
}

/** The selected profile of a config, else its first one. */
export function selectedProfile(config: KarabinerConfig): Profile {
  const profiles = config.profiles ?? [];
  const profile = profiles.find((p) => p.selected) ?? profiles[0];
  if (!profile) throw new Error("the config has no profiles");
  return profile;
}

/** The rules of the selected profile; changing the array changes the config. */
export function rulesOf(config: KarabinerConfig): Rule[] {
  const profile = selectedProfile(config);
  profile.complex_modifications ??= {};
  profile.complex_modifications.rules ??= [];
  return profile.complex_modifications.rules;
}

/** The rule with this description; throws when there is none, so a drifting fixture fails loudly. */
export function ruleNamed(config: KarabinerConfig, description: string): Rule {
  const rule = rulesOf(config).find((r) => r.description === description);
  if (!rule) throw new Error(`no rule “${description}”`);
  return rule;
}

/**
 * The apps the fixture's bindings name (the app families' apps from karabiner-config's apps.json,
 * OmniWM, UTM, Tinycast, System Settings and the like), as getApplications() would list them.
 * Zoom's app is zoom.us.app, so "Zoom" is no installed app, as on the real machine.
 */
export const fixtureApps: AppInfo[] = [
  ["Activity Monitor", "com.apple.ActivityMonitor"],
  ["Microsoft Excel", "com.microsoft.Excel"],
  ["Burp Suite", "com.install4j.6592-1155-2163-3973.70"],
  ["Visual Studio Code", "com.microsoft.VSCode"],
  ["Rex", "com.superlogical.rex"],
  ["Finder", "com.apple.finder"],
  ["Firefox", "org.mozilla.firefox"],
  ["Google Chrome", "com.google.Chrome"],
  ["ChatGPT", "com.openai.codex"],
  ["Calendar", "com.apple.iCal"],
  ["Claude", "com.anthropic.claudefordesktop"],
  ["Mail", "com.apple.mail"],
  ["Notes", "com.apple.Notes"],
  ["zoom.us", "us.zoom.xos"],
  ["Microsoft PowerPoint", "com.microsoft.Powerpoint"],
  ["Reminders", "com.apple.reminders"],
  ["Slack", "com.tinyspeck.slackmacgap"],
  ["Ghostty", "com.mitchellh.ghostty"],
  ["UTM", "com.utmapp.UTM"],
  ["Microsoft Word", "com.microsoft.Word"],
  ["Preview", "com.apple.Preview"],
  ["Safari", "com.apple.Safari"],
  ["Xcode", "com.apple.dt.Xcode"],
  ["Google Chrome Canary", "com.google.Chrome.canary"],
  ["Zotero", "org.zotero.zotero"],
  ["1Password", "com.1password.1password"],
  ["System Settings", "com.apple.systempreferences"],
  ["Mission Control", "com.apple.exposelauncher"],
  ["Screenshot", "com.apple.Screenshot"],
  ["OmniWM", "com.barut.OmniWM"],
  ["Tinycast", "com.abueammar.tinycast"],
].map(([name, bundleId]) => ({ name, bundleId, path: `/Applications/${name}.app` }));

/** A ConfigFile for parseConfig and buildModel: the config as JSON text (or the text itself). */
export function configFile(config: KarabinerConfig | string, path = "/tmp/karabiner.json"): ConfigFile {
  return { path, text: typeof config === "string" ? config : JSON.stringify(config) };
}

/** The fixture's apps as an index, built once: the installed apps of every test that needs some. */
export const fixtureIndex: AppIndex = appIndex(fixtureApps);

/** How tests build a model unless they say otherwise: German labels, the fixture's apps, grouping on. */
export const testInput: Omit<BuildInput, "file"> = {
  layout: "de",
  apps: fixtureIndex,
  groupFamilies: true,
  buildStamp: "test",
};

/** Builds a config as the extension does, with testInput and the overrides; throws when the build fails. */
export function buildOf(source: KarabinerConfig | string, overrides: Partial<BuildInput> = {}): BuildOutput {
  const result = buildModel({ ...testInput, file: configFile(source), ...overrides });
  if (!result.ok) throw new Error(`buildModel failed: ${JSON.stringify(result.error)}`);
  return result.value;
}

/** The model of a config, built as buildOf builds it. */
export function modelOf(source: KarabinerConfig | string, overrides: Partial<BuildInput> = {}): Model {
  return buildOf(source, overrides).model;
}

// ---------------------------------------------------------------------------------------------
// Compact builders
// ---------------------------------------------------------------------------------------------

/** One manipulator, written compactly. */
export interface Spec {
  /** The key_code to press; "j+k" presses the keys together (from.simultaneous). */
  key: string;
  /** Mandatory modifiers; "hyper" stands for the four right-side modifiers of the fixture's Hyper. */
  mods?: string[];
  optional?: string[];
  /** Left out when undefined, as for an undescribed manipulator. */
  description?: string;
  /** `to`: one shell command. */
  shell?: string;
  /** `to`: key events written "left_command+m", modifiers first and the key last. */
  send?: string[];
  /** `to`: events as they are. */
  to?: ToEvent[];
  /** A frontmost_application_if condition on these bundle IDs, written as Karabiner's anchored regexes. */
  app?: string | string[];
  /** A variable_if condition: the layer variable must be 1. */
  layer?: string;
  conditions?: Condition[];
  /** Further manipulator fields: to_if_alone, to_if_held_down, parameters, … */
  extra?: Partial<Manipulator>;
}

/** Expands "hyper" in a modifier list. */
export function modifiers(names: string[]): string[] {
  return names.flatMap((name) => (name === "hyper" ? hyperModifiers : [name]));
}

/** A key event from "left_command+m": modifiers first, the key last. */
export function keyEvent(text: string): ToEvent {
  const parts = text.split("+");
  const key = parts.pop()!;
  return parts.length > 0 ? { key_code: key, modifiers: parts } : { key_code: key };
}

/** A frontmost_application_if condition on literal bundle IDs, as karabiner.ts writes it (`^com\.utmapp\.UTM$`). */
export function frontmostApp(...bundleIds: string[]): Condition {
  return {
    type: "frontmost_application_if",
    bundle_identifiers: bundleIds.map((id) => `^${id.replace(/\./g, "\\.")}$`),
  };
}

/** A variable_if condition. */
export function variableIf(name: string, value: unknown = 1): Condition {
  return { type: "variable_if", name, value };
}

/** Builds a manipulator from a Spec. */
export function manipulator(spec: Spec): Manipulator {
  const keys = spec.key.length > 1 && spec.key.includes("+") ? spec.key.split("+") : undefined;
  const from: Manipulator["from"] = keys
    ? { simultaneous: keys.map((key) => ({ key_code: key })) }
    : { key_code: spec.key };
  if (spec.mods || spec.optional) {
    from.modifiers = {
      ...(spec.mods ? { mandatory: modifiers(spec.mods) } : {}),
      ...(spec.optional ? { optional: spec.optional } : {}),
    };
  }
  const to: ToEvent[] = [
    ...(spec.shell !== undefined ? [{ shell_command: spec.shell }] : []),
    ...(spec.send ?? []).map(keyEvent),
    ...(spec.to ?? []),
  ];
  const conditions: Condition[] = [
    ...(spec.app ? [frontmostApp(...(Array.isArray(spec.app) ? spec.app : [spec.app]))] : []),
    ...(spec.layer ? [variableIf(spec.layer)] : []),
    ...(spec.conditions ?? []),
  ];
  return {
    type: "basic",
    from,
    ...(to.length > 0 ? { to } : {}),
    ...(spec.description !== undefined ? { description: spec.description } : {}),
    ...(conditions.length > 0 ? { conditions } : {}),
    ...spec.extra,
  };
}

/** A rule from specs (or ready manipulators). */
export function rule(description: string, specs: (Spec | Manipulator)[], extra: Partial<Rule> = {}): Rule {
  return { description, manipulators: specs.map((s) => ("type" in s ? s : manipulator(s))), ...extra };
}

/** A selected profile named "Default profile" with these rules. */
export function profile(rules: Rule[], extra: Partial<Profile> = {}): Profile {
  return { name: "Default profile", selected: true, complex_modifications: { rules }, ...extra };
}

/** A config with these profiles. */
export function config(...profiles: Profile[]): KarabinerConfig {
  return { profiles };
}

/** The fixture's Hyper rule: caps lock becomes right ⌘ with right ⌥⌃⇧, left modifiers optional. */
export function hyperRule(key = "caps_lock", outputs: string[] = hyperModifiers): Rule {
  const [first, ...rest] = outputs;
  return rule("hyper key", [
    {
      key,
      optional: ["left_command", "left_option", "left_control", "left_shift"],
      to: [{ key_code: first, modifiers: rest }],
      description: `${key.replace(/_/g, " ")} becomes hyper`,
    },
  ]);
}

/**
 * A simlayer as karabiner.ts writes it: for every binding the variable_if manipulator and its twin,
 * the simultaneous press of the trigger key and the binding's key that turns the layer on.
 */
export function simlayerRule(variable: string, triggerKey: string, specs: Spec[], thresholdMs = 300): Rule {
  const manipulators: Manipulator[] = [];
  for (const spec of specs) {
    const binding = manipulator({ ...spec, optional: spec.optional ?? ["any"], layer: variable });
    manipulators.push(binding);
  }
  for (const spec of specs) {
    const binding = manipulator({ ...spec, optional: undefined, layer: undefined });
    manipulators.push({
      type: "basic",
      from: {
        simultaneous: [{ key_code: triggerKey }, { key_code: spec.key }],
        simultaneous_options: {
          detect_key_down_uninterruptedly: true,
          key_down_order: "strict",
          key_up_order: "strict_inverse",
          key_up_when: "any",
          to_after_key_up: [{ set_variable: { name: variable, value: 0 } }],
        },
        modifiers: { optional: ["any"] },
      },
      to: [{ set_variable: { name: variable, value: 1 } }, ...(binding.to ?? [])],
      parameters: { "basic.simultaneous_threshold_milliseconds": thresholdMs },
      ...(spec.description !== undefined ? { description: spec.description } : {}),
    });
  }
  return { description: `Simlayer - ${variable}`, manipulators };
}

/**
 * A karabiner.ts `layer()`: the trigger manipulator (hold the key to turn the variable and `__layer`
 * on, undescribed, as karabiner.ts emits it), then the bindings, each with variable_if. With
 * `tapKey` the trigger also types that key when tapped.
 */
export function layerRule(variable: string, triggerKey: string, specs: Spec[], tapKey?: string): Rule {
  const trigger: Manipulator = {
    type: "basic",
    from: { key_code: triggerKey, modifiers: { optional: ["any"] } },
    to: [{ set_variable: { name: variable, value: 1 } }, { set_variable: { name: "__layer", value: 1 } }],
    to_after_key_up: [{ set_variable: { name: variable, value: 0 } }, { set_variable: { name: "__layer", value: 0 } }],
    ...(tapKey ? { to_if_alone: [{ key_code: tapKey }] } : {}),
    conditions: [
      { type: "variable_unless", name: variable, value: 1 },
      { type: "variable_unless", name: "__layer", value: 1 },
    ],
  };
  return {
    description: `Layer - ${variable}`,
    manipulators: [trigger, ...specs.map((spec) => manipulator({ ...spec, layer: variable }))],
  };
}

// ---------------------------------------------------------------------------------------------
// Stress variants of the fixture
// ---------------------------------------------------------------------------------------------

export type StressLetter = "A" | "B" | "C" | "D" | "E" | "F" | "G";

export interface StressVariant {
  title: string;
  /** Changes the config in place and returns the descriptions of the rules it touched. */
  apply(config: KarabinerConfig): string[];
}

/** A manipulator of the app management rule by key, for the focus (Hyper) or pull (Hyper ⌘) family. */
function appBinding(config: KarabinerConfig, key: string, pull = false): Manipulator {
  const wanted = modifiers(pull ? ["left_command", "hyper"] : ["hyper"])
    .sort()
    .join("+");
  const found = ruleNamed(config, "omniwm: app management").manipulators!.find(
    (m) => m.from?.key_code === key && [...(m.from.modifiers?.mandatory ?? [])].sort().join("+") === wanted,
  );
  if (!found) throw new Error(`no app binding on ${key}`);
  return found;
}

/** The fixture's focus or pull binding for Firefox, retold for another app and bundle ID. */
function appLike(config: KarabinerConfig, key: string, app: string, bundleId: string, pull = false): Manipulator {
  const model = appBinding(config, "f", pull);
  return {
    type: "basic",
    from: { key_code: key, modifiers: { mandatory: [...(model.from!.modifiers!.mandatory ?? [])] } },
    to: [{ shell_command: model.to![0].shell_command!.replaceAll("org.mozilla.firefox", bundleId) }],
    description: model.description!.replaceAll("Firefox", app),
  };
}

/** The OmniWM helper's environment prefix and path, as the fixture's app bindings write it. */
function helperPrefix(config: KarabinerConfig): string {
  const command = appBinding(config, "f").to![0].shell_command!;
  return command.slice(0, command.indexOf(" cycle "));
}

/** The seven stress variants. Apply them to a fresh fixture copy (stressVariant does that). */
export const stressVariants: Record<StressLetter, StressVariant> = {
  A: {
    title: "a new app, Spotify on key h, replaces “switch to workspace H” and adds its pull binding",
    apply(config) {
      const rule = ruleNamed(config, "omniwm: app management");
      const manipulators = rule.manipulators!;
      const index = manipulators.findIndex((m) => m.description === "switch to workspace H where it is, and focus it");
      if (index === -1) throw new Error("no workspace H binding");
      const focus = appLike(config, "h", "Spotify", "com.spotify.client");
      const pull = appLike(config, "h", "Spotify", "com.spotify.client", true);
      manipulators.splice(index, 1);
      manipulators.splice(8, 0, focus);
      manipulators.push(pull);
      return [rule.description!];
    },
  },
  B: {
    title: "a new rule with a tab family in two browsers, a near-miss and the same binding in two apps",
    apply(config) {
      const browsers = frontmostApp("com.apple.Safari", "com.google.Chrome");
      const specs: Spec[] = ["1", "2", "3", "4", "5"].map((n) => ({
        key: n,
        mods: ["left_command", "left_option"],
        send: [`left_command+${n}`],
        description: `select tab ${n} in the browser in front`,
        conditions: [browsers],
      }));
      specs.push({
        key: "9",
        mods: ["left_command", "left_option"],
        send: ["left_command+9"],
        description: "select the last tab in the browser in front",
        conditions: [browsers],
      });
      for (const app of ["com.apple.Safari", "com.google.Chrome"]) {
        specs.push({
          key: "w",
          mods: ["left_command", "left_shift"],
          send: ["left_command+w"],
          description: "close the tab",
          app,
        });
      }
      rulesOf(config).splice(15, 0, rule("browser: tabs", specs));
      return ["browser: tabs"];
    },
  },
  C: {
    title: "bindings that share a prefix with a family but aren't part of it",
    apply(config) {
      const apps = ruleNamed(config, "omniwm: app management");
      const prefix = helperPrefix(config);
      const finder = appBinding(config, "e");
      apps.manipulators!.push(
        manipulator({
          key: "delete_or_backspace",
          mods: ["hyper"],
          shell: `${prefix} cycle com.apple.finder && osascript -e 'tell application "Finder" to empty trash'`,
          description: `${finder.description}, then empty the trash`,
        }),
        manipulator({
          key: "spacebar",
          mods: ["left_option", "hyper"],
          shell: `${prefix} cycle com.google.Chrome; open -u 'chrome://newtab'`,
          description: "focus the Google Chrome window focused last and open a new tab in it",
        }),
      );
      const emoji = ruleNamed(config, "Simlayer - emoji");
      emoji.manipulators!.push(
        manipulator({
          key: "p",
          optional: ["any"],
          shell: "pbpaste | pbcopy",
          description: "paste the clipboard as plain text; strips formatting",
          layer: "emoji",
        }),
        manipulator({
          key: "l",
          optional: ["any"],
          shell: "osascript -e paste",
          description: "paste 🔒 (lock) and press return twice",
          layer: "emoji",
        }),
      );
      return [apps.description!, emoji.description!];
    },
  },
  D: {
    title: "all but two members removed (scratchpad assign), three left (scratchpad toggle)",
    apply(config) {
      const rule = ruleNamed(config, "omniwm: scratchpad management");
      rule.manipulators = rule.manipulators!.filter(
        (m) =>
          /scratchpad (1|2),/.test(m.description ?? "") ||
          /^show the windows of scratchpad (1|2|10) /.test(m.description ?? ""),
      );
      return [rule.description!];
    },
  },
  E: {
    title: "a family split across modifiers: Hyper ⇧ 1–3 for workspaces 11–13",
    apply(config) {
      const rule = ruleNamed(config, "omniwm: app management");
      for (const [key, n] of [
        ["1", 11],
        ["2", 12],
        ["3", 13],
      ] as const) {
        rule.manipulators!.push(
          manipulator({
            key,
            mods: ["left_shift", "hyper"],
            shell: `omniwmctl command switch-workspace ${n}`,
            description: `switch to workspace ${n} where it is, and focus it`,
          }),
        );
      }
      return [rule.description!];
    },
  },
  F: {
    title: "key g cycles two apps (the multi-app wording) and so leaves the app family",
    apply(config) {
      const rule = ruleNamed(config, "omniwm: app management");
      const chrome = appBinding(config, "g");
      const prefix = helperPrefix(config);
      chrome.to = [
        {
          shell_command: `${prefix} cycle com.google.Chrome com.google.Chrome.canary || open -b 'com.google.Chrome'`,
        },
      ];
      chrome.description = [
        "focus the Google Chrome or Google Chrome Canary window focused last,",
        "or while one has focus the one before it:",
        "back through that app's windows (by workspace, then window id), then on to the next app's last window",
        "(apps.json order, wrapping around); open Google Chrome when none of them has a window or the helper fails;",
        "skips hidden scratchpad windows",
      ].join(" ");
      return [rule.description!];
    },
  },
  G: {
    title: "a karabiner.ts layer() on ⇥ with three bindings and an undescribed trigger",
    apply(config) {
      const specs: Spec[] = ["1", "2", "3"].map((n) => ({
        key: n,
        shell: `open -u 'https://example.com/${n}'`,
        description: `open bookmark ${n} in the default browser`,
      }));
      rulesOf(config).push(layerRule("nav", "tab", specs, "tab"));
      return ["Layer - nav"];
    },
  },
};

/** A fresh fixture copy with one stress variant applied, and the rules it touched. */
export function stressVariant(letter: StressLetter): { config: KarabinerConfig; touched: string[] } {
  const config = loadFixture();
  const touched = stressVariants[letter].apply(config);
  return { config, touched };
}

// ---------------------------------------------------------------------------------------------
// Other variants of the fixture
// ---------------------------------------------------------------------------------------------

/** The fixture's Hyper key turned into Meh: caps lock → right ⌃⌥⇧. Changes the config in place. */
export function withMeh(config: KarabinerConfig): KarabinerConfig {
  const hyper = ruleNamed(config, "hyper key").manipulators![0];
  hyper.to = [{ key_code: "right_control", modifiers: ["right_option", "right_shift"] }];
  return config;
}

/** The fixture without its Hyper rule, so nothing folds into "Hyper". Changes the config in place. */
export function withoutHyper(config: KarabinerConfig): KarabinerConfig {
  const rules = rulesOf(config);
  rules.splice(
    rules.findIndex((r) => r.description === "hyper key"),
    1,
  );
  return config;
}

/**
 * Appends a rule "duplicates" whose first binding takes Hyper F (Firefox's press) again, so
 * extraction marks it shadowed by the app management binding, and whose second binding is an exact
 * copy of the first, shadowed by it. Changes the config in place.
 */
export function withDuplicate(config: KarabinerConfig): KarabinerConfig {
  rulesOf(config).push(
    rule("duplicates", [
      { key: "f", mods: ["hyper"], shell: "open -a Finder", description: "open Finder instead" },
      { key: "f", mods: ["hyper"], shell: "open -a Finder", description: "open Finder instead" },
    ]),
  );
  return config;
}

/** Simple modifications and function keys written for the tests. */
export const extraModifications = {
  profileSimple: [{ from: { key_code: "f13" }, to: [{ key_code: "f14" }] }],
  deviceSimple: [{ from: { key_code: "caps_lock" }, to: [{ key_code: "escape" }] }],
  deviceFn: [{ from: { key_code: "f1" }, to: [{ consumer_key_code: "display_brightness_decrement" }] }],
  ignoredSimple: [{ from: { key_code: "a" }, to: [{ key_code: "b" }] }],
} satisfies Record<string, SimpleModification[]>;

/**
 * Adds simple modifications to the profile (f13 → f14, a key no rule uses, so nothing is shadowed),
 * to device 0 (caps_lock → escape) and to the ignored device 3 (a → b, never shown), and a function
 * key to device 1 (f1 → brightness down). The profile keeps its f6 function key. Changes the config
 * in place.
 */
export function withFnAndSimple(config: KarabinerConfig): KarabinerConfig {
  const target = selectedProfile(config);
  target.simple_modifications = extraModifications.profileSimple;
  const devices: Device[] = target.devices ?? [];
  while (devices.length < 4) devices.push({ identifiers: { vendor_id: 1, product_id: devices.length } });
  devices[0].simple_modifications = extraModifications.deviceSimple;
  devices[1].fn_function_keys = extraModifications.deviceFn;
  devices[3].ignore = true;
  devices[3].simple_modifications = extraModifications.ignoredSimple;
  target.devices = devices;
  return config;
}

/**
 * Adds a simple modification of the whole profile from one key to another. Karabiner applies simple
 * modifications before any rule, so every rule binding on `from` is then shadowed by it. Changes
 * the config in place.
 */
export function withSimpleRemap(config: KarabinerConfig, from: string, to: string): KarabinerConfig {
  const target = selectedProfile(config);
  target.simple_modifications = [
    ...(target.simple_modifications ?? []),
    { from: { key_code: from }, to: [{ key_code: to }] },
  ];
  return config;
}

// ---------------------------------------------------------------------------------------------
// Small synthetic rules
// ---------------------------------------------------------------------------------------------

/**
 * Manipulators the fixture doesn't have: from `any`, a consumer key, a pointing button, an event
 * kind Karabiner doesn't know (yet), a non-basic manipulator and one without `from`.
 */
export function unknownEventsRule(): Rule {
  return rule("odd events", [
    { type: "basic", from: { any: "key_code" }, to: [{ shell_command: "true" }], description: "run on any key" },
    {
      type: "basic",
      from: { consumer_key_code: "volume_increment" },
      to: [{ shell_command: "say louder" }],
      description: "say louder",
    },
    {
      type: "basic",
      from: { pointing_button: "button4" },
      to: [{ key_code: "open_bracket", modifiers: ["left_command"] }],
      description: "go back",
    },
    {
      type: "basic",
      from: { key_code: "f13" },
      to: [{ future_event: { strength: 3 } } as unknown as ToEvent],
      description: "a future event",
    },
    {
      type: "mouse_motion_to_scroll",
      from: { modifiers: { mandatory: ["left_control"] } },
      description: "scroll by moving the mouse",
    },
    { type: "basic", to: [{ shell_command: "true" }], description: "no from at all" } as Manipulator,
  ]);
}

/**
 * Undescribed manipulators of every output kind synthesizeDescription knows, in this order: a shell
 * command, a key with a modifier, open -a, open -b, the karabiner.ts paste, open -u with a URL, a
 * variable, open_application, a tap/hold pair and sleep.
 */
export function undescribedRule(): Rule {
  const paste = [
    "osascript -e '",
    "set prev to the clipboard",
    'set the clipboard to "❤️"',
    'tell application "System Events"',
    '  keystroke "v" using command down',
    "  delay 0.1",
    "end tell",
    "set the clipboard to prev'",
  ].join("\n");
  return rule("undescribed", [
    { key: "1", mods: ["left_control"], shell: "omniwmctl command focus left" },
    { key: "2", mods: ["left_control"], send: ["left_option+5"] },
    { key: "3", mods: ["left_control"], shell: "open -a Firefox" },
    { key: "4", mods: ["left_control"], shell: "open -b 'org.mozilla.firefox'" },
    { key: "5", mods: ["left_control"], shell: paste },
    { key: "6", mods: ["left_control"], shell: "open -u 'https://example.com/a'" },
    { key: "7", mods: ["left_control"], to: [{ set_variable: { name: "mode", value: 1 } }] },
    {
      key: "8",
      mods: ["left_control"],
      to: [{ software_function: { open_application: { bundle_identifier: "org.mozilla.firefox" } } }],
    },
    {
      key: "9",
      mods: ["left_control"],
      extra: { to_if_alone: [{ key_code: "escape" }], to_if_held_down: [{ key_code: "left_control" }] },
    },
    { key: "0", mods: ["left_control"], to: [{ software_function: { iokit_power_management_sleep_system: {} } }] },
  ]);
}

/** Bindings whose extra modifiers mix sides or sit only on the right: ⌥R⌘ 1, right ⌥⌘ 2. */
export function mixedSidesRule(): Rule {
  return rule("sides", [
    { key: "1", mods: ["left_option", "right_command"], shell: "echo mixed", description: "mixed sides" },
    { key: "2", mods: ["right_option", "right_command"], shell: "echo right", description: "right side only" },
  ]);
}

/**
 * Three profiles: "Work" (not selected, one rule), "Default profile" (selected, the fixture's rules)
 * and "Empty" (nothing at all). With `selected: false` no profile is selected.
 */
export function multiProfileConfig(selected = true): KarabinerConfig {
  const fixture = selectedProfile(loadFixture());
  return config(
    profile([rule("work: things", [{ key: "w", mods: ["left_control"], shell: "echo work", description: "work" }])], {
      name: "Work",
      selected: false,
    }),
    { ...fixture, selected },
    { name: "Empty", selected: false, complex_modifications: { rules: [] } },
  );
}

/** A small config with a Meh key and no Hyper: caps lock → ⌃⌥⇧, and one Meh binding. */
export function mehConfig(): KarabinerConfig {
  return config(
    profile([
      hyperRule("caps_lock", ["right_control", "right_option", "right_shift"]),
      rule("apps", [
        {
          key: "f",
          mods: ["right_control", "right_option", "right_shift"],
          shell: "open -a Firefox",
          description: "open Firefox",
        },
      ]),
    ]),
  );
}

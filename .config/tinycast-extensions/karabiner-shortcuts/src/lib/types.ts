// The data model shared by every module. Everything in lib/ is pure TypeScript that imports nothing
// from @raycast/api, so it runs under vitest; components/ maps IconSpec and TagColor to Raycast's types.

// ---------------------------------------------------------------------------------------------
// karabiner.json, as far as the extension reads it. Unknown fields are kept and ignored.
// ---------------------------------------------------------------------------------------------

export interface KarabinerConfig {
  profiles?: Profile[];
  global?: Record<string, unknown>;
}

export interface Profile {
  name?: string;
  selected?: boolean;
  complex_modifications?: { rules?: Rule[]; parameters?: Record<string, number> };
  simple_modifications?: SimpleModification[];
  fn_function_keys?: SimpleModification[];
  devices?: Device[];
}

export interface Rule {
  description?: string;
  enabled?: boolean;
  manipulators?: Manipulator[];
}

export interface Device {
  identifiers?: { vendor_id?: number; product_id?: number; is_keyboard?: boolean; is_pointing_device?: boolean };
  ignore?: boolean;
  simple_modifications?: SimpleModification[];
  fn_function_keys?: SimpleModification[];
}

/** A key of a simple modification or fn function key: `{ key_code: "caps_lock" }` and the like. */
export type KeySpec = Partial<Record<KeyField, string>>;

export interface SimpleModification {
  from?: KeySpec;
  to?: ToEvent[];
}

export type KeyField =
  | "key_code"
  | "consumer_key_code"
  | "pointing_button"
  | "apple_vendor_keyboard_key_code"
  | "apple_vendor_top_case_key_code";

export interface FromEvent extends KeySpec {
  any?: string;
  simultaneous?: KeySpec[];
  simultaneous_options?: {
    to_after_key_up?: ToEvent[];
    key_down_order?: string;
    key_up_order?: string;
    key_up_when?: string;
    detect_key_down_uninterruptedly?: boolean;
  };
  modifiers?: { mandatory?: string[]; optional?: string[] };
}

export interface ToEvent extends KeySpec {
  shell_command?: string;
  select_input_source?: unknown;
  set_variable?: { name: string; value?: unknown; type?: string };
  set_notification_message?: unknown;
  mouse_key?: unknown;
  sticky_modifier?: unknown;
  software_function?: Record<string, unknown>;
  send_user_command?: unknown;
  modifiers?: string[] | string;
  hold_down_milliseconds?: number;
  halt?: boolean;
  lazy?: boolean;
  repeat?: boolean;
}

export interface Condition {
  type: string;
  bundle_identifiers?: string[];
  file_paths?: string[];
  name?: string;
  value?: unknown;
  description?: string;
  [field: string]: unknown;
}

export interface Manipulator {
  type: string;
  description?: string;
  from?: FromEvent;
  to?: ToEvent[];
  to_if_alone?: ToEvent[];
  to_if_held_down?: ToEvent[];
  to_after_key_up?: ToEvent[];
  to_delayed_action?: { to_if_invoked?: ToEvent[]; to_if_canceled?: ToEvent[] };
  conditions?: Condition[];
  parameters?: Record<string, number>;
}

// ---------------------------------------------------------------------------------------------
// Small shared types
// ---------------------------------------------------------------------------------------------

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

/** Which keyboard's labels keys get: German Mac (ISO) or US. */
export type Layout = "de" | "us";

/** Raycast's Color names, without the import. */
export type TagColor = "blue" | "orange" | "green" | "magenta" | "purple" | "red" | "yellow";

export type ModifierKind = "command" | "option" | "control" | "shift" | "fn" | "caps_lock";

/** A modifier as a query or a display names it; `any` is a side-less Karabiner modifier such as `shift`. */
export interface Modifier {
  kind: ModifierKind;
  side: "left" | "right" | "any";
}

/** An icon without Raycast's types; components/icons.ts maps it. */
export type IconSpec =
  | { kind: "app"; path: string }
  | { kind: "glyph"; text: string }
  | {
      kind: "icon";
      name:
        | "Keyboard"
        | "Terminal"
        | "Clipboard"
        | "Layers"
        | "Folder"
        | "AppWindow"
        | "Circle"
        | "CheckCircle"
        | "MinusCircle"
        | "Warning"
        | "Filter"
        | "Hourglass"
        | "MagnifyingGlass"
        | "Gear"
        | "Link";
      tint?: TagColor | "secondary";
    };

/** An installed app, from getApplications(). */
export interface AppInfo {
  name: string;
  path: string;
  bundleId?: string;
}

export interface AppIndex {
  apps: AppInfo[];
  byBundleId: Map<string, AppInfo>;
  /** Exact name. */
  byName: Map<string, AppInfo>;
  /** Name in lower case without spaces: "visualstudiocode". */
  byCompact: Map<string, AppInfo>;
  /** Changes whenever the set of apps changes; part of the grouping cache key. */
  signature: string;
}

/** The app in front when the command opened. */
export interface FrontApp {
  name: string;
  bundleId?: string;
  path?: string;
}

export interface LaunchInfo {
  front?: FrontApp;
  apps: AppIndex;
}

// ---------------------------------------------------------------------------------------------
// Bindings: every manipulator once, simlayer twins folded together
// ---------------------------------------------------------------------------------------------

/** A key that turns one key into several modifiers, e.g. caps lock → right ⌘⌥⌃⇧. */
export interface Hyper {
  /** The key code that becomes Hyper (caps_lock). */
  key: string;
  /**
   * Every modifier it produces, as Karabiner names them and always with their side: right_command,
   * left_option, … A side-less name in the `to` is posted as the left key, so it is stored as that.
   */
  modifiers: string[];
  /** "Hyper" for the four kinds ⌘⌥⌃⇧, "Super Hyper" for those plus fn, "Meh" for ⌃⌥⇧, else the key's label. */
  name: string;
  /** The binding that defines it. */
  bindingId: string;
}

/**
 * A simlayer (hold a key, press another), a karabiner.ts `layer()` or `hyperLayer()` (hold a key,
 * with its modifiers), or keys held together (karabiner.ts `duoLayer()`).
 */
export interface Layer {
  /** The variable its bindings check with variable_if, e.g. "symbols". */
  variable: string;
  /** The value that means the layer is on; a key that sets the variable to another value isn't one of its keys. */
  on: unknown;
  /** "together": every key in `keys` is held at once; otherwise any one of them turns the layer on. */
  kind: "simlayer" | "layer" | "together";
  /** The key codes that turn it on. */
  keys: string[];
  /**
   * The mandatory modifiers of the trigger press, as Karabiner names them: karabiner.ts hyperLayer()
   * holds ⌘⌥⌃⇧ with its key. Empty or undefined for a plain key. The trigger is no binding of its
   * own, so this is how the trigger's press (modifiers plus one of `keys`) counts as used.
   */
  modifiers?: string[];
  /**
   * The optional modifiers of the trigger press: a hand-written trigger with `optional: ["any"]`
   * turns the layer on with any modifiers held, so those presses are taken too. Undefined for none.
   */
  optionalModifiers?: string[];
  /**
   * Where each trigger manipulator sits in rule order. Karabiner tries the manipulators before it
   * first, and one of those may take the trigger's press, so that the layer never turns on through
   * it. Undefined for a layer made up without its rules, whose triggers count as tried first.
   */
  triggers?: LayerTrigger[];
  /**
   * What takes the first trigger's press when every trigger is taken before the layer can turn on
   * (LayerTrigger.takenBy), which leaves the layer dead: its bindings are shadowed by this one.
   */
  takenBy?: string;
  /**
   * The layer that has to be on for the trigger to work, as in mxstbr's Hyper sublayers: caps lock
   * turns on `hyper`, and O within it turns on the O sublayer. Its trigger press is held first.
   */
  parent?: Layer;
  ruleIndex: number;
  /** basic.simultaneous_threshold_milliseconds of its twins, if they set one. */
  thresholdMs?: number;
}

/** One manipulator that turns a layer on, and where it sits. */
export interface LayerTrigger {
  /** The key it holds. */
  key: string;
  ruleIndex: number;
  manipulatorIndex: number;
  /**
   * The conditions it runs under, such as an app karabiner.ts's `layer().condition()` copies onto it.
   * Its variable conditions on layers are left out: they guard it against its own or another layer
   * being on, or name its parent, which its combo holds. Undefined for none: it runs in any context.
   */
  conditions?: Condition[];
  /**
   * The binding, or the manipulator of an earlier trigger, that takes every press of this trigger
   * first, so that it never runs. Set by extraction.
   */
  takenBy?: string;
}

export type TriggerKey =
  | { type: KeyField | "any"; code: string }
  | { type: "simultaneous"; codes: string[] }
  | { type: "none"; reason: string };

/** What has to be pressed. */
export interface Combo {
  key: TriggerKey;
  /** Karabiner modifier names, with their side if they have one: left_command, shift, … */
  mandatory: string[];
  /** May contain "any". */
  optional: string[];
  /** The layer that has to be held, for a layer binding. */
  layer?: Layer;
}

export type Variant = "press" | "alone" | "held" | "afterUp";

export interface KeyPress {
  /** The Karabiner key code. */
  keyCode: string;
  /** The macOS virtual key code. */
  code: number;
  /** CGEventFlags, side bits included. */
  flags: number;
  holdMs: number;
}

export type Step =
  | { kind: "shell"; command: string }
  | { kind: "keys"; presses: KeyPress[] }
  | { kind: "open"; bundleId: string; keyCode: string };

/** One way to run a binding's outputs: its `to`, or its tap, hold or key-up variant. */
export interface TriggerPlan {
  variant: Variant;
  /** The action title: "Trigger", "Trigger Tap", "Trigger Hold". */
  title: string;
  steps: Step[];
}

export type Triggerability = { ok: true; plans: TriggerPlan[]; notes: string[] } | { ok: false; reason: string };

export type BindingSource = "rule" | "fn_function_keys" | "simple_modifications";

export interface Binding {
  /** "r5.m12" for rules, "fn.0" / "simple.2" for the profile, "dev1.fn.0" for a device. Unique per model. */
  id: string;
  source: BindingSource;
  /** -1 for fn function keys and simple modifications. */
  ruleIndex: number;
  manipulatorIndex: number;
  /** The rule's description, or the synthetic section's name. */
  ruleName: string;
  /** "1133:50475" for a device's fn function keys and simple modifications. */
  device?: string;
  description: string;
  /** True when karabiner.json has no description and it was generated from the outputs. */
  synthesized: boolean;
  combo: Combo;
  /** The modifier set or layer, see format.ts setIdOf. */
  setId: string;
  /** Conditions other than the binding's own layer condition. */
  conditions: Condition[];
  /** The conditions of every merged copy (the same binding in other apps), this one's first. */
  contexts: Condition[][];
  /**
   * The manipulator the engine runs, normalized (see bindings.ts normalizeRules): never a simlayer
   * twin. Simple modifications get a synthetic one.
   */
  manipulator: Manipulator;
  /**
   * The manipulator exactly as karabiner.json has it, before normalization, for copying what the
   * user wrote. A simple modification or function key has none, so it gets the synthetic one.
   */
  original: Manipulator;
  /** All output events as text: shell commands verbatim, `key mods+code`, `set v=x`. */
  action: string;
  /** The output event kinds, e.g. "to:shell" or "to:key,key". */
  actionSig: string;
  run: Triggerability;
  /** The id of the binding Karabiner applies instead, when this one can never fire. */
  shadowedBy?: string;
}

// ---------------------------------------------------------------------------------------------
// Families: bindings that differ only in one value
// ---------------------------------------------------------------------------------------------

/** A text with one placeholder that may occur several times: the text is parts.join(value). */
export interface Template {
  /** The fixed text around each occurrence; at least two parts. */
  parts: string[];
}

/** How a variant's description differs from the template filled in with its value. */
export type MemberNote = { kind: "inserted"; text: string } | { kind: "differs"; description: string };

export interface Member {
  binding: Binding;
  /** The value in the description, in its original case: "Firefox", "7", "❤️ (heart)". */
  value: string;
  /** The value in the action, when it differs: the bundle ID "org.mozilla.firefox". */
  actionValue?: string;
  /** A member whose description doesn't fit the template but whose action does (pinned workspaces). */
  variant: boolean;
  note?: MemberNote;
}

/** Whether a family's values are its keys' labels: "identical" for workspaces, "unrelated" for apps. */
export type KeyRelation = "identical" | "mostly" | "unrelated";

export interface Family {
  /** fnv1a of the rule name and the template: independent of indexes, so it keys the last used value. */
  id: string;
  sectionId: string;
  ruleIndex: number;
  template: Template;
  actionTemplate?: Template;
  /** "app", "workspace", "scratchpad", "emoji", "value", … */
  placeholder: string;
  /** "apps", "workspaces", … */
  plural: string;
  keyRelation: KeyRelation;
  /** The values are the content (paste ‹value›, type ‹value›): shown expanded more readily. */
  table: boolean;
  /** In source order, variants included. */
  members: Member[];
}

// ---------------------------------------------------------------------------------------------
// The model the views are built from
// ---------------------------------------------------------------------------------------------

/** A long description cut into a readable title. */
export interface TitleParts {
  /** First clause, first letter capitalized, without the qualifier. */
  title: string;
  /** What follows the cut, without leading punctuation; "" when nothing was cut. */
  rest: string;
  /** A shared prefix such as "niri only", cut off the title. */
  qualifier?: string;
  /** The whole description, first letter capitalized. */
  full: string;
}

export interface Section {
  id: string;
  areaId: string;
  /** "OmniWM", "General", "Layers", "Function keys". */
  area: string;
  /** The area's app, for its icon. */
  areaAppPath?: string;
  /** "OmniWM › App management", "Emoji layer · hold . (period)". */
  title: string;
  kind: "rule" | "layer" | "general" | "fn" | "simple";
  ruleIndexes: number[];
  layer?: Layer;
  bindingCount: number;
}

export type Entry =
  | { kind: "single"; id: string; sectionId: string; order: number; binding: Binding; text: TitleParts }
  | { kind: "family"; id: string; sectionId: string; order: number; family: Family; text: TitleParts };

/** A modifier combination or a layer that bindings share, for the filter, the tag color and the keyboard map. */
export interface ModifierSet {
  id: string;
  /** "Hyper ⌥", "right ⌘", "hold S", "No modifier". */
  label: string;
  color?: TagColor;
  layer?: Layer;
  count: number;
}

export interface Model {
  path: string;
  profile: string;
  /** True when no profile was selected and the first one is shown. */
  profileFallback: boolean;
  layout: Layout;
  /** The primary Hyper-like key, which "hyper" in a query and the `hyper` of a set id mean. */
  hyper?: Hyper;
  /** Every Hyper-like key, the primary one included, in folding order: most modifiers first. */
  hypers: Hyper[];
  /**
   * Every layer with its trigger: keys, the trigger's mandatory modifiers and its parent layer. A
   * dropped layer() trigger is no binding, so these are what makes its press count as used.
   */
  layers: Layer[];
  /** The profile's complex_modifications.parameters. */
  parameters: Record<string, number>;
  /** Description prefixes such as "niri only" that several descriptions share. */
  qualifiers: Set<string>;
  bindings: Binding[];
  byId: Map<string, Binding>;
  /** Bindings by trigger key code. */
  byKey: Map<string, Binding[]>;
  /** The family of each member binding, by binding id. */
  memberOf: Map<string, Family>;
  /** In display order: by section, then source order. */
  entries: Entry[];
  sections: Section[];
  sets: ModifierSet[];
  /** True when some binding is a chord (simultaneous keys) outside a layer. */
  hasChords: boolean;
  warnings: string[];
}

export type ConfigError =
  | { kind: "unreadable"; path: string; message: string }
  | { kind: "invalid-json"; path: string; message: string; line?: number; column?: number }
  | { kind: "no-profiles"; path: string }
  | { kind: "no-such-profile"; path: string; name: string; available: string[] }
  | { kind: "empty"; path: string; profile: string };

export interface ConfigFile {
  path: string;
  text: string;
}

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------

export type StatusFilter = "conditional" | "untriggerable" | "shadowed";

export type Filter =
  | { kind: "all" }
  | { kind: "area"; id: string }
  | { kind: "section"; id: string }
  | { kind: "set"; id: string }
  | { kind: "status"; id: StatusFilter };

export interface ComboQuery {
  /** True when the query named Hyper (or all four modifier kinds). */
  hyper: boolean;
  /** Modifiers other than Hyper's. */
  modifiers: Modifier[];
  /** The key code. */
  key?: string;
  /** The key code of a layer's trigger key. */
  layerKey?: string;
  /** Key codes of a chord. */
  chord?: string[];
  /** The query as the UI writes a combo: "Hyper ⌘ 1". */
  canonical: string;
}

export type QueryKind = "empty" | "text" | "combo" | "mods" | "key" | "layer" | "chord" | "mixed";

export type Row =
  | { kind: "single"; id: string; entry: Extract<Entry, { kind: "single" }> }
  | { kind: "family"; id: string; entry: Extract<Entry, { kind: "family" }>; matches?: Member[] }
  | { kind: "member"; id: string; family: Family; member: Member; text: TitleParts }
  | { kind: "free"; id: string; combo: ComboQuery; where?: FreeWhere }
  | { kind: "free-keys"; id: string; setId: string; keys: string[] }
  /**
   * A layer a press turns on, shown by its own section. A layer without bindings has no section: its
   * row only says that the trigger's press is taken.
   */
  | { kind: "layer"; id: string; layer: Layer; section?: Section }
  | { kind: "more"; id: string; count: number; filterTitle: string };

/**
 * Where a combo is still free when every binding it reaches works only under conditions of one
 * kind: outside the apps of `frontmost_application_if`, only in the apps every
 * `frontmost_application_unless` excludes, or while a variable has none of the values they need.
 */
export interface FreeWhere {
  /** What follows "is free": "outside UTM", "only in Terminal", "while mode ≠ 1". */
  free: string;
  /** Where the bindings take it instead: "in UTM", "everywhere but in Terminal", "while mode = 1". */
  taken: string;
}

export interface ViewSection {
  id: string;
  title: string;
  subtitle?: string;
  rows: Row[];
}

export interface FormatContext {
  layout: Layout;
  /** The primary Hyper-like key (Model.hyper): set ids fold it, and tag colors follow it. */
  hyper?: Hyper;
  /** Every Hyper-like key (Model.hypers), folded into labels largest first; without it only `hyper` folds. */
  hypers?: Hyper[];
}

/** How a combo is written: the colored modifier tag, the key, and both as text. */
export interface ComboParts {
  /** "Hyper ⌘", "right ⌥⌘", "hold S", or "" for a bare key. */
  modifiers: string;
  /** "F", "‹workspace›", "J + K". */
  key: string;
  /** modifiers + " " + key, or the key alone: what Copy Shortcut copies and the query parser reads back. */
  text: string;
  color?: TagColor;
  /** The keys to press, spelled out: "⇪ Caps Lock + left ⌘ + F". */
  physical: string;
}

export interface DropdownItem {
  value: string;
  title: string;
  icon?: IconSpec;
}

export interface DropdownSection {
  title?: string;
  items: DropdownItem[];
}

export type MetadataItem =
  | { kind: "label"; title: string; text: string; color?: TagColor; icon?: IconSpec }
  | { kind: "tags"; title: string; tags: { text: string; color?: TagColor; icon?: IconSpec }[] }
  | { kind: "separator" };

export interface DetailView {
  markdown: string;
  metadata: MetadataItem[];
}

/** How the keys of one modifier set or layer are used, for the keyboard map. */
export interface SetUsage {
  set: ModifierSet;
  /** Bindings by key code. */
  used: Map<string, Binding[]>;
  /** Key codes bound only under an app or other condition. */
  conditionalOnly: Set<string>;
  /** Labels of the free keys of the main block, in keyboard order. */
  free: string[];
  /** Labels of used keys outside the main block (⏎ ␣ arrows). */
  outsideBlock: string[];
  /** The layer's own hold key, never free. */
  holdKey?: string;
}

import { capitalize } from "./text";

// Every action the views offer, with its title and keyboard shortcut, and the panel of every kind of
// row and empty view. A component lays out the actions its row offers with panelLayout() and renders
// each entry as its action, so the tests that no chord is taken twice, or taken by Tinycast or by a
// Karabiner binding, check what the user actually gets.
//
// Tinycast runs a row's first action on ↵ and also on any click on the row, so on every row but the
// picker's the first action must be harmless to run while merely selecting: it shows the details,
// pushes a screen or changes the filter. Picking a value is what the picker is for, so there ↵
// triggers. Tinycast doesn't show Raycast's implicit ↵ and ⌘↵ and doesn't reliably honour them, so
// the panels declare both.

/** The modifier names of Raycast's Keyboard.KeyModifier. */
export type ShortcutModifier = "cmd" | "ctrl" | "opt" | "shift";

/** A keyboard shortcut as Raycast's Keyboard.Shortcut writes it: `key` is a character or a named key. */
export interface ActionShortcut {
  modifiers: ShortcutModifier[];
  key: string;
}

/** Every action any panel offers. */
export type ActionId =
  | "showDetails"
  | "trigger"
  | "second"
  | "chooseAnother"
  | "triggerTwice"
  | "triggerDelayed"
  | "choose"
  | "triggerLast"
  | "toggleDetail"
  | "copyShortcut"
  | "copyCommand"
  | "keyboardMap"
  | "showInSection"
  | "reload"
  | "copyDescription"
  | "copyManipulator"
  | "openTriggerLog"
  | "openPreferences"
  | "copyFrom"
  | "copyFreeKeys"
  | "showKeyboardMap"
  | "showLayer"
  | "searchAll"
  | "showSet"
  | "showInFinder";

/** An action's registry entry. */
export interface ActionSpec {
  id: ActionId;
  /** The title when nothing more specific applies; chooseTitle, triggerWithTitle and the like give the specific ones. */
  title: string;
  /**
   * The action's chord wherever a panel puts it outside a ↵ slot. None for the actions that only
   * ever sit in one, and for those only reached through the ⌘K panel.
   */
  shortcut?: ActionShortcut;
}

/** The action panels the views build: one per row kind, plus the empty views. */
export type PanelKind =
  "concrete" | "picker" | "family" | "free" | "freeKeys" | "layer" | "more" | "keymap" | "noMatch" | "configError";

/** An action of a laid-out panel, with the chord it has there. */
export interface PanelAction {
  id: ActionId;
  shortcut?: ActionShortcut;
}

/** A laid-out panel: its sections in the order the ⌘K panel lists them, each a list of actions. */
export type PanelLayout = PanelAction[][];

/**
 * Every action. Copy Shortcut is on ⌥⌘C because Tinycast keeps ⌘⇧C for Copy Deeplink. Copy Command
 * uses Raycast's Copy Name chord (⌘⇧.) as in Tinycast Scripts.
 */
export const actions: Readonly<Record<ActionId, ActionSpec>> = {
  showDetails: { id: "showDetails", title: "Show Details" },
  trigger: { id: "trigger", title: "Trigger" },
  second: { id: "second", title: "Trigger Tap" },
  chooseAnother: { id: "chooseAnother", title: "Choose Another…" },
  triggerTwice: { id: "triggerTwice", title: "Trigger Twice", shortcut: { modifiers: ["ctrl"], key: "return" } },
  triggerDelayed: {
    id: "triggerDelayed",
    title: "Trigger in 3 Seconds",
    shortcut: { modifiers: ["opt"], key: "return" },
  },
  choose: { id: "choose", title: "Choose…" },
  triggerLast: { id: "triggerLast", title: "Trigger with Last Value" },
  toggleDetail: { id: "toggleDetail", title: "Show Details", shortcut: { modifiers: ["cmd"], key: "d" } },
  copyShortcut: { id: "copyShortcut", title: "Copy Shortcut", shortcut: { modifiers: ["opt", "cmd"], key: "c" } },
  copyCommand: { id: "copyCommand", title: "Copy Command", shortcut: { modifiers: ["cmd", "shift"], key: "." } },
  keyboardMap: { id: "keyboardMap", title: "Show Keyboard Map", shortcut: { modifiers: ["cmd"], key: "g" } },
  showInSection: { id: "showInSection", title: "Show in Section", shortcut: { modifiers: ["cmd"], key: "l" } },
  reload: { id: "reload", title: "Reload karabiner.json", shortcut: { modifiers: ["cmd"], key: "r" } },
  copyDescription: { id: "copyDescription", title: "Copy Description" },
  copyManipulator: { id: "copyManipulator", title: "Copy Manipulator JSON" },
  openTriggerLog: { id: "openTriggerLog", title: "Open Trigger Log" },
  openPreferences: { id: "openPreferences", title: "Open Extension Preferences" },
  copyFrom: { id: "copyFrom", title: "Copy Karabiner JSON", shortcut: { modifiers: ["cmd", "shift"], key: "." } },
  copyFreeKeys: { id: "copyFreeKeys", title: "Copy Free Keys", shortcut: { modifiers: ["opt", "cmd"], key: "c" } },
  showKeyboardMap: { id: "showKeyboardMap", title: "Show Keyboard Map" },
  showLayer: { id: "showLayer", title: "Show Layer" },
  searchAll: { id: "searchAll", title: "Search All Shortcuts" },
  showSet: { id: "showSet", title: "Show These Shortcuts" },
  showInFinder: { id: "showInFinder", title: "Show in Finder" },
};

/** A place in a panel: the first of its actions the row offers takes it, with the slot's chord or its own. */
interface Slot {
  ids: readonly ActionId[];
  shortcut?: ActionShortcut;
}

const enter: ActionShortcut = { modifiers: [], key: "return" };
const cmdEnter: ActionShortcut = { modifiers: ["cmd"], key: "return" };
const cmdShiftEnter: ActionShortcut = { modifiers: ["cmd", "shift"], key: "return" };

function at(shortcut: ActionShortcut, ...ids: ActionId[]): Slot {
  return { ids, shortcut };
}

/**
 * The panels, section by section. The first slot is the row's primary action, which every row
 * offers. A concrete row's ⌘⇧↵ is its second plan ("Trigger Tap") or, for a family member without
 * one, the family's picker.
 */
const definitions: Readonly<Record<PanelKind, readonly (readonly (ActionId | Slot)[])[]>> = {
  concrete: [
    [
      at(enter, "showDetails"),
      at(cmdEnter, "trigger"),
      at(cmdShiftEnter, "second", "chooseAnother"),
      "triggerTwice",
      "triggerDelayed",
    ],
    ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "showInSection", "reload"],
    ["copyDescription", "copyManipulator", "openTriggerLog", "openPreferences"],
  ],
  // The concrete panel where picking is the point: ↵ triggers, and there is no filter for Show in Section.
  picker: [
    [at(enter, "trigger"), at(cmdEnter, "second"), "triggerTwice", "triggerDelayed"],
    ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "reload"],
    ["copyDescription", "copyManipulator", "openTriggerLog", "openPreferences"],
  ],
  family: [
    [at(enter, "choose"), at(cmdEnter, "triggerLast")],
    ["toggleDetail", "copyShortcut", "copyCommand", "keyboardMap", "showInSection", "reload"],
    ["copyDescription", "openPreferences"],
  ],
  free: [[at(enter, "showDetails"), "copyShortcut", "copyFrom", "keyboardMap", "toggleDetail", "reload"]],
  freeKeys: [[at(enter, "showKeyboardMap"), "copyFreeKeys", "toggleDetail", "reload"]],
  // A layer without bindings has no section to show, so ↵ shows its details instead.
  layer: [[at(enter, "showLayer", "showDetails"), "toggleDetail", "reload"]],
  more: [[at(enter, "searchAll"), "toggleDetail", "reload"]],
  keymap: [[at(enter, "showSet"), "copyFreeKeys", "reload"]],
  // The empty views have no row to click and ↵ runs their first action anyway, so Reload keeps ⌘R.
  noMatch: [["reload"]],
  configError: [["reload", "openPreferences", "showInFinder"]],
};

/** Every panel kind. */
export const panelKinds = Object.keys(definitions) as PanelKind[];

/**
 * A panel laid out for the actions a row offers: in the panel's order, each with the chord of its
 * slot or its own. The components render exactly these entries.
 */
export function panelLayout(panel: PanelKind, offers: (id: ActionId) => boolean): PanelLayout {
  return definitions[panel]
    .map((section) =>
      section.flatMap((place): PanelAction[] => {
        const slot: Slot = typeof place === "string" ? { ids: [place] } : place;
        const id = slot.ids.find(offers);
        if (!id) return [];
        const shortcut = slot.shortcut ?? actions[id].shortcut;
        return [shortcut ? { id, shortcut } : { id }];
      }),
    )
    .filter((section) => section.length > 0);
}

/**
 * A panel cut to its first action and its ⌘↵ one. Rows that aren't selected get it, since a click
 * or ↵ runs the first and ⌘↵ may come before the selected row's full panel arrives; it keeps
 * Tinycast's JSON small, which is mostly action panels otherwise.
 */
export function minimalLayout(layout: PanelLayout): PanelLayout {
  const kept = layout
    .flat()
    .filter((action, index) => index === 0 || (action.shortcut && chordText(action.shortcut) === chordText(cmdEnter)));
  return kept.length > 0 ? [kept] : [];
}

/** The shortcut of an action outside the ↵ slots, if it has one. */
export function shortcutOf(id: ActionId): ActionShortcut | undefined {
  return actions[id].shortcut;
}

/** Apple's order of the modifier glyphs: ⌃ ⌥ ⇧ ⌘. */
const glyphOrder: readonly ShortcutModifier[] = ["ctrl", "opt", "shift", "cmd"];
const modifierGlyphs: Record<ShortcutModifier, string> = { ctrl: "⌃", opt: "⌥", shift: "⇧", cmd: "⌘" };
const keyGlyphs: Record<string, string> = { return: "↵", enter: "↵", escape: "⎋", delete: "⌫", tab: "⇥", space: "␣" };

/**
 * A shortcut as one comparable string, modifiers in Apple's order and the key in lower case: "⌥⌘C"
 * and "⌘⌥c" are the same chord. Also what the tests print.
 */
export function chordText(shortcut: ActionShortcut): string {
  const glyphs = glyphOrder.filter((modifier) => shortcut.modifiers.includes(modifier)).map((m) => modifierGlyphs[m]);
  const key = keyGlyphs[shortcut.key] ?? shortcut.key.toUpperCase();
  return glyphs.join("") + key;
}

/** "Choose Workspace…": the family row's ↵, which opens the picker. */
export function chooseTitle(placeholder: string): string {
  return `Choose ${capitalize(placeholder)}…`;
}

/** "Choose Another App…": a member row's ⌘⇧↵ when its binding has no second plan. */
export function chooseAnotherTitle(placeholder: string): string {
  return `Choose Another ${capitalize(placeholder)}…`;
}

/** "Trigger with Firefox": a family row's ⌘↵, which triggers the member last triggered. */
export function triggerWithTitle(value: string): string {
  return `Trigger with ${value}`;
}

/** The ⌘D title, which says what pressing it does next. */
export function detailTitle(showing: boolean): string {
  return showing ? "Hide Details" : "Show Details";
}

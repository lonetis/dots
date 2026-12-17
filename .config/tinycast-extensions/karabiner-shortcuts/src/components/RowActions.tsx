import {
  Action,
  ActionPanel,
  Clipboard,
  Icon,
  type Image,
  type Keyboard,
  open,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { existsSync } from "node:fs";
import type { ReactElement, ReactNode } from "react";
import {
  actions,
  chooseAnotherTitle,
  chooseTitle,
  detailTitle,
  minimalLayout,
  panelLayout,
  triggerWithTitle,
  type ActionId,
  type PanelAction,
  type PanelKind,
} from "../lib/actions";
import { freeFromJson } from "../lib/detail";
import { shellCommands } from "../lib/events";
import { comboParts, familyComboParts, setIdOf, shadowedPress, shadowingTrigger } from "../lib/format";
import { pressesFor } from "../lib/press";
import { queryCombo } from "../lib/query";
import { renderTemplate } from "../lib/templates";
import { errorMessage, shortTitle } from "../lib/text";
import { logPath, trigger } from "../lib/trigger/run";
import { appRequirement, frontVerdict, triggerTitle } from "../lib/trigger/safety";
import type {
  Binding,
  Combo,
  ComboQuery,
  Family,
  Filter,
  FormatContext,
  LaunchInfo,
  Member,
  Model,
  Row,
  TriggerPlan,
} from "../lib/types";
import type { StoredState } from "../hooks/useStoredState";
import { KeyboardMapView } from "./KeyboardMapView";
import { MemberPicker } from "./MemberPicker";

// The action panels of every row kind. A row says what each action it offers does; lib/actions.ts
// lays the panel out (order, sections, chords) and Panel renders that layout, so the shortcuts the
// tests check are the ones the user gets. Every handler goes through guard(): a rejected action
// handler would fail the whole command in Tinycast.

/** Everything a row's actions need from the screen they are on. */
export interface ViewContext {
  model: Model;
  launch: LaunchInfo;
  ctx: FormatContext;
  stored: StoredState;
  reload: () => void;
  confirm: "risky" | "always" | "never";
  /** The text typed in the list, for the picker's “Matches for …” section. */
  query: string;
  /** The list's filter; absent in the picker, which has none. */
  filter?: FilterControls;
}

/** The list's filter as the actions see it: what it is, and a way to change it. */
export interface FilterControls {
  current: Filter;
  /** Sets the list's filter; with clearSearch, empties the search field too. */
  apply: (filter: Filter, clearSearch: boolean) => void;
}

/** Whether the action panel is the list's or the picker's, where ↵ triggers. */
export type ActionPlace = "list" | "picker";

/**
 * What an action does on a row: runs a function, pushes a screen or copies text (computed only when
 * copied). The title defaults to the registry's, the icon to the action's own.
 */
export type ActionHandler =
  | { kind: "run"; run: () => unknown; failure?: string; title?: string; icon?: Image.ImageLike }
  | { kind: "push"; target: ReactNode; title?: string }
  | { kind: "copy"; text: () => string; toast: string };

/** The actions a row offers, by id; lib/actions.ts decides which of them its panel shows, where and on which chord. */
export type Handlers = Partial<Record<ActionId, ActionHandler>>;

const icons: Record<ActionId, Image.ImageLike> = {
  showDetails: Icon.Sidebar,
  trigger: Icon.Play,
  second: Icon.Play,
  chooseAnother: Icon.List,
  triggerTwice: Icon.Repeat,
  triggerDelayed: Icon.Clock,
  choose: Icon.List,
  triggerLast: Icon.Repeat,
  toggleDetail: Icon.Sidebar,
  copyShortcut: Icon.Clipboard,
  copyCommand: Icon.Clipboard,
  keyboardMap: Icon.Keyboard,
  showInSection: Icon.List,
  reload: Icon.ArrowClockwise,
  copyDescription: Icon.Clipboard,
  copyManipulator: Icon.Clipboard,
  openTriggerLog: Icon.Document,
  openPreferences: Icon.Gear,
  copyFrom: Icon.Clipboard,
  copyFreeKeys: Icon.Clipboard,
  showKeyboardMap: Icon.Keyboard,
  showLayer: Icon.Layers,
  searchAll: Icon.MagnifyingGlass,
  showSet: Icon.List,
  showInFinder: Icon.Finder,
};

const triggerFailure = "Couldn't trigger the shortcut";

/**
 * Wraps an action handler: a thrown error or a rejected promise becomes a failure toast, because in
 * Tinycast an uncaught one fails the whole command.
 */
export function guard(action: () => unknown, failure = "Something went wrong"): () => Promise<void> {
  return async () => {
    try {
      await action();
    } catch (error) {
      console.error(error);
      try {
        await showToast({ style: Toast.Style.Failure, title: failure, message: errorMessage(error) });
      } catch {
        // Nothing left to report it with.
      }
    }
  };
}

/** Copies the text and confirms with a toast, leaving the window open (Action.CopyToClipboard closes it). */
export async function copyText(text: string, title: string): Promise<void> {
  await Clipboard.copy(text);
  await showToast({ style: Toast.Style.Success, title, message: text.length > 80 ? `${text.slice(0, 79)}…` : text });
}

/**
 * The panel of a kind with the actions in `handlers`, as panelLayout lays it out; with `full` false,
 * only its first and ⌘↵ actions, for a row that isn't selected.
 */
export function Panel(props: { kind: PanelKind; handlers: Handlers; full?: boolean }) {
  const { kind, handlers, full = true } = props;
  const layout = panelLayout(kind, (id) => handlers[id] !== undefined);
  return (
    <ActionPanel>
      {(full ? layout : minimalLayout(layout)).map((section, index) => (
        <ActionPanel.Section key={index}>
          {section.map((entry) => actionElement(entry, handlers[entry.id]))}
        </ActionPanel.Section>
      ))}
    </ActionPanel>
  );
}

/** One entry of a layout as its Action: the handler's behaviour with the entry's chord. */
function actionElement(entry: PanelAction, handler: ActionHandler | undefined): ReactElement | null {
  if (!handler) return null;
  const { id } = entry;
  const shortcut: Keyboard.Shortcut | undefined = entry.shortcut && {
    modifiers: entry.shortcut.modifiers,
    key: entry.shortcut.key as Keyboard.KeyEquivalent,
  };
  switch (handler.kind) {
    case "run":
      return (
        <Action
          key={id}
          title={handler.title ?? actions[id].title}
          icon={handler.icon ?? icons[id]}
          shortcut={shortcut}
          onAction={guard(handler.run, handler.failure)}
        />
      );
    case "push":
      return (
        <Action.Push
          key={id}
          title={handler.title ?? actions[id].title}
          icon={icons[id]}
          shortcut={shortcut}
          target={handler.target}
        />
      );
    case "copy":
      return (
        <Action
          key={id}
          title={actions[id].title}
          icon={icons[id]}
          shortcut={shortcut}
          onAction={guard(() => copyText(handler.text(), handler.toast), "Couldn't copy")}
        />
      );
  }
}

/**
 * What every screen offers: ⌘R, which picks up edits made to karabiner.json while the command is
 * open, and the extension's preferences.
 */
export function screenHandlers(reload: () => void): Handlers {
  return {
    reload: { kind: "run", run: reload, failure: "Couldn't reload" },
    openPreferences: { kind: "run", run: openExtensionPreferences, failure: "Couldn't open the preferences" },
  };
}

/**
 * What every row offers on top: Show Details, which a click runs too and so never hides the pane,
 * and ⌘D, which shows or hides it on every screen and is kept for the next launch.
 */
function rowHandlers(view: ViewContext): Handlers {
  return {
    ...screenHandlers(view.reload),
    showDetails: { kind: "run", run: view.stored.showDetail },
    toggleDetail: { kind: "run", title: detailTitle(view.stored.showingDetail), run: view.stored.toggleDetail },
  };
}

/** The actions of a row of any kind; rows that aren't selected get only their first and ⌘↵ ones. */
export function RowActions(props: { row: Row; view: ViewContext; place: ActionPlace; full: boolean }) {
  const { row, view, place, full } = props;
  switch (row.kind) {
    case "single":
      return (
        <ConcreteActions
          binding={row.entry.binding}
          title={row.entry.text.title}
          sectionId={row.entry.sectionId}
          view={view}
          place={place}
          full={full}
        />
      );
    case "member":
      return (
        <ConcreteActions
          binding={row.member.binding}
          title={row.text.title}
          sectionId={row.family.sectionId}
          member={{ family: row.family, member: row.member }}
          view={view}
          place={place}
          full={full}
        />
      );
    case "family":
      return <FamilyActions family={row.entry.family} matches={row.matches} view={view} full={full} />;
    case "free":
      return <FreeActions combo={row.combo} view={view} full={full} />;
    case "free-keys":
      return (
        <Panel
          kind="freeKeys"
          full={full}
          handlers={{
            ...rowHandlers(view),
            showKeyboardMap: { kind: "push", target: <KeyboardMapView firstSetId={row.setId} /> },
            copyFreeKeys: { kind: "copy", text: () => row.keys.join(" "), toast: "Copied the free keys" },
          }}
        />
      );
    case "layer": {
      const section = row.section;
      // A layer without bindings has no section to show; its ↵ shows the details then (see actions.ts).
      return (
        <Panel
          kind="layer"
          full={full}
          handlers={{
            ...rowHandlers(view),
            ...(section
              ? { showLayer: { kind: "run", run: () => view.filter?.apply({ kind: "section", id: section.id }, true) } }
              : {}),
          }}
        />
      );
    }
    case "more":
      return (
        <Panel
          kind="more"
          full={full}
          handlers={{
            ...rowHandlers(view),
            searchAll: { kind: "run", run: () => view.filter?.apply({ kind: "all" }, false) },
          }}
        />
      );
  }
}

/**
 * The panel of a single binding or a family member: Show Details, the trigger variants, then the
 * views and copies. In the picker ↵ triggers.
 */
function ConcreteActions(props: {
  binding: Binding;
  title: string;
  sectionId: string;
  member?: { family: Family; member: Member };
  view: ViewContext;
  place: ActionPlace;
  full: boolean;
}) {
  const { binding, title, sectionId, member, view, place, full } = props;
  const { launch, ctx } = view;
  const run = binding.run;
  const verdict = frontVerdict(binding.contexts, launch);
  const fire = (plan: TriggerPlan, repeat: 1 | 2, delayMs: 0 | 3000) =>
    fireBinding(view, binding, plan, title, { repeat, delayMs }, member);
  const combo = () => comboParts(binding.combo, ctx).text;
  const second = run.ok ? run.plans[1] : undefined;
  const appSpecific = appRequirement(binding.contexts, launch.apps) !== undefined;

  const handlers: Handlers = {
    ...rowHandlers(view),
    trigger: run.ok
      ? {
          kind: "run",
          title: triggerTitle(run.plans[0], verdict),
          run: () => fire(run.plans[0], 1, 0),
          failure: triggerFailure,
        }
      : {
          kind: "run",
          title: "Can't Trigger",
          icon: Icon.MinusCircle,
          run: () => showToast({ style: Toast.Style.Failure, title: `Can't trigger ${combo()}`, message: run.reason }),
        },
    second: second
      ? { kind: "run", title: triggerTitle(second, verdict), run: () => fire(second, 1, 0), failure: triggerFailure }
      : undefined,
    chooseAnother: member
      ? {
          kind: "push",
          title: chooseAnotherTitle(member.family.placeholder),
          target: <MemberPicker familyId={member.family.id} fallback={member.family} />,
        }
      : undefined,
    triggerTwice: run.ok ? { kind: "run", run: () => fire(run.plans[0], 2, 0), failure: triggerFailure } : undefined,
    triggerDelayed:
      run.ok && !appSpecific
        ? { kind: "run", run: () => fire(run.plans[0], 1, 3000), failure: triggerFailure }
        : undefined,
    copyShortcut: { kind: "copy", text: combo, toast: "Copied the shortcut" },
    copyCommand: { kind: "copy", text: () => commandText(binding), toast: "Copied the command" },
    keyboardMap: { kind: "push", target: <KeyboardMapView firstSetId={binding.setId} /> },
    showInSection: showInSection(sectionId, view),
    copyDescription: { kind: "copy", text: () => binding.description, toast: "Copied the description" },
    // The manipulator as karabiner.json has it, not as extraction normalized it.
    copyManipulator: {
      kind: "copy",
      text: () => JSON.stringify(binding.original, null, 2),
      toast: "Copied the manipulator",
    },
    openTriggerLog: triggerLog(),
  };
  return <Panel kind={place === "picker" ? "picker" : "concrete"} handlers={handlers} full={full} />;
}

/** A family row's panel: ↵ opens the picker, ⌘↵ repeats the member triggered last. */
function FamilyActions(props: { family: Family; matches?: Member[]; view: ViewContext; full: boolean }) {
  const { family, matches, view, full } = props;
  const lastValue = view.stored.lastValues.get(family.id);
  // A remembered value whose member is gone (the config changed) is ignored.
  const last = lastValue === undefined ? undefined : family.members.find((m) => m.value === lastValue);
  const lastRun = last?.binding.run;

  const handlers: Handlers = {
    ...rowHandlers(view),
    choose: {
      kind: "push",
      title: chooseTitle(family.placeholder),
      target: (
        <MemberPicker
          familyId={family.id}
          fallback={family}
          matches={matches?.map((m) => m.binding.id)}
          matchQuery={matches ? view.query : undefined}
        />
      ),
    },
    triggerLast:
      last && lastRun?.ok
        ? {
            kind: "run",
            title: triggerWithTitle(last.value),
            run: () =>
              fireBinding(
                view,
                last.binding,
                lastRun.plans[0],
                shortTitle(last.binding.description, view.model.qualifiers).title,
                { repeat: 1, delayMs: 0 },
                { family, member: last },
              ),
            failure: triggerFailure,
          }
        : undefined,
    copyShortcut: { kind: "copy", text: () => familyComboParts(family, view.ctx).text, toast: "Copied the shortcut" },
    copyCommand: {
      kind: "copy",
      text: () =>
        family.actionTemplate
          ? renderTemplate(family.actionTemplate, family.placeholder)
          : commandText(family.members[0].binding),
      toast: "Copied the command",
    },
    keyboardMap: { kind: "push", target: <KeyboardMapView firstSetId={family.members[0].binding.setId} /> },
    showInSection: showInSection(family.sectionId, view),
    copyDescription: {
      kind: "copy",
      text: () => renderTemplate(family.template, family.placeholder),
      toast: "Copied the description",
    },
  };
  return <Panel kind="family" handlers={handlers} full={full} />;
}

/** A Free row's panel: the free combo and its Karabiner `from` to copy, and the keyboard map of its set. */
function FreeActions(props: { combo: ComboQuery; view: ViewContext; full: boolean }) {
  const { combo, view, full } = props;
  const { model } = view;
  const queried = queryCombo(combo, model);
  const handlers: Handlers = {
    ...rowHandlers(view),
    copyShortcut: { kind: "copy", text: () => comboParts(queried, view.ctx).text, toast: "Copied the shortcut" },
    copyFrom: { kind: "copy", text: () => freeFromJson(combo, model), toast: "Copied the Karabiner JSON" },
    keyboardMap: { kind: "push", target: <KeyboardMapView firstSetId={mapSetOf(combo, queried, model)} /> },
  };
  return <Panel kind="free" handlers={handlers} full={full} />;
}

/** ⌘L, only offered where it changes something: not while the list already shows that section. */
function showInSection(sectionId: string, view: ViewContext): ActionHandler | undefined {
  const controls = view.filter;
  if (!controls || (controls.current.kind === "section" && controls.current.id === sectionId)) return undefined;
  return { kind: "run", run: () => controls.apply({ kind: "section", id: sectionId }, true) };
}

/** The log only exists after a failed trigger, and none can happen while the window is open. */
let logExists: boolean | undefined;

function triggerLog(): ActionHandler | undefined {
  logExists ??= safeExists(logPath());
  return logExists ? { kind: "run", run: () => open(logPath()), failure: "Couldn't open the trigger log" } : undefined;
}

function safeExists(path: string): boolean {
  try {
    return existsSync(path);
  } catch {
    return false;
  }
}

/**
 * The modifier set the keyboard map opens on for a free combo: its own set when bindings use it,
 * else the first set in use that one of its presses stands for, so a side-less "⌘ 1" opens on
 * left ⌘ when only left ⌘ is in use.
 */
function mapSetOf(query: ComboQuery, combo: Combo, model: Model): string {
  const own = setIdOf(combo, model.hyper);
  const candidates = [
    own,
    ...pressesFor(query, model.hyper).map((press) => setIdOf({ ...combo, mandatory: press }, model.hyper)),
  ];
  return candidates.find((id) => model.sets.some((set) => set.id === id)) ?? own;
}

/**
 * Triggers a binding through trigger/run.ts: the plan the action chose, with the combo and the short
 * title for the dialog and the notifications, remembering a member's value for its family's ⌘↵.
 * trigger() checks the app in front itself and switches to the app the binding needs.
 */
async function fireBinding(
  view: ViewContext,
  binding: Binding,
  plan: TriggerPlan,
  title: string,
  mode: { repeat: 1 | 2; delayMs: 0 | 3000 },
  member?: { family: Family; member: Member },
): Promise<void> {
  const { model, launch, ctx } = view;
  const combo = comboParts(binding.combo, ctx).text;
  const other = binding.shadowedBy ? model.byId.get(binding.shadowedBy) : undefined;
  const by = other ? `“${shortTitle(other.description, model.qualifiers).title}”` : shadowingTrigger(binding, model);
  await trigger(
    {
      binding,
      plan,
      label: title,
      combo,
      mode,
      launch,
      confirm: view.confirm,
      ...(member ? { remember: { familyId: member.family.id, value: member.member.value } } : {}),
      ...(by ? { shadowed: { by, press: shadowedPress(binding, ctx) } } : {}),
    },
    { rememberValue: view.stored.rememberValue },
  );
}

/**
 * What Copy Command copies: the binding's shell commands verbatim, their variable prefix included,
 * one per line; for key outputs, the output lists as Karabiner JSON.
 */
export function commandText(binding: Binding): string {
  const commands = shellCommands(binding.manipulator);
  if (commands.length > 0) return commands.join("\n");
  // JSON leaves the lists that aren't there out.
  const { to, to_if_alone, to_if_held_down, to_after_key_up, to_delayed_action } = binding.manipulator;
  return JSON.stringify({ to, to_if_alone, to_if_held_down, to_after_key_up, to_delayed_action }, null, 2);
}

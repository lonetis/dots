import { Icon, List } from "@raycast/api";
import { useMemo } from "react";
import { sortModifiers } from "../lib/format";
import { parseModifier } from "../lib/keys";
import { keymapMarkdown, setTitle, usageBySet, usageCounts } from "../lib/keymap";
import type { ModifierKind, ModifierSet, SetUsage } from "../lib/types";
import { useOnTop } from "../hooks/store";
import { useModel } from "../hooks/useModel";
import { iconImage } from "./icons";
import { Panel, screenHandlers } from "./RowActions";
import { ShortcutList, StatusEmptyView } from "./ShortcutList";

// The Keyboard Map: one row per modifier set and layer in use, with a text map of the
// keyboard in the detail pane. Tinycast's own filtering is enough for some twenty rows, so the list
// filters natively, with keywords for the modifier names people type.

/**
 * The keyboard map, as its own command or pushed by ⌘G and Free keys rows; `firstSetId` comes first,
 * because Tinycast selects the first row and `selectedItemId` is unreliable.
 */
export function KeyboardMapView(props: { firstSetId?: string }) {
  const { firstSetId } = props;
  const { state, reload } = useModel();
  // A covered map leaves out its keyboard maps and actions: Tinycast sends every screen on each update.
  const onTop = useOnTop();
  const model = state.status === "ready" ? state.model : undefined;
  const usages = useMemo(() => {
    if (!model) return [];
    const all = usageBySet(model);
    const first = all.findIndex((usage) => usage.set.id === firstSetId);
    return first > 0 ? [all[first], ...all.slice(0, first), ...all.slice(first + 1)] : all;
  }, [model, firstSetId]);

  return (
    <List isShowingDetail={usages.length > 0} searchBarPlaceholder="Search modifier combinations and layers…">
      {!model ? (
        <StatusEmptyView state={state} reload={reload} />
      ) : (
        <List.EmptyView icon={Icon.Keyboard} title="No modifier combinations" description={model.path} />
      )}
      {model &&
        usages.map((usage) => {
          const counts = usageCounts(usage, model.layout);
          return (
            <List.Item
              key={usage.set.id}
              id={`set:${usage.set.id}`}
              icon={iconImage(
                usage.set.layer
                  ? { kind: "icon", name: "Layers" }
                  : { kind: "icon", name: "Circle", ...(usage.set.color ? { tint: usage.set.color } : {}) },
              )}
              title={setTitle(usage.set, model)}
              keywords={setKeywords(usage.set, model.hyper?.name)}
              accessories={[{ text: `${counts.used} used` }, { tag: `${counts.free} free` }]}
              detail={onTop ? <List.Item.Detail markdown={keymapMarkdown(usage, model)} /> : undefined}
              actions={onTop ? <SetActions usage={usage} reload={reload} /> : undefined}
            />
          );
        })}
    </List>
  );
}

function SetActions(props: { usage: SetUsage; reload: () => void }) {
  const { usage, reload } = props;
  return (
    <Panel
      kind="keymap"
      handlers={{
        ...screenHandlers(reload),
        showSet: { kind: "push", target: <ShortcutList initialSet={usage.set.id} /> },
        copyFreeKeys: { kind: "copy", text: () => usage.free.join(" "), toast: "Copied the free keys" },
      }}
    />
  );
}

/** The names people type for each modifier kind: the short one, the long one, then other synonyms. */
const kindWords: Record<ModifierKind, string[]> = {
  command: ["cmd", "command"],
  option: ["opt", "option", "alt"],
  control: ["ctrl", "control"],
  shift: ["shift"],
  fn: ["fn"],
  caps_lock: ["caps"],
};

/**
 * What people type for a set, beside its label: the modifier names ("cmd", "alt"), "right" for
 * right-side ones, the Hyper name, and for a layer "hold", "layer" and its variable. Tinycast matches
 * the whole query against one field at a time, so the set is also spelled out in label order with
 * each kind's first, second and third name ("hyper opt cmd", "hyper option command", "hyper alt
 * cmd"): "hyper cmd" or "right cmd" then matches one of them with its letters in order.
 */
export function setKeywords(set: ModifierSet, hyperName?: string): string[] {
  if (set.layer) return ["hold", "layer", set.layer.variable];
  if (!set.id.startsWith("mods:")) return [];
  const names = set.id.slice("mods:".length).split("+");
  const head = names.includes("hyper") && hyperName ? [hyperName.toLowerCase()] : [];
  const modifiers = sortModifiers(names.map(parseModifier).filter((modifier) => modifier !== undefined));
  const words = new Set<string>(head);
  for (const modifier of modifiers) {
    for (const word of kindWords[modifier.kind]) words.add(word);
    if (modifier.side === "right") words.add("right");
  }
  for (const index of [0, 1, 2]) {
    const parts = modifiers.map((modifier) => {
      const spellings = kindWords[modifier.kind];
      return `${modifier.side === "right" ? "right " : ""}${spellings[index] ?? spellings[0]}`;
    });
    const phrase = [...head, ...parts].join(" ");
    if (phrase) words.add(phrase);
  }
  return [...words];
}

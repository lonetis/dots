import { Color, Icon, List, type Image } from "@raycast/api";
import { rowDetail } from "../lib/detail";
import { outputLists } from "../lib/events";
import {
  comboParts,
  conditionText,
  familyComboParts,
  setLabel,
  shadowedPress,
  shadowingTrigger,
  valuePreview,
} from "../lib/format";
import { bindingIcon, memberRowIcon } from "../lib/icons";
import { queryCombo } from "../lib/query";
import { layerTitle } from "../lib/sections";
import { countText } from "../lib/view";
import type { Binding, ComboParts, DetailView, Family, Member, MetadataItem, Model, Row } from "../lib/types";
import { iconImage, tagColor } from "./icons";
import { RowActions, type ActionPlace, type ViewContext } from "./RowActions";

// One List.Item per row: the icon, the title with the full text as tooltip, a subtitle only
// while the detail pane is hidden, and accessories that end in the colored modifier tag and the key.
// Tinycast serializes the whole tree on every keystroke and every move of the selection, so a row's
// look is computed once per model, and only the rows around the selection get a detail and a whole
// action panel.

/** A row's look, without what depends on the detail pane or on searching. */
export interface RowLook {
  icon?: Image.ImageLike;
  title: string;
  /** The full text, when the title was cut. */
  tooltip?: string;
  /** The subtitle while browsing and while searching; search rows say which section they come from. */
  browseSubtitle?: string;
  searchSubtitle?: string;
  /** Left to right. `keep` ones stay while the detail pane shows: status, modifier tag and key. */
  accessories: { accessory: List.Item.Accessory; keep: boolean }[];
}

/** Looks and details of the rows, by row, for one model and launch: rebuilt with them. */
export interface RowCache {
  looks: Map<string, RowLook>;
  details: Map<string, DetailView>;
}

/** An empty cache, made anew whenever the model, the launch info or the last values change. */
export function newRowCache(): RowCache {
  return { looks: new Map(), details: new Map() };
}

/**
 * Rows whose text depends on more than their id (a family row's matches, a Free row's combo, the
 * More row's count) are cheap and computed afresh; the rest are cached by kind and id.
 */
function cacheKey(row: Row): string | undefined {
  if (row.kind === "single" || row.kind === "member" || (row.kind === "family" && !row.matches)) {
    return `${row.kind}:${row.id}`;
  }
  return undefined;
}

/**
 * Which actions a row gets: its whole panel (the selected row and the first one), its first and ⌘↵
 * actions (every other row), or none, on a screen a pushed one covers.
 */
export type RowPanel = "full" | "minimal" | "none";

/** The List.Item of a row: detail and actions included, with an explicit id as Tinycast needs. */
export function RowItem(props: {
  row: Row;
  /** The List.Item id, unique within the list; the row id by default. */
  itemId?: string;
  view: ViewContext;
  cache: RowCache;
  searching: boolean;
  place?: ActionPlace;
  panel: RowPanel;
  /** Whether the row passes its detail while the pane shows: only the rows detailRowIds picks do. */
  detail: boolean;
  /** Overrides the look, for the picker's rows. */
  look?: RowLook;
}) {
  const { row, itemId = row.id, view, cache, searching, place = "list", panel } = props;
  const showingDetail = view.stored.showingDetail;
  const look = props.look ?? cachedLook(row, view, cache);
  const subtitle = showingDetail ? undefined : searching ? look.searchSubtitle : look.browseSubtitle;
  const accessories = look.accessories.filter((a) => a.keep || !showingDetail).map((a) => a.accessory);

  return (
    <List.Item
      id={itemId}
      icon={look.icon}
      title={look.tooltip ? { value: look.title, tooltip: look.tooltip } : look.title}
      subtitle={subtitle || undefined}
      accessories={accessories.length > 0 ? accessories : undefined}
      detail={showingDetail && props.detail ? <ItemDetail detail={cachedDetail(row, view, cache)} /> : undefined}
      actions={
        panel === "none" ? undefined : <RowActions row={row} view={view} place={place} full={panel === "full"} />
      }
    />
  );
}

/**
 * The items that pass their detail while the pane shows, from the item ids in display order: the
 * selected one, or the first while none is reported or the selected one is gone, and the items before
 * and after it, so an arrow key lands on a filled pane; and the first item, which Tinycast selects
 * by itself when the rows change. A pane costs about 1.5 KB of the JSON sent on every update.
 */
export function detailRowIds(ids: string[], selectedId: string | null | undefined): Set<string> {
  const found = selectedId == null ? -1 : ids.indexOf(selectedId);
  const at = Math.max(found, 0);
  return new Set(ids.slice(Math.max(at - 1, 0), at + 2).concat(ids.slice(0, 1)));
}

/** A detail pane from lib/detail's view: markdown with the metadata stacked below it. */
function ItemDetail({ detail }: { detail: DetailView }) {
  return (
    <List.Item.Detail
      markdown={detail.markdown}
      metadata={detail.metadata.length > 0 ? <DetailMetadata items={detail.metadata} /> : undefined}
    />
  );
}

function DetailMetadata({ items }: { items: MetadataItem[] }) {
  return (
    <List.Item.Detail.Metadata>
      {items.map((item, index) => {
        switch (item.kind) {
          case "separator":
            return <List.Item.Detail.Metadata.Separator key={index} />;
          case "label":
            return (
              <List.Item.Detail.Metadata.Label
                key={index}
                title={item.title}
                text={item.color ? { value: item.text, color: tagColor(item.color) } : item.text}
                icon={item.icon ? iconImage(item.icon) : undefined}
              />
            );
          case "tags":
            return (
              <List.Item.Detail.Metadata.TagList key={index} title={item.title}>
                {item.tags.map((tag, tagIndex) => (
                  <List.Item.Detail.Metadata.TagList.Item
                    key={tagIndex}
                    text={tag.text}
                    color={tagColor(tag.color)}
                    icon={tag.icon ? iconImage(tag.icon) : undefined}
                  />
                ))}
              </List.Item.Detail.Metadata.TagList>
            );
        }
      })}
    </List.Item.Detail.Metadata>
  );
}

function cachedLook(row: Row, view: ViewContext, cache: RowCache): RowLook {
  const key = cacheKey(row);
  const cached = key ? cache.looks.get(key) : undefined;
  if (cached) return cached;
  const look = rowLook(row, view);
  if (key) cache.looks.set(key, look);
  return look;
}

function cachedDetail(row: Row, view: ViewContext, cache: RowCache): DetailView {
  const key = cacheKey(row);
  const cached = key ? cache.details.get(key) : undefined;
  if (cached) return cached;
  const detail = rowDetail(row, view.model, view.launch, {
    ...view.ctx,
    apps: view.launch.apps,
    confirm: view.confirm,
    lastValues: view.stored.lastValues,
  });
  if (key) cache.details.set(key, detail);
  return detail;
}

/** How a row of each kind reads in the list. */
function rowLook(row: Row, view: ViewContext): RowLook {
  const { model, launch, ctx } = view;
  switch (row.kind) {
    case "single": {
      const { binding, text } = row.entry;
      return {
        icon: iconImage(bindingIcon(binding, text.title, launch.apps)),
        title: text.title,
        tooltip: tooltipOf(text.title, text.full),
        browseSubtitle: text.rest || (binding.synthesized ? "no description in karabiner.json" : undefined),
        searchSubtitle: sectionTitle(model, row.entry.sectionId),
        accessories: [
          ...(text.qualifier
            ? [{ accessory: { text: { value: text.qualifier, color: Color.SecondaryText } }, keep: false }]
            : []),
          ...conditionAccessory(binding.contexts, view),
          ...deviceAccessory(binding),
          ...statusAccessory(binding, view),
          ...(isTapHold(binding) ? [{ accessory: { text: "tap · hold" }, keep: false }] : []),
          ...comboAccessories(comboParts(binding.combo, ctx)),
        ],
      };
    }
    case "family": {
      const { family, text } = row.entry;
      const matches = row.matches;
      return {
        icon: Icon.Layers,
        title: text.title,
        tooltip: tooltipOf(text.title, text.full),
        browseSubtitle: matches ? matchesText(matches) : valuePreview(family, ctx),
        searchSubtitle: matches ? matchesText(matches) : valuePreview(family, ctx),
        accessories: [
          ...familyCondition(family, view),
          ...deviceAccessory(family.members[0].binding),
          { accessory: { text: `${family.members.length} ${family.plural}` }, keep: false },
          ...comboAccessories(familyComboParts(family, ctx)),
        ],
      };
    }
    case "member": {
      const { member, text } = row;
      return {
        icon: iconImage(memberRowIcon(row.family, member, text.title, launch.apps)),
        title: text.title,
        tooltip: tooltipOf(text.title, text.full),
        browseSubtitle: member.note?.kind === "inserted" ? member.note.text : undefined,
        searchSubtitle: sectionTitle(model, row.family.sectionId),
        accessories: [
          ...conditionAccessory(member.binding.contexts, view),
          ...deviceAccessory(member.binding),
          ...differsAccessory(member),
          ...statusAccessory(member.binding, view),
          ...comboAccessories(comboParts(member.binding.combo, ctx)),
        ],
      };
    }
    case "free": {
      const parts = comboParts(queryCombo(row.combo, model), ctx);
      return {
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
        title: `${row.combo.canonical || parts.text} is free${row.where ? ` ${row.where.free}` : ""}`,
        browseSubtitle: "not bound in Karabiner; macOS or apps may still use it",
        searchSubtitle: "not bound in Karabiner; macOS or apps may still use it",
        accessories: comboAccessories(parts),
      };
    }
    case "free-keys": {
      const label = model.sets.find((set) => set.id === row.setId)?.label ?? setLabel(row.setId, ctx, model.layers);
      const keys = row.keys.join(" ");
      return {
        icon: { source: Icon.CheckCircle, tintColor: Color.Green },
        title: `Free with ${label}`,
        browseSubtitle: keys,
        searchSubtitle: keys,
        accessories: [{ accessory: { text: countText(row.keys.length, "key") }, keep: true }],
      };
    }
    case "layer": {
      const count = countText(row.section?.bindingCount ?? 0, "shortcut");
      return {
        icon: Icon.Layers,
        title: row.section?.title ?? layerTitle(row.layer, ctx),
        browseSubtitle: count,
        searchSubtitle: count,
        accessories: [],
      };
    }
    case "more":
      return {
        icon: Icon.MagnifyingGlass,
        title: `${countText(row.count, "more match")} outside ${row.filterTitle}`,
        accessories: [],
      };
  }
}

/** The colored modifier tag, with the keys to press as its tooltip, then the key in the primary text color. */
export function comboAccessories(parts: ComboParts): RowLook["accessories"] {
  const result: RowLook["accessories"] = [];
  if (parts.modifiers) {
    const color = tagColor(parts.color);
    result.push({
      accessory: { tag: color ? { value: parts.modifiers, color } : parts.modifiers, tooltip: parts.physical },
      keep: true,
    });
  }
  if (parts.key) {
    result.push({
      accessory: {
        text: { value: parts.key, color: Color.PrimaryText },
        ...(parts.modifiers ? {} : { tooltip: parts.physical }),
      },
      keep: true,
    });
  }
  return result;
}

/** The orange "in UTM" tag of a binding that only works in some apps or states. */
export function conditionAccessory(contexts: Binding["contexts"], view: ViewContext): RowLook["accessories"] {
  const text = conditionText(contexts, view.launch.apps);
  return text ? [{ accessory: { tag: { value: text, color: Color.Orange } }, keep: false }] : [];
}

/**
 * The tag of a device's own function key or simple modification ("device 1452:832"), which only
 * applies to that keyboard. A family's members share their device, since grouping keeps devices apart.
 */
export function deviceAccessory(binding: Binding): RowLook["accessories"] {
  return binding.device ? [{ accessory: { tag: { value: `device ${binding.device}` } }, keep: false }] : [];
}

/** A family's condition tag, when every member shares it. */
function familyCondition(family: Family, view: ViewContext): RowLook["accessories"] {
  const texts = new Set(family.members.map((member) => conditionText(member.binding.contexts, view.launch.apps)));
  if (texts.size !== 1) return [];
  const [text] = texts;
  return text ? [{ accessory: { tag: { value: text, color: Color.Orange } }, keep: false }] : [];
}

/** The ⚠ of a binding Karabiner never reaches, or the ⊘ of one that can't be triggered, with the reason. */
export function statusAccessory(binding: Binding, view: ViewContext): RowLook["accessories"] {
  if (binding.shadowedBy) {
    const other = view.model.byId.get(binding.shadowedBy);
    const press = shadowedPress(binding, view.ctx);
    const by = other ? `“${other.description}”` : (shadowingTrigger(binding, view.model) ?? "another shortcut");
    return [
      {
        accessory: {
          icon: { source: Icon.Warning, tintColor: Color.Red },
          tooltip: `Karabiner never runs this: ${by} takes ${press} first`,
        },
        keep: true,
      },
    ];
  }
  if (!binding.run.ok) {
    return [
      {
        accessory: {
          icon: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
          tooltip: `Can't be triggered: ${binding.run.reason}`,
        },
        keep: true,
      },
    ];
  }
  return [];
}

/** The orange "differs" tag of a variant whose description doesn't fit its family's template. */
export function differsAccessory(member: Member): RowLook["accessories"] {
  if (member.note?.kind !== "differs") return [];
  return [
    {
      accessory: { tag: { value: "differs", color: Color.Orange }, tooltip: member.note.description },
      keep: true,
    },
  ];
}

/** A key that does one thing when tapped and another when held, like ⇥ for Mission Control. */
function isTapHold(binding: Binding): boolean {
  const filled = new Set(
    outputLists(binding.manipulator).flatMap((list) => (list.events.length > 0 ? [list.slot] : [])),
  );
  const tap = filled.has("to_if_alone") || (filled.has("to_after_key_up") && filled.has("to_if_held_down"));
  const hold = filled.has("to_if_held_down") || (filled.has("to_if_alone") && filled.has("to"));
  return tap && hold;
}

/** "12 match: Google Chrome, Google Chrome Canary, …": what a search matched in a family. */
function matchesText(matches: Member[]): string {
  const shown = matches.slice(0, 3).map((member) => member.value);
  return `${matches.length} match: ${shown.join(", ")}${matches.length > shown.length ? ", …" : ""}`;
}

function sectionTitle(model: Model, sectionId: string): string | undefined {
  return model.sections.find((section) => section.id === sectionId)?.title;
}

function tooltipOf(title: string, full: string): string | undefined {
  return full && full !== title ? full : undefined;
}

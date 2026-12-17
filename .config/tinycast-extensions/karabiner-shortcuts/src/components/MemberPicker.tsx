import { Icon, List } from "@raycast/api";
import { useMemo, useState } from "react";
import { comboParts, familyComboParts, formatContextOf } from "../lib/format";
import { memberIcon, memberRowIcon } from "../lib/icons";
import { rankMembers } from "../lib/search";
import { renderTemplate } from "../lib/templates";
import { capitalize, compressValues, glyphNames, shortTitle, splitEmojiLabel } from "../lib/text";
import type { Family, FormatContext, Member, Model, Row } from "../lib/types";
import { readSettings } from "../hooks/preferences";
import { useLaunch } from "../hooks/useLaunch";
import { useModel } from "../hooks/useModel";
import { useOnTop } from "../hooks/store";
import { useStoredState } from "../hooks/useStoredState";
import { iconImage } from "./icons";
import type { ViewContext } from "./RowActions";
import {
  comboAccessories,
  conditionAccessory,
  detailRowIds,
  deviceAccessory,
  differsAccessory,
  newRowCache,
  RowItem,
  statusAccessory,
  type RowLook,
} from "./RowItem";
import { StatusEmptyView } from "./ShortcutList";

// The family picker: ↵ on a family row pushes it, typing a key or a value selects the member,
// and ↵ triggers it. The engine only ever sees the member's own manipulator.

interface PickerSection {
  key: string;
  /** The section's own name; the first section shows the screen title instead, as Tinycast shows no navigationTitle. */
  label: string;
  members: Member[];
}

/**
 * The picker of one family. It finds the family again by id in the current model, so a reload while
 * it is open shows the new members; `matches` are binding ids for the same reason.
 */
export function MemberPicker(props: { familyId: string; fallback: Family; matches?: string[]; matchQuery?: string }) {
  const { familyId, fallback, matches, matchQuery } = props;
  const { launch } = useLaunch();
  const { state, reload } = useModel();
  const stored = useStoredState();
  const onTop = useOnTop();
  const [settings] = useState(readSettings);
  const [search, setSearch] = useState("");
  // As in the list, only the selected row and the first one get their whole action panel, and only
  // the rows around the selection a detail.
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const model = state.status === "ready" ? state.model : undefined;
  const family = useMemo(
    () => (model ? findFamily(model, familyId) : undefined) ?? fallback,
    [model, familyId, fallback],
  );
  const ctx = useMemo(() => (model ? formatContextOf(model) : undefined), [model]);
  const cache = useMemo(newRowCache, [model, launch, family, stored.lastValues]);

  if (!model || !ctx) {
    return (
      <List filtering={false} onSearchTextChange={setSearch} searchBarPlaceholder={pickerPlaceholder(fallback)}>
        <StatusEmptyView state={state} reload={reload} />
      </List>
    );
  }

  const view: ViewContext = { model, launch, ctx, stored, reload, confirm: settings.confirm, query: search };
  const entryTitle =
    model.entries.find((entry) => entry.kind === "family" && entry.id === family.id)?.text.title ??
    shortTitle(renderTemplate(family.template, family.placeholder), model.qualifiers).title;
  const screenTitle = `${entryTitle} · ${familyComboParts(family, ctx).text}`;
  const sections = pickerSections(family, search, ctx, stored.lastValues.get(family.id), matches, matchQuery);
  // A member can be in Last used and in the list below it; the section key keeps item ids unique.
  const itemIdOf = (section: PickerSection, member: Member) => `${section.key}:${member.binding.id}`;
  const itemIds = sections.flatMap((section) => section.members.map((member) => itemIdOf(section, member)));
  const detailIds = onTop && stored.showingDetail ? detailRowIds(itemIds, selectedId) : undefined;

  return (
    <List
      filtering={false}
      onSearchTextChange={setSearch}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder={pickerPlaceholder(family)}
      isShowingDetail={stored.showingDetail && sections.length > 0}
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={search.trim() ? `No ${family.placeholder} matches “${search.trim()}”` : screenTitle}
        description={`Type a key (${keyList(family, ctx)}) or part of a name`}
      />
      {sections.map((section, index) => (
        <List.Section
          key={section.key}
          title={index === 0 ? screenTitle : section.label}
          subtitle={index === 0 ? section.label : undefined}
        >
          {section.members.map((member) => {
            const itemId = itemIdOf(section, member);
            const text = shortTitle(member.binding.description, model.qualifiers);
            const row: Row = { kind: "member", id: `member:${member.binding.id}`, family, member, text };
            return (
              <RowItem
                key={itemId}
                row={row}
                itemId={itemId}
                view={view}
                cache={cache}
                searching={false}
                place="picker"
                panel={!onTop ? "none" : itemId === selectedId || itemId === itemIds[0] ? "full" : "minimal"}
                detail={detailIds?.has(itemId) ?? false}
                look={pickerLook(family, member, text.title, view)}
              />
            );
          })}
        </List.Section>
      ))}
    </List>
  );
}

/**
 * The picker's sections: Last used and the search's matches while nothing is typed, then the members
 * in source order (those the search didn't match, when there are matches); while typing, the members
 * rankMembers finds, best first.
 */
function pickerSections(
  family: Family,
  search: string,
  ctx: FormatContext,
  lastValue: string | undefined,
  matchIds: string[] | undefined,
  matchQuery: string | undefined,
): PickerSection[] {
  const typed = search.trim();
  const all = `${family.members.length} ${family.plural}`;
  if (typed) {
    const ranked = rankMembers(family, typed, ctx);
    return ranked.length > 0 ? [{ key: "ranked", label: `${ranked.length} of ${all}`, members: ranked }] : [];
  }
  const sections: PickerSection[] = [];
  const last = lastValue === undefined ? undefined : family.members.find((member) => member.value === lastValue);
  if (last) sections.push({ key: "last", label: "Last used", members: [last] });
  const matched = matchIds ? family.members.filter((member) => matchIds.includes(member.binding.id)) : [];
  if (matched.length > 0) {
    sections.push({ key: "matches", label: `Matches for “${matchQuery ?? ""}”`, members: matched });
    const others = family.members.filter((member) => !matched.includes(member));
    if (others.length > 0) sections.push({ key: "others", label: `Other ${family.plural}`, members: others });
  } else {
    sections.push({ key: "members", label: all, members: family.members });
  }
  return sections;
}

/**
 * How a member reads in the picker: its value as the title, the note its kind calls for, and the
 * row icon every member gets, so the titles line up even when only some values have their own.
 */
function pickerLook(family: Family, member: Member, rowTitle: string, view: ViewContext): RowLook {
  const { launch, ctx } = view;
  const isApp = memberIcon(family, member, launch.apps)?.kind === "app" || family.placeholder === "app";
  const icon = iconImage(memberRowIcon(family, member, rowTitle, launch.apps));
  const combo = comboAccessories(comboParts(member.binding.combo, ctx));
  const status = statusAccessory(member.binding, view);
  const condition = [...conditionAccessory(member.binding.contexts, view), ...deviceAccessory(member.binding)];
  const full = member.binding.description;

  if (family.table) {
    const { glyph, label } = splitEmojiLabel(member.value);
    const title = label ? `${glyph} ${label}` : member.value;
    const name = glyphNames(member.value)[0];
    return {
      icon,
      title,
      tooltip: full,
      browseSubtitle: name && name !== title ? name : undefined,
      accessories: [...condition, ...status, ...combo],
    };
  }
  if (!isApp && isIdentifier(member.value)) {
    const note =
      member.note?.kind === "inserted"
        ? member.note.text
        : member.note?.kind === "differs"
          ? "behaves differently, see details"
          : undefined;
    return {
      icon,
      title: `${capitalize(family.placeholder)} ${member.value}`,
      tooltip: full,
      browseSubtitle: note,
      accessories: [...condition, ...differsAccessory(member), ...status, ...combo],
    };
  }
  return {
    icon,
    title: member.value,
    tooltip: full,
    accessories: [...condition, ...differsAccessory(member), ...status, ...combo],
  };
}

/** Values like workspace "7" or "Q" read as "Workspace 7"; names stand on their own. */
function isIdentifier(value: string): boolean {
  return /^[\p{L}\p{N}]{1,3}$/u.test(value);
}

/** "Type a key or an app": the search field names the family's placeholder. */
function pickerPlaceholder(family: Family): string {
  const article = /^[aeiou]/i.test(family.placeholder) ? "an" : "a";
  return `Type a key or ${article} ${family.placeholder}`;
}

/** The members' keys compressed into ranges, for the empty view: "A–Z, Ä, Ö, Ü". */
function keyList(family: Family, ctx: FormatContext): string {
  const keys = [...new Set(family.members.map((member) => comboParts(member.binding.combo, ctx).key))];
  // Digits in keyboard order (1–9, 0), then A–Z, then other letters and symbols, so the ranges read
  // as on the keyboard: "1–9, 0, A–Z, Ä, Ö, Ü".
  const rank = (key: string) =>
    /^[1-9]$/.test(key) ? 0 : key === "0" ? 1 : /^[A-Z]$/.test(key) ? 2 : [...key].length === 1 ? 3 : 4;
  keys.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
  return compressValues(keys);
}

function findFamily(model: Model, id: string): Family | undefined {
  for (const entry of model.entries) {
    if (entry.kind === "family" && entry.family.id === id) return entry.family;
  }
  return undefined;
}

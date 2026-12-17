import { clearSearchBar, Color, Icon, List, showInFinder } from "@raycast/api";
import { dirname } from "node:path";
import { useMemo, useState } from "react";
import { formatContextOf } from "../lib/format";
import { parseQuery } from "../lib/query";
import { buildIndex, search } from "../lib/search";
import type { Filter, ViewSection } from "../lib/types";
import {
  browseSections,
  dropdownModel,
  filterTitle,
  filterValue,
  parseFilter,
  searchPlaceholder,
  setSections,
} from "../lib/view";
import { errorDescription, errorTitle, useModel, type ModelState } from "../hooks/useModel";
import { useLaunch } from "../hooks/useLaunch";
import { readSettings } from "../hooks/preferences";
import { useOnTop } from "../hooks/store";
import { useStoredState } from "../hooks/useStoredState";
import { FilterDropdown } from "./FilterDropdown";
import { guard, Panel, screenHandlers, type FilterControls, type ViewContext } from "./RowActions";
import { detailRowIds, newRowCache, RowItem } from "./RowItem";

// The list of Search Shortcuts: the overview while nothing is typed, the answers once
// something is. Tinycast's own filtering matches far too loosely for near-identical shortcuts, so the
// list filters itself (filtering={false}) and its sections come from lib/view and lib/search.

/**
 * The shortcut list. As the root it has the filter dropdown; pushed by the Keyboard Map's Show These
 * Shortcuts it starts on one modifier set or layer and has none.
 */
export function ShortcutList(props: { initialSet?: string }) {
  const { initialSet } = props;
  const { launch } = useLaunch();
  const { state, reload } = useModel();
  const stored = useStoredState();
  const onTop = useOnTop();
  const [settings] = useState(readSettings);
  const [query, setQuery] = useState("");
  const [rawFilter, setRawFilter] = useState(initialSet ? `set:${initialSet}` : "all");
  // Action panels and detail panes are most of the JSON Tinycast receives on every change, and only
  // the selected row's can be seen, so the other rows get a minimal panel and only its neighbours a pane.
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const model = state.status === "ready" ? state.model : undefined;
  const ctx = useMemo(() => (model ? formatContextOf(model) : undefined), [model]);
  const index = useMemo(() => (model ? buildIndex(model, launch.apps) : undefined), [model, launch.apps]);
  const filter: Filter = useMemo(() => (model ? parseFilter(rawFilter, model) : { kind: "all" }), [model, rawFilter]);
  const dropdown = useMemo(() => (model && ctx ? dropdownModel(model, ctx) : []), [model, ctx]);
  // Looks and details depend on the apps (icons), the front app (In front, Only in) and the last values (⌘↵ hints).
  const cache = useMemo(newRowCache, [model, launch, stored.lastValues]);
  const searching = query.trim() !== "";

  const sections: ViewSection[] = useMemo(() => {
    if (!model || !ctx || !index) return [];
    if (!searching) {
      // The pushed list's own set reads as the keyboard map lists it; any other filter browses.
      return initialSet && filter.kind === "set" && filter.id === initialSet
        ? setSections(model, initialSet)
        : browseSections(model, filter, launch);
    }
    return search(model, index, parseQuery(query, model), filter, { apps: launch.apps });
  }, [model, ctx, index, filter, launch, query, searching, initialSet]);

  const rowIds = sections.flatMap((section) => section.rows.map((row) => row.id));
  const rowCount = rowIds.length;
  // Tinycast selects the first row by itself, so it has its whole panel before any selection is reported.
  const firstId = rowIds[0];
  const detailIds = onTop && stored.showingDetail ? detailRowIds(rowIds, selectedId) : undefined;
  const controls: FilterControls = {
    current: filter,
    apply: (next, clearSearch) => {
      setRawFilter(model ? filterValue(next) : "all");
      if (clearSearch) {
        // The search field isn't controlled in Tinycast: clear it, then the query it may not report.
        void guard(() => clearSearchBar())();
        setQuery("");
      }
    },
  };
  const view: ViewContext | undefined =
    model && ctx
      ? { model, launch, ctx, stored, reload, confirm: settings.confirm, query, filter: controls }
      : undefined;

  return (
    <List
      isLoading={state.status === "loading"}
      filtering={false}
      onSearchTextChange={setQuery}
      onSelectionChange={setSelectedId}
      searchBarPlaceholder={model ? searchPlaceholder(model, filter) : "Search shortcuts…"}
      isShowingDetail={stored.showingDetail && rowCount > 0}
      searchBarAccessory={
        model && !initialSet ? (
          <FilterDropdown sections={dropdown} value={filterValue(filter)} onChange={setRawFilter} />
        ) : undefined
      }
    >
      {!view ? (
        <StatusEmptyView state={state} reload={reload} />
      ) : (
        rowCount === 0 && (
          <List.EmptyView
            icon={Icon.MagnifyingGlass}
            title={
              searching ? `No shortcut matches “${query.trim()}”` : `No shortcuts in ${filterTitle(filter, view.model)}`
            }
            description={
              searching
                ? "Try what it does (“screenshot”), an app (“firefox”), a key (“f”) or a combo (“hyper f”) · ⌘P filters"
                : "Pick another filter with ⌘P."
            }
            actions={<Panel kind="noMatch" handlers={screenHandlers(reload)} />}
          />
        )
      )}
      {view &&
        sections.map((section) => (
          <List.Section key={section.id} title={section.title} subtitle={section.subtitle}>
            {section.rows.map((row) => (
              <RowItem
                key={row.id}
                row={row}
                view={view}
                cache={cache}
                searching={searching}
                panel={!onTop ? "none" : row.id === selectedId || row.id === firstId ? "full" : "minimal"}
                detail={detailIds?.has(row.id) ?? false}
              />
            ))}
          </List.Section>
        ))}
    </List>
  );
}

/**
 * The empty view while there is no model: reading the file, or the config error with Reload,
 * the preferences and the file's folder in Finder.
 */
export function StatusEmptyView(props: { state: ModelState; reload: () => void }) {
  const { state, reload } = props;
  if (state.status === "loading") {
    return <List.EmptyView icon={Icon.Hourglass} title="Reading karabiner.json…" description={state.path} />;
  }
  if (state.status !== "error") return null;
  const folder = dirname(state.error.path);
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title={errorTitle(state.error)}
      description={errorDescription(state.error)}
      actions={
        <Panel
          kind="configError"
          handlers={{
            ...screenHandlers(reload),
            showInFinder: { kind: "run", run: () => showInFinder(folder), failure: "Couldn't show the folder" },
          }}
        />
      }
    />
  );
}

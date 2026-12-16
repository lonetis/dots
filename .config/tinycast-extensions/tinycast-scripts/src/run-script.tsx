import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
} from "@raycast/api";
import { useState } from "react";
import { nextStep, type RunContext } from "./components/ArgumentSteps";
import { OutputView } from "./components/OutputView";
import { useHistory, type History } from "./hooks/useHistory";
import { useScripts } from "./hooks/useScripts";
import { expandHome, type Script } from "./lib/catalog";
import { scriptMarkdown } from "./lib/describe";
import { openInEditor } from "./lib/editor";
import { resolveIcon } from "./lib/icons";
import { lastArguments } from "./lib/options";

export default function Command() {
  const { scriptsDirectory } = getPreferenceValues<Preferences.RunScript>();
  const directory = expandHome(scriptsDirectory?.trim() || "~/.config/tinycast-scripts");
  const { catalog, reload } = useScripts(directory);
  const history = useHistory();
  const [isShowingDetail, setIsShowingDetail] = useState(true);

  return (
    <List
      isLoading={history.isLoading}
      isShowingDetail={isShowingDetail && catalog.scripts.length > 0}
      searchBarPlaceholder="Search scripts…"
    >
      <List.EmptyView
        icon={catalog.error ? { source: Icon.Warning, tintColor: Color.Red } : Icon.Terminal}
        title={catalog.error ? "Can't read the scripts folder" : "No scripts"}
        description={catalog.error ?? `Add an executable file to ${directory}, then reload with ⌘R.`}
        actions={
          <ActionPanel>
            <ReloadAction reload={reload} />
            <Action.ShowInFinder title="Open Scripts Folder" path={directory} />
            <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
          </ActionPanel>
        }
      />
      {catalog.scripts.map((script) => (
        <ScriptItem
          key={script.id}
          script={script}
          history={history}
          reload={reload}
          isShowingDetail={isShowingDetail}
          toggleDetail={() => setIsShowingDetail((shown) => !shown)}
        />
      ))}
    </List>
  );
}

function ScriptItem(props: {
  script: Script;
  history: History;
  reload: () => void;
  isShowingDetail: boolean;
  toggleDetail: () => void;
}) {
  const { script, history, reload, isShowingDetail, toggleDetail } = props;
  const { icon, problem } = resolveIcon(script.header.icon);
  const problems = problem ? [...script.errors, problem] : script.errors;
  const argumentNames = script.header.arguments.map((argument) => argument.name);
  const context: RunContext = { script, history: history.histories[script.id] ?? {}, remember: history.remember };
  const last = argumentNames.length > 0 ? lastArguments(script.header.arguments, context.history) : undefined;

  return (
    <List.Item
      id={script.id}
      icon={icon}
      title={script.title}
      subtitle={isShowingDetail ? undefined : script.header.description}
      keywords={[script.id, ...argumentNames]}
      accessories={
        problems.length > 0
          ? [{ icon: { source: Icon.Warning, tintColor: Color.Red }, tooltip: problems.join("\n") }]
          : argumentNames.length > 0 && !isShowingDetail
            ? [{ text: argumentNames.join(" · ") }]
            : []
      }
      detail={<List.Item.Detail markdown={scriptMarkdown(script, problems)} />}
      actions={
        <ActionPanel>
          <ActionPanel.Section>
            {problems.length === 0 && (
              <Action.Push title="Run Script" icon={Icon.Play} target={nextStep(context, [])} />
            )}
            {problems.length === 0 && last && (
              <Action.Push
                title="Run with Last Arguments"
                icon={Icon.Repeat}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                target={<OutputView script={script} values={last} remember={history.remember} />}
              />
            )}
            <Action
              title="Edit Script"
              icon={Icon.Pencil}
              shortcut={Keyboard.Shortcut.Common.Edit}
              onAction={() => openInEditor(script.path)}
            />
          </ActionPanel.Section>
          <ActionPanel.Section>
            <ReloadAction reload={reload} />
            <Action
              title={isShowingDetail ? "Hide Details" : "Show Details"}
              icon={Icon.Sidebar}
              shortcut={{ modifiers: ["cmd"], key: "d" }}
              onAction={toggleDetail}
            />
            <Action.ShowInFinder path={script.path} shortcut={{ modifiers: ["cmd", "shift"], key: "f" }} />
            <Action.CopyToClipboard
              title="Copy Path"
              content={script.path}
              shortcut={Keyboard.Shortcut.Common.CopyPath}
            />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}

/** The folder is scanned when the command opens; this picks up changes made while it is open. */
function ReloadAction({ reload }: { reload: () => void }) {
  return (
    <Action
      title="Reload Scripts"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={reload}
    />
  );
}

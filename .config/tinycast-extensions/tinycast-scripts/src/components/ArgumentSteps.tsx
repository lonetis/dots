import { Action, ActionPanel, Color, Form, Icon, Keyboard, List, useNavigation, type Image } from "@raycast/api";
import { useState } from "react";
import { useArgumentValues } from "../hooks/useArgumentValues";
import type { Script } from "../lib/catalog";
import { argumentTitle, stepTitle } from "../lib/describe";
import type { ScriptArgument } from "../lib/header";
import { pickerOptions, type ArgumentHistory, type OptionKind, type PickerOption } from "../lib/options";
import { OutputView } from "./OutputView";

export interface RunContext {
  script: Script;
  history: ArgumentHistory;
  remember: (script: Script, values: string[]) => void;
}

/**
 * The view after `values` have been picked: the step of the next argument, or the run once every
 * argument has a value. Each step is pushed, so Escape goes back one argument.
 */
export function nextStep(context: RunContext, values: string[]) {
  const argument = context.script.header.arguments[values.length];
  if (!argument) {
    return <OutputView script={context.script} values={values} remember={context.remember} />;
  }
  return argument.secret ? (
    <SecretStep context={context} values={values} />
  ) : (
    <ArgumentStep context={context} values={values} />
  );
}

const optionIcons: Record<OptionKind, Image.ImageLike> = {
  typed: Icon.Pencil,
  recent: Icon.Clock,
  skip: Icon.ArrowRight,
  value: Icon.Circle,
};

interface StepSection {
  key: string;
  /** The title unless the section comes first, where the step title takes its place. */
  label?: string;
  options: PickerOption[];
  showsStatus?: boolean;
}

/** Picks one argument from a list: type to filter its values, or to enter a value of your own. */
function ArgumentStep({ context, values }: { context: RunContext; values: string[] }) {
  const declared = context.script.header.arguments[values.length];
  const listed = useArgumentValues(context.script, declared, values);
  const argument = { ...declared, values: listed.values };
  const [search, setSearch] = useState("");
  const options = pickerOptions(argument, context.history[argument.name] ?? [], search);
  const isLast = values.length === context.script.header.arguments.length - 1;

  const reloadAction = argument.valuesCommand !== undefined && (
    <Action
      title="Reload Values"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={listed.reload}
    />
  );
  // Tinycast doesn't display navigationTitle, so the title of the first section, or of the empty
  // view when there is none, shows the values picked so far.
  const title = stepTitle(context.script, values);
  const allSections: StepSection[] = [
    { key: "typed", options: options.filter((option) => option.kind === "typed") },
    { key: "recent", label: "Recent", options: options.filter((option) => option.kind === "recent") },
    {
      key: "values",
      label: "Values",
      options: options.filter((option) => option.kind === "skip" || option.kind === "value"),
      // A row rather than the empty view, which Skip and recent values would hide, and Tinycast
      // shows no loading indicator while a list has rows.
      showsStatus: listed.isLoading || Boolean(listed.error),
    },
  ];
  const sections = allSections.filter((section) => section.options.length > 0 || section.showsStatus);
  const empty = emptyView(argument, search);

  return (
    <List
      navigationTitle={title}
      searchBarPlaceholder={argument.description ?? argumentTitle(argument)}
      onSearchTextChange={setSearch}
      filtering={false}
      isLoading={listed.isLoading}
    >
      <List.EmptyView
        icon={empty.icon}
        title={title}
        description={empty.description}
        actions={reloadAction ? <ActionPanel>{reloadAction}</ActionPanel> : undefined}
      />
      {sections.map((section, index) => (
        <List.Section key={section.key} title={index === 0 ? title : section.label}>
          {section.options.map((option) => (
            <List.Item
              key={option.id}
              id={option.id}
              icon={optionIcons[option.kind]}
              title={option.title}
              subtitle={option.subtitle}
              actions={
                <ActionPanel>
                  <Action.Push
                    title={isLast ? "Run Script" : "Next Argument"}
                    icon={isLast ? Icon.Play : Icon.ArrowRight}
                    target={nextStep(context, [...values, option.value])}
                  />
                  {reloadAction}
                </ActionPanel>
              }
            />
          ))}
          {section.showsStatus && (
            <List.Item
              id="values-status"
              icon={listed.error ? { source: Icon.Warning, tintColor: Color.Red } : Icon.Hourglass}
              title={listed.error ? "Couldn't list the values" : "Listing the values…"}
              subtitle={listed.error ?? argument.valuesCommand}
              actions={reloadAction ? <ActionPanel>{reloadAction}</ActionPanel> : undefined}
            />
          )}
        </List.Section>
      ))}
    </List>
  );
}

/** Long value lists aren't spelled out when nothing matches. */
const spelledOutValues = 8;

/** The icon and the text below the step title of a step without rows. */
function emptyView(argument: ScriptArgument, search: string): { icon: Image.ImageLike; description: string } {
  const name = argumentTitle(argument).toLowerCase();
  const values = argument.values.map(({ value }) => value);
  if (!argument.custom && values.length === 0) {
    // A strict argument takes only listed values, so typing can't help.
    return {
      icon: Icon.Warning,
      description: `No ${name} to pick: \`${argument.valuesCommand}\` listed nothing; ⌘R runs it again`,
    };
  }
  if (search) {
    return {
      icon: Icon.MagnifyingGlass,
      description: [
        `No ${name} matches “${search}”`,
        values.length <= spelledOutValues
          ? `Pick one of: ${values.join(", ")}`
          : `None of the ${values.length} values matches`,
      ].join(" · "),
    };
  }
  return {
    icon: Icon.Pencil,
    description: [`Type the ${name}`, argument.description, "↵ uses what you type"].filter(Boolean).join(" · "),
  };
}

/** Enters a secret argument in a password field, so it never shows on screen or in the history. */
function SecretStep({ context, values }: { context: RunContext; values: string[] }) {
  const argument = context.script.header.arguments[values.length];
  const { push } = useNavigation();
  const [error, setError] = useState<string>();
  const isLast = values.length === context.script.header.arguments.length - 1;

  const submit = ({ value }: { value: string }) => {
    if (!value && !argument.optional) {
      setError(`Enter the ${argumentTitle(argument).toLowerCase()}`);
      return;
    }
    push(nextStep(context, [...values, value]));
  };

  return (
    <Form
      navigationTitle={stepTitle(context.script, values)}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={isLast ? "Run Script" : "Next Argument"}
            icon={isLast ? Icon.Play : Icon.ArrowRight}
            onSubmit={submit}
          />
        </ActionPanel>
      }
    >
      <Form.Description text={stepTitle(context.script, values)} />
      <Form.PasswordField
        id="value"
        title={argumentTitle(argument)}
        placeholder={argument.optional ? "Leave empty to skip" : undefined}
        error={error}
        onChange={() => setError(undefined)}
        autoFocus
      />
      {argument.description && <Form.Description text={argument.description} />}
    </Form>
  );
}

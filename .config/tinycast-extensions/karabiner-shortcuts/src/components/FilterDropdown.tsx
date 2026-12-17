import { List } from "@raycast/api";
import type { DropdownSection } from "../lib/types";
import { iconImage } from "./icons";

/**
 * The filter in the search bar, opened with ⌘P: categories, modifier sets and status, from
 * lib/view's dropdownModel. It is controlled and never stored, so ⌃⌥K always opens on All Shortcuts;
 * the value must be one of the items, which parseFilter guarantees by falling back to `all`.
 */
export function FilterDropdown(props: {
  sections: DropdownSection[];
  value: string;
  onChange: (value: string) => void;
}) {
  const { sections, value, onChange } = props;
  return (
    <List.Dropdown tooltip="Filter shortcuts" value={value} onChange={onChange}>
      {sections.map((section, index) => {
        const items = section.items.map((item) => (
          <List.Dropdown.Item
            key={item.value}
            value={item.value}
            title={item.title}
            icon={item.icon ? iconImage(item.icon) : undefined}
          />
        ));
        // An untitled section (All Shortcuts) needs no header.
        return section.title ? (
          <List.Dropdown.Section key={section.title} title={section.title}>
            {items}
          </List.Dropdown.Section>
        ) : (
          <List.Dropdown.Section key={`untitled-${index}`}>{items}</List.Dropdown.Section>
        );
      })}
    </List.Dropdown>
  );
}

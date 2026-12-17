import { Color, Icon, type Image } from "@raycast/api";
import type { IconSpec, TagColor } from "../lib/types";

// lib/ describes icons and colors without Raycast's types, so it runs under vitest; this maps them.

const colors: Record<TagColor, Color> = {
  blue: Color.Blue,
  orange: Color.Orange,
  green: Color.Green,
  magenta: Color.Magenta,
  purple: Color.Purple,
  red: Color.Red,
  yellow: Color.Yellow,
};

const icons: Record<Extract<IconSpec, { kind: "icon" }>["name"], Icon> = {
  Keyboard: Icon.Keyboard,
  Terminal: Icon.Terminal,
  Clipboard: Icon.Clipboard,
  Layers: Icon.Layers,
  Folder: Icon.Folder,
  AppWindow: Icon.AppWindow,
  Circle: Icon.Circle,
  CheckCircle: Icon.CheckCircle,
  MinusCircle: Icon.MinusCircle,
  Warning: Icon.Warning,
  Filter: Icon.Filter,
  Hourglass: Icon.Hourglass,
  MagnifyingGlass: Icon.MagnifyingGlass,
  Gear: Icon.Gear,
  Link: Icon.Link,
};

/** A tag color as Raycast's Color; undefined stays undefined, so the tag keeps its default look. */
export function tagColor(color: TagColor | undefined): Color | undefined {
  return color ? colors[color] : undefined;
}

/**
 * An IconSpec as an image: an app's file icon, a glyph string (which Tinycast draws as text, see
 * lib/icons.ts isSafeGlyph), or a built-in icon with its tint.
 */
export function iconImage(spec: IconSpec): Image.ImageLike {
  switch (spec.kind) {
    case "app":
      return { fileIcon: spec.path };
    case "glyph":
      return spec.text;
    case "icon": {
      const source = icons[spec.name];
      if (!spec.tint) return source;
      return { source, tintColor: spec.tint === "secondary" ? Color.SecondaryText : colors[spec.tint] };
    }
  }
}

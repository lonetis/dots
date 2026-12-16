import { Color, Icon, type Image } from "@raycast/api";
import type { IconSpec } from "./header";

const defaultIcon = Icon.Terminal;

const iconsByName = lowercaseKeys(Icon);
const colorsByName = lowercaseKeys(Color);

/**
 * Resolves `@icon <icon> [color]`. The icon is a Raycast icon name in any case (`bug`, `Globe`) or
 * any other text, such as an emoji, shown as is; the color a Raycast color name or `#rrggbb`.
 */
export function resolveIcon(spec: IconSpec | undefined): { icon: Image.ImageLike; problem?: string } {
  if (!spec) {
    return { icon: defaultIcon };
  }

  const isName = /^[A-Za-z0-9-]+$/.test(spec.source);
  const source = isName ? iconsByName.get(spec.source.toLowerCase()) : spec.source;
  if (!source) {
    return { icon: defaultIcon, problem: `unknown icon '${spec.source}' (see Icon in the Raycast API docs)` };
  }
  if (!spec.color) {
    return { icon: isName ? { source } : source };
  }

  const tintColor = /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(spec.color)
    ? spec.color
    : colorsByName.get(spec.color.toLowerCase());
  if (!tintColor) {
    return { icon: { source }, problem: `unknown color '${spec.color}' (use a Raycast color name or #rrggbb)` };
  }
  if (!isName) {
    return { icon: source, problem: "only icon names can be tinted, not emoji" };
  }
  return { icon: { source, tintColor } };
}

/** Only string members: Color also holds deprecated dynamic colors, which `@icon` doesn't offer. */
function lowercaseKeys(record: object): Map<string, string> {
  return new Map(
    Object.entries(record)
      .filter((entry): entry is [string, string] => typeof entry[1] === "string")
      .map(([key, value]) => [key.toLowerCase(), value]),
  );
}

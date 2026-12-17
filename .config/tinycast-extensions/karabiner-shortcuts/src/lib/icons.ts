import { appForBundleId, appForCommand, appForConditions, appInText, bundleIdInCommand } from "./apps";
import { pastedText, typedText } from "./describe";
import { shellCommands } from "./events";
import { graphemes, splitEmojiLabel } from "./text";
import type { AppIndex, AppInfo, Binding, Family, IconSpec, Member, Section } from "./types";

// Row icons as IconSpec, which components/icons.ts maps to Raycast's types. Apps come first, as
// their icons say the most at a glance; a glyph only when Tinycast draws it as text for sure.

/** Most a glyph icon may have; Tinycast draws longer strings as something else. */
const maxGlyphGraphemes = 4;

/**
 * Whether Tinycast draws the text as a glyph icon: at most 4 grapheme clusters and nothing it
 * resolves as an image instead. A `.` makes it a file in assets/, `/` and `~` a path, and `http`
 * or `data:` a URL, so such an icon would break.
 */
export function isSafeGlyph(text: string): boolean {
  if (text.trim() === "" || text.includes(".")) return false;
  if (/^(?:\/|~|http|data:)/i.test(text)) return false;
  return graphemes(text).length <= maxGlyphGraphemes;
}

/**
 * The icon of a single binding, the first that applies: the app of a bundle ID in its command or
 * of an `open` step (mission_control → Mission Control); an installed app the title names; the app
 * of the URL scheme it opens; the app its executable is named after (`omniwmctl` → OmniWM); the app
 * its frontmost-app condition requires; the glyph it pastes or types; else its kind.
 */
export function bindingIcon(b: Binding, title: string, apps: AppIndex): IconSpec {
  const commands = shellCommands(b.manipulator);
  const app =
    firstOf(commands, (command) => bundleIdInCommand(command, apps)) ??
    openStepApp(b, apps) ??
    appInText(title, apps) ??
    // Its bundle ID step found nothing above, so this is the URL scheme, then the executable.
    firstOf(commands, (command) => appForCommand(command, apps)) ??
    appForConditions(b.conditions, apps);
  if (app) return appIcon(app);

  for (const command of commands) {
    const text = pastedText(command) ?? typedText(command);
    const glyph = text === undefined ? undefined : glyphOf(text);
    if (glyph) return { kind: "glyph", text: glyph };
  }

  if (!b.run.ok) return { kind: "icon", name: "Keyboard" };
  if (commands.some((command) => pastedText(command) !== undefined)) return { kind: "icon", name: "Clipboard" };
  return { kind: "icon", name: commands.length > 0 ? "Terminal" : "Keyboard" };
}

/**
 * The icon of a family member's own value: the app its value names or whose bundle ID is its action
 * value, else, in a table family (paste ‹value›, type ‹value›), the value itself as a glyph. Other
 * members, such as workspaces, have none; memberRowIcon gives their rows one.
 */
export function memberIcon(family: Family, member: Member, apps: AppIndex): IconSpec | undefined {
  const app =
    apps.byName.get(member.value) ??
    (member.actionValue === undefined ? undefined : appForBundleId(member.actionValue, apps));
  if (app) return appIcon(app);
  if (!family.table) return undefined;
  const glyph = glyphOf(splitEmojiLabel(member.value).glyph);
  return glyph ? { kind: "glyph", text: glyph } : undefined;
}

/**
 * The icon of a member's row: its value's icon, else the one its binding has as a single row (OmniWM
 * for a workspace), so every row has an icon and the titles line up.
 */
export function memberRowIcon(family: Family, member: Member, title: string, apps: AppIndex): IconSpec {
  return memberIcon(family, member, apps) ?? bindingIcon(member.binding, title, apps);
}

/** The icon of a section: its area's app, else Layers for a layer, else a keyboard. */
export function sectionIcon(section: Section): IconSpec {
  if (section.areaAppPath) return { kind: "app", path: section.areaAppPath };
  return { kind: "icon", name: section.kind === "layer" ? "Layers" : "Keyboard" };
}

function appIcon(app: AppInfo): IconSpec {
  return { kind: "app", path: app.path };
}

/**
 * The trimmed text as a glyph icon, if Tinycast draws it as one. A word ("home", "end") is left
 * out: as an icon it reads like a label beside the title rather than a symbol.
 */
function glyphOf(text: string): string | undefined {
  const glyph = text.trim();
  return isSafeGlyph(glyph) && !/\p{L}{2}/u.test(glyph) ? glyph : undefined;
}

/** The installed app an `open` step of the binding's plans opens, such as Mission Control. */
function openStepApp(b: Binding, apps: AppIndex): AppInfo | undefined {
  if (!b.run.ok) return undefined;
  for (const plan of b.run.plans) {
    for (const step of plan.steps) {
      const app = step.kind === "open" ? appForBundleId(step.bundleId, apps) : undefined;
      if (app) return app;
    }
  }
  return undefined;
}

function firstOf<T, R>(items: T[], pick: (item: T) => R | undefined): R | undefined {
  for (const item of items) {
    const result = pick(item);
    if (result !== undefined) return result;
  }
  return undefined;
}

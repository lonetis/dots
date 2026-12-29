import { existsSync, readFileSync } from 'node:fs'
import type { BasicManipulator, Rule } from 'karabiner.ts'
import { appNames, hotkeys } from './apps.ts'
import { config } from './config.ts'
import { keyLabel, modifierLabel } from './keys.ts'
import { formatLuau, type LuauTable } from './luau.ts'
import type { Output } from './output.ts'
import { isWorkspaceKey, workspaceKeys } from './workspaces.ts'

// Generates the data of the shortcuts sheet, the OmniWM drawer that lists every binding (~/.config/omniwm/shell/widgets/shortcuts).
// Widgets can't read files, so the build turns the rules it writes to karabiner.json into a Luau module next to the widget.
//
// A row's title is its description up to the first separator, and the whole description is its tooltip.
// Bindings of a rule with the same modifiers whose titles differ in one value only are one row:
//   focus the Firefox window focused last, focus the Mail window focused last, …  →  Focus the ‹app› window focused last
// Rows for apps become the sheet's row of app icons, and the bindings of a simlayer stay single, on a page of their own.

type Binding = {
  /** The label on the German keyboard, as the descriptions write it: upper case for letters. */
  label: string
  modifiers: string
  /** The OmniWM layout the binding is limited to, from a description that starts with "niri only:" or "dwindle only:". */
  only: string | undefined
  title: string
  description: string
  /** What the binding names in its title that a similar binding may name differently, as far as it is known. */
  value: string | undefined
}

type Family = { template: string; members: Binding[] }

const simlayerPrefix = 'Simlayer - ' // how karabiner.ts names a simlayer's rule
const generalTitle = 'General'
/** Rules without an area ("area: topic") that have fewer rows than this share the General section. */
const minSectionRows = 3
/** Longer lists of values are named by a placeholder or their range. */
const maxListedValues = 4
const maxValueWords = 4
const minSharedWords = 2

const slot = '‹›'
const arrows = ['←', '↑', '↓', '→']
/** What the modifiers are called when typed into the filter. */
const modifierWords: Record<string, string> = { '⌃': 'ctrl control', '⌥': 'alt option', '⇧': 'shift', '⌘': 'cmd command', '✦': 'hyper', '>': 'right' }
/** Names in rule descriptions, which are lower case. */
const properNames = ['macOS', 'OmniWM', 'QEMU', 'Tinycast', 'UTM']

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function heading(text: string): string {
  return capitalize(properNames.reduce((result, name) => result.replace(new RegExp(`\\b${name}\\b`, 'gi'), name), text))
}

/** The description's main statement: without the layout it applies to, remarks in parentheses and everything after the first separator. */
function titleOf(description: string, keepRemarks: boolean): string {
  const statement = description.replace(/^(?:niri|dwindle)(?: only)?: /, '')
  const plain = keepRemarks ? statement : statement.replace(/ \([^)]*\)/g, '')
  return plain.split(/[;,:] /, 1)[0]!
}

function bindingOf(manipulator: BasicManipulator, keepRemarks: boolean): Binding[] {
  const { from, description } = manipulator
  // A simlayer's other half, the press that turns it on, repeats the binding.
  if (!('key_code' in from) || from.key_code === undefined) return []
  if (description === undefined) throw new Error(`a binding without a description: ${JSON.stringify(from)}`)
  const label = keyLabel(from.key_code)
  const title = titleOf(description, keepRemarks)
  const apps = isWorkspaceKey(label.toLowerCase()) ? hotkeys[label.toLowerCase() as keyof typeof hotkeys] : undefined
  const names = apps && appNames(apps)
  return [
    {
      label,
      modifiers: modifierLabel(from.modifiers?.mandatory),
      only: /^(niri|dwindle) only: /.exec(description)?.[1],
      title,
      description,
      value: names !== undefined && title.includes(names) ? names : undefined,
    },
  ]
}

function bindingsOf(rule: Rule, keepRemarks = false): Binding[] {
  return rule.manipulators.flatMap((manipulator) => (manipulator.type === 'basic' ? bindingOf(manipulator, keepRemarks) : []))
}

/** Replaces a value wherever it stands as a word of its own; neither number of "0.5 s" is one. */
function replaceValue(text: string, value: string, replacement: string): string {
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return text.replace(new RegExp(`(?<![\\p{L}\\p{N}.])${escaped}(?![\\p{L}\\p{N}]|\\.\\p{N})`, 'gu'), replacement)
}

/** The two titles with the words that differ replaced by a slot, or undefined when more than one short value differs. */
function sharedTemplate(a: string, b: string): { template: string; value: string; other: string } | undefined {
  const [x, y] = [a.split(' '), b.split(' ')]
  const shorter = Math.min(x.length, y.length)
  let start = 0
  while (start < shorter && x[start] === y[start]) start++
  let end = 0
  while (end < shorter - start && x.at(-1 - end) === y.at(-1 - end)) end++
  const [value, other] = [x.slice(start, x.length - end), y.slice(start, y.length - end)]
  if (start + end < minSharedWords) return undefined
  if ([value, other].some((words) => words.length === 0 || words.length > maxValueWords)) return undefined
  const template = [...x.slice(0, start), slot, ...x.slice(x.length - end)].join(' ')
  return { template, value: value.join(' '), other: other.join(' ') }
}

/** The largest family of bindings like the first one: three or more, or two that differ in a single word. */
function familyOf(first: Binding, rest: Binding[]): Family {
  const similar = rest.filter(({ modifiers, only }) => modifiers === first.modifiers && only === first.only)
  if (first.value !== undefined) {
    const template = first.title.replace(first.value, slot)
    const members = similar.filter(({ title, value }) => value !== undefined && title.replace(value, slot) === template)
    return { template, members: [first, ...members] }
  }

  const families = new Map<string, Binding[]>()
  for (const binding of similar) {
    if (binding.value !== undefined) continue
    const shared = sharedTemplate(first.title, binding.title)
    if (shared === undefined) continue
    const members = families.get(shared.template) ?? [{ ...first, value: shared.value }]
    families.set(shared.template, [...members, { ...binding, value: shared.other }])
  }
  const [template, members] = [...families].sort(([, a], [, b]) => b.length - a.length)[0] ?? [first.title, [first]]
  const isFamily = members.length >= 3 || (members.length === 2 && members.every(({ value }) => !value?.includes(' ')))
  return isFamily ? { template, members } : { template: first.title, members: [first] }
}

function familiesOf(bindings: Binding[]): Family[] {
  const families: Family[] = []
  let rest = bindings
  while (rest.length > 0) {
    const family = familyOf(rest[0]!, rest.slice(1))
    const labels = new Set(family.members.map(({ label, modifiers }) => modifiers + label))
    families.push(family)
    rest = rest.filter(({ label, modifiers }) => !labels.has(modifiers + label))
  }
  return families
}

/** What stands for the members' values in their row. */
function placeholder(members: Binding[]): string {
  const values = members.map(({ value }) => value!)
  if (members.every(({ label, value }) => value === appNames(hotkeys[label.toLowerCase() as keyof typeof hotkeys] ?? []))) return '‹app›'
  if (members.length > 2 && members.every(({ label }) => arrows.includes(label))) return '‹direction›'
  if (members.length <= maxListedValues) return values.join('/')
  if (members.every(({ label, value }) => value === label)) return '‹key›'
  return `‹${values[0]}–${values.at(-1)}›`
}

/** The keys as a short list, with runs of three or more in workspace order shortened: "1–6 0 A–Ü". */
export function keyList(labels: string[]): string {
  if (labels.every((label) => arrows.includes(label))) return arrows.filter((arrow) => labels.includes(arrow)).join(' ')
  const order: string[] = workspaceKeys.map((key) => key.toUpperCase())
  if (!labels.every((label) => order.includes(label))) return labels.join(' ')
  const runs: string[][] = []
  for (const label of labels.toSorted((a, b) => order.indexOf(a) - order.indexOf(b))) {
    const run = runs.at(-1)
    // 0 follows 9 on the keyboard but would read as a range from 1 to 0, and the letters start a range of their own.
    const continues = run !== undefined && order.indexOf(label) === order.indexOf(run.at(-1)!) + 1 && label !== '0' && label !== 'A'
    if (continues) run.push(label)
    else runs.push([label])
  }
  return runs.map((run) => (run.length > 2 ? `${run[0]}–${run.at(-1)}` : run.join(' '))).join(' ')
}

function modifierNames(modifiers: string): string {
  return [...modifiers].map((modifier) => modifierWords[modifier]).join(' ')
}

/** The members' descriptions, one per wording, each with its keys when there are several. */
function tooltip(members: Binding[], name: string): string {
  const wordings = new Map<string, string[]>()
  for (const { description, value, label } of members) {
    const wording = capitalize(value === undefined ? description : replaceValue(description, value, name))
    wordings.set(wording, [...(wordings.get(wording) ?? []), label])
  }
  if (wordings.size === 1) return [...wordings.keys()][0]!
  // A placeholder for one or two values reads worse than the values themselves.
  if (members.length <= maxListedValues) return members.map(({ label, description }) => `${label}  ${capitalize(description)}`).join('\n')
  return [...wordings].map(([wording, labels]) => `${keyList(labels)}  ${wording}`).join('\n')
}

function rowOf({ template, members }: Family, section: string): LuauTable {
  const [first] = members as [Binding, ...Binding[]]
  const labels = members.map(({ label }) => label)
  const name = members.length === 1 ? (first.value ?? '') : placeholder(members)
  return {
    modifiers: first.modifiers,
    keys: keyList(labels),
    title: capitalize(template.replace(slot, name)),
    tooltip: tooltip(members, name),
    // What the filter matches: single characters against the keys and modifiers, longer words against the text.
    labels: ` ${[...labels, ...first.modifiers].join(' ').toLowerCase()} `,
    text: [section, modifierNames(first.modifiers), ...new Set(members.map(({ description }) => description))].join(' ').toLowerCase(),
    ...(first.only === undefined ? {} : { only: first.only }),
  }
}

function layerOf(rule: Rule): LuauTable {
  const title = heading(rule.description.slice(simlayerPrefix.length))
  const trigger = rule.manipulators.flatMap(({ from }) => (from && 'simultaneous' in from ? [from.simultaneous[0]] : []))[0]
  if (trigger === undefined || !('key_code' in trigger)) throw new Error(`simlayer "${title}" has no trigger key`)
  const rows = bindingsOf(rule, true).map((binding) => rowOf({ template: binding.title, members: [binding] }, `${title} layer`))
  return { key: keyLabel(trigger.key_code), title, rows }
}

/** The sheet's data: its sections in rule order, the apps with what their keys do, and the simlayers. */
export function shortcutsOf(rules: Rule[]): LuauTable {
  const general: Family[] = []
  const sections: { title: string; families: Family[] }[] = []
  const appFamilies: Family[] = []
  for (const rule of rules.filter(({ description }) => !description.startsWith(simlayerPrefix))) {
    const all = familiesOf(bindingsOf(rule))
    const isApps = ({ members }: Family) => members.length > 1 && placeholder(members) === '‹app›'
    appFamilies.push(...all.filter(isApps))
    const families = all.filter((family) => !isApps(family))
    // OmniWM's own drawer needs no "OmniWM" in front of its areas.
    if (rule.description.includes(': ') || families.length >= minSectionRows) {
      sections.push({ title: heading(rule.description.replace(/^omniwm: /, '')), families })
    } else {
      general.push(...families)
    }
  }
  if (general.length > 0) sections.unshift({ title: generalTitle, families: general })

  const appKeys = new Set(appFamilies.flatMap(({ members }) => members.map(({ label }) => label)))
  const apps = workspaceKeys
    .filter((key) => appKeys.has(key.toUpperCase()))
    .map((key) => {
      const [first] = hotkeys[key]!
      const names = appNames(hotkeys[key]!)
      return { key: key.toUpperCase(), name: names, bundleId: first!.bundleId, labels: ` ${key} `, text: `apps ${names.toLowerCase()}` }
    })
  return {
    sections: sections.map(({ title, families }) => ({ title, rows: families.map((family) => rowOf(family, title)) })),
    apps,
    appActions: appFamilies.map((family) => rowOf(family, 'apps')),
    layers: rules.filter(({ description }) => description.startsWith(simlayerPrefix)).map(layerOf),
  }
}

/** The Luau module with the sheet's data, which doesn't exist before the first build. */
export function shortcutsOutput(rules: Rule[]): Output {
  const path = config.shortcuts
  const text = existsSync(path) ? readFileSync(path, 'utf-8') : ''
  const updated = `-- Generated from the Karabiner rules by \`npm run build\` in ~/.config/karabiner-config. Don't edit.\n\nreturn ${formatLuau(shortcutsOf(rules))}\n`
  return { label: 'OmniWM shortcuts sheet', path, text, updated }
}

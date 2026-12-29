import { map, rule, withMapper, type RuleBuilder } from 'karabiner.ts'
import { appNames, bundleIds, hotkeys, type App } from '../apps.ts'
import { omniwm, omniwmHelper, orElse } from '../commands.ts'
import { displayOrder, fallbackLabel, followAgain, pullRestoreSeconds } from '../helper.ts'
import { deKey, lCmdHyper, lCmdShiftHyper } from '../keys.ts'

// Left ⌘ + Hyper moves the focused window: an app's key pulls its window to you and the arrows move it, as they focus with Hyper alone (rules/focus.ts); , and . send it to another display, ␣ to its app's workspace.
// The keys that resize the window and the overview are on this layer too; left ⌘⇧ + Hyper adds niri's joining and expelling.
// Workspaces use either OmniWM's niri layout (scrolling columns) or dwindle (binary splits).
// Where a command exists for one layout only, the binding falls back to the other's equivalent.

function pullDescription(apps: App[]): string {
  return (
    `pull a window of ${appNames(apps)} to the workspace on the display under the pointer and focus it: ` +
    'the one focused last, or while one has focus the one before it by window id, wrapping around; ' +
    `pressing again within ${pullRestoreSeconds} s sends it back and pulls the one before it (with a single window, only sends it back); ` +
    'skips hidden scratchpad windows, does nothing without a window'
  )
}

function sendDescription(side: 'previous' | 'next'): string {
  return `send the focused window to the workspace shown on the ${side} display (${displayOrder}) without following it; ${followAgain}`
}

export const moveWindowRules: RuleBuilder[] = [
  rule('omniwm: move windows').manipulators([
    withMapper(hotkeys)((key, apps) =>
      map(deKey(key), lCmdHyper)
        .to$(omniwmHelper('pull', ...bundleIds(apps)))
        .description(pullDescription(apps)),
    ),

    // niri.moveWindowStacksIntoColumn is off, so a window alone in its column swaps columns instead of joining the next one.
    map(deKey('↑'), lCmdHyper)
      .to$(omniwm('move up'))
      .description('move the focused window up: niri reorders it in its column, dwindle joins or extracts it'),
    map(deKey('↓'), lCmdHyper)
      .to$(omniwm('move down'))
      .description('move the focused window down: niri reorders it in its column, dwindle joins or extracts it'),
    map(deKey('←'), lCmdHyper)
      .to$(omniwm('move left'))
      .description('move the focused window left: niri swaps a window alone in its column with the column on the left and moves one out of a stacked column to the left, dwindle joins or extracts it'),
    map(deKey('→'), lCmdHyper)
      .to$(omniwm('move right'))
      .description('move the focused window right: niri swaps a window alone in its column with the column on the right and moves one out of a stacked column to the right, dwindle joins or extracts it'),
    // niri only, no fallback: moving is ⌘ + Hyper + arrow.
    map(deKey('↑'), lCmdShiftHyper)
      .to$(omniwm('consume-window-into-column'))
      .description('niri only: pull the top window of the next column into the focused column, or swap the two columns when minimum window sizes leave too little room for it there'),
    map(deKey('↓'), lCmdShiftHyper)
      .to$(omniwm('expel-window-from-column'))
      .description('niri only: move the bottom window of the focused column out into a new column after it'),
    map(deKey('←'), lCmdShiftHyper)
      .to$(omniwm('consume-or-expel-window-left'))
      .description('niri only: move the focused window into or out of a column to the left: when it is alone in its column, into the column on the left, or swap the two columns when minimum window sizes leave too little room for it there; otherwise out of its column'),
    map(deKey('→'), lCmdShiftHyper)
      .to$(omniwm('consume-or-expel-window-right'))
      .description('niri only: move the focused window into or out of a column to the right: when it is alone in its column, into the column on the right, or swap the two columns when minimum window sizes leave too little room for it there; otherwise out of its column'),

    map(deKey('+'), lCmdHyper)
      .to$(orElse(omniwm('set-container-primary-span +10%'), omniwm('resize-focused grow')))
      .description('niri: widen the focused column by 10 %; dwindle, where that fails: grow the focused window'),
    map(deKey('-'), lCmdHyper)
      .to$(orElse(omniwm('set-container-primary-span -10%'), omniwm('resize-focused shrink')))
      .description('niri: narrow the focused column by 10 %; dwindle, where that fails: shrink the focused window'),
    map(deKey('#'), lCmdHyper)
      .to$(omniwm('cycle-size forward'))
      .description("cycle the focused window through the layout's size presets (niri: its column at 1/3, 1/2 and 2/3 of the display)"),

    map(deKey(','), lCmdHyper)
      .to$(omniwmHelper('move-window-to-display', 'prev'))
      .description(sendDescription('previous')),
    map(deKey('.'), lCmdHyper)
      .to$(omniwmHelper('move-window-to-display', 'next'))
      .description(sendDescription('next')),
    map(deKey('␣'), lCmdHyper)
      .to$(omniwmHelper('send-window', 'default'))
      .description(
        `send the focused window to its app's workspace from apps.json without following it, ` +
          `or to ${fallbackLabel} when the app isn't listed or the window is there already; ${followAgain}`,
      ),

    map(deKey('⏎'), lCmdHyper)
      .to$(omniwm('toggle-overview'))
      .description("show or hide OmniWM's overview of all workspaces"),
  ]),
]

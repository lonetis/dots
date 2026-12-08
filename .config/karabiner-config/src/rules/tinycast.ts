import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { tinycast, tinycastExtension } from '../commands.ts'
import { deKey, lCmd, lCmdAlt, lCtrlAlt } from '../keys.ts'

// Tinycast's shortcuts, as deeplinks. A command's deeplink is in Tinycast's action panel
// ("Copy Deeplink", ⇧⌘C).

// A deeplink only opens the launcher, so the launcher key sends the one hotkey Tinycast
// binds itself, its "Show Launcher", which also closes it: a combo no keyboard has.
const tinycastLauncherHotkey = [deKey('f19'), '⌘⌥⌃⇧'] as const

export const tinycastRules: RuleBuilder[] = [
  rule('tinycast: launcher').manipulators([
    map(deKey('␣'), lCmd).to(...tinycastLauncherHotkey).description('toggle the launcher'),
    map(deKey('␣'), lCmdAlt).to$(tinycast('clipboard-history')).description('clipboard history'),
    map(deKey('e'), lCtrlAlt).to$(tinycast('search-emoji')).description('emojis'),
  ]),

  rule('tinycast: search').manipulators([
    map(deKey('d'), lCtrlAlt).to$(tinycastExtension('GastroGeek/folder-search/search')).description('folders'),
    map(deKey('f'), lCtrlAlt).to$(tinycast('search-files')).description('files'),
    map(deKey('m'), lCtrlAlt).to$(tinycast('search-menu-items')).description('menu items of the app in front'),
    // the Downloads Manager extension, set to the screenshots folder and its grid layout
    map(deKey('s'), lCtrlAlt).to$(tinycastExtension('thomas/downloads-manager/manage-downloads')).description('screenshots'),
    map(deKey('z'), lCtrlAlt).to$(tinycastExtension('reckoning-dev/zotero/commandSearchZotero')).description('zotero'),
  ]),

  rule('tinycast: reponizer').manipulators([
    map(deKey('r'), lCtrlAlt).to$(tinycastExtension('lonetis/reponizer/search-repos')).description('search repositories'),
    map(deKey('c'), lCtrlAlt).to$(tinycastExtension('lonetis/reponizer/create-repo')).description('create a repository'),
  ]),

  rule('tinycast: scripts').manipulators([
    map(deKey('t'), lCtrlAlt).to$(tinycastExtension('lonetis/tinycast-scripts/run-script')).description('run a script'),
  ]),
]

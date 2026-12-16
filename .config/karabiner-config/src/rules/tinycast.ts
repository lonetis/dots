import { map, rule, type RuleBuilder } from 'karabiner.ts'
import { tinycast, tinycastExtension } from '../commands.ts'
import { deKey, lCmd, lCmdAlt, lCtrlAlt } from '../keys.ts'

// Tinycast's shortcuts, as deeplinks.
// A command's deeplink is in Tinycast's action panel ("Copy Deeplink", ⇧⌘C).

/** A deeplink only opens the launcher, so the launcher key sends the one hotkey Tinycast binds itself, its "Show Launcher", which also closes it: a combo no keyboard has. */
const tinycastLauncherHotkey = [deKey('f19'), '⌘⌥⌃⇧'] as const

export const tinycastRules: RuleBuilder[] = [
  rule('tinycast: launcher').manipulators([
    map(deKey('␣'), lCmd)
      .to(...tinycastLauncherHotkey)
      .description("show or hide Tinycast's launcher instead of Spotlight, through its Show Launcher hotkey ⌘⌥⌃⇧F19"),
    map(deKey('␣'), lCmdAlt)
      .to$(tinycast('clipboard-history'))
      .description("open Tinycast's clipboard history over the app in front"),
    map(deKey('e'), lCtrlAlt)
      .to$(tinycast('search-emoji'))
      .description('search emoji in Tinycast, over the app in front'),
  ]),

  rule('tinycast: search').manipulators([
    map(deKey('d'), lCtrlAlt)
      .to$(tinycastExtension('GastroGeek/folder-search/search'))
      .description('search folders in Tinycast with the Folder Search extension'),
    map(deKey('f'), lCtrlAlt)
      .to$(tinycast('search-files'))
      .description("search the files in your home folder with Tinycast's file search"),
    map(deKey('m'), lCtrlAlt)
      .to$(tinycast('search-menu-items'))
      .description('search the menu items of the app in front in Tinycast'),
    // Tinycast's file search lists the folder but shows no images; Downloads Manager's grid layout does, so its folder is set to the screenshots folder.
    map(deKey('s'), lCtrlAlt)
      .to$(tinycastExtension('thomas/downloads-manager/manage-downloads'))
      .description('browse the screenshots in ~/Documents/Screenshots as a grid in Tinycast, with the Downloads Manager extension'),
    map(deKey('z'), lCtrlAlt)
      .to$(tinycastExtension('reckoning-dev/zotero/commandSearchZotero'))
      .description('search the Zotero library in Tinycast with the Zotero extension'),
  ]),

  rule('tinycast: reponizer').manipulators([
    map(deKey('r'), lCtrlAlt)
      .to$(tinycastExtension('lonetis/reponizer/search-repos'))
      .description('search the cloned repositories in Tinycast with Reponizer'),
    map(deKey('p'), lCtrlAlt)
      .to$(tinycastExtension('lonetis/reponizer/search-projects'))
      .description('search the projects in ~/projects in Tinycast with Reponizer'),
    map(deKey('c'), lCtrlAlt)
      .to$(tinycastExtension('lonetis/reponizer/create-repo'))
      .description('create a repository in Tinycast with Reponizer'),
  ]),

  rule('tinycast: scripts').manipulators([
    map(deKey('t'), lCtrlAlt)
      .to$(tinycastExtension('lonetis/tinycast-scripts/run-script'))
      .description('run a script from ~/.config/tinycast-scripts in Tinycast with the Tinycast Scripts extension'),
  ]),

  rule('tinycast: karabiner shortcuts').manipulators([
    map(deKey('k'), lCtrlAlt)
      .to$(tinycastExtension('lonetis/karabiner-shortcuts/search-shortcuts'))
      .description('search every Karabiner shortcut in Tinycast, see what it does and trigger it, with the Karabiner Shortcuts extension'),
  ]),
]

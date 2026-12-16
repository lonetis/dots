import { map, simlayer } from 'karabiner.ts'
import { systemSettings } from '../commands.ts'
import { deKey } from '../keys.ts'

// System Settings panes are opened by the bundle ID of their extension, listed with:
//   for e in /System/Library/ExtensionKit/Extensions/*.appex; do defaults read "$e/Contents/Info" CFBundleIdentifier; done

export const settingsLayer = simlayer(deKey(','), 'settings').manipulators([
  map(deKey('⏎'))
    .to$(systemSettings())
    .description('open System Settings'),
  map(deKey('a'))
    .to$(systemSettings('com.apple.Sound-Settings.extension'))
    .description('open the Sound settings'),
  map(deKey('b'))
    .to$(systemSettings('com.apple.BluetoothSettings'))
    .description('open the Bluetooth settings'),
  map(deKey('d'))
    .to$(systemSettings('com.apple.Displays-Settings.extension'))
    .description('open the Displays settings'),
  map(deKey('n'))
    .to$(systemSettings('com.apple.Network-Settings.extension'))
    .description('open the Network settings'),
  map(deKey('s'))
    .to$(systemSettings('com.apple.settings.PrivacySecurity.extension'))
    .description('open the Privacy & Security settings'),
])

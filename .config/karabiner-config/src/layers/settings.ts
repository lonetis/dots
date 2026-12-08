import { map, simlayer } from 'karabiner.ts'
import { systemSettings } from '../commands.ts'
import { deKey } from '../keys.ts'

// System Settings panes are opened by the bundle ID of their extension, listed with:
//   for e in /System/Library/ExtensionKit/Extensions/*.appex; do defaults read "$e/Contents/Info" CFBundleIdentifier; done
export const settingsLayer = simlayer(deKey(','), 'settings').manipulators([
  map(deKey('⏎')).to$(systemSettings()),
  map(deKey('a')).to$(systemSettings('com.apple.Sound-Settings.extension')).description('audio'),
  map(deKey('b')).to$(systemSettings('com.apple.BluetoothSettings')).description('bluetooth'),
  map(deKey('d')).to$(systemSettings('com.apple.Displays-Settings.extension')).description('displays'),
  map(deKey('n')).to$(systemSettings('com.apple.Network-Settings.extension')).description('network'),
  map(deKey('s')).to$(systemSettings('com.apple.settings.PrivacySecurity.extension')).description('privacy & security'),
])

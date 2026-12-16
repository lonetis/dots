#!/usr/bin/env bash
set -euo pipefail

# Manual: https://github.com/kcrawford/dockutil

apps=(
  "/Applications/Safari.app"
  "/Applications/Google Chrome.app"
  "/Applications/Google Chrome Canary.app"
  "/System/Applications/Mail.app"
  "/Applications/Slack.app"
  "/Applications/Claude.app"
  "/Applications/ChatGPT.app"
  "/Applications/Visual Studio Code.app"
  "/Applications/Rex.app"
  "/Applications/Burp Suite.app"
  "/System/Applications/TextEdit.app"
  "/Applications/Xcode.app"
  "/Applications/Zotero.app"
  "/Applications/1Password.app"
  "/System/Applications/Shortcuts.app"
  "/System/Applications/Calendar.app"
  "/System/Applications/Reminders.app"
  "/System/Applications/Notes.app"
  "/System/Applications/Messages.app"
  "/System/Applications/Music.app"
  "/System/Applications/App Store.app"
  "/System/Applications/System Settings.app"
)

dockutil --remove all --no-restart

# dockutil adds a missing app or folder as a dead "?" icon, so skip apps that aren't
# installed (yet) and the Downloads folder until iCloud Drive has synced it.
for app in "${apps[@]}"; do
  if [[ -d "$app" ]]; then
    dockutil --add "$app" --no-restart
  else
    echo "Warning: $app is not installed, leaving it out of the Dock" >&2
  fi
done

dockutil --add /Applications --view grid --display folder --sort name --no-restart

downloads="$HOME/Library/Mobile Documents/com~apple~CloudDocs/Downloads"
if [[ -d "$downloads" ]]; then
  dockutil --add "$downloads" --view grid --display folder --sort dateadded --no-restart
else
  echo "Warning: $downloads doesn't exist (iCloud Drive not synced yet), leaving it out of the Dock" >&2
fi

killall Dock

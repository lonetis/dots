#!/usr/bin/env bash
set -euo pipefail

# Hold ⌃⌘ and drag any part of a window to move it
defaults write -g NSWindowShouldDragOnGesture -bool true

# No animation when a window opens
defaults write -g NSAutomaticWindowAnimationsEnabled -bool false

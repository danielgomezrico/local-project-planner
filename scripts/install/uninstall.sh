#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL="${PLIST_LABEL:-com.beads-visualizer.server}"
PLIST="${PLIST_PATH:-$HOME/Library/LaunchAgents/$LABEL.plist}"

if [ -f "$PLIST" ]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || true
  rm -f "$PLIST"
fi
rm -f "$HOME/.local/bin/beads-viz"
rm -rf "$HOME/.local/share/beads-visualizer"
bash "$HERE/address.sh" remove
echo "Removed the command, the server and its address. Your settings stay in ~/.config/beads-visualizer"

#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL="${PLIST_LABEL:-com.local-project-planner.server}"
PLIST="${PLIST_PATH:-$HOME/Library/LaunchAgents/$LABEL.plist}"

if [ -f "$PLIST" ]; then
  launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || true
  rm -f "$PLIST"
fi
rm -f "$HOME/.local/bin/local-project-planner"
rm -rf "$HOME/.local/share/local-project-planner"
bash "$HERE/address.sh" remove
echo "Removed the command, the server and its address. Your settings stay in ~/.config/local-project-planner"

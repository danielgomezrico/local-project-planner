#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-tasks.local}"
PLIST_LABEL="${PLIST_LABEL:-com.beads-visualizer.server}"
PLIST_PATH="${PLIST_PATH:-$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist}"
ANCHOR_NAME="beads-visualizer"
ANCHOR_FILE="/etc/pf.anchors/${ANCHOR_NAME}"
PF_CONF="/etc/pf.conf"
UID_NUM="$(id -u)"

if [[ -f "$PLIST_PATH" ]]; then
  launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" >/dev/null 2>&1 || true
  rm -f "$PLIST_PATH"
  echo "Removed LaunchAgent ${PLIST_LABEL}"
fi

if grep -Eq "[[:space:]]${DOMAIN}($|[[:space:]])" /etc/hosts; then
  echo "Removing ${DOMAIN} from /etc/hosts (requires sudo)..."
  sudo awk -v dom="$DOMAIN" '!(($1 == "127.0.0.1" || $1 == "::1") && $2 == dom)' /etc/hosts | sudo tee /etc/hosts.tmp >/dev/null
  sudo mv /etc/hosts.tmp /etc/hosts
  sudo dscacheutil -flushcache || true
  sudo killall -HUP mDNSResponder 2>/dev/null || true
fi

if [[ "$(uname -s)" == "Darwin" ]]; then
  if grep -Fq "$ANCHOR_NAME" "$PF_CONF"; then
    echo "Removing ${ANCHOR_NAME} anchor from ${PF_CONF} (requires sudo)..."
    sudo grep -Fv "$ANCHOR_NAME" "$PF_CONF" | sudo tee "${PF_CONF}.tmp" >/dev/null
    sudo mv "${PF_CONF}.tmp" "$PF_CONF"
  fi
  if [[ -f "$ANCHOR_FILE" ]]; then
    sudo rm -f "$ANCHOR_FILE"
  fi
  sudo pfctl -f "$PF_CONF" >/dev/null 2>&1 || true
fi

echo "Uninstalled Beads Visualizer local domain & daemon."

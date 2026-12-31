#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-tasks.local}"
PORT="${PORT:-4310}"
HOST="${HOST:-127.0.0.1}"
WORKSPACE="${WORKSPACE:-$HOME/projects}"
REPO_DIR="${REPO_DIR:-$(pwd)}"
PLIST_LABEL="${PLIST_LABEL:-com.beads-visualizer.server}"
PLIST_PATH="${PLIST_PATH:-$HOME/Library/LaunchAgents/${PLIST_LABEL}.plist}"
ANCHOR_NAME="beads-visualizer"
ANCHOR_FILE="/etc/pf.anchors/${ANCHOR_NAME}"
PF_CONF="/etc/pf.conf"
NODE_BIN="$(command -v node)"
UID_NUM="$(id -u)"

# 1. Map both IPv4 and IPv6 in /etc/hosts to avoid macOS mDNS 5s timeout on .local names
# Repair any previously glued line where /etc/hosts lacked a trailing newline
if grep -Eq "[^[:space:]]127\.0\.0\.1[[:space:]]+${DOMAIN}\b" /etc/hosts; then
  echo "Repairing glued ${DOMAIN} entry in /etc/hosts (requires sudo)..."
  sudo awk -v dom="$DOMAIN" '{
    idx = index($0, "127.0.0.1 " dom)
    if (idx > 1) {
      print substr($0, 1, idx - 1)
      print substr($0, idx)
    } else {
      print
    }
  }' /etc/hosts | sudo tee /etc/hosts.tmp >/dev/null
  sudo mv /etc/hosts.tmp /etc/hosts
fi

NEED_V4=0
NEED_V6=0
grep -Eq "^127\.0\.0\.1[[:space:]].*\b${DOMAIN}\b" /etc/hosts || NEED_V4=1
grep -Eq "^::1[[:space:]].*\b${DOMAIN}\b" /etc/hosts || NEED_V6=1

if [[ "$NEED_V4" -eq 1 || "$NEED_V6" -eq 1 ]]; then
  echo "Adding ${DOMAIN} to /etc/hosts (requires sudo)..."
  # Ensure /etc/hosts ends with a newline before appending
  if [[ -s /etc/hosts ]] && [[ -n "$(tail -c 1 /etc/hosts)" ]]; then
    printf "\n" | sudo tee -a /etc/hosts >/dev/null
  fi
  {
    [[ "$NEED_V4" -eq 1 ]] && printf "127.0.0.1 %s\n" "$DOMAIN"
    [[ "$NEED_V6" -eq 1 ]] && printf "::1 %s\n" "$DOMAIN"
  } | sudo tee -a /etc/hosts >/dev/null
fi

sudo dscacheutil -flushcache || true
sudo killall -HUP mDNSResponder 2>/dev/null || true

# 2. Forward loopback port 80 -> PORT via macOS pf anchor and allow direct loopback access to PORT
if [[ "$(uname -s)" == "Darwin" ]]; then
  DESIRED_RULE="rdr pass on lo0 inet proto tcp from any to 127.0.0.1 port 80 -> 127.0.0.1 port ${PORT}
rdr pass on lo0 inet6 proto tcp from any to ::1 port 80 -> ::1 port ${PORT}
pass quick on lo0 inet proto tcp from any to 127.0.0.1 port ${PORT}
pass quick on lo0 inet6 proto tcp from any to ::1 port ${PORT}"

  CURRENT_RULE=""
  [[ -f "$ANCHOR_FILE" ]] && CURRENT_RULE="$(cat "$ANCHOR_FILE")"

  if [[ "$CURRENT_RULE" != "$DESIRED_RULE" ]]; then
    echo "Configuring macOS loopback port 80 -> ${PORT} redirect in ${ANCHOR_FILE} (requires sudo)..."
    printf "%s\n" "$DESIRED_RULE" | sudo tee "$ANCHOR_FILE" >/dev/null
  fi

  if ! grep -Fq "rdr-anchor \"${ANCHOR_NAME}\"" "$PF_CONF"; then
    echo "Registering ${ANCHOR_NAME} rdr-anchor in ${PF_CONF} (requires sudo)..."
    sudo cp "$PF_CONF" "${PF_CONF}.bak.beads-visualizer"
    # Insert rdr-anchor immediately after com.apple/* rdr-anchor (pf requires translation rules before filter rules)
    sudo awk -v anchor="$ANCHOR_NAME" -v file="$ANCHOR_FILE" '
      /rdr-anchor "com\.apple\/\*"/ {
        print
        print "rdr-anchor \"" anchor "\""
        print "load anchor \"" anchor "\" from \"" file "\""
        inserted=1
        next
      }
      { print }
      END {
        if (!inserted) {
          print "rdr-anchor \"" anchor "\""
          print "load anchor \"" anchor "\" from \"" file "\""
        }
      }
    ' "$PF_CONF" | sudo tee "${PF_CONF}.tmp" >/dev/null
    sudo mv "${PF_CONF}.tmp" "$PF_CONF"
  fi

  if ! grep -Eq "^anchor \"${ANCHOR_NAME}\"" "$PF_CONF"; then
    echo "Registering ${ANCHOR_NAME} filter anchor in ${PF_CONF} (requires sudo)..."
    sudo awk -v anchor="$ANCHOR_NAME" '
      /^anchor "com\.apple\/\*"/ {
        print
        print "anchor \"" anchor "\""
        inserted=1
        next
      }
      { print }
      END {
        if (!inserted) {
          print "anchor \"" anchor "\""
        }
      }
    ' "$PF_CONF" | sudo tee "${PF_CONF}.tmp" >/dev/null
    sudo mv "${PF_CONF}.tmp" "$PF_CONF"
  fi

  sudo pfctl -ef "$PF_CONF" >/dev/null 2>&1 || sudo pfctl -f "$PF_CONF" >/dev/null 2>&1 || true
fi

# 3. Install & start user LaunchAgent so http://tasks.local is always available
mkdir -p "$(dirname "$PLIST_PATH")" "$HOME/Library/Logs/beads-visualizer"
cat > "$PLIST_PATH" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${PLIST_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${NODE_BIN}</string>
    <string>${REPO_DIR}/packages/server/dist/cli.js</string>
    <string>--default-workspace</string>
    <string>${WORKSPACE}</string>
    <string>--host</string>
    <string>${HOST}</string>
    <string>--port</string>
    <string>${PORT}</string>
    <string>--domain</string>
    <string>${DOMAIN}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>${PATH}</string>
    <key>HOME</key>
    <string>${HOME}</string>
  </dict>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>${HOME}/Library/Logs/beads-visualizer/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>${HOME}/Library/Logs/beads-visualizer/stderr.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/${UID_NUM}" "$PLIST_PATH" >/dev/null 2>&1 || true
launchctl bootstrap "gui/${UID_NUM}" "$PLIST_PATH"
launchctl kickstart -k "gui/${UID_NUM}/${PLIST_LABEL}" >/dev/null 2>&1 || true

echo "Installed Beads Visualizer!"
echo "  URL:       http://${DOMAIN} (and http://${HOST}:${PORT})"
echo "  Workspace: ${WORKSPACE}"
echo "  CLI:       beads-viz <path>"
echo "  Logs:      ~/Library/Logs/beads-visualizer/"

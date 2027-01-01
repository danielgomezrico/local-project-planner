#!/usr/bin/env bash
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
export DOMAIN="${DOMAIN:-tasks.local}" PORT="${PORT:-4310}"
HOST="${HOST:-127.0.0.1}"
WORKSPACE="${WORKSPACE:-$HOME/projects}"
REPO_DIR="${REPO_DIR:-$(cd "$HERE/../.." && pwd)}"
SHARE="$HOME/.local/share/local-project-planner"
LOGS="$HOME/Library/Logs/local-project-planner"
LABEL="${PLIST_LABEL:-com.local-project-planner.server}"
PLIST="${PLIST_PATH:-$HOME/Library/LaunchAgents/$LABEL.plist}"
SESSION="gui/$(id -u)"

clean_path() {
  printf '%s' "$PATH" | awk -v RS=: -v repo="$REPO_DIR" '
    index($0, repo) != 1 && !seen[$0]++ { printf "%s%s", sep, $0; sep = ":" }
  ' | sed 's/&/\&amp;/g; s/</\&lt;/g'
}

write_plist() {
  mkdir -p "$(dirname "$PLIST")" "$LOGS"
  cat > "$PLIST.next" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE</string>
    <string>$SHARE/current/packages/server/dist/cli.js</string>
    <string>--default-workspace</string>
    <string>$WORKSPACE</string>
    <string>--host</string>
    <string>$HOST</string>
    <string>--port</string>
    <string>$PORT</string>
    <string>--domain</string>
    <string>$DOMAIN</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$(clean_path)</string>
    <key>HOME</key>
    <string>$HOME</string>
  </dict>
  <key>ProcessType</key>
  <string>Interactive</string>
  <key>RunAtLoad</key>
  <true/>
  <key>KeepAlive</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$LOGS/stdout.log</string>
  <key>StandardErrorPath</key>
  <string>$LOGS/stderr.log</string>
</dict>
</plist>
EOF
  mv "$PLIST.next" "$PLIST"
}

start_server() {
  launchctl bootout "$SESSION" "$PLIST" >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5; do
    launchctl bootstrap "$SESSION" "$PLIST" 2>/dev/null && return
    sleep 1
  done
  echo "install: macOS does not start $LABEL" >&2
  return 1
}

answers() {
  for _ in $(seq 1 20); do
    curl -fsS -m 2 "http://$1/api/health" >/dev/null 2>&1 && return
    sleep 0.5
  done
  return 1
}

"$NODE" "$HERE/release.mjs" "$REPO_DIR" "$SHARE" "$HOME/.local/bin/local-project-planner"
write_plist
start_server

if ! bash "$HERE/address.sh" check; then
  bash "$HERE/address.sh" add
elif ! answers "$HOST:$PORT"; then
  echo "install: the server does not answer on http://$HOST:$PORT. Read make logs_server" >&2
  exit 1
elif ! answers "$DOMAIN"; then
  bash "$HERE/address.sh" add
fi
if ! answers "$DOMAIN"; then
  echo "install: http://$DOMAIN does not answer. Read make install_status" >&2
  exit 1
fi
echo "It runs: http://$DOMAIN, with the projects of $WORKSPACE"

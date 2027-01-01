#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-tasks.local}"
PORT="${PORT:-4310}"
ETC_DIR="${ETC_DIR:-/etc}"
HOSTS="$ETC_DIR/hosts"
PF_CONF="$ETC_DIR/pf.conf"
ANCHOR="local-project-planner"
ANCHOR_FILE="$ETC_DIR/pf.anchors/$ANCHOR"

rules() {
  cat <<EOF
rdr pass on lo0 inet proto tcp from any to 127.0.0.1 port 80 -> 127.0.0.1 port ${PORT}
rdr pass on lo0 inet6 proto tcp from any to ::1 port 80 -> ::1 port ${PORT}
pass quick on lo0 inet proto tcp from any to 127.0.0.1 port ${PORT}
pass quick on lo0 inet6 proto tcp from any to ::1 port ${PORT}
EOF
}

has_host() {
  awk -v ip="$1" -v dom="$DOMAIN" '
    $1 == ip { for (i = 2; i <= NF; i++) if ($i == dom) found = 1 }
    END { exit !found }
  ' "$HOSTS"
}

has_redirect() { grep -Fq "rdr-anchor \"$ANCHOR\"" "$PF_CONF"; }
has_filter() { grep -Eq "^anchor \"$ANCHOR\"" "$PF_CONF"; }
has_rules() { [ -f "$ANCHOR_FILE" ] && rules | cmp -s - "$ANCHOR_FILE"; }

is_set() {
  has_host 127.0.0.1 && has_host ::1 && has_rules && has_redirect && has_filter
}

is_gone() {
  ! has_host 127.0.0.1 && ! has_host ::1 && [ ! -f "$ANCHOR_FILE" ] && ! grep -Fq "$ANCHOR" "$PF_CONF"
}

write_root() {
  sudo tee "$1.next" >/dev/null
  sudo mv "$1.next" "$1"
}

refresh_names() {
  sudo dscacheutil -flushcache || true
  sudo killall -HUP mDNSResponder 2>/dev/null || true
}

set_hosts() {
  has_host 127.0.0.1 && has_host ::1 && return
  {
    awk -v dom="$DOMAIN" '
      { at = index($0, "127.0.0.1 " dom) }
      at > 1 { print substr($0, 1, at - 1); print substr($0, at); next }
      { print }
    ' "$HOSTS"
    has_host 127.0.0.1 || grep -q "127\.0\.0\.1 $DOMAIN" "$HOSTS" || echo "127.0.0.1 $DOMAIN"
    has_host ::1 || echo "::1 $DOMAIN"
  } | write_root "$HOSTS"
  refresh_names
}

add_after() {
  awk -v after="$1" -v first="$2" -v second="${3:-}" '
    function add() { print first; if (second) print second; done = 1 }
    { print }
    index($0, after) == 1 && !done { add() }
    END { if (!done) add() }
  ' "$PF_CONF" | write_root "$PF_CONF"
}

set_rules() {
  rules | write_root "$ANCHOR_FILE"
  has_redirect && has_filter || sudo cp "$PF_CONF" "$PF_CONF.bak.$ANCHOR"
  has_redirect || add_after 'rdr-anchor "com.apple/*"' "rdr-anchor \"$ANCHOR\"" \
    "load anchor \"$ANCHOR\" from \"$ANCHOR_FILE\""
  has_filter || add_after 'anchor "com.apple/*"' "anchor \"$ANCHOR\""
  sudo pfctl -ef "$PF_CONF" >/dev/null 2>&1 || sudo pfctl -f "$PF_CONF" >/dev/null 2>&1 || true
}

remove_all() {
  awk -v dom="$DOMAIN" '!(($1 == "127.0.0.1" || $1 == "::1") && $2 == dom)' "$HOSTS" | write_root "$HOSTS"
  awk -v anchor="$ANCHOR" '!index($0, anchor)' "$PF_CONF" | write_root "$PF_CONF"
  sudo rm -f "$ANCHOR_FILE"
  sudo pfctl -f "$PF_CONF" >/dev/null 2>&1 || true
  refresh_names
}

need_password() {
  [ -t 0 ] && return
  sudo -n true 2>/dev/null && return
  echo "$1: http://$DOMAIN needs an administrator. Run in a terminal: sudo -v && make $1" >&2
  exit 1
}

case "${1:-}" in
  print) rules ;;
  check) is_set ;;
  add)
    need_password install
    set_hosts
    set_rules
    ;;
  remove)
    is_gone && exit 0
    need_password uninstall
    remove_all
    ;;
  *)
    echo "usage: address.sh print|check|add|remove" >&2
    exit 2
    ;;
esac

# Local Domain Routing and Workspace Memory

`make install` maps `http://tasks.local` to the local daemon on macOS without third-party reverse proxies, and `WorkspaceHistoryStore` remembers the last visited folder across restarts.

## Decisions

### Dual IPv4 and IPv6 hosts entries with newline safety

- **What:** `scripts/install-local-domain.sh` writes both `127.0.0.1 tasks.local` and `::1 tasks.local` after ensuring `/etc/hosts` ends with a newline, and `NodeHttpRealtimeServer` binds both `127.0.0.1` and `::1`.
- **Why:** macOS mDNSResponder stalls 5 seconds on `.local` IPv6 lookups when only IPv4 is in `/etc/hosts`, and appending without a trailing newline glues `tasks.local` onto the previous line (routing to the wrong LAN IP).
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/adapters/http-realtime-bus.ts` (`NodeHttpRealtimeServer`)
- **How:** Repair any glued line via `awk`, verify trailing newline before appending, flush DNS cache, and bind an IPv6 `::1` loopback listener alongside `127.0.0.1`.
- **How much:** Instant `<10ms` `.local` resolution on macOS with zero external proxy binaries.

### PF redirect anchor plus loopback filter pass rule

- **What:** `/etc/pf.anchors/beads-visualizer` includes both `rdr pass` rules for port `80 -> 4310` and `pass quick on lo0` rules for direct port `4310`, loaded via both `rdr-anchor` and `anchor` in `/etc/pf.conf`.
- **Why:** Enabling macOS `pf` via `pfctl -ef` activates `com.apple/*` filter rules that drop direct connections to `127.0.0.1:4310` unless explicitly passed.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/cli.ts` (`parseArgs`)
- **How:** Register `rdr-anchor "beads-visualizer"` and `anchor "beads-visualizer"` in `/etc/pf.conf` pointing at `/etc/pf.anchors/beads-visualizer`.
- **How much:** Both `http://tasks.local` and `http://127.0.0.1:4310` respond immediately.

### Persist last visited workspace and ancestor navigation

- **What:** `WorkspaceHistoryStore` persists `lastRootPath` and up to 12 `recentPaths` in `~/.config/beads-visualizer/state.json`, resumed automatically when started with `--default-workspace`.
- **Why:** Users switching between single projects and parent multi-project folders want reopening `http://tasks.local` to restore their last view and offer one-click parent zoom-out.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/services/workspace-history-store.ts` (`WorkspaceHistoryStore`, `buildBreadcrumbs`)
- **How:** Record each `/api/workspace` visit on disk, expose `parentPath` and `breadcrumbs` in `/api/snapshot` and `snapshot.full`, and fall back to `--default-workspace` only if no saved path exists.
- **How much:** One small JSON file in XDG config; zero database overhead.

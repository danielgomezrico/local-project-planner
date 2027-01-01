# Local Domain Routing

`make install` maps `http://tasks.local` to the local daemon on macOS without third-party reverse proxies. The folders that it reads are in [Projects](projects.md#the-projects-come-from-a-list-of-folders).

## Decisions

### Dual IPv4 and IPv6 hosts entries with newline safety

- **What:** `scripts/install/address.sh` writes both `127.0.0.1 tasks.local` and `::1 tasks.local` after ensuring `/etc/hosts` ends with a newline, and `NodeHttpRealtimeServer` binds both `127.0.0.1` and `::1`.
- **Why:** macOS mDNSResponder stalls 5 seconds on `.local` IPv6 lookups when only IPv4 is in `/etc/hosts`, and appending without a trailing newline glues `tasks.local` onto the previous line (routing to the wrong LAN IP).
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/adapters/http-realtime-bus.ts` (`NodeHttpRealtimeServer`)
- **How:** Repair any glued line via `awk`, verify trailing newline before appending, flush DNS cache, and bind an IPv6 `::1` loopback listener alongside `127.0.0.1`.
- **How much:** Instant `<10ms` `.local` resolution on macOS with zero external proxy binaries.

### PF redirect anchor plus loopback filter pass rule

- **What:** `/etc/pf.anchors/local-project-planner` includes both `rdr pass` rules for port `80 -> 4310` and `pass quick on lo0` rules for direct port `4310`, loaded via both `rdr-anchor` and `anchor` in `/etc/pf.conf`.
- **Why:** Enabling macOS `pf` via `pfctl -ef` activates `com.apple/*` filter rules that drop direct connections to `127.0.0.1:4310` unless explicitly passed.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `scripts/install/address.sh` (`set_rules`), `packages/server/src/cli.ts` (`parseArgs`)
- **How:** Register `rdr-anchor "local-project-planner"` and `anchor "local-project-planner"` in `/etc/pf.conf` pointing at `/etc/pf.anchors/local-project-planner`.
- **How much:** Both `http://tasks.local` and `http://127.0.0.1:4310` respond immediately.

### The installed command is a copy of its own

- **What**: `make install` copies the built command, the page and the few packages that they need to `~/.local/share/local-project-planner/releases`, tries the copy, and only then moves the link `current` and the command `local-project-planner` to it. The background server starts from the same link.
- **Why**: The command ran from the build folder of this checkout. `make build`, `make clean` or a wrong edit here broke `local-project-planner project check` in all other projects, while agents worked there.
- **Who**: dan, and agents of all projects
- **When**: 2026-12-31, accepted
- **Where**: `scripts/install/release.mjs` (`copyPackages`, `replace`), `scripts/install/install.sh` (`write_plist`)
- **How**: Files move with a rename, so a call at that moment gets the old or the new command. The release before stays, because a running process may still read it. `make install` runs `make check` first. The Node is the one of `.nvmrc`, by its full path, for the command and the server.
- **How much**: Some megabytes for two releases. After a new Node version, or when nvm removes the old one, `make install` must run again. `pnpm deploy` was the runner-up; it changes the packages of the checkout.

### The address asks for a password only when it is missing

- **What**: `make install` changes the files in `/etc` only when the address is not set, or does not answer while the server does. Without a terminal it stops, says `sudo -v && make install`, and leaves the new command installed.
- **Why**: Each install asked for the password, so an agent could not install a new version.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `scripts/install/address.sh` (`is_set`, `need_password`), `scripts/install/install.sh` (`answers`)
- **How**: The script compares the lines that it would write with those that are there, and then asks the address for its health.
- **How much**: The first install and a new port still need a person.

### Persist last visited workspace and ancestor navigation

- **What:** The server kept `lastRootPath` and up to 12 recent folders in `~/.config/local-project-planner/state.json`, and the page could go up to the parent folder.
- **Why:** Users switching between single projects and parent multi-project folders want reopening `http://tasks.local` to restore their last view and offer one-click parent zoom-out.
- **Who:** dan
- **When:** 2026-12-30, replaced by [The projects come from a list of folders](projects.md#the-projects-come-from-a-list-of-folders)
- **Where:** `packages/server/src/services/project-folder-store.ts` (`ProjectFolderStore`)
- **How:** Record each visited folder on disk, and fall back to `--default-workspace` only if no saved path exists.
- **How much:** One small JSON file in XDG config; zero database overhead.

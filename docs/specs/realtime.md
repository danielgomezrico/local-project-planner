# Real-Time Monitoring and Beads Extraction

`BeadsLiveMonitor` watches `.beads/` directories across single-project or multi-project workspaces, caches per-project snapshots, bounds `bd` subprocess concurrency, overlays live `agy` and `claude` sessions, and pushes typed transition diffs over WebSocket.

## Decisions

### Single read-only bd invocation per project with bounded concurrency

- **What:** `BeadsCliTaskSource.loadProject` runs one `bd --readonly list --all` call per project, and `BeadsLiveMonitor` caps concurrent repo loads at 3 while caching unchanged projects.
- **Why:** Embedded Dolt takes an exclusive per-repo lock (two concurrent `bd` calls on one repo contend and fail), and spawning 16+ Dolt engines at once saturates disk I/O and stalls the HTTP server. `computeGraphAnalytics` already derives the ready frontier from status and dependency edges.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/adapters/task-sources/beads-cli-task-source.ts` (`BeadsCliTaskSource`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`, `runWithConcurrency`)
- **How:** Cache `ProjectLoadResult` per project ID, mark only the touched project dirty on filesystem events, poll only projects with active `in_progress` work, and run `bd` with concurrency limit 3.
- **How much:** Idle multi-project workspaces consume 0 `bd` spawns; single-project updates finish in ~150ms.

### Suppress self-triggered filesystem watch events

- **What:** `ChokidarFileWatcher` ignores `LOCK`, `*.lock`, and `*.tmp` files at depth 2, and `BeadsLiveMonitor` ignores watch events during an active sync plus a 300ms cooldown window.
- **Why:** Read-only `bd` invocations touch Dolt lock files inside `.beads/`, which otherwise trigger an infinite watch-sync feedback loop.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/adapters/file-watcher.ts` (`ChokidarFileWatcher`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How:** Ignore lock globs in `ChokidarFileWatcher.watch` and set `suppressWatchUntil = Date.now() + 300` in `syncNow`.
- **How much:** Eliminates continuous background disk I/O while keeping external agent edits visible within ~420ms.

### Start HTTP server before initial multi-project scan completes

- **What:** `startVisualizerServer` binds the HTTP and WebSocket listeners before starting `monitor.start()`, returning `snapshot: null` until the first scan broadcasts `snapshot.full`.
- **Why:** Scanning a 16-project workspace takes several seconds on cold start; binding HTTP first ensures `http://tasks.local` renders the loading skeleton immediately instead of timing out.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/server.ts` (`startVisualizerServer`), `packages/web/src/App.tsx` (`App`)
- **How:** Await `httpServer.start`, kick off `monitor.start()` asynchronously, and broadcast `snapshot.full` when ready.
- **How much:** Time to first byte drops from >10s to <5ms on large multi-project folders.

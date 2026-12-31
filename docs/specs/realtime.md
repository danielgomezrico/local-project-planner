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

- **What:** `ChokidarFileWatcher` ignores `LOCK`, `*.lock`, and `*.tmp` files at depth 2, and `BeadsLiveMonitor` ignores watch events of the projects that it just read, during a sync and for 300ms after it. Events of other projects mark them for the next read.
- **Why:** Read-only `bd` invocations touch Dolt lock files inside `.beads/`, which otherwise trigger an infinite watch-sync feedback loop.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/adapters/file-watcher.ts` (`ChokidarFileWatcher`), `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How:** Ignore lock globs in `ChokidarFileWatcher.watch` and set `suppressWatchUntil = Date.now() + 300` in `syncNow`.
- **How much:** Eliminates continuous background disk I/O while keeping external agent edits visible within ~420ms.

### A failed read keeps the last good tickets and is tried again

- **What:** When `bd` fails or is stopped at its time limit, `BeadsLiveMonitor` keeps the tickets and the time of the last good read, puts the error on the project, and reads it again after 5 s, doubling up to 5 min.
- **Why:** One read stopped at 15 s on a busy machine replaced a project by 0 tickets until one of its files changed. On 2026-12-31 this hid 7 projects and 700 tickets for up to a day.
- **Who:** dan, the reader of the page.
- **When:** 2026-12-31, accepted
- **Where:** `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`), `packages/server/src/adapters/process-runner.ts` (`NodeProcessRunner`), `packages/shared/src/snapshot-differ.ts` (`diffWorkspaceSnapshots`)
- **How:** `storeRead` merges the error into the cached result and sets the time of the next try; the poll marks due projects. The first good read of a project sends no created events.
- **How much:** A project that always fails costs one `bd` call in 5 min.

### Read only the end of the newest Claude transcripts

- **What:** `ClaudeSessionAdapter` sorts the transcripts by date first and reads the last 256 KB of the 30 newest.
- **Why:** Each sync read every transcript in full: 337 files, 7 GB. The first page took more than a minute.
- **Who:** dan
- **When:** 2026-12-31, accepted
- **Where:** `packages/server/src/adapters/agent-sessions/claude-session-adapter.ts` (`ClaudeSessionAdapter`)
- **How:** `sessionFiles` collects dates and sizes; `readTail` reads from the end. The title comes from the last 12 lines, which fit in the tail.
- **How much:** The list takes 80 ms on those files. A title before a last line longer than 256 KB is not found, and the short id is shown.

### Run the background server without launchd throttling

- **What:** The LaunchAgent sets `ProcessType` to `Interactive`.
- **Why:** With no `ProcessType`, launchd limits the CPU of the server and of each `bd` that it starts. On a busy machine the same reads took about 11 s in the LaunchAgent and 1.3 s without the limit, so many passed the 15 s limit and their projects showed 0 tickets.
- **Who:** dan
- **When:** 2026-12-31, accepted
- **Where:** `scripts/install-local-domain.sh`, `packages/server/src/services/beads-live-monitor.ts` (`BeadsLiveMonitor`)
- **How:** The installer writes the key. An agent overlay publishes without a read, and only one sync runs at a time, so two `bd` never read one project together.
- **How much:** The server competes with apps as an equal while it reads. An agent installed before this change needs `make install` again.

### Start HTTP server before initial multi-project scan completes

- **What:** `startVisualizerServer` binds the HTTP and WebSocket listeners before starting `monitor.start()`, returning `snapshot: null` until the first scan broadcasts `snapshot.full`.
- **Why:** Scanning a 16-project workspace takes several seconds on cold start; binding HTTP first ensures `http://tasks.local` renders the loading skeleton immediately instead of timing out.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/server/src/server.ts` (`startVisualizerServer`), `packages/web/src/App.tsx` (`App`)
- **How:** Await `httpServer.start`, kick off `monitor.start()` asynchronously, and broadcast `snapshot.full` when ready.
- **How much:** Time to first byte drops from >10s to <5ms on large multi-project folders.

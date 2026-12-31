# Beads Visualizer Features

### Multi-project hierarchical DAG and visual hints

- **Summary:** Discovers single or multi-project Beads workspaces, computes critical path, transitive bottleneck counts, cycle alerts, stale claims, ready frontier, and bottom-up rollups, and renders them in a collapsible ELK blueprint canvas.
- **Files:** `packages/shared/src/domain.ts`, `packages/shared/src/graph-analytics.ts`, `packages/shared/src/snapshot-differ.ts`, `packages/shared/src/index.ts`, `packages/shared/src/adapters/schema-validator.ts`, `packages/shared/src/logger/index.ts`, `packages/shared/src/monitoring/index.ts`, `packages/shared/src/di/container.ts`, `packages/web/src/adapters/layout-engine-adapter.ts`, `packages/web/src/adapters/blueprint-nodes.tsx`, `packages/web/src/adapters/graph-canvas-adapter.tsx`, `packages/web/src/adapters/icon-adapter.tsx`, `packages/web/src/components/NodeInspectorSheet.tsx`, `packages/web/src/main.tsx`, `packages/web/src/wiring/app-container.ts`
- **Tests:** `packages/shared/test/graph-analytics.test.ts` "computes critical path, bottleneck count, ready frontier, rollups, stale claims, and orphans", `packages/shared/test/snapshot-differ.test.ts` "emits task.started, task.completed, and task.unblocked transitions", `packages/web/test/layout-engine.test.ts` "lays out nested project -> milestone -> epic -> task hierarchy and reroutes edges on collapse"

### Real-time multi-project monitoring and activity stream

- **Summary:** Watches `.beads/` directories with bounded `bd` concurrency and per-project caching, pushes live transitions over WebSocket, and surfaces them in the Live Activity Rail.
- **Files:** `packages/server/src/ports/task-source-port.ts`, `packages/server/src/adapters/process-runner.ts`, `packages/server/src/adapters/file-watcher.ts`, `packages/server/src/adapters/http-realtime-bus.ts`, `packages/server/src/adapters/task-sources/beads-cli-task-source.ts`, `packages/server/src/services/beads-live-monitor.ts`, `packages/server/src/server.ts`, `packages/server/src/cli.ts`, `packages/server/src/index.ts`, `packages/web/src/adapters/realtime-client-adapter.ts`, `packages/web/src/components/LiveActivityRail.tsx`, `packages/web/src/App.tsx`
- **Tests:** `packages/server/test/beads-live-monitor.test.ts` "discovers multiple bd projects, builds hierarchy + hints, and emits live transitions", `packages/server/test/project-reads.test.ts` "keeps the last good tickets and the time of that read when a later read fails", `packages/server/test/worktree-discovery.test.ts` "names the main project of each worktree and leaves other projects alone", `make test_e2e`

### Embedded Claude and AGY agent chat workbench

- **Summary:** Discovers existing AGY and Claude sessions, assembles structured graph context from selected nodes, and streams headless `stream-json` turns with live bead-ID attribution.
- **Files:** `packages/server/src/ports/agent-session-port.ts`, `packages/server/src/adapters/agent-sessions/agy-session-adapter.ts`, `packages/server/src/adapters/agent-sessions/claude-session-adapter.ts`, `packages/server/src/services/prompt-builder.ts`, `packages/web/src/components/AgentChatWorkbench.tsx`
- **Tests:** `packages/server/test/agent-sessions.test.ts` "parses stream-json lines and attributes bead IDs for AGY turns"

### Workspace memory and directory navigation

- **Summary:** Remembers the last visited workspace across restarts and provides Back, Up, clickable directory breadcrumbs, and project drill-down.
- **Files:** `packages/server/src/services/workspace-history-store.ts`, `packages/web/src/components/TopBlueprintBar.tsx`
- **Tests:** `packages/server/test/workspace-history-store.test.ts` "persists lastRootPath, deduplicates recentPaths, and resumes last visited folder"

# Local Project Planner Features

## Multi-project discovery and ticket hints

- **Id**: `workspace.hints`
- **What**: Discovers single or multi-project Beads workspaces, computes critical path, transitive bottleneck counts, cycle alerts, stale claims, ready frontier, and bottom-up rollups. The page of a project is in [Project outline features](outline.md).
- **State**: ready
- **Where**: `packages/shared/src/domain.ts`, `packages/shared/src/graph-analytics.ts`, `packages/shared/src/snapshot-differ.ts`, `packages/shared/src/index.ts`, `packages/shared/src/adapters/schema-validator.ts`, `packages/shared/src/logger/index.ts`, `packages/shared/src/monitoring/index.ts`, `packages/shared/src/di/container.ts`, `packages/web/src/adapters/icon-adapter.tsx`, `packages/web/src/main.tsx`, `packages/web/index.html`, `packages/web/package.json`, `packages/web/src/wiring/app-container.ts`
- **Tests**: `packages/shared/test/graph-analytics.test.ts` "computes critical path, bottleneck count, ready frontier, rollups, stale claims, and orphans", `packages/shared/test/snapshot-differ.test.ts` "emits task.started, task.completed, and task.unblocked transitions"
- **Spec**: [Architecture](../architecture.md#layered-dependency-direction-and-shared-abstractions)

## Real-time multi-project monitoring and activity stream

- **Id**: `workspace.live`
- **What**: Watches `.beads/` directories with bounded `bd` concurrency and per-project caching, pushes live transitions over WebSocket, and lists them in the Activity tab.
- **State**: ready
- **Where**: `packages/server/src/ports/task-source-port.ts`, `packages/server/src/adapters/process-runner.ts`, `packages/server/src/adapters/file-watcher.ts`, `packages/server/src/adapters/http-realtime-bus.ts`, `packages/server/src/adapters/task-sources/beads-cli-task-source.ts`, `packages/server/src/services/beads-live-monitor.ts`, `packages/server/src/server.ts`, `packages/server/src/cli.ts`, `packages/server/src/index.ts`, `packages/web/src/adapters/realtime-client-adapter.ts`, `packages/web/src/components/ActivityList.tsx`, `packages/web/src/use-workspace.ts`, `packages/web/src/App.tsx`
- **Tests**: `packages/server/test/beads-live-monitor.real.test.ts` "discovers multiple bd projects, builds hierarchy + hints, and emits live transitions", `packages/server/test/project-reads.test.ts` "keeps the last good tickets and the time of that read when a later read fails", `packages/server/test/worktree-discovery.test.ts` "names the main project of each worktree and leaves other projects alone", make test_e2e
- **Spec**: [Real-time reads](../realtime.md#a-failed-read-keeps-the-last-good-tickets-and-is-tried-again)

## Embedded Claude and AGY agent chat workbench

- **Id**: `chat.agents`
- **What**: Discovers existing AGY and Claude sessions, assembles structured graph context from the tickets added to the chat, and streams headless `stream-json` turns with live bead-ID attribution.
- **State**: ready
- **Where**: `packages/server/src/ports/agent-session-port.ts`, `packages/server/src/adapters/agent-sessions/agy-session-adapter.ts`, `packages/server/src/adapters/agent-sessions/claude-session-adapter.ts`, `packages/server/src/services/prompt-builder.ts`, `packages/web/src/components/AgentChatWorkbench.tsx`, `packages/web/src/use-agent-chat.ts`
- **Tests**: `packages/server/test/agent-sessions.test.ts` "parses stream-json lines and attributes bead IDs for AGY turns", `packages/server/test/agent-sessions.test.ts` "lists the newest Claude sessions and reads only the end of a long transcript"
- **Spec**: [Real-time reads](../realtime.md#read-only-the-end-of-the-newest-claude-transcripts)

## Folders where the projects are

- **Id**: `workspace.folders`
- **What**: The menu at the top left lists the folders with projects and how many each has, adds and removes one, and reads all again. The page without projects has the same field. The list is saved and starts with `~/projects`.
- **State**: ready
- **Where**: `packages/server/src/services/project-folder-store.ts`, `packages/web/src/components/FolderMenu.tsx`, `packages/web/src/components/FolderForm.tsx`
- **Tests**: `packages/server/test/project-folder-store.test.ts` "is the folder projects of the user until another one is set", `packages/server/test/project-folder-store.test.ts` "keeps the chosen folders after a restart, each once", `packages/server/test/project-folder-store.test.ts` "refuses a folder that does not exist, and an empty list", `packages/server/test/project-folder-store.test.ts` "keeps a saved folder whose drive is away", `packages/server/test/project-folder-store.test.ts` "does not save the folder of one run", `packages/server/test/project-folders.test.ts` "lists the projects of all folders, and names the folder when two are called the same", `packages/server/test/project-folders.test.ts` "lists a project once when one folder is inside another, and a folder that is a project", `packages/server/test/project-folders.test.ts` "reads only the projects of a folder that is added, and drops those of one that is removed", `packages/server/test/project-folders.test.ts` "never shows the tickets of one project under another that takes its id", `packages/server/test/project-folders.test.ts` "says which folder cannot be read, and shows the projects of the others", `packages/web/test/page.test.ts` "adds and removes the folders where the projects are", `packages/web/test/page.test.ts` "takes the folder of the projects on the page without projects"
- **Spec**: [Projects](../projects.md#the-projects-come-from-a-list-of-folders)

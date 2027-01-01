# Architecture

Local Project Planner is a three-package TypeScript monorepo (`shared`, `server`, `web`) with strict unidirectional layer boundaries (`tools/ai/layers.json`), wrapped third-party adapters, bare logger functions (`d`, `w`, `e`), detachable monitoring, and a typed service container.

## Decisions

### Third-party adapter isolation

- **What:** Every third-party library (`chokidar`, `ws`, `zod`, `yaml`, `lucide-react`) and OS/browser primitive (`node:child_process`, `fetch`, `WebSocket`) is imported only inside `*/adapters/*`.
- **Why:** Prevents vendor types from leaking into domain logic or UI components so libraries can be swapped or faked in unit tests in one file.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/shared/src/adapters/schema-validator.ts` (`v`), `packages/server/src/adapters/process-runner.ts` (`NodeProcessRunner`), `packages/web/src/adapters/icon-adapter.tsx` (`StateIcon`), `packages/web/src/adapters/realtime-client-adapter.ts` (`BrowserRealtimeClient`)
- **How:** `tools/ai/check_wrappers.mjs` reads every import of every file and refuses each library outside `*/adapters/*`, also one that nobody put in a list. Only React is free.
- **How much:** Zero runtime overhead; adds one small adapter file per external dependency.

### Layered dependency direction and shared abstractions

- **What:** `logger` is seen by all layers; `wiring` (`server.ts`, `cli.ts`, `App.tsx`, `main.tsx`, `wiring/*`) sees all layers; domain, ports, adapters, services, and components only import their permitted neighbors in `tools/ai/layers.json`.
- **Why:** Keeps feature edits localized, prevents import cycles, and lets tests replace any dependency through `ServiceContainer`.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/shared/src/logger/index.ts` (`d`, `w`, `e`), `packages/shared/src/monitoring/index.ts` (`reportError`, `registerMonitoringSink`), `packages/shared/src/di/container.ts` (`ServiceContainer`)
- **How:** Verified automatically by `tools/ai/check_layers.py` against `tools/ai/layers.json`.
- **How much:** Enforced in milliseconds during `make check`.

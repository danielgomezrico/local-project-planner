# Architecture

Beads Visualizer is a three-package TypeScript monorepo (`shared`, `server`, `web`) with strict unidirectional layer boundaries (`tools/ai/layers.json`), wrapped third-party adapters, bare logger functions (`d`, `w`, `e`), detachable monitoring, and a typed service container.

## Decisions

### Third-party adapter isolation

- **What:** Every third-party library (`@xyflow/react`, `elkjs`, `chokidar`, `ws`, `zod`, `lucide-react`) and OS/browser primitive (`node:child_process`, `fetch`, `WebSocket`) is imported only inside `*/adapters/*`.
- **Why:** Prevents vendor types from leaking into domain logic or UI components so libraries can be swapped or faked in unit tests in one file.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/shared/src/adapters/schema-validator.ts` (`v`), `packages/server/src/adapters/process-runner.ts` (`NodeProcessRunner`), `packages/web/src/adapters/graph-canvas-adapter.tsx` (`BlueprintGraphCanvas`), `packages/web/src/adapters/layout-engine-adapter.ts` (`ElkHierarchicalLayoutEngine`)
- **How:** Automated boundary checks in `packages/shared/test/adapter-boundaries.test.ts` and `tools/ai/rules.json` reject any direct import outside `*/adapters/*`.
- **How much:** Zero runtime overhead; adds one small adapter file per external dependency.

### Lowest common ancestor edge placement in ELK

- **What:** Compound hierarchy edges are attached to the lowest common ancestor `ElkNode` of their source and target instead of the root node.
- **Why:** `elkjs` `INCLUDE_CHILDREN` throws a null-dereference error when intra-project edges are placed on `root.edges` instead of the owning compound container.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/web/src/adapters/layout-engine-adapter.ts` (`ElkHierarchicalLayoutEngine`)
- **How:** Walk `parentOfElkNode` for both endpoints to locate the LCA container and append each `ElkExtendedEdge` there; omit empty `children` arrays on leaf or collapsed containers.
- **How much:** O(depth) per edge during layout (~1ms for hundreds of nodes).

### Layered dependency direction and shared abstractions

- **What:** `logger` is seen by all layers; `wiring` (`server.ts`, `cli.ts`, `App.tsx`, `main.tsx`, `wiring/*`) sees all layers; domain, ports, adapters, services, and components only import their permitted neighbors in `tools/ai/layers.json`.
- **Why:** Keeps feature edits localized, prevents import cycles, and lets tests replace any dependency through `ServiceContainer`.
- **Who:** dan
- **When:** 2026-12-30, accepted
- **Where:** `packages/shared/src/logger/index.ts` (`d`, `w`, `e`), `packages/shared/src/monitoring/index.ts` (`reportError`, `registerMonitoringSink`), `packages/shared/src/di/container.ts` (`ServiceContainer`)
- **How:** Verified automatically by `tools/ai/check_layers.py` against `tools/ai/layers.json`.
- **How much:** Enforced in milliseconds during `make check`.

# Beads Visualizer

Real-time hierarchical DAG visualizer and agent chat workbench for single-project and multi-project Beads (`.beads`) workspaces.

## Status

- **Stage:** WIP
- **Deployed:** nowhere

## Quick Start

```bash
pnpm install
pnpm build
pnpm beads-viz /path/to/project-or-workspace
```

Or run in development mode:

```bash
pnpm dev
```

## Architecture

- `packages/shared`: Domain types, schema validation adapter, DAG analytics (critical path, transitive bottleneck counts, cycle detection, ready frontier, rollup hints), and real-time snapshot differ.
- `packages/server`: Local Node/TypeScript daemon with `.beads/**` watcher, adaptive delta poller, WebSocket/HTTP realtime bus, `TaskSourcePort` (`BeadsCliTaskSource`), and `AgentSessionPort` (`AgySessionAdapter`, `ClaudeSessionAdapter`).
- `packages/web`: React blueprint canvas (Hallmark Cobalt app-screen system), compound ELK hierarchical layout, live agent activity rail, node inspector, and docked Claude/AGY streaming chat workbench.

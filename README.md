# Beads Visualizer

Real-time hierarchical DAG visualizer and agent chat workbench for single-project and multi-project Beads (`.beads`) workspaces.

## Status

- **Stage:** WIP
- **Deployed:** nowhere

## Quick Start

Install once to build, link `beads-viz`, map `http://tasks.local` (IPv4 + IPv6 `/etc/hosts` + macOS loopback port 80→4310 redirect), and register a background LaunchAgent:

```bash
make install
# Optional custom folder:
make install WORKSPACE=/Users/someone/projects
```

Then open **http://tasks.local**.

Run in the foreground instead (or against a different folder):

```bash
make run
make run WORKSPACE=/path/to/single-project-or-folder
```

Check status or remove local routing/daemon:

```bash
make status
make uninstall
```

## Architecture

- `packages/shared`: Domain types, schema validation adapter, DAG analytics (critical path, transitive bottleneck counts, cycle detection, ready frontier, rollup hints), and real-time snapshot differ.
- `packages/server`: Local Node/TypeScript daemon with `.beads/**` watcher, adaptive delta poller, WebSocket/HTTP realtime bus, `TaskSourcePort` (`BeadsCliTaskSource`), and `AgentSessionPort` (`AgySessionAdapter`, `ClaudeSessionAdapter`).
- `packages/web`: React blueprint canvas (Hallmark Cobalt app-screen system), compound ELK hierarchical layout, live agent activity rail, node inspector, and docked Claude/AGY streaming chat workbench.

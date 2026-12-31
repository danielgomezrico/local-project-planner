# Beads Visualizer

Live outline, board, dependency chains and agent chat for single-project and multi-project Beads (`.beads`) workspaces.

## Status

- **Stage:** Prod
- **Deployed:**
  - Page: https://danielgomezrico.github.io/beads-visualizer/ (GitHub Pages, no tickets in it)
  - Server: each computer that runs `make install`, at http://tasks.local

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

## Publish the page

```bash
make deploy
```

Checks, builds and publishes the page on GitHub Pages. Only code is published: the page reads your tickets from the server on your own computer, so that server must run. Chrome asks once to reach apps on this device. Safari blocks the connection. Agents start only from http://tasks.local.

## Architecture

- `packages/shared`: Domain types, schema validation adapter, DAG analytics (critical path, transitive bottleneck counts, cycle detection, ready frontier, rollup hints), real-time snapshot differ, and the pure logic of the outline, board, chains, jump and page address.
- `packages/server`: Local Node/TypeScript daemon with `.beads/**` watcher, adaptive delta poller, WebSocket/HTTP realtime bus, `TaskSourcePort` (`BeadsCliTaskSource`), and `AgentSessionPort` (`AgySessionAdapter`, `ClaudeSessionAdapter`).
- `packages/web`: React page of one project at a time: project list, ticket outline, board, dependency chains, and a side panel with details, streaming Claude/AGY chat and live activity.

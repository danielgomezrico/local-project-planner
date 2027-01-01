# Local Project Planner

All your projects on one page: what each one is, where it runs and how far it is. Then the live outline, board, dependency chains and agent chat of each project. Tickets come from Beads (`.beads`), details from the `project.yaml` of each project.

## Quick Start

Once on a new machine: `make setup`. Then install the command `local-project-planner` and a background server at `http://tasks.local`. The first time it asks for the password, to add the address:

```bash
make install
```

Then open **http://tasks.local**.

It shows the projects in `~/projects`. Are yours somewhere else, or in several folders? Add them in the menu at the top left; the list is saved.

Run in the foreground instead, or show only one folder for one run:

```bash
make run
local-project-planner /path/to/project-or-folder --port 4311
```

Check status or remove local routing/daemon:

```bash
make install_status
make uninstall
```

## Describe a project

Put a `project.yaml` in the root of its repository. Only `name` and `status` are required, and an idea needs no tickets.

```yaml
name: Banjen
summary: Tuner for a 4 string banjo
status: prod # idea, wip, internal, beta or prod
platforms:
  android: prod
deployments:
  - name: Google Play
    platform: android
    url: https://play.google.com/store/apps/details?id=com.makingiants.android.banjotuner
```

The full guide, for people and agents: [Simple Project Tracking "Manifesto"](docs/MANIFESTO.md).

```bash
local-project-planner project check .    # is the file right?
local-project-planner projects --json    # details and progress of all projects, for agents
```

## Publish the page

```bash
make deploy
```

Checks, builds and publishes the page on GitHub Pages, tests it there, and tells the search engines. `make deploy_status` says what is live, `make deploy_rollback` puts the version before back. Only code is published: the page reads your tickets from the server on your own computer, so that server must run. Chrome asks once to reach apps on this device. Safari blocks the connection. Agents start only from http://tasks.local.

## Architecture

- `packages/shared`: Domain types, schema validation adapter, DAG analytics (critical path, transitive bottleneck counts, cycle detection, ready frontier, rollup hints), real-time snapshot differ, and the pure logic of the outline, board, chains, jump and page address, project details and progress.
- `packages/server`: Local Node/TypeScript daemon with `.beads/**` watcher, adaptive delta poller, WebSocket/HTTP realtime bus, `TaskSourcePort` (`BeadsCliTaskSource`), `ProjectProfilePort` (`YamlProfileSource`), and `AgentSessionPort` (`AgySessionAdapter`, `ClaudeSessionAdapter`).
- `packages/web`: React page: all projects, and for one project its overview, ticket outline, board, dependency chains, and a side panel with details, streaming Claude/AGY chat and live activity.

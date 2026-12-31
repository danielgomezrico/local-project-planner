# Project outline

The web page shows one project at a time. The outline of its tickets is the main view; a board and a dependency graph show the same project in other forms.

## Decisions

### One project on screen at a time

- **What**: The page opens one project; no canvas draws all projects together.
- **Why**: One canvas with 22 projects and 1,191 tickets, 859 of them closed, made it impossible to tell projects apart or follow a hierarchy.
- **Who**: dan, the reader of the page.
- **When**: 2026-12-31, proposed
- **Where**: `packages/web/src/App.tsx` (`App`), `packages/web/src/adapters/layout-engine-adapter.ts` (`ElkHierarchicalLayoutEngine`)
- **How**: The address names the project; the outline, the board and the graph receive only its tickets.
- **How much**: The layout runs on the tickets with dependencies of one project (55 of 290 in the largest) in place of 1,191.

### The camera moves only when the user asks

- **What**: A live update never moves or zooms the graph.
- **Why**: The focus effect depended on the node list, so each live update pulled the camera back to the last focused ticket.
- **Who**: dan, the reader of the graph.
- **When**: 2026-12-31, proposed
- **Where**: `packages/web/src/adapters/graph-canvas-adapter.tsx` (`BlueprintGraphCanvas`)
- **How**: The camera answers to a focus request or to the opening of a project, not to a change of the nodes.
- **How much**: No runtime cost.

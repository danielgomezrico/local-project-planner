# Project outline features

One project at a time: a project list, a ticket outline, a board and a dependency graph of the open project, and one side panel.

## Project list with folded worktree copies

- **Id**: `outline.projects`
- **What**: The left list shows each project with its progress and its running, ready and blocked counts. Worktree copies fold under their main project; projects that fail to load or are empty sit in a closed group with the reason.
- **State**: planned: redesign in progress
- **Where**: `packages/web/src/components/`, `packages/server/src/adapters/task-sources/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Ticket outline of one project

- **Id**: `outline.tickets`
- **What**: The open project shows milestone, epic and ticket as indented rows. Tickets with no epic have their own group. Closed tickets are hidden behind a control that says how many they are, so each ticket is visible or counted.
- **State**: planned: redesign in progress
- **Where**: `packages/shared/src/`, `packages/web/src/components/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Board of one project

- **Id**: `outline.board`
- **What**: The Board tab shows the tickets of the open project as cards in the columns Blocked, Ready, Running, Set aside and Closed. Closed appears on request. "Group by epic" splits the board in one lane for each epic. A live status change moves the card; the user cannot drag it.
- **State**: planned: redesign in progress
- **Where**: `packages/shared/src/`, `packages/web/src/components/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Dependency graph of one project

- **Id**: `outline.graph`
- **What**: The second tab draws only the tickets of the open project that have dependencies. Epics start collapsed. The camera moves only when the user asks.
- **State**: planned: redesign in progress
- **Where**: `packages/web/src/adapters/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#the-camera-moves-only-when-the-user-asks)

## One side panel

- **Id**: `outline.panel`
- **What**: Details, Agent chat and Activity are tabs of one right panel that is closed until needed.
- **State**: planned: redesign in progress
- **Where**: `packages/web/src/components/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Jump, keyboard and address

- **Id**: `outline.navigation`
- **What**: Command-K jumps to any ticket of any project, the arrow keys walk the outline, and the address keeps project, view and ticket so that Back works.
- **State**: planned: redesign in progress
- **Where**: `packages/web/src/`
- **Tests**: none
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

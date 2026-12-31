# Project outline features

One project at a time: a project list, a ticket outline, a board and the dependency chains of the open project, and one side panel.

## Project list with folded worktree copies

- **Id**: `outline.projects`
- **What**: The left list shows each project with its progress and its running, ready and blocked counts. Worktree copies fold under their main project; projects with no tickets and no `project.yaml` sit in a closed group with the reason. A project whose last read failed says that it is not up to date.
- **State**: ready
- **Where**: `packages/web/src/components/ProjectList.tsx`, `packages/web/src/components/ProjectHeader.tsx`, `packages/web/src/App.tsx`, `packages/web/src/styles/tokens.css`, `packages/web/src/styles/base.css`, `packages/web/src/styles/shell.css`, `packages/web/src/styles/app.css`, `packages/server/src/adapters/task-sources/beads-cli-task-source.ts`
- **Tests**: `packages/server/test/worktree-discovery.test.ts` "names the main project of each worktree and leaves other projects alone", `packages/server/test/linked-projects.test.ts` "folds a linked worktree copy under its linked project", `packages/web/test/page.test.ts` "shows an idea that has no tickets"
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Ticket outline of one project

- **Id**: `outline.tickets`
- **What**: The open project shows milestone, epic and ticket as indented rows that fold. Tickets with no epic have their own group. Filters keep one status or a text. Closed tickets are hidden behind a control that says how many they are, so each ticket is visible or counted.
- **State**: ready
- **Where**: `packages/shared/src/ticket-index.ts`, `packages/shared/src/ticket-outline.ts`, `packages/web/src/components/TicketOutline.tsx`, `packages/web/src/components/TicketTools.tsx`, `packages/web/src/use-ticket-options.ts`, `packages/web/src/styles/tickets.css`
- **Tests**: `packages/shared/test/ticket-views.test.ts` "nests open tickets under their epic, keeps the rest apart and counts the hidden ones", `packages/shared/test/ticket-views.property.test.ts` "shows each item of the outline once or counts it as hidden", `packages/web/test/page.test.ts` "never moves the view on a live update: scroll, focus and folded epics stay"
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Board of one project

- **Id**: `outline.board`
- **What**: The Board tab shows the tickets of the open project as cards in the columns Blocked, Ready, Running, Set aside and Closed. Closed appears on request. "Group by epic" splits the board in one lane for each epic. A live status change slides the card to its new column; the user cannot drag it.
- **State**: ready
- **Where**: `packages/shared/src/ticket-board.ts`, `packages/web/src/components/TicketBoard.tsx`
- **Tests**: `packages/shared/test/ticket-views.test.ts` "gives the board one column for each state and one lane for each epic", `packages/shared/test/ticket-views.property.test.ts` "puts each ticket of the board in one column and one lane or counts it as hidden", `packages/web/test/page.test.ts` "moves a board card to its new column and keeps the focus on it"
- **Spec**: [Project outline](../outline.md#the-board-does-not-change-tickets)

## Dependency chains of one project

- **Id**: `outline.graph`
- **What**: The Dependencies tab draws only the tickets of the open project that have dependencies, as chains from left to right grouped by epic. Epics with open work start open. Pointing at a ticket shows all that it waits for and unblocks.
- **State**: ready
- **Where**: `packages/shared/src/ticket-chains.ts`, `packages/web/src/components/DependencyChains.tsx`
- **Tests**: `packages/shared/test/ticket-views.test.ts` "lays a chain of dependencies from left to right under its epic", `packages/shared/test/ticket-views.property.test.ts` "points every link to the right when the dependencies have no loop", `packages/web/test/page.test.ts` "draws the dependencies of the project from left to right"
- **Spec**: [Project outline](../outline.md#dependencies-are-chains-not-a-graph-with-a-camera)

## One side panel

- **Id**: `outline.panel`
- **What**: Details, Agent chat and Activity are tabs of one right panel that is closed until needed. Details shows the status, the description, the critical path, and what the ticket is part of, waits for and unblocks.
- **State**: ready
- **Where**: `packages/web/src/components/SidePanel.tsx`, `packages/web/src/components/TicketDetails.tsx`, `packages/web/src/components/ActivityList.tsx`, `packages/web/src/components/AgentChatWorkbench.tsx`, `packages/web/src/styles/panel.css`
- **Tests**: `packages/web/test/page.test.ts` "walks the outline with the arrow keys and closes the panel with Escape"
- **Spec**: [Project outline](../outline.md#one-project-on-screen-at-a-time)

## Jump, keyboard and address

- **Id**: `outline.navigation`
- **What**: Command-K jumps to any ticket or project, the arrow keys walk the outline and the board, and the address keeps project, view and ticket so that Back works.
- **State**: ready
- **Where**: `packages/shared/src/ticket-search.ts`, `packages/shared/src/page-address.ts`, `packages/web/src/components/JumpPalette.tsx`, `packages/web/src/use-address.ts`
- **Tests**: `packages/web/test/page.test.ts` "keeps project, view and ticket in the address, and Back returns to them", `packages/web/test/page.test.ts` "jumps with the keyboard to a closed ticket of another project and shows it", `packages/shared/test/ticket-views.test.ts` "reads back every address that it writes and falls back on unknown ones"
- **Spec**: [Project outline](../outline.md#the-address-is-one-typed-page-object)

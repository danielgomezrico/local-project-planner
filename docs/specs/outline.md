# Project outline

The web page shows one project at a time. The Overview says what it is and how far it is; the outline of its tickets, a board and the dependency chains show the same project in other forms. The first page lists all projects.

## Decisions

### One project on screen at a time

- **What**: Tickets show for one project at a time; no canvas draws all projects together. [The first page](projects.md#the-first-page-compares-the-projects) lists the projects without their tickets.
- **Why**: One canvas with 22 projects and 1,191 tickets, 859 of them closed, made it impossible to tell projects apart or follow a hierarchy.
- **Who**: dan, the reader of the page.
- **When**: 2026-12-31, accepted
- **Where**: `packages/web/src/App.tsx` (`App`), `packages/shared/src/ticket-outline.ts` (`buildOutline`), `packages/shared/src/ticket-index.ts` (`buildTicketIndex`)
- **How**: The address names the project; the outline, the board and the chains receive only its tickets. A ticket that is not shown is counted as hidden.
- **How much**: The largest project has 290 of the 1,191 tickets; the index of all projects is built once for each update.

### Dependencies are chains, not a graph with a camera

- **What**: Only tickets with a dependency are drawn, as chains from left to right under the epic that holds most of the chain. The page scrolls; there is no pan or zoom and no layout library.
- **Why**: Only 54 of 290 tickets of the largest project have a dependency and 44 of 51 links stay inside one epic, so a general layout library (ELK) and a canvas (React Flow) solved a problem that the data does not have.
- **Who**: dan, the reader of the page.
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/ticket-chains.ts` (`buildChains`), `packages/web/src/components/DependencyChains.tsx` (`DependencyChains`)
- **How**: The column is the longest path of blockers before the ticket; the row follows the mean row of the blockers. `relates-to` links are left out because they order nothing.
- **How much**: Two libraries less. Links of a dependency loop can point to the left.

### The view moves only when the user asks

- **What**: A live update never scrolls, folds, or takes the focus.
- **Why**: The old canvas moved its camera back to the last focused ticket on each live update.
- **Who**: dan, the reader of the page.
- **When**: 2026-12-31, accepted
- **Where**: `packages/web/src/App.tsx` (`App`), `packages/web/src/components/TicketBoard.tsx` (`TicketBoard`)
- **How**: Only a jump sets the ticket to reveal, and the scroll effect depends on that request alone. A card that changes its column is a new element, so the board gives it the focus back.
- **How much**: No runtime cost. `packages/web/test/page.test.ts` fails when an update moves the view.

### The board does not change tickets

- **What**: The cards of the board cannot be dragged.
- **Why**: The app only reads the projects; the agents and `bd` own the status of a ticket.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/web/src/components/TicketBoard.tsx` (`TicketBoard`)
- **How**: A card is a button that opens the ticket. The columns come from the status that `bd` reports.
- **How much**: A status change needs `bd` or the agent chat.

### The address is one typed page object

- **What**: `Page` names the project, the view and the ticket. All navigation goes through `useAddress`, and the rule `typed-page-address` rejects any other use of the history or the query.
- **Why**: Back and a saved link must return to the same ticket. The outcome `typed-router` was exempt while the page had only filters in its address.
- **Who**: dan
- **When**: 2026-12-31, accepted
- **Where**: `packages/shared/src/page-address.ts` (`Page`, `parseAddress`, `formatAddress`), `packages/web/src/use-address.ts` (`useAddress`), `tools/ai/check_router.py` (`main`), `tools/ai/rules.json`
- **How**: `Page` is a union, so a project page without its project does not compile. An address without a project opens the list of all projects. All of it is after the `#`: [tickets never leave the computer](published-page.md#tickets-never-leave-the-computer).
- **How much**: Two small files, no router library. The filters are not in the address.

import type { WorkItemNode } from './domain.js';
import {
  compareTickets,
  countStates,
  descendantTickets,
  isContainer,
  projectTickets,
  type StateCounts,
  type TicketIndex,
  type TicketState,
  ticketState,
  topGroupOf
} from './ticket-index.js';
import { matchesQuery, type TicketFilter } from './ticket-outline.js';

export interface BoardColumn {
  state: TicketState;
  tickets: WorkItemNode[];
}

export interface BoardLane {
  group: WorkItemNode | null;
  closedTickets: number;
  totalTickets: number;
  columns: BoardColumn[];
}

export interface ProjectBoard {
  columns: BoardColumn[];
  lanes: BoardLane[];
  hiddenCount: number;
}

const COLUMN_ORDER: readonly TicketState[] = ['blocked', 'ready', 'running', 'set-aside', 'closed'];

export function laneGroupOf(index: TicketIndex, item: WorkItemNode): WorkItemNode | null {
  const top = topGroupOf(index, item);
  return top && isContainer(top) ? top : null;
}

export function buildBoard(
  index: TicketIndex,
  projectId: string,
  filter: Pick<TicketFilter, 'query' | 'showClosed'>
): ProjectBoard {
  const all = projectTickets(index, projectId);
  const states = visibleStates(countStates(all), filter.showClosed);
  const shown = all.filter(
    (item) => states.includes(ticketState(item)) && matchesQuery(index, item, filter.query)
  );

  const byLane = new Map<WorkItemNode | null, WorkItemNode[]>();
  for (const item of shown) {
    const group = laneGroupOf(index, item);
    byLane.set(group, [...(byLane.get(group) ?? []), item]);
  }

  return {
    columns: columnsOf(shown, states),
    lanes: [...byLane]
      .sort(([a], [b]) => (a && b ? compareTickets(a, b) : Number(a === null) - Number(b === null)))
      .map(([group, items]) => {
        const tickets = group ? descendantTickets(index, group.uid) : items;
        return {
          group,
          closedTickets: tickets.filter((ticket) => ticketState(ticket) === 'closed').length,
          totalTickets: tickets.length,
          columns: columnsOf(items, states)
        };
      }),
    hiddenCount: all.length - shown.length
  };
}

function visibleStates(counts: StateCounts, showClosed: boolean): TicketState[] {
  return COLUMN_ORDER.filter((state) => {
    if (state === 'closed') return showClosed;
    return state !== 'set-aside' || counts['set-aside'] > 0;
  });
}

function columnsOf(items: WorkItemNode[], states: TicketState[]): BoardColumn[] {
  return states.map((state) => ({
    state,
    tickets: items.filter((item) => ticketState(item) === state).sort(compareTickets)
  }));
}

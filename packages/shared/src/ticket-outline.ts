import type { WorkItemNode } from './domain.js';
import {
  ancestorsOf,
  compareTickets,
  descendantTickets,
  isContainer,
  type TicketIndex,
  type TicketState,
  ticketState
} from './ticket-index.js';

export interface TicketFilter {
  state: TicketState | 'open';
  query: string;
  showClosed: boolean;
}

export const OPEN_TICKETS: TicketFilter = { state: 'open', query: '', showClosed: false };

export interface OutlineNode {
  item: WorkItemNode;
  isGroup: boolean;
  children: OutlineNode[];
  closedTickets: number;
  totalTickets: number;
}

export interface ProjectOutline {
  groups: OutlineNode[];
  loose: OutlineNode[];
  hiddenCount: number;
}

export function matchesQuery(index: TicketIndex, item: WorkItemNode, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const hasNeedle = (candidate: WorkItemNode) =>
    candidate.title.toLowerCase().includes(needle) || candidate.id.toLowerCase().includes(needle);
  return hasNeedle(item) || ancestorsOf(index, item.uid).some(hasNeedle);
}

export function buildOutline(
  index: TicketIndex,
  projectId: string,
  filter: TicketFilter
): ProjectOutline {
  let shownCount = 0;

  const matches = (item: WorkItemNode): boolean => {
    if (!matchesQuery(index, item, filter.query)) return false;
    const state = ticketState(item);
    if (filter.state !== 'open') return !isContainer(item) && state === filter.state;
    return state !== 'closed' || filter.showClosed;
  };

  const visit = (items: readonly WorkItemNode[]): OutlineNode[] =>
    items
      .map((item): OutlineNode | null => {
        const children = visit(index.childrenOf.get(item.uid) ?? []);
        if (children.length === 0 && !matches(item)) return null;
        shownCount += 1;
        const tickets = descendantTickets(index, item.uid);
        return {
          item,
          isGroup: isContainer(item) || tickets.length > 0,
          children,
          closedTickets: tickets.filter((ticket) => ticketState(ticket) === 'closed').length,
          totalTickets: tickets.length
        };
      })
      .filter((node): node is OutlineNode => node !== null)
      .sort((a, b) => Number(b.isGroup) - Number(a.isGroup) || compareTickets(a.item, b.item));

  const roots = visit(index.rootsByProject.get(projectId) ?? []);
  return {
    groups: roots.filter((node) => node.isGroup),
    loose: roots.filter((node) => !node.isGroup),
    hiddenCount: (index.itemsByProject.get(projectId)?.length ?? 0) - shownCount
  };
}

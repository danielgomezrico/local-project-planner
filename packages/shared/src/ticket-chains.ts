import type { WorkItemNode } from './domain.js';
import { compareTickets, type TicketIndex, ticketState, topGroupOf } from './ticket-index.js';

export interface ChainNode {
  item: WorkItemNode;
  column: number;
  row: number;
}

export interface ChainLink {
  source: ChainNode;
  target: ChainNode;
  isOpen: boolean;
}

export interface DependencyChain {
  nodes: ChainNode[];
  links: ChainLink[];
  columnCount: number;
  rowCount: number;
}

export interface ChainSection {
  group: WorkItemNode | null;
  openTickets: number;
  totalTickets: number;
  chains: DependencyChain[];
}

export interface ProjectChains {
  sections: ChainSection[];
  linkedCount: number;
  unlinkedCount: number;
}

export function buildChains(index: TicketIndex, projectId: string): ProjectChains {
  const items = index.itemsByProject.get(projectId) ?? [];
  const neighbours = (map: TicketIndex['waitsFor'], item: WorkItemNode) =>
    (map.get(item.uid) ?? []).filter((other) => other.projectId === projectId);
  const linked = items.filter(
    (item) => neighbours(index.waitsFor, item).length + neighbours(index.unblocks, item).length > 0
  );

  const seen = new Set<WorkItemNode>();
  const byGroup = new Map<WorkItemNode | null, WorkItemNode[][]>();
  for (const start of linked) {
    if (seen.has(start)) continue;
    const members = [start];
    seen.add(start);
    for (const item of members) {
      for (const next of [
        ...neighbours(index.waitsFor, item),
        ...neighbours(index.unblocks, item)
      ]) {
        if (seen.has(next)) continue;
        seen.add(next);
        members.push(next);
      }
    }
    const group = mostCommonGroup(index, members);
    byGroup.set(group, [...(byGroup.get(group) ?? []), members]);
  }

  const sections = [...byGroup].map(([group, chains]): ChainSection => {
    const members = chains.flat();
    return {
      group,
      openTickets: members.filter((item) => ticketState(item) !== 'closed').length,
      totalTickets: members.length,
      chains: chains.sort((a, b) => b.length - a.length).map((chain) => layOut(index, chain))
    };
  });
  return {
    sections: sections.sort(
      (a, b) => b.openTickets - a.openTickets || b.totalTickets - a.totalTickets
    ),
    linkedCount: linked.length,
    unlinkedCount: items.length - linked.length
  };
}

function mostCommonGroup(index: TicketIndex, members: WorkItemNode[]): WorkItemNode | null {
  const uses = new Map<WorkItemNode | null, number>();
  for (const item of members) {
    const group = topGroupOf(index, item);
    uses.set(group, (uses.get(group) ?? 0) + 1);
  }
  return [...uses].sort((a, b) => b[1] - a[1])[0][0];
}

function layOut(index: TicketIndex, members: WorkItemNode[]): DependencyChain {
  const inChain = new Set(members);
  const sources = (item: WorkItemNode) =>
    (index.waitsFor.get(item.uid) ?? []).filter((source) => inChain.has(source));

  const columnOf = new Map<WorkItemNode, number>();
  const visiting = new Set<WorkItemNode>();
  const place = (item: WorkItemNode): number => {
    const known = columnOf.get(item);
    if (known !== undefined) return known;
    if (visiting.has(item)) return -1;
    visiting.add(item);
    const column = Math.max(-1, ...sources(item).map(place)) + 1;
    visiting.delete(item);
    columnOf.set(item, column);
    return column;
  };
  for (const item of members) place(item);

  const columnCount = Math.max(...columnOf.values()) + 1;
  const columns = Array.from({ length: columnCount }, (_, column) =>
    members.filter((item) => columnOf.get(item) === column)
  );
  const rowCount = Math.max(...columns.map((column) => column.length));
  const nodeOf = new Map<WorkItemNode, ChainNode>();
  columns.forEach((columnItems, column) => {
    const sourceRow = (item: WorkItemNode) => {
      const rows = sources(item).flatMap((source) => nodeOf.get(source)?.row ?? []);
      return rows.length > 0 ? rows.reduce((sum, row) => sum + row, 0) / rows.length : 0;
    };
    const firstRow = (rowCount - columnItems.length) / 2;
    columnItems
      .map((item) => ({ item, wanted: sourceRow(item) }))
      .sort((a, b) => a.wanted - b.wanted || compareTickets(a.item, b.item))
      .forEach(({ item }, position) => {
        nodeOf.set(item, { item, column, row: firstRow + position });
      });
  });

  const nodes = [...nodeOf.values()];
  return {
    nodes,
    links: nodes.flatMap((target) =>
      sources(target.item).flatMap((sourceItem) => {
        const source = nodeOf.get(sourceItem);
        return source ? [{ source, target, isOpen: ticketState(sourceItem) !== 'closed' }] : [];
      })
    ),
    columnCount,
    rowCount
  };
}

import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildChains,
  buildOutline,
  buildTicketIndex,
  type OutlineNode,
  projectTickets,
  TICKET_STATES,
  type TicketFilter,
  type WorkspaceSnapshot
} from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const filterArbitrary = fc.record<TicketFilter>({
  state: fc.constantFrom('open' as const, ...TICKET_STATES),
  query: fc.constantFrom('', 'card', 'nothing has this'),
  showClosed: fc.boolean()
});

function subject(snapshot: WorkspaceSnapshot) {
  return buildTicketIndex(snapshot);
}

function uidsOf(nodes: OutlineNode[]): string[] {
  return nodes.flatMap((node) => [node.item.uid, ...uidsOf(node.children)]);
}

describe('ticket views on any hierarchy, with parent loops and dependency loops', () => {
  it('shows each item of the outline once or counts it as hidden', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), filterArbitrary, ({ anyLinks }, filter) => {
        const outline = buildOutline(subject(anyLinks), 'alpha', filter);
        const uids = uidsOf([...outline.groups, ...outline.loose]);
        expect(new Set(uids).size).toBe(uids.length);
        expect(uids.length + outline.hiddenCount).toBe(anyLinks.items.length);
      })
    );
  });

  it('shows every item when closed tickets are on and there is no filter', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), ({ anyLinks }) => {
        const outline = buildOutline(subject(anyLinks), 'alpha', {
          state: 'open',
          query: '',
          showClosed: true
        });
        expect(outline.hiddenCount).toBe(0);
      })
    );
  });

  it('puts each ticket of the board in one column and one lane or counts it as hidden', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), filterArbitrary, ({ anyLinks }, filter) => {
        const index = subject(anyLinks);
        const board = buildBoard(index, 'alpha', filter);
        const inColumns = board.columns.flatMap((c) => c.tickets.map((t) => t.uid)).sort();
        const inLanes = board.lanes
          .flatMap((lane) => lane.columns.flatMap((c) => c.tickets.map((t) => t.uid)))
          .sort();
        expect(new Set(inColumns).size).toBe(inColumns.length);
        expect(inLanes).toEqual(inColumns);
        expect(inColumns.length + board.hiddenCount).toBe(projectTickets(index, 'alpha').length);
      })
    );
  });

  it('draws each linked item once and never puts two in one place', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), ({ anyLinks }) => {
        const chains = buildChains(subject(anyLinks), 'alpha');
        const all = chains.sections.flatMap((section) => section.chains);
        const uids = all.flatMap((chain) => chain.nodes.map((node) => node.item.uid));
        expect(new Set(uids).size).toBe(uids.length);
        expect(uids.length).toBe(chains.linkedCount);
        expect(chains.linkedCount + chains.unlinkedCount).toBe(anyLinks.items.length);
        for (const chain of all) {
          const places = chain.nodes.map((node) => `${node.column}/${node.row}`);
          expect(new Set(places).size).toBe(places.length);
          expect(chain.nodes.every((n) => n.row >= 0 && n.row <= chain.rowCount - 1)).toBe(true);
        }
      })
    );
  });

  it('points every link to the right when the dependencies have no loop', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), ({ forwardLinks }) => {
        const links = buildChains(subject(forwardLinks), 'alpha').sections.flatMap((section) =>
          section.chains.flatMap((chain) => chain.links)
        );
        expect(links.every((link) => link.source.column < link.target.column)).toBe(true);
      })
    );
  });
});

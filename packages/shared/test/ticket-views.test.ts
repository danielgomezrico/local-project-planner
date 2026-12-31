import { describe, expect, it } from 'vitest';
import {
  buildBoard,
  buildChains,
  buildOutline,
  buildTicketIndex,
  emptyVisualHints,
  formatAddress,
  OPEN_TICKETS,
  parseAddress,
  searchJumpTargets,
  shortTicketId,
  ticketFlags,
  type WorkItemNode
} from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const ready = {
  statusCategory: 'ready',
  hints: { ...emptyVisualHints(), isReadyFrontier: true }
} as const;
const closed = { status: 'closed', statusCategory: 'done' } as const;

function subject() {
  const item = (overrides: Partial<WorkItemNode>) => WorkspaceMother.item(overrides);
  const items = [
    item({ id: 'shop-1', kind: 'epic', title: 'Checkout' }),
    item({ id: 'shop-1.1', title: 'Pay by card', parentUid: 'alpha:shop-1', ...closed }),
    item({ id: 'shop-1.2', title: 'Refunds', parentUid: 'alpha:shop-1', ...ready }),
    item({
      id: 'shop-1.3',
      title: 'Invoices',
      parentUid: 'alpha:shop-1',
      statusCategory: 'blocked'
    }),
    item({ id: 'shop-2', kind: 'epic', title: 'Old work', ...closed }),
    item({ id: 'shop-9', title: 'Fix the logo', status: 'in_progress', statusCategory: 'wip' }),
    item({ id: 'shop-9', projectId: 'copy', title: 'Fix the logo', status: 'in_progress' })
  ];
  return buildTicketIndex(
    WorkspaceMother.snapshot({
      projects: [
        WorkspaceMother.project(),
        WorkspaceMother.project({ id: 'copy', name: 'alpha-copy', worktreeOf: 'alpha' })
      ],
      items,
      edges: [
        WorkspaceMother.edge('alpha:shop-1.1', 'alpha:shop-1.2'),
        WorkspaceMother.edge('alpha:shop-1.2', 'alpha:shop-1.3')
      ]
    })
  );
}

describe('ticket views of one project', () => {
  it('nests open tickets under their epic, keeps the rest apart and counts the hidden ones', () => {
    const outline = buildOutline(subject(), 'alpha', OPEN_TICKETS);
    expect(outline.groups.map((g) => [g.item.id, g.children.map((c) => c.item.id)])).toEqual([
      ['shop-1', ['shop-1.2', 'shop-1.3']]
    ]);
    expect(outline.groups[0]).toMatchObject({ closedTickets: 1, totalTickets: 3 });
    expect(outline.loose.map((node) => node.item.id)).toEqual(['shop-9']);
    expect(outline.hiddenCount).toBe(2);
  });

  it('keeps the tickets of an epic when the text matches the epic', () => {
    const outline = buildOutline(subject(), 'alpha', { ...OPEN_TICKETS, query: 'checkout' });
    expect(outline.groups[0].children).toHaveLength(2);
    expect(outline.loose).toEqual([]);
  });

  it('gives the board one column for each state and one lane for each epic', () => {
    const board = buildBoard(subject(), 'alpha', { query: '', showClosed: true });
    expect(board.columns.map((c) => [c.state, c.tickets.map((t) => t.id)])).toEqual([
      ['blocked', ['shop-1.3']],
      ['ready', ['shop-1.2']],
      ['running', ['shop-9']],
      ['closed', ['shop-1.1']]
    ]);
    expect(board.lanes.map((lane) => lane.group?.title ?? null)).toEqual(['Checkout', null]);
  });

  it('lays a chain of dependencies from left to right under its epic', () => {
    const { sections, unlinkedCount } = buildChains(subject(), 'alpha');
    expect(sections).toHaveLength(1);
    expect(sections[0].group?.title).toBe('Checkout');
    expect(sections[0].chains[0].nodes.map((n) => [n.item.id, n.column])).toEqual([
      ['shop-1.1', 0],
      ['shop-1.2', 1],
      ['shop-1.3', 2]
    ]);
    expect(sections[0].chains[0].links.map((l) => l.isOpen)).toEqual([false, true]);
    expect(unlinkedCount).toBe(3);
  });

  it('jumps to a project or a ticket and leaves out worktree copies', () => {
    const options = { currentProjectId: null, limit: 10 };
    const names = (query: string) =>
      searchJumpTargets(subject(), query, options).map((r) =>
        r.kind === 'project' ? r.project.name : r.item.uid
      );
    expect(names('')).toEqual(['alpha:shop-9']);
    expect(names('LOGO fix')).toEqual(['alpha:shop-9']);
    expect(names('alpha')[0]).toBe('alpha');
    expect(names('no such words')).toEqual([]);
  });

  it('shortens ids by the prefix of the project', () => {
    const index = subject();
    const refunds = index.byUid.get('alpha:shop-1.2');
    expect(refunds && shortTicketId(index, refunds)).toBe('1.2');
  });

  it('says what an open ticket waits for and how many it unblocks', () => {
    const index = subject();
    const textsOf = (uid: string) => {
      const item = index.byUid.get(uid);
      return item ? ticketFlags(index, item).map((flag) => flag.text) : null;
    };
    expect(textsOf('alpha:shop-1.2')).toEqual(['unblocks 1']);
    expect(textsOf('alpha:shop-1.3')).toEqual(['waits for 1.2']);
    expect(textsOf('alpha:shop-1.1')).toEqual([]);
  });

  it('reads back every address that it writes and falls back on unknown ones', () => {
    const page = {
      name: 'project',
      projectId: 'a b',
      view: 'board',
      ticketUid: 'a b:x-1'
    } as const;
    expect(parseAddress(formatAddress(page))).toEqual(page);
    expect(parseAddress('')).toEqual({ name: 'start' });
    expect(parseAddress('#project=alpha&view=canvas')).toEqual({
      name: 'project',
      projectId: 'alpha',
      view: 'outline'
    });
  });
});

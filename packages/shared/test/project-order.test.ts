import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildTicketIndex,
  DEFAULT_PROJECT_ORDER,
  isProjectOrder,
  orderMoment,
  PROJECT_ORDER_NAMES,
  PROJECT_ORDERS,
  type ProjectOrder,
  type ProjectSummary,
  sortProjects,
  type WorkItemNode
} from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const { project, item } = WorkspaceMother;

const indexOf = (projects: ProjectSummary[], items: WorkItemNode[] = []) =>
  buildTicketIndex(WorkspaceMother.snapshot({ projects, items }));

function subject(order: ProjectOrder, projects: ProjectSummary[], items: WorkItemNode[] = []) {
  return sortProjects(indexOf(projects, items), order).map(({ id }) => id);
}

const named = (id: string, change: Partial<ProjectSummary> = {}) =>
  project({ id, name: id, ...change });
const closed = { status: 'closed', statusCategory: 'done' } as const;

describe('the order of the projects', () => {
  it('puts the project with the newest commit first, and one without commits last', () => {
    expect(
      subject('last-commit', [
        named('none'),
        named('old', { lastCommitAt: '2026-03-01T10:00:00.000Z' }),
        named('new', { lastCommitAt: '2026-12-31T10:00:00.000Z' })
      ])
    ).toEqual(['new', 'old', 'none']);
  });

  it('compares ticket changes by moment, also between time zones', () => {
    expect(
      subject(
        'last-ticket-change',
        [named('a'), named('b'), named('c')],
        [
          item({ id: 'a-1', projectId: 'a', updatedAt: '2026-12-31T11:00:00+02:00' }),
          item({ id: 'b-1', projectId: 'b', updatedAt: '2026-12-31T10:00:00Z' }),
          item({ id: 'b-2', projectId: 'b', updatedAt: '2026-01-01T10:00:00Z' })
        ]
      )
    ).toEqual(['b', 'a', 'c']);
  });

  it('follows the statuses from prod to idea, then the projects without one', () => {
    expect(
      subject('status', [
        named('none'),
        named('idea', { profile: { name: 'idea', status: 'idea' } }),
        named('prod', { profile: { name: 'prod', status: 'prod' } })
      ])
    ).toEqual(['prod', 'idea', 'none']);
  });

  it('puts the most open tickets first, or the most finished project first', () => {
    const projects = [named('a'), named('b'), named('empty')];
    const items = [
      item({ id: 'a-1', projectId: 'a' }),
      item({ id: 'a-2', projectId: 'a' }),
      item({ id: 'b-1', projectId: 'b' }),
      item({ id: 'b-2', projectId: 'b', ...closed })
    ];
    expect(subject('open-tickets', projects, items)).toEqual(['a', 'b', 'empty']);
    expect(subject('percent-done', projects, items)).toEqual(['b', 'a', 'empty']);
  });

  it('puts more open tickets before the name', () => {
    const items = [
      item({ id: 'a-1', projectId: 'a' }),
      item({ id: 'b-1', projectId: 'b' }),
      item({ id: 'b-2', projectId: 'b' })
    ];
    expect(subject('open-tickets', [named('a'), named('b')], items)).toEqual(['b', 'a']);
  });

  it('keeps every project once, and equal ones by name, in any order', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PROJECT_ORDERS),
        fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { maxLength: 12 }),
        (order, ids) => {
          const sorted = subject(
            order,
            ids.map((id) => named(id))
          );
          expect(sorted).toEqual([...ids].sort((a, b) => a.localeCompare(b)));
        }
      )
    );
  });

  it('is the last commit until another one is chosen', () => {
    expect(DEFAULT_PROJECT_ORDER).toBe('last-commit');
  });

  it('has a name of its own for each choice', () => {
    const names = PROJECT_ORDERS.map((order) => PROJECT_ORDER_NAMES[order].trim());
    expect(new Set(names.filter(Boolean)).size).toBe(PROJECT_ORDERS.length);
  });

  it('accepts a kept choice only when it is one of the orders', () => {
    expect(PROJECT_ORDERS.filter(isProjectOrder)).toEqual([...PROJECT_ORDERS]);
    expect(['newest', '', undefined, null, 0].filter(isProjectOrder)).toEqual([]);
  });

  it('shows the moment that it sorts by, and none for the other orders', () => {
    const shop = named('shop', { lastCommitAt: '2026-03-01T10:00:00Z' });
    const index = indexOf(
      [shop],
      [
        item({ id: 'shop-1', projectId: 'shop', updatedAt: '2026-05-01T10:00:00Z' }),
        item({ id: 'shop-2', projectId: 'shop', updatedAt: '2026-04-01T10:00:00Z' })
      ]
    );
    const moments = PROJECT_ORDERS.map((order) => [order, orderMoment(index, shop, order)]);
    expect(Object.fromEntries(moments)).toEqual({
      'last-commit': '2026-03-01T10:00:00Z',
      'last-ticket-change': '2026-05-01T10:00:00Z',
      status: undefined,
      'open-tickets': undefined,
      'percent-done': undefined,
      name: undefined
    });
  });
});

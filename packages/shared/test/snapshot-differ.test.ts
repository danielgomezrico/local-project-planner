import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { diffWorkspaceSnapshots, emptyVisualHints, type WorkItemNode } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const ready = { ...emptyVisualHints(), isReadyFrontier: true };
const open = { id: 'bd-1', statusCategory: 'ready', hints: ready } as const;
const running = {
  id: 'bd-1',
  status: 'in_progress',
  statusCategory: 'wip',
  assignee: 'agy-1'
} as const;
const done = { id: 'bd-1', status: 'closed', statusCategory: 'done', assignee: 'agy-1' } as const;
const blocked = { id: 'bd-2', statusCategory: 'blocked' } as const;

function subject(before: Partial<WorkItemNode>[], after: Partial<WorkItemNode>[]) {
  const [from, to] = [before, after].map((items) =>
    WorkspaceMother.snapshot({ items: items.map((item) => WorkspaceMother.item(item)) })
  );
  return diffWorkspaceSnapshots(from, to);
}

describe('diffWorkspaceSnapshots', () => {
  it('emits task.started, task.completed, and task.unblocked transitions', () => {
    const started = subject([open, blocked], [running, blocked]);
    expect(started.events.map((e) => e.kind)).toEqual(['task.started']);

    const finished = subject([running, blocked], [done, { ...blocked, ...open, id: 'bd-2' }]);
    expect(finished.events.map((e) => e.kind)).toEqual(['task.completed', 'task.unblocked']);
    expect(finished.newlyUnblockedEdgeSources.has('alpha:bd-1')).toBe(true);
  });

  it('names a new, a changed, a blocked and a reopened ticket', () => {
    const kinds = (before: Partial<WorkItemNode>[], after: Partial<WorkItemNode>[]) =>
      subject(before, after).events.map((event) => event.kind);
    expect(kinds([], [open])).toEqual(['task.created']);
    expect(kinds([open], [{ ...open, title: 'Another title' }])).toEqual(['task.updated']);
    expect(kinds([{ id: 'bd-2' }], [blocked])).toEqual(['task.blocked']);
    expect(kinds([done], [open])).toEqual(['task.reopened']);
  });

  it('is silent for the same tickets, and says one thing for each ticket that changed', () => {
    const any = WorkspaceMother.hierarchyArbitrary();
    fc.assert(
      fc.property(any, any, ({ anyLinks: before }, { anyLinks: after }) => {
        expect(diffWorkspaceSnapshots(before, before).events).toEqual([]);
        expect(diffWorkspaceSnapshots(null, after).events).toEqual([]);
        const { events, newlyUnblockedEdgeSources } = diffWorkspaceSnapshots(before, after);
        const named = events.map((event) => event.itemUid);
        expect(new Set(named).size).toBe(named.length);
        expect(new Set(events.map((event) => event.id)).size).toBe(events.length);
        const completed = events.filter((event) => event.kind === 'task.completed');
        expect(completed.map((event) => event.itemUid)).toEqual([...newlyUnblockedEdgeSources]);
      })
    );
  });
});

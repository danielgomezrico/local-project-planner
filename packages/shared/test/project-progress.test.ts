import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  buildProjectProgress,
  buildTicketIndex,
  countStages,
  PROGRESS_STAGES,
  percentImplemented,
  projectTickets,
  type WorkItemNode,
  type WorkspaceSnapshot
} from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const closed = { status: 'closed', statusCategory: 'done' } as const;

function subject(snapshot: WorkspaceSnapshot) {
  const index = buildTicketIndex(snapshot);
  return { index, progress: buildProjectProgress(index, 'alpha') };
}

function progressOf(items: Partial<WorkItemNode>[]) {
  return subject(
    WorkspaceMother.snapshot({ items: items.map((item) => WorkspaceMother.item(item)) })
  ).progress;
}

describe('the progress of a project', () => {
  it('counts each ticket in one stage of one epic on any hierarchy', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), ({ anyLinks }) => {
        const { index, progress } = subject(anyLinks);
        expect(progress.counts).toEqual(countStages(projectTickets(index, 'alpha')));
        for (const stage of PROGRESS_STAGES) {
          const inGroups = progress.milestones.map((group) => group.counts[stage]);
          const inEpics = progress.milestones.flatMap((group) => [
            group.loose[stage],
            ...group.epics.map((epic) => epic.counts[stage])
          ]);
          const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
          expect(sum(inGroups)).toBe(progress.counts[stage]);
          expect(sum(inEpics)).toBe(progress.counts[stage]);
        }
      })
    );
  });

  it('puts blocked work in planned, and deferred or P4 work in the backlog', () => {
    const { counts } = progressOf([
      { id: 'a-1', ...closed, priority: 4 },
      { id: 'a-2', status: 'in_progress', statusCategory: 'wip', priority: 4 },
      { id: 'a-3', status: 'blocked', statusCategory: 'blocked' },
      { id: 'a-4', priority: 4 },
      { id: 'a-5', status: 'deferred', statusCategory: 'deferred' },
      { id: 'a-6', status: 'not-possible' }
    ]);
    expect(counts).toEqual({ implemented: 1, 'in-progress': 1, planned: 1, backlog: 2 });
  });

  it('groups epics by milestone and puts the rest last', () => {
    const { milestones } = progressOf([
      { id: 'm-1', kind: 'milestone' },
      { id: 'e-1', kind: 'epic', parentUid: 'alpha:m-1' },
      { id: 'e-1.1', parentUid: 'alpha:e-1', ...closed },
      { id: 'e-2', kind: 'epic' },
      { id: 't-1' }
    ]);
    expect(
      milestones.map(({ milestone, epics }) => [milestone?.id, epics.map(({ epic }) => epic.id)])
    ).toEqual([
      ['m-1', ['e-1']],
      [undefined, ['e-2']]
    ]);
    expect(milestones[1].loose.planned).toBe(1);
  });

  it('says 100% only when nothing is left, and nothing when there are no tickets', () => {
    const stages = { 'in-progress': 0, backlog: 0 };
    expect(percentImplemented({ ...stages, implemented: 999, planned: 1 })).toBe(99);
    expect(percentImplemented({ ...stages, implemented: 3, planned: 0 })).toBe(100);
    expect(percentImplemented({ ...stages, implemented: 0, planned: 0 })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  diffWorkspaceSnapshots,
  emptyVisualHints,
  type WorkItemNode,
  type WorkspaceSnapshot
} from '../src/index.js';

function snap(items: WorkItemNode[], revision: number, generatedAt: string): WorkspaceSnapshot {
  return {
    folders: [{ path: '/tmp/ws', isReadable: true }],
    mode: 'single',
    generatedAt,
    revision,
    projects: [],
    items,
    edges: [],
    summary: {
      projectCount: 1,
      totalCount: items.length,
      doneCount: 0,
      inProgressCount: 0,
      readyCount: 0,
      blockedCount: 0,
      criticalPathLength: 0,
      cycleCount: 0,
      staleCount: 0,
      activeAgentCount: 0
    }
  };
}

function item(overrides: Partial<WorkItemNode>): WorkItemNode {
  return {
    uid: 'p:bd-1',
    id: 'bd-1',
    projectId: 'p',
    projectName: 'p',
    projectPath: '/tmp/ws',
    kind: 'task',
    title: 'Implement auth',
    status: 'open',
    statusCategory: 'ready',
    priority: 1,
    labels: [],
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
    liveAgents: [],
    hints: { ...emptyVisualHints(), isReadyFrontier: true },
    ...overrides
  };
}

describe('diffWorkspaceSnapshots', () => {
  it('emits task.started, task.completed, and task.unblocked transitions', () => {
    const t1Open = item({ uid: 'p:bd-1', id: 'bd-1', status: 'open', statusCategory: 'ready' });
    const t2Blocked = item({
      uid: 'p:bd-2',
      id: 'bd-2',
      title: 'Wire UI',
      status: 'open',
      statusCategory: 'blocked',
      hints: { ...emptyVisualHints(), isReadyFrontier: false }
    });

    const s1 = snap([t1Open, t2Blocked], 1, '2026-12-30T10:00:00Z');
    const s2 = snap(
      [{ ...t1Open, status: 'in_progress', statusCategory: 'wip', assignee: 'agy-1' }, t2Blocked],
      2,
      '2026-12-30T10:01:00Z'
    );

    const diff1 = diffWorkspaceSnapshots(s1, s2);
    expect(diff1.events.map((e) => e.kind)).toEqual(['task.started']);

    const s3 = snap(
      [
        { ...t1Open, status: 'closed', statusCategory: 'done', assignee: 'agy-1' },
        {
          ...t2Blocked,
          statusCategory: 'ready',
          hints: { ...emptyVisualHints(), isReadyFrontier: true }
        }
      ],
      3,
      '2026-12-30T10:02:00Z'
    );

    const diff2 = diffWorkspaceSnapshots(s2, s3);
    expect(diff2.events.map((e) => e.kind)).toEqual(['task.completed', 'task.unblocked']);
    expect(diff2.newlyUnblockedEdgeSources.has('p:bd-1')).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import {
  computeGraphAnalytics,
  type DependencyEdge,
  emptyVisualHints,
  type ProjectSummary,
  type WorkItemNode
} from '../src/index.js';

function makeNode(
  overrides: Partial<WorkItemNode> & Pick<WorkItemNode, 'uid' | 'id' | 'title'>
): WorkItemNode {
  return {
    projectId: 'alpha',
    projectName: 'alpha',
    projectPath: '/tmp/alpha',
    kind: 'task',
    status: 'open',
    statusCategory: 'active',
    priority: 2,
    labels: [],
    createdAt: '2026-12-30T10:00:00Z',
    updatedAt: '2026-12-30T10:00:00Z',
    liveAgents: [],
    hints: emptyVisualHints(),
    ...overrides
  };
}

const projectA: ProjectSummary = {
  id: 'alpha',
  name: 'alpha',
  path: '/tmp/alpha',
  sourceKind: 'beads',
  lastSyncedAt: '2026-12-30T10:00:00Z',
  totalCount: 0,
  doneCount: 0,
  inProgressCount: 0,
  readyCount: 0,
  blockedCount: 0,
  activeAgents: [],
  hasRisk: false
};

describe('computeGraphAnalytics', () => {
  it('computes critical path, bottleneck count, ready frontier, rollups, stale claims, and orphans', () => {
    const items: WorkItemNode[] = [
      makeNode({ uid: 'alpha:m1', id: 'm1', title: 'Milestone 1', kind: 'milestone' }),
      makeNode({
        uid: 'alpha:e1',
        id: 'e1',
        title: 'Auth Epic',
        kind: 'epic',
        parentUid: 'alpha:m1'
      }),
      makeNode({
        uid: 'alpha:t1',
        id: 't1',
        title: 'Token signer',
        parentUid: 'alpha:e1',
        status: 'open',
        priority: 1
      }),
      makeNode({
        uid: 'alpha:t2',
        id: 't2',
        title: 'Session middleware',
        parentUid: 'alpha:e1',
        status: 'open',
        priority: 1
      }),
      makeNode({
        uid: 'alpha:t3',
        id: 't3',
        title: 'Login UI',
        parentUid: 'alpha:e1',
        status: 'open',
        priority: 2
      }),
      makeNode({
        uid: 'alpha:t4',
        id: 't4',
        title: 'Stale audit task',
        parentUid: 'alpha:e1',
        status: 'in_progress',
        statusCategory: 'wip',
        updatedAt: '2026-12-30T08:00:00Z'
      }),
      makeNode({ uid: 'alpha:orphan', id: 'orphan', title: 'Floating task', status: 'open' })
    ];

    const edges: DependencyEdge[] = [
      {
        id: 'e-1',
        sourceUid: 'alpha:t1',
        targetUid: 'alpha:t2',
        kind: 'blocks',
        isCrossProject: false,
        isOnCriticalPath: false
      },
      {
        id: 'e-2',
        sourceUid: 'alpha:t2',
        targetUid: 'alpha:t3',
        kind: 'blocks',
        isCrossProject: false,
        isOnCriticalPath: false
      }
    ];

    const result = computeGraphAnalytics(items, edges, [projectA], {
      nowMs: Date.parse('2026-12-30T10:30:00Z'),
      staleLeaseMs: 20 * 60 * 1000
    });

    const byId = new Map(result.items.map((i) => [i.id, i]));
    expect(result.criticalPathLength).toBe(3);
    expect(byId.get('t1')!.hints.isReadyFrontier).toBe(true);
    expect(byId.get('t1')!.hints.isOnCriticalPath).toBe(true);
    expect(byId.get('t1')!.hints.transitiveUnblockCount).toBe(2);
    expect(byId.get('t1')!.hints.isBottleneck).toBe(true);
    expect(byId.get('t2')!.statusCategory).toBe('blocked');
    expect(byId.get('t2')!.hints.isOnCriticalPath).toBe(true);
    expect(byId.get('t3')!.hints.isOnCriticalPath).toBe(true);
    expect(result.edges.every((e) => e.isOnCriticalPath)).toBe(true);

    expect(byId.get('t4')!.hints.isStaleInProgress).toBe(true);
    expect(result.staleCount).toBe(1);
    expect(byId.get('orphan')!.hints.isOrphan).toBe(true);

    // Parent rollup bubbles blocked/stale child risk up to epic and milestone
    expect(byId.get('e1')!.hints.rollup.totalDescendantCount).toBe(4);
    expect(byId.get('e1')!.hints.rollup.hasChildRisk).toBe(true);
    expect(byId.get('m1')!.hints.rollup.hasChildRisk).toBe(true);
  });

  it('flags cycle participants via Tarjan SCC', () => {
    const items = [
      makeNode({ uid: 'alpha:a', id: 'a', title: 'A' }),
      makeNode({ uid: 'alpha:b', id: 'b', title: 'B' })
    ];
    const edges: DependencyEdge[] = [
      {
        id: 'c1',
        sourceUid: 'alpha:a',
        targetUid: 'alpha:b',
        kind: 'blocks',
        isCrossProject: false,
        isOnCriticalPath: false
      },
      {
        id: 'c2',
        sourceUid: 'alpha:b',
        targetUid: 'alpha:a',
        kind: 'blocks',
        isCrossProject: false,
        isOnCriticalPath: false
      }
    ];
    const result = computeGraphAnalytics(items, edges, [projectA]);
    expect(result.cycleCount).toBe(2);
    expect(result.items.every((i) => i.hints.hasCycle)).toBe(true);
  });
});

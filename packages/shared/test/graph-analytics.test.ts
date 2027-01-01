import { describe, expect, it } from 'vitest';
import { computeGraphAnalytics, type WorkItemNode } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const NOW = Date.parse('2026-12-30T10:30:00Z');

function subject(items: Partial<WorkItemNode>[], blocks: [string, string][]) {
  return computeGraphAnalytics(
    items.map((item) => WorkspaceMother.item(item)),
    blocks.map(([from, to]) => WorkspaceMother.edge(`alpha:${from}`, `alpha:${to}`)),
    [WorkspaceMother.project()],
    { nowMs: NOW, staleLeaseMs: 20 * 60 * 1000 }
  );
}

describe('computeGraphAnalytics', () => {
  it('computes critical path, bottleneck count, ready frontier, rollups, stale claims, and orphans', () => {
    const result = subject(
      [
        { id: 'm1', kind: 'milestone' },
        { id: 'e1', kind: 'epic', parentUid: 'alpha:m1' },
        { id: 't1', parentUid: 'alpha:e1', priority: 1 },
        { id: 't2', parentUid: 'alpha:e1', priority: 1 },
        { id: 't3', parentUid: 'alpha:e1' },
        {
          id: 't4',
          parentUid: 'alpha:e1',
          status: 'in_progress',
          statusCategory: 'wip',
          updatedAt: '2026-12-30T08:00:00Z'
        },
        { id: 'orphan' }
      ],
      [
        ['t1', 't2'],
        ['t2', 't3']
      ]
    );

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

    expect(byId.get('e1')!.hints.rollup.totalDescendantCount).toBe(4);
    expect(byId.get('e1')!.hints.rollup.hasChildRisk).toBe(true);
    expect(byId.get('m1')!.hints.rollup.hasChildRisk).toBe(true);
  });

  it('flags cycle participants via Tarjan SCC', () => {
    const result = subject(
      [{ id: 'a' }, { id: 'b' }],
      [
        ['a', 'b'],
        ['b', 'a']
      ]
    );
    expect(result.cycleCount).toBe(2);
    expect(result.items.every((i) => i.hints.hasCycle)).toBe(true);
  });
});

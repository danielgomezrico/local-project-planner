import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { computeGraphAnalytics, isItemClosed } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

function subject(
  items: ReturnType<typeof WorkspaceMother.item>[],
  edges: ReturnType<typeof WorkspaceMother.edge>[]
) {
  return computeGraphAnalytics(items, edges, [WorkspaceMother.project()], {
    nowMs: Date.parse('2026-12-30T10:30:00Z')
  });
}

describe('computeGraphAnalytics properties', () => {
  it('anchor: linear open chain has ready root, blocked tail, and matching critical depth', () => {
    const t0 = WorkspaceMother.item({ id: 't-0', status: 'open' });
    const t1 = WorkspaceMother.item({ id: 't-1', status: 'open' });
    const result = subject([t0, t1], [WorkspaceMother.edge(t0.uid, t1.uid)]);
    const byId = new Map(result.items.map((i) => [i.id, i]));
    expect(result.cycleCount).toBe(0);
    expect(result.criticalPathLength).toBe(2);
    expect(byId.get('t-0')?.hints.isReadyFrontier).toBe(true);
    expect(byId.get('t-1')?.hints.isReadyFrontier).toBe(false);
  });

  it('never marks a closed task or a task with an open blocker as ready frontier on any acyclic DAG', () => {
    fc.assert(
      fc.property(WorkspaceMother.dagArbitrary(), ({ items, edges }) => {
        const result = subject(items, edges);
        const byUid = new Map(result.items.map((i) => [i.uid, i]));

        expect(result.cycleCount).toBe(0);
        for (const node of result.items) {
          if (isItemClosed(node)) {
            expect(node.hints.isReadyFrontier).toBe(false);
            expect(node.hints.isOnCriticalPath).toBe(false);
          }
          if (node.hints.isReadyFrontier) {
            const openBlockers = result.edges.filter(
              (edge) =>
                edge.targetUid === node.uid &&
                (edge.kind === 'blocks' || edge.kind === 'waits-for') &&
                !isItemClosed(byUid.get(edge.sourceUid)!)
            );
            expect(openBlockers).toHaveLength(0);
          }
          expect(node.hints.transitiveUnblockCount).toBeGreaterThanOrEqual(0);
          expect(node.hints.transitiveUnblockCount).toBeLessThan(result.items.length);
        }
      })
    );
  });
});

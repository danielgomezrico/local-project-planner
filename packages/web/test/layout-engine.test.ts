import { emptyVisualHints, type WorkspaceSnapshot } from '@beads-viz/shared';
import { describe, expect, it } from 'vitest';
import { ElkHierarchicalLayoutEngine } from '../src/adapters/layout-engine-adapter.js';

const sampleSnapshot: WorkspaceSnapshot = {
  rootPath: '/tmp/ws',
  mode: 'multi',
  generatedAt: '2026-12-30T10:00:00Z',
  revision: 1,
  projects: [
    {
      id: 'alpha',
      name: 'alpha',
      path: '/tmp/ws/alpha',
      sourceKind: 'beads',
      lastSyncedAt: '2026-12-30T10:00:00Z',
      totalCount: 2,
      doneCount: 0,
      inProgressCount: 1,
      readyCount: 0,
      blockedCount: 1,
      activeAgents: [],
      hasRisk: true
    }
  ],
  items: [
    {
      uid: 'alpha:m1',
      id: 'm1',
      projectId: 'alpha',
      projectName: 'alpha',
      projectPath: '/tmp/ws/alpha',
      kind: 'milestone',
      title: 'M1 Launch',
      status: 'open',
      statusCategory: 'active',
      priority: 1,
      labels: [],
      createdAt: '2026-12-30T10:00:00Z',
      updatedAt: '2026-12-30T10:00:00Z',
      liveAgents: [],
      hints: emptyVisualHints()
    },
    {
      uid: 'alpha:e1',
      id: 'e1',
      projectId: 'alpha',
      projectName: 'alpha',
      projectPath: '/tmp/ws/alpha',
      parentUid: 'alpha:m1',
      kind: 'epic',
      title: 'Auth Epic',
      status: 'open',
      statusCategory: 'active',
      priority: 1,
      labels: [],
      createdAt: '2026-12-30T10:00:00Z',
      updatedAt: '2026-12-30T10:00:00Z',
      liveAgents: [],
      hints: emptyVisualHints()
    },
    {
      uid: 'alpha:t1',
      id: 't1',
      projectId: 'alpha',
      projectName: 'alpha',
      projectPath: '/tmp/ws/alpha',
      parentUid: 'alpha:e1',
      kind: 'task',
      title: 'Build signer',
      status: 'in_progress',
      statusCategory: 'wip',
      priority: 1,
      labels: [],
      createdAt: '2026-12-30T10:00:00Z',
      updatedAt: '2026-12-30T10:00:00Z',
      liveAgents: [],
      hints: emptyVisualHints()
    },
    {
      uid: 'alpha:t2',
      id: 't2',
      projectId: 'alpha',
      projectName: 'alpha',
      projectPath: '/tmp/ws/alpha',
      kind: 'task',
      title: 'Consume token',
      status: 'open',
      statusCategory: 'blocked',
      priority: 2,
      labels: [],
      createdAt: '2026-12-30T10:00:00Z',
      updatedAt: '2026-12-30T10:00:00Z',
      liveAgents: [],
      hints: emptyVisualHints()
    }
  ],
  edges: [
    {
      id: 'e-1',
      sourceUid: 'alpha:t1',
      targetUid: 'alpha:t2',
      kind: 'blocks',
      isCrossProject: false,
      isOnCriticalPath: true
    }
  ],
  summary: {
    projectCount: 1,
    totalCount: 2,
    doneCount: 0,
    inProgressCount: 1,
    readyCount: 0,
    blockedCount: 1,
    criticalPathLength: 2,
    cycleCount: 0,
    staleCount: 0,
    activeAgentCount: 1
  }
};

describe('ElkHierarchicalLayoutEngine', () => {
  it('lays out nested project -> milestone -> epic -> task hierarchy and reroutes edges on collapse', async () => {
    const engine = new ElkHierarchicalLayoutEngine();

    const expanded = await engine.computeLayout({
      snapshot: sampleSnapshot,
      collapsedIds: new Set(),
      visibleProjectIds: new Set(),
      searchQuery: '',
      statusFilter: 'all'
    });

    expect(expanded.nodes.some((n) => n.id === 'project:alpha' && n.nodeType === 'project')).toBe(
      true
    );
    expect(expanded.nodes.some((n) => n.id === 'alpha:t1' && n.parentId === 'alpha:e1')).toBe(true);
    expect(expanded.edges[0].source).toBe('alpha:t1');
    expect(expanded.edges[0].rerouted).toBe(false);

    const collapsed = await engine.computeLayout({
      snapshot: sampleSnapshot,
      collapsedIds: new Set(['alpha:e1']),
      visibleProjectIds: new Set(),
      searchQuery: '',
      statusFilter: 'all'
    });

    expect(collapsed.nodes.some((n) => n.id === 'alpha:t1')).toBe(false);
    expect(collapsed.edges[0].source).toBe('alpha:e1');
    expect(collapsed.edges[0].target).toBe('alpha:t2');
    expect(collapsed.edges[0].rerouted).toBe(true);
  });
});

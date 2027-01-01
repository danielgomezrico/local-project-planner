import * as fc from 'fast-check';
import {
  type DependencyEdge,
  emptyVisualHints,
  type ProjectProfile,
  type ProjectSummary,
  type WorkItemKind,
  type WorkItemNode,
  type WorkspaceSnapshot
} from '../../src/index.js';

export const WorkspaceMother = {
  project(overrides: Partial<ProjectSummary> = {}): ProjectSummary {
    return {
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
      hasRisk: false,
      ...overrides
    };
  },

  profile(overrides: Partial<ProjectProfile> = {}): ProjectProfile {
    return { name: 'Alpha shop', status: 'prod', ...overrides };
  },

  item(overrides: Partial<WorkItemNode> = {}): WorkItemNode {
    const id = overrides.id ?? 'bd-1';
    const projectId = overrides.projectId ?? 'alpha';
    return {
      uid: overrides.uid ?? `${projectId}:${id}`,
      id,
      projectId,
      projectName: overrides.projectName ?? projectId,
      projectPath: overrides.projectPath ?? `/tmp/${projectId}`,
      kind: 'task',
      title: `Task ${id}`,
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
  },

  edge(
    sourceUid: string,
    targetUid: string,
    overrides: Partial<DependencyEdge> = {}
  ): DependencyEdge {
    const kind = overrides.kind ?? 'blocks';
    return {
      id: overrides.id ?? `${sourceUid}--${kind}-->${targetUid}`,
      sourceUid,
      targetUid,
      kind,
      isCrossProject: false,
      isOnCriticalPath: false,
      ...overrides
    };
  },

  snapshot(overrides: Partial<WorkspaceSnapshot> = {}): WorkspaceSnapshot {
    const items = overrides.items ?? [];
    const projects = overrides.projects ?? [WorkspaceMother.project()];
    return {
      folders: [{ path: '/tmp/ws', isReadable: true }],
      mode: projects.length > 1 ? 'multi' : 'single',
      generatedAt: '2026-12-30T10:00:00Z',
      revision: 1,
      projects,
      items,
      edges: [],
      summary: {
        projectCount: projects.length,
        totalCount: items.length,
        doneCount: 0,
        inProgressCount: 0,
        readyCount: 0,
        blockedCount: 0,
        criticalPathLength: 0,
        cycleCount: 0,
        staleCount: 0,
        activeAgentCount: 0
      },
      ...overrides
    };
  },

  hierarchyArbitrary() {
    const kindArb = fc.constantFrom<WorkItemKind>('milestone', 'epic', 'feature', 'task', 'bug');
    const statusArb = fc.constantFrom(
      ['open', 'ready'] as const,
      ['open', 'blocked'] as const,
      ['in_progress', 'wip'] as const,
      ['deferred', 'deferred'] as const,
      ['closed', 'done'] as const
    );
    return fc
      .integer({ min: 1, max: 14 })
      .chain((count) =>
        fc.record({
          specs: fc.array(
            fc.record({
              kind: kindArb,
              status: statusArb,
              priority: fc.integer({ min: 0, max: 4 }),
              parent: fc.option(fc.integer({ min: 0, max: count - 1 })),
              title: fc.constantFrom('Alpha card', 'Beta deck', 'Gamma photo')
            }),
            { minLength: count, maxLength: count }
          ),
          links: fc.array(
            fc.tuple(
              fc.integer({ min: 0, max: count - 1 }),
              fc.integer({ min: 0, max: count - 1 })
            ),
            { maxLength: count * 2 }
          )
        })
      )
      .map(({ specs, links }) => {
        const items = specs.map(({ kind, status, priority, parent, title }, position) =>
          WorkspaceMother.item({
            id: `shop-${position}`,
            kind,
            title,
            priority,
            status: status[0],
            statusCategory: status[1],
            parentUid: parent === null ? undefined : `alpha:shop-${parent}`,
            hints: { ...emptyVisualHints(), isReadyFrontier: status[1] === 'ready' }
          })
        );
        const toEdges = (pairs: (readonly [number, number])[]) =>
          pairs.map(([from, to]) => WorkspaceMother.edge(items[from].uid, items[to].uid));
        const snapshotWith = (pairs: (readonly [number, number])[]) =>
          WorkspaceMother.snapshot({ items, edges: toEdges(pairs) });
        return {
          anyLinks: snapshotWith(links),
          forwardLinks: snapshotWith(links.filter(([from, to]) => from < to))
        };
      });
  },

  dagArbitrary() {
    const kindArb = fc.constantFrom<WorkItemKind>('task', 'bug', 'feature', 'story');
    const statusArb = fc.constantFrom('open', 'in_progress', 'closed');
    return fc
      .integer({ min: 2, max: 12 })
      .chain((count) =>
        fc.tuple(
          fc.array(fc.tuple(kindArb, statusArb, fc.integer({ min: 0, max: 4 })), {
            minLength: count,
            maxLength: count
          }),
          fc.array(
            fc
              .integer({ min: 0, max: count - 2 })
              .chain((a) => fc.integer({ min: a + 1, max: count - 1 }).map((b) => [a, b] as const)),
            { maxLength: count * 2 }
          )
        )
      )
      .map(([specs, pairs]) => {
        const items = specs.map(([kind, status, priority], idx) =>
          WorkspaceMother.item({
            id: `t-${idx}`,
            kind,
            status,
            statusCategory:
              status === 'closed' ? 'done' : status === 'in_progress' ? 'wip' : 'active',
            priority
          })
        );
        const edges = pairs.map(([a, b]) =>
          WorkspaceMother.edge(items[a].uid, items[b].uid, { kind: 'blocks' })
        );
        return { items, edges, project: WorkspaceMother.project() };
      });
  }
};

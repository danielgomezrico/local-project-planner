import * as fc from 'fast-check';
import {
  type DependencyEdge,
  emptyVisualHints,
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
      rootPath: '/tmp/ws',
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

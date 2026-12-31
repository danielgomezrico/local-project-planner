import type { DependencyEdge, ProjectSummary, WorkItemNode } from '@beads-viz/shared';

export interface DiscoveredProject {
  id: string;
  name: string;
  path: string;
  watchPaths: string[];
  sourceKind: 'beads';
  worktreeOf?: string;
}

export interface ProjectLoadResult {
  project: ProjectSummary;
  items: WorkItemNode[];
  edges: DependencyEdge[];
  readyUids: Set<string>;
}

export interface TaskSourcePort {
  readonly kind: 'beads';
  discoverProjects(
    rootPath: string
  ): Promise<{ mode: 'single' | 'multi'; projects: DiscoveredProject[] }>;
  loadProject(project: DiscoveredProject): Promise<ProjectLoadResult>;
}

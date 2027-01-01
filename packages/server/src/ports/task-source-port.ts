import type { DependencyEdge, ProjectSummary, WorkItemNode } from '@local-project-planner/shared';

export interface DiscoveredProject {
  id: string;
  name: string;
  path: string;
  watchPaths: string[];
  sourceKind: 'beads';
  hasTickets: boolean;
  worktreeOf?: string;
}

export interface Discovery {
  mode: 'single' | 'multi';
  projects: DiscoveredProject[];
  unreadableFolders: string[];
}

export interface ProjectLoadResult {
  project: ProjectSummary;
  items: WorkItemNode[];
  edges: DependencyEdge[];
  readyUids: Set<string>;
}

export interface TaskSourcePort {
  readonly kind: 'beads';
  discoverProjects(folders: string[]): Promise<Discovery>;
  loadProject(project: DiscoveredProject): Promise<ProjectLoadResult>;
}

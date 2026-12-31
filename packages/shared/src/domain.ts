import type { ProjectProfile } from './project-profile.js';

export type WorkItemKind =
  | 'milestone'
  | 'epic'
  | 'story'
  | 'feature'
  | 'task'
  | 'bug'
  | 'spike'
  | 'decision'
  | 'chore'
  | 'gate';

export type WorkItemStatusCategory = 'ready' | 'active' | 'wip' | 'blocked' | 'deferred' | 'done';

export type AgentProvider = 'agy' | 'claude' | 'beads-worker';

export interface LiveAgentPresence {
  provider: AgentProvider;
  sessionId?: string;
  actorName: string;
  runState: 'running' | 'heartbeating' | 'stale' | 'idle';
  currentAction?: string;
  startedAt?: string;
  lastHeartbeatAt?: string;
  leaseExpiresAt?: string;
}

export interface NodeRollup {
  totalDescendantCount: number;
  doneCount: number;
  inProgressCount: number;
  readyCount: number;
  blockedCount: number;
  activeAgents: LiveAgentPresence[];
  hasChildRisk: boolean;
}

export interface VisualHints {
  isReadyFrontier: boolean;
  isOnCriticalPath: boolean;
  criticalPathDepth: number;
  transitiveUnblockCount: number;
  isBottleneck: boolean;
  hasCycle: boolean;
  isStaleInProgress: boolean;
  isOverdue: boolean;
  isOrphan: boolean;
  rollup: NodeRollup;
}

export interface WorkItemNode {
  uid: string;
  id: string;
  projectId: string;
  projectName: string;
  projectPath: string;
  parentUid?: string;
  kind: WorkItemKind;
  title: string;
  description?: string;
  acceptanceCriteria?: string;
  notes?: string;
  status: string;
  statusCategory: WorkItemStatusCategory;
  priority: number;
  assignee?: string;
  labels: string[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  closedAt?: string;
  dueAt?: string;
  deferUntil?: string;
  externalRef?: string;
  liveAgents: LiveAgentPresence[];
  hints: VisualHints;
}

export interface DependencyEdge {
  id: string;
  sourceUid: string;
  targetUid: string;
  kind: 'blocks' | 'waits-for' | 'relates-to';
  isCrossProject: boolean;
  isOnCriticalPath: boolean;
  justUnblocked?: boolean;
}

export interface ProjectSummary {
  id: string;
  name: string;
  path: string;
  sourceKind: 'beads';
  lastSyncedAt: string;
  totalCount: number;
  doneCount: number;
  inProgressCount: number;
  readyCount: number;
  blockedCount: number;
  activeAgents: LiveAgentPresence[];
  hasRisk: boolean;
  worktreeOf?: string;
  lastCommitAt?: string;
  error?: string;
  profile?: ProjectProfile;
  profileError?: string;
}

export interface WorkspaceSnapshot {
  rootPath: string;
  mode: 'single' | 'multi';
  generatedAt: string;
  revision: number;
  projects: ProjectSummary[];
  items: WorkItemNode[];
  edges: DependencyEdge[];
  summary: {
    projectCount: number;
    totalCount: number;
    doneCount: number;
    inProgressCount: number;
    readyCount: number;
    blockedCount: number;
    criticalPathLength: number;
    cycleCount: number;
    staleCount: number;
    activeAgentCount: number;
  };
}

export type RealtimeTransitionKind =
  | 'task.created'
  | 'task.started'
  | 'task.heartbeat'
  | 'task.completed'
  | 'task.blocked'
  | 'task.unblocked'
  | 'task.reopened'
  | 'task.updated'
  | 'agent.turn.started'
  | 'agent.turn.action'
  | 'agent.turn.finished';

export interface RealtimeTransitionEvent {
  id: string;
  kind: RealtimeTransitionKind;
  timestamp: string;
  projectId: string;
  projectName: string;
  itemUid?: string;
  itemId?: string;
  itemTitle?: string;
  actor?: string;
  provider?: AgentProvider;
  sessionId?: string;
  summary: string;
  affectedUids?: string[];
}

export interface DiscoveredAgentSession {
  id: string;
  provider: 'agy' | 'claude';
  title: string;
  runState: 'running' | 'idle' | 'unknown';
  projectPath?: string;
  updatedAt?: string;
}

export interface ChatTurnRequest {
  provider: 'agy' | 'claude';
  sessionId?: string;
  mode: 'execute' | 'preview';
  prompt: string;
  selectedUids: string[];
  projectIds: string[];
}

export interface ChatStreamChunk {
  turnId: string;
  provider: 'agy' | 'claude';
  sessionId?: string;
  kind: 'start' | 'delta' | 'tool' | 'mutation' | 'done' | 'error';
  text?: string;
  toolName?: string;
  affectedUids?: string[];
  timestamp: string;
}

export interface PathBreadcrumb {
  label: string;
  path: string;
}

export interface WorkspaceNavigationState {
  currentPath: string;
  parentPath: string | null;
  breadcrumbs: PathBreadcrumb[];
  recentPaths: string[];
}

export type ServerPushMessage =
  | {
      type: 'snapshot.full';
      snapshot: WorkspaceSnapshot;
      recentEvents: RealtimeTransitionEvent[];
      navigation?: WorkspaceNavigationState;
    }
  | { type: 'snapshot.update'; snapshot: WorkspaceSnapshot; events: RealtimeTransitionEvent[] }
  | { type: 'workspace.nav'; navigation: WorkspaceNavigationState }
  | { type: 'chat.chunk'; chunk: ChatStreamChunk }
  | {
      type: 'sessions.list';
      sessions: DiscoveredAgentSession[];
      availability: { agy: boolean; claude: boolean };
    };

export const HIERARCHY_CONTAINER_KINDS: ReadonlySet<WorkItemKind> = new Set(['milestone', 'epic']);

export function emptyRollup(): NodeRollup {
  return {
    totalDescendantCount: 0,
    doneCount: 0,
    inProgressCount: 0,
    readyCount: 0,
    blockedCount: 0,
    activeAgents: [],
    hasChildRisk: false
  };
}

export function emptyVisualHints(): VisualHints {
  return {
    isReadyFrontier: false,
    isOnCriticalPath: false,
    criticalPathDepth: 0,
    transitiveUnblockCount: 0,
    isBottleneck: false,
    hasCycle: false,
    isStaleInProgress: false,
    isOverdue: false,
    isOrphan: false,
    rollup: emptyRollup()
  };
}

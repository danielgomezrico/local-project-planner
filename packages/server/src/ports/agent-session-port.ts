import type {
  ChatStreamChunk,
  DiscoveredAgentSession,
  LiveAgentPresence
} from '@local-project-planner/shared';

export interface AgentTurnDispatch {
  turnId: string;
  sessionId?: string;
  prompt: string;
  cwd: string;
  addDirs: string[];
  mode: 'execute' | 'preview';
  signal?: AbortSignal;
  onChunk: (chunk: ChatStreamChunk) => void;
  onBeadMention?: (beadId: string, action: string) => void;
}

export interface AgentSessionPort {
  readonly provider: 'agy' | 'claude';
  isAvailable(): Promise<boolean>;
  listSessions(workspacePaths: string[]): Promise<DiscoveredAgentSession[]>;
  getActivePresences(workspacePaths: string[]): Promise<Map<string, LiveAgentPresence[]>>;
  runTurn(dispatch: AgentTurnDispatch): Promise<{ sessionId?: string }>;
}

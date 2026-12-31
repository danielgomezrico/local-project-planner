import type {
  ChatTurnRequest,
  DiscoveredAgentSession,
  RealtimeTransitionEvent,
  ServerPushMessage,
  WorkspaceNavigationState,
  WorkspaceSnapshot
} from '@beads-viz/shared';

export type ConnectionState = 'connecting' | 'live' | 'reconnecting' | 'offline';

export interface RealtimeClientPort {
  connect(handlers: {
    onMessage: (msg: ServerPushMessage) => void;
    onConnectionChange: (state: ConnectionState) => void;
  }): () => void;
  fetchSnapshot(): Promise<{
    snapshot: WorkspaceSnapshot;
    recentEvents: RealtimeTransitionEvent[];
    navigation?: WorkspaceNavigationState;
  }>;
  switchWorkspace(rootPath: string): Promise<{
    snapshot: WorkspaceSnapshot;
    navigation?: WorkspaceNavigationState;
  }>;
  navigateUp(): Promise<{
    snapshot: WorkspaceSnapshot;
    navigation?: WorkspaceNavigationState;
  }>;
  triggerRefresh(): Promise<{ snapshot: WorkspaceSnapshot }>;
  fetchSessions(): Promise<{
    sessions: DiscoveredAgentSession[];
    availability: { agy: boolean; claude: boolean };
  }>;
  sendChatTurn(request: ChatTurnRequest): Promise<{ turnId: string }>;
  cancelChatTurn(turnId: string): Promise<void>;
}

const NO_LOCAL_SERVER =
  'This page reads your projects from the Beads Visualizer server on this computer, and it does not answer. ' +
  'Start it with make run. If the browser asks to reach apps on this device, allow it. ' +
  'Safari blocks this connection: use Chrome or Firefox.';

export class BrowserRealtimeClient implements RealtimeClientPort {
  constructor(private readonly baseUrl = '') {}

  connect(handlers: {
    onMessage: (msg: ServerPushMessage) => void;
    onConnectionChange: (state: ConnectionState) => void;
  }): () => void {
    let closed = false;
    let ws: WebSocket | null = null;
    let retryTimer: number | null = null;
    let retryDelay = 400;

    const openSocket = () => {
      if (closed) return;
      handlers.onConnectionChange(retryDelay > 400 ? 'reconnecting' : 'connecting');
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = this.baseUrl
        ? `${this.baseUrl.replace(/^http/, 'ws')}/ws`
        : `${proto}//${window.location.host}/ws`;

      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        retryDelay = 400;
        handlers.onConnectionChange('live');
      };
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as ServerPushMessage;
          handlers.onMessage(parsed);
        } catch {}
      };
      ws.onclose = () => {
        if (closed) return;
        handlers.onConnectionChange('reconnecting');
        retryTimer = window.setTimeout(() => {
          retryDelay = Math.min(retryDelay * 1.8, 6000);
          openSocket();
        }, retryDelay);
      };
      ws.onerror = () => {
        ws?.close();
      };
    };

    openSocket();

    return () => {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      ws?.close();
      handlers.onConnectionChange('offline');
    };
  }

  async fetchSnapshot(): Promise<{
    snapshot: WorkspaceSnapshot;
    recentEvents: RealtimeTransitionEvent[];
    navigation?: WorkspaceNavigationState;
  }> {
    return this.requestJson('/api/snapshot');
  }

  async switchWorkspace(rootPath: string): Promise<{
    snapshot: WorkspaceSnapshot;
    navigation?: WorkspaceNavigationState;
  }> {
    return this.requestJson('/api/workspace', {
      method: 'POST',
      body: JSON.stringify({ rootPath })
    });
  }

  async navigateUp(): Promise<{
    snapshot: WorkspaceSnapshot;
    navigation?: WorkspaceNavigationState;
  }> {
    return this.requestJson('/api/workspace/up', { method: 'POST', body: '{}' });
  }

  async triggerRefresh(): Promise<{ snapshot: WorkspaceSnapshot }> {
    return this.requestJson('/api/refresh', { method: 'POST', body: '{}' });
  }

  async fetchSessions(): Promise<{
    sessions: DiscoveredAgentSession[];
    availability: { agy: boolean; claude: boolean };
  }> {
    return this.requestJson('/api/sessions');
  }

  async sendChatTurn(request: ChatTurnRequest): Promise<{ turnId: string }> {
    return this.requestJson('/api/chat/turn', {
      method: 'POST',
      body: JSON.stringify(request)
    });
  }

  async cancelChatTurn(turnId: string): Promise<void> {
    await this.requestJson('/api/chat/cancel', {
      method: 'POST',
      body: JSON.stringify({ turnId })
    });
  }

  private async requestJson<T>(url: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${url}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init
    }).catch((error: unknown) => {
      throw this.baseUrl ? new Error(NO_LOCAL_SERVER) : error;
    });
    const body = (await res.json()) as T & { error?: string };
    if (!res.ok) {
      throw new Error(body.error ?? `Request failed (${res.status})`);
    }
    return body;
  }
}

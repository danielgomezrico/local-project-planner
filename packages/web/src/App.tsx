import {
  type DiscoveredAgentSession,
  HIERARCHY_CONTAINER_KINDS,
  type RealtimeTransitionEvent,
  type ServerPushMessage,
  type ServiceContainer,
  type WorkspaceNavigationState,
  type WorkspaceSnapshot
} from '@beads-viz/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BlueprintGraphCanvas, type HintLens } from './adapters/graph-canvas-adapter.js';
import { AlertTriangle, FolderOpen } from './adapters/icon-adapter.js';
import type { LayoutResult } from './adapters/layout-engine-adapter.js';
import type { ConnectionState } from './adapters/realtime-client-adapter.js';
import { AgentChatWorkbench, type ChatTurnRecord } from './components/AgentChatWorkbench.js';
import { LiveActivityRail } from './components/LiveActivityRail.js';
import { NodeInspectorSheet } from './components/NodeInspectorSheet.js';
import { TopBlueprintBar } from './components/TopBlueprintBar.js';
import {
  createAppContainer,
  LAYOUT_ENGINE_TOKEN,
  REALTIME_CLIENT_TOKEN
} from './wiring/app-container.js';

const LAST_PATH_STORAGE_KEY = 'beads-viz:lastRootPath';

function readInitialUrlParam(key: string, fallback: string): string {
  const params = new URLSearchParams(window.location.search);
  return params.get(key) ?? fallback;
}

export function App({ container }: { container?: ServiceContainer } = {}) {
  const appContainer = useMemo(() => container ?? createAppContainer(), [container]);
  const realtimeClient = useMemo(() => appContainer.resolve(REALTIME_CLIENT_TOKEN), [appContainer]);
  const layoutEngine = useMemo(() => appContainer.resolve(LAYOUT_ENGINE_TOKEN), [appContainer]);
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [navigation, setNavigation] = useState<WorkspaceNavigationState | null>(null);
  const [historyStack, setHistoryStack] = useState<string[]>([]);
  const [recentEvents, setRecentEvents] = useState<RealtimeTransitionEvent[]>([]);
  const [connection, setConnection] = useState<ConnectionState>('connecting');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSwitching, setIsSwitching] = useState(false);

  const [lens, setLens] = useState<HintLens>(
    () => readInitialUrlParam('lens', 'overview') as HintLens
  );
  const [searchQuery, setSearchQuery] = useState(() => readInitialUrlParam('q', ''));
  const [statusFilter, setStatusFilter] = useState(() => readInitialUrlParam('status', 'all'));
  const [visibleProjectIds, setVisibleProjectIds] = useState<Set<string>>(() => new Set());
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set());

  const [selectedUids, setSelectedUids] = useState<Set<string>>(() => new Set());
  const [inspectedUid, setInspectedUid] = useState<string | null>(null);
  const [focusedUid, setFocusedUid] = useState<string | null>(null);
  const [chatOpen, setChatOpen] = useState(true);

  const [sessions, setSessions] = useState<DiscoveredAgentSession[]>([]);
  const [availability, setAvailability] = useState<{ agy: boolean; claude: boolean }>({
    agy: true,
    claude: false
  });
  const [turns, setTurns] = useState<ChatTurnRecord[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);

  const [layout, setLayout] = useState<LayoutResult>({ nodes: [], edges: [] });
  const layoutRunId = useRef(0);

  useEffect(() => {
    const params = new URLSearchParams();
    if (lens !== 'overview') params.set('lens', lens);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (statusFilter !== 'all') params.set('status', statusFilter);
    const qs = params.toString();
    const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
    window.history.replaceState(null, '', nextUrl);
  }, [lens, searchQuery, statusFilter]);

  const handleServerMessage = useCallback((msg: ServerPushMessage) => {
    if (msg.type === 'snapshot.full') {
      setSnapshot(msg.snapshot);
      setRecentEvents(msg.recentEvents);
      if (msg.navigation) setNavigation(msg.navigation);
      try {
        window.localStorage.setItem(LAST_PATH_STORAGE_KEY, msg.snapshot.rootPath);
      } catch {}
      setLoadError(null);
      return;
    }
    if (msg.type === 'workspace.nav') {
      setNavigation(msg.navigation);
      return;
    }
    if (msg.type === 'snapshot.update') {
      setSnapshot(msg.snapshot);
      if (msg.events.length > 0) {
        setRecentEvents((prev) => [...msg.events.slice().reverse(), ...prev].slice(0, 120));
      }
      setLoadError(null);
      return;
    }
    if (msg.type === 'sessions.list') {
      setSessions(msg.sessions);
      setAvailability(msg.availability);
      return;
    }
    if (msg.type === 'chat.chunk') {
      const chunk = msg.chunk;
      setTurns((prev) => {
        const idx = prev.findIndex((t) => t.id === chunk.turnId && t.role === 'agent');
        if (idx === -1) {
          return [
            ...prev,
            {
              id: chunk.turnId,
              role: 'agent',
              provider: chunk.provider,
              sessionId: chunk.sessionId,
              mode: 'execute',
              text: chunk.text ?? '',
              tools: chunk.toolName ? [chunk.toolName] : [],
              status:
                chunk.kind === 'error' ? 'error' : chunk.kind === 'done' ? 'done' : 'streaming',
              timestamp: chunk.timestamp
            }
          ];
        }
        const existing = prev[idx];
        const updated: ChatTurnRecord = {
          ...existing,
          sessionId: chunk.sessionId ?? existing.sessionId,
          text:
            chunk.kind === 'delta' || chunk.kind === 'error'
              ? existing.text + (chunk.text ?? '')
              : existing.text,
          tools:
            chunk.toolName && !existing.tools.includes(chunk.toolName)
              ? [...existing.tools, chunk.toolName]
              : existing.tools,
          status:
            chunk.kind === 'done' ? 'done' : chunk.kind === 'error' ? 'error' : existing.status
        };
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      });
      if (chunk.kind === 'done' || chunk.kind === 'error') {
        setActiveTurnId((cur) => (cur === chunk.turnId ? null : cur));
      }
    }
  }, []);

  useEffect(() => {
    void realtimeClient
      .fetchSnapshot()
      .then((res) => {
        if (res.snapshot) {
          setSnapshot(res.snapshot);
          try {
            window.localStorage.setItem(LAST_PATH_STORAGE_KEY, res.snapshot.rootPath);
          } catch {}
        }
        setRecentEvents(res.recentEvents);
        if (res.navigation) setNavigation(res.navigation);
      })
      .catch((err: unknown) => {
        setLoadError(
          err instanceof Error ? err.message : 'Unable to reach Beads Visualizer daemon'
        );
      });

    void realtimeClient
      .fetchSessions()
      .then((res) => {
        setSessions(res.sessions);
        setAvailability(res.availability);
      })
      .catch(() => {});

    return realtimeClient.connect({
      onMessage: handleServerMessage,
      onConnectionChange: setConnection
    });
  }, [handleServerMessage, realtimeClient]);

  useEffect(() => {
    if (!snapshot) return;
    const run = ++layoutRunId.current;
    void layoutEngine
      .computeLayout({
        snapshot,
        collapsedIds,
        visibleProjectIds,
        searchQuery,
        statusFilter
      })
      .then((res) => {
        if (run === layoutRunId.current) {
          setLayout(res);
        }
      });
  }, [snapshot, collapsedIds, visibleProjectIds, searchQuery, statusFilter, layoutEngine]);

  const handleSwitchWorkspace = useCallback(
    async (rootPath: string, pushHistory = true) => {
      setIsSwitching(true);
      setLoadError(null);
      const previousPath = snapshot?.rootPath;
      try {
        const res = await realtimeClient.switchWorkspace(rootPath);
        if (pushHistory && previousPath && previousPath !== res.snapshot.rootPath) {
          setHistoryStack((prev) => [...prev.slice(-19), previousPath]);
        }
        setSnapshot(res.snapshot);
        if (res.navigation) setNavigation(res.navigation);
        try {
          window.localStorage.setItem(LAST_PATH_STORAGE_KEY, res.snapshot.rootPath);
        } catch {}
        setSelectedUids(new Set());
        setInspectedUid(null);
        setVisibleProjectIds(new Set());
        setCollapsedIds(new Set());
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : 'Failed to load workspace');
      } finally {
        setIsSwitching(false);
      }
    },
    [snapshot?.rootPath, realtimeClient]
  );

  const handleNavigateUp = useCallback(async () => {
    if (!navigation?.parentPath) return;
    await handleSwitchWorkspace(navigation.parentPath, true);
  }, [navigation?.parentPath, handleSwitchWorkspace]);

  const handleNavigateBack = useCallback(async () => {
    if (historyStack.length === 0) return;
    const prevPath = historyStack[historyStack.length - 1];
    setHistoryStack((prev) => prev.slice(0, -1));
    await handleSwitchWorkspace(prevPath, false);
  }, [historyStack, handleSwitchWorkspace]);

  const handleToggleCollapse = useCallback((nodeId: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  }, []);

  const handleExpandAll = useCallback(() => {
    setCollapsedIds(new Set());
  }, []);

  const handleCollapseEpics = useCallback(() => {
    if (!snapshot) return;
    const toCollapse = new Set<string>();
    for (const item of snapshot.items) {
      if (item.kind === 'epic' || (HIERARCHY_CONTAINER_KINDS.has(item.kind) && item.parentUid)) {
        toCollapse.add(item.uid);
      }
    }
    setCollapsedIds(toCollapse);
  }, [snapshot]);

  const handleSelectNode = useCallback((uid: string, additive: boolean) => {
    setInspectedUid(uid);
    setSelectedUids((prev) => {
      const next = additive ? new Set(prev) : new Set<string>();
      if (additive && next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  }, []);

  const handleSelectProject = useCallback(
    (projectId: string) => {
      if (!snapshot) return;
      const projectUids = snapshot.items.filter((i) => i.projectId === projectId).map((i) => i.uid);
      setSelectedUids(new Set(projectUids));
    },
    [snapshot]
  );

  const handleToggleProject = useCallback(
    (projectId: string) => {
      setVisibleProjectIds((prev) => {
        if (!snapshot) return prev;
        const next = new Set(prev.size === 0 ? snapshot.projects.map((p) => p.id) : prev);
        if (next.has(projectId)) {
          if (next.size > 1) next.delete(projectId);
        } else {
          next.add(projectId);
        }
        return next.size === snapshot.projects.length ? new Set() : next;
      });
    },
    [snapshot]
  );

  const handleSendTurn = useCallback(
    async (params: {
      provider: 'agy' | 'claude';
      sessionId?: string;
      mode: 'execute' | 'preview';
      prompt: string;
    }) => {
      const userTurnId = `user-${Date.now()}`;
      setTurns((prev) => [
        ...prev,
        {
          id: userTurnId,
          role: 'user',
          provider: params.provider,
          sessionId: params.sessionId,
          mode: params.mode,
          text: params.prompt,
          tools: [],
          status: 'done',
          timestamp: new Date().toISOString()
        }
      ]);

      try {
        const selectedProjectIds = snapshot
          ? Array.from(
              new Set(snapshot.items.filter((i) => selectedUids.has(i.uid)).map((i) => i.projectId))
            )
          : [];

        const res = await realtimeClient.sendChatTurn({
          provider: params.provider,
          sessionId: params.sessionId,
          mode: params.mode,
          prompt: params.prompt,
          selectedUids: Array.from(selectedUids),
          projectIds: selectedProjectIds
        });
        setActiveTurnId(res.turnId);
      } catch (err) {
        setTurns((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'agent',
            provider: params.provider,
            mode: params.mode,
            text: err instanceof Error ? err.message : 'Failed to dispatch turn',
            tools: [],
            status: 'error',
            timestamp: new Date().toISOString()
          }
        ]);
      }
    },
    [snapshot, selectedUids, realtimeClient]
  );

  const inspectedNode = useMemo(() => {
    if (!snapshot || !inspectedUid) return null;
    return snapshot.items.find((i) => i.uid === inspectedUid) ?? null;
  }, [snapshot, inspectedUid]);

  const selectedProjectIds = useMemo(() => {
    if (!snapshot) return new Set<string>();
    return new Set(snapshot.items.filter((i) => selectedUids.has(i.uid)).map((i) => i.projectId));
  }, [snapshot, selectedUids]);

  return (
    <div className="app-shell">
      <TopBlueprintBar
        snapshot={snapshot}
        navigation={navigation}
        canGoBack={historyStack.length > 0}
        connection={connection}
        lens={lens}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        visibleProjectIds={visibleProjectIds}
        chatOpen={chatOpen}
        isSwitching={isSwitching}
        onSwitchWorkspace={(p) => void handleSwitchWorkspace(p, true)}
        onNavigateUp={() => void handleNavigateUp()}
        onNavigateBack={() => void handleNavigateBack()}
        onRefresh={() => void realtimeClient.triggerRefresh()}
        onChangeLens={setLens}
        onChangeSearch={setSearchQuery}
        onChangeStatusFilter={setStatusFilter}
        onToggleProject={handleToggleProject}
        onExpandAll={handleExpandAll}
        onCollapseEpics={handleCollapseEpics}
        onToggleChat={() => setChatOpen((o) => !o)}
      />

      <main className={`workspace-body${chatOpen ? '' : ' is-chat-closed'}`}>
        <div className="canvas-stage">
          {loadError ? (
            <div className="state-panel" role="alert">
              <div className="state-panel__card">
                <AlertTriangle size={24} className="bp-icon-blocked" />
                <h2>Unable to load workspace</h2>
                <p>{loadError}</p>
                <button
                  type="button"
                  className="bp-key bp-key--primary"
                  onClick={() => void realtimeClient.triggerRefresh()}
                >
                  Retry connection
                </button>
              </div>
            </div>
          ) : !snapshot ? (
            <div className="state-panel" aria-busy="true">
              <div className="skeleton-grid">
                <div className="skeleton-card" />
                <div className="skeleton-card" />
                <div className="skeleton-card" />
              </div>
              <p>Scanning Beads repositories and computing dependency graph…</p>
            </div>
          ) : snapshot.projects.length === 0 ? (
            <div className="state-panel">
              <div className="state-panel__card">
                <FolderOpen size={24} className="bp-icon-muted" />
                <h2>No Beads projects found</h2>
                <p>
                  No <code>.beads</code> directory was found inside <code>{snapshot.rootPath}</code>
                  . Enter a single project path or a parent folder containing Beads repositories
                  above.
                </p>
              </div>
            </div>
          ) : (
            <BlueprintGraphCanvas
              layout={layout}
              lens={lens}
              selectedUids={selectedUids}
              focusedUid={focusedUid}
              onSelectNode={handleSelectNode}
              onSelectProject={handleSelectProject}
              onOpenProjectFolder={(p) => void handleSwitchWorkspace(p, true)}
              onToggleCollapse={handleToggleCollapse}
              onClearSelection={() => {
                setSelectedUids(new Set());
                setInspectedUid(null);
              }}
            />
          )}

          {inspectedNode && snapshot && (
            <NodeInspectorSheet
              node={inspectedNode}
              allItems={snapshot.items}
              edges={snapshot.edges}
              inChatContext={selectedUids.has(inspectedNode.uid)}
              onAddToChat={(uid) => {
                setSelectedUids((prev) => new Set(prev).add(uid));
                setChatOpen(true);
              }}
              onFocusItem={(uid) => {
                setFocusedUid(uid);
                setInspectedUid(uid);
              }}
              onClose={() => setInspectedUid(null)}
            />
          )}

          <LiveActivityRail
            events={recentEvents}
            onFocusItem={(uid) => {
              setFocusedUid(uid);
              setInspectedUid(uid);
            }}
          />
        </div>

        {chatOpen && (
          <AgentChatWorkbench
            snapshot={snapshot}
            selectedUids={selectedUids}
            selectedProjectIds={selectedProjectIds}
            sessions={sessions}
            availability={availability}
            turns={turns}
            activeTurnId={activeTurnId}
            onRemoveSelectedUid={(uid) =>
              setSelectedUids((prev) => {
                const next = new Set(prev);
                next.delete(uid);
                return next;
              })
            }
            onClearContext={() => setSelectedUids(new Set())}
            onRefreshSessions={() =>
              void realtimeClient.fetchSessions().then((res) => {
                setSessions(res.sessions);
                setAvailability(res.availability);
              })
            }
            onSendTurn={handleSendTurn}
            onCancelTurn={(turnId) => void realtimeClient.cancelChatTurn(turnId)}
            onClose={() => setChatOpen(false)}
          />
        )}
      </main>
    </div>
  );
}

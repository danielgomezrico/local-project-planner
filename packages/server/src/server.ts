import path from 'node:path';
import { type ChatTurnRequest, type DiscoveredAgentSession, v } from '@beads-viz/shared';
import { AgySessionAdapter } from './adapters/agent-sessions/agy-session-adapter.js';
import { ClaudeSessionAdapter } from './adapters/agent-sessions/claude-session-adapter.js';
import { ChokidarFileWatcher, type FileWatcherPort } from './adapters/file-watcher.js';
import { GitLastCommitSource } from './adapters/git-last-commit-source.js';
import {
  type HttpRealtimeServerPort,
  NodeHttpRealtimeServer
} from './adapters/http-realtime-bus.js';
import { NodeProcessRunner, type ProcessRunnerPort } from './adapters/process-runner.js';
import { BeadsCliTaskSource } from './adapters/task-sources/beads-cli-task-source.js';
import { YamlProfileSource } from './adapters/yaml-profile-source.js';
import type { AgentSessionPort } from './ports/agent-session-port.js';
import type { LastCommitPort } from './ports/last-commit-port.js';
import type { ProjectProfilePort } from './ports/project-profile-port.js';
import type { TaskSourcePort } from './ports/task-source-port.js';
import { BeadsLiveMonitor } from './services/beads-live-monitor.js';
import { buildTaskChangePrompt } from './services/prompt-builder.js';
import { WorkspaceHistoryStore } from './services/workspace-history-store.js';

const workspaceBodySchema = v.wrap(
  v.object({
    rootPath: v.string()
  })
);

const chatTurnSchema = v.wrap(
  v.object({
    provider: v.enumOf(['agy', 'claude']),
    sessionId: v.optional(v.string()),
    mode: v.enumOf(['execute', 'preview']),
    prompt: v.string(),
    selectedUids: v.array(v.string()),
    projectIds: v.array(v.string())
  })
);

const cancelTurnSchema = v.wrap(
  v.object({
    turnId: v.string()
  })
);

export interface VisualizerServerConfig {
  rootPath: string;
  rememberLastWorkspace?: boolean;
  stateFilePath?: string;
  host?: string;
  port?: number;
  staticDir?: string;
  localDomain?: string;
  pollActiveMs?: number;
  pollIdleMs?: number;
  staleLeaseMs?: number;
  runner?: ProcessRunnerPort;
  fileWatcher?: FileWatcherPort;
  taskSource?: TaskSourcePort;
  profileSource?: ProjectProfilePort;
  lastCommitSource?: LastCommitPort;
  agentAdapters?: AgentSessionPort[];
}

export interface RunningVisualizerServer {
  host: string;
  port: number;
  url: string;
  monitor: BeadsLiveMonitor;
  httpServer: HttpRealtimeServerPort;
  stop(): Promise<void>;
}

export async function startVisualizerServer(
  config: VisualizerServerConfig
): Promise<RunningVisualizerServer> {
  const runner = config.runner ?? new NodeProcessRunner();
  const fileWatcher = config.fileWatcher ?? new ChokidarFileWatcher();
  const taskSource = config.taskSource ?? new BeadsCliTaskSource(runner);
  const agyAdapter =
    config.agentAdapters?.find((a) => a.provider === 'agy') ?? new AgySessionAdapter(runner);
  const claudeAdapter =
    config.agentAdapters?.find((a) => a.provider === 'claude') ?? new ClaudeSessionAdapter(runner);
  const agentAdapters: AgentSessionPort[] = [agyAdapter, claudeAdapter];

  const historyStore = new WorkspaceHistoryStore(config.stateFilePath);
  const initialRootPath = config.rememberLastWorkspace
    ? await historyStore.resolveInitialPath(undefined, config.rootPath)
    : await historyStore.resolveInitialPath(config.rootPath, config.rootPath);
  await historyStore.recordVisit(initialRootPath);

  const activeTurns = new Map<string, AbortController>();
  let turnCounter = 0;

  const localDomain = config.localDomain ?? 'tasks.local';
  let httpServer!: HttpRealtimeServerPort;

  const monitor = new BeadsLiveMonitor({
    rootPath: initialRootPath,
    taskSource,
    profileSource: config.profileSource ?? new YamlProfileSource(),
    lastCommitSource: config.lastCommitSource ?? new GitLastCommitSource(runner),
    fileWatcher,
    agentAdapters,
    pollActiveMs: config.pollActiveMs ?? Number(process.env.POLL_ACTIVE_MS ?? 2000),
    pollIdleMs: config.pollIdleMs ?? Number(process.env.POLL_IDLE_MS ?? 8000),
    staleLeaseMs: config.staleLeaseMs ?? Number(process.env.STALE_LEASE_MINUTES ?? 20) * 60_000,
    onUpdate: (snapshot, events) => {
      httpServer.broadcast({
        type: 'snapshot.update',
        snapshot,
        events
      });
    }
  });

  const listAllSessions = async (): Promise<{
    sessions: DiscoveredAgentSession[];
    availability: { agy: boolean; claude: boolean };
  }> => {
    const projectPaths = monitor.getProjectPaths();
    const paths = projectPaths.length > 0 ? projectPaths : [monitor.getRootPath()];
    const [agyAvail, claudeAvail, agySessions, claudeSessions] = await Promise.all([
      agyAdapter.isAvailable(),
      claudeAdapter.isAvailable(),
      agyAdapter.listSessions(paths).catch(() => []),
      claudeAdapter.listSessions(paths).catch(() => [])
    ]);
    return {
      sessions: [...agySessions, ...claudeSessions],
      availability: { agy: agyAvail, claude: claudeAvail }
    };
  };

  httpServer = new NodeHttpRealtimeServer({
    staticDir: config.staticDir,
    localDomain,
    onClientConnect: (send) => {
      const snap = monitor.getSnapshot();
      const navigation = historyStore.getNavigationState(monitor.getRootPath());
      if (snap) {
        send({
          type: 'snapshot.full',
          snapshot: snap,
          recentEvents: monitor.getRecentEvents(),
          navigation
        });
      }
      void listAllSessions().then((res) => {
        send({ type: 'sessions.list', sessions: res.sessions, availability: res.availability });
      });
    },
    onApiRequest: async (ctx) => {
      if (ctx.method === 'GET' && ctx.pathname === '/api/health') {
        ctx.sendJson(200, {
          ok: true,
          rootPath: monitor.getRootPath(),
          clients: httpServer.clientCount(),
          revision: monitor.getSnapshot()?.revision ?? 0
        });
        return true;
      }

      if (ctx.method === 'GET' && ctx.pathname === '/api/snapshot') {
        ctx.sendJson(200, {
          snapshot: monitor.getSnapshot(),
          recentEvents: monitor.getRecentEvents(),
          navigation: historyStore.getNavigationState(monitor.getRootPath())
        });
        return true;
      }

      if (ctx.method === 'GET' && ctx.pathname === '/api/workspace/nav') {
        ctx.sendJson(200, { navigation: historyStore.getNavigationState(monitor.getRootPath()) });
        return true;
      }

      if (ctx.method === 'POST' && ctx.pathname === '/api/workspace/up') {
        const current = historyStore.getNavigationState(monitor.getRootPath());
        const target = current.parentPath ?? current.currentPath;
        const snap = await monitor.setRootPath(target);
        const navigation = await historyStore.recordVisit(target);
        const sessionsPayload = await listAllSessions();
        httpServer.broadcast({
          type: 'snapshot.full',
          snapshot: snap,
          recentEvents: monitor.getRecentEvents(),
          navigation
        });
        httpServer.broadcast({
          type: 'sessions.list',
          sessions: sessionsPayload.sessions,
          availability: sessionsPayload.availability
        });
        ctx.sendJson(200, { snapshot: snap, navigation });
        return true;
      }

      if (ctx.method === 'POST' && ctx.pathname === '/api/refresh') {
        const snap = await monitor.syncNow(true);
        ctx.sendJson(200, { snapshot: snap });
        return true;
      }

      if (ctx.method === 'POST' && ctx.pathname === '/api/workspace') {
        const parsed = workspaceBodySchema.safeParse(await ctx.readJsonBody());
        if (!parsed.ok || !parsed.data.rootPath.trim()) {
          ctx.sendJson(400, { error: 'rootPath is required' });
          return true;
        }
        const resolved = path.resolve(parsed.data.rootPath.trim());
        const snap = await monitor.setRootPath(resolved);
        const navigation = await historyStore.recordVisit(resolved);
        const sessionsPayload = await listAllSessions();
        httpServer.broadcast({
          type: 'snapshot.full',
          snapshot: snap,
          recentEvents: monitor.getRecentEvents(),
          navigation
        });
        httpServer.broadcast({
          type: 'sessions.list',
          sessions: sessionsPayload.sessions,
          availability: sessionsPayload.availability
        });
        ctx.sendJson(200, { snapshot: snap, navigation });
        return true;
      }

      if (ctx.method === 'GET' && ctx.pathname === '/api/sessions') {
        const sessionsPayload = await listAllSessions();
        ctx.sendJson(200, sessionsPayload);
        return true;
      }

      if (ctx.pathname.startsWith('/api/chat/') && !ctx.isLocalPage) {
        ctx.sendJson(403, { error: `Agents start only from http://${localDomain}` });
        return true;
      }

      if (ctx.method === 'POST' && ctx.pathname === '/api/chat/turn') {
        const parsed = chatTurnSchema.safeParse(await ctx.readJsonBody());
        if (!parsed.ok) {
          ctx.sendJson(400, { error: parsed.error });
          return true;
        }
        const req: ChatTurnRequest = parsed.data;
        const snapshot = monitor.getSnapshot() ?? (await monitor.syncNow(true));
        const adapter = req.provider === 'agy' ? agyAdapter : claudeAdapter;
        const { prompt, cwd, addDirs } = buildTaskChangePrompt(req, snapshot);

        turnCounter += 1;
        const turnId = `turn-${Date.now()}-${turnCounter}`;
        const controller = new AbortController();
        activeTurns.set(turnId, controller);

        monitor.pushExternalEvent({
          id: `ev-turn-${turnId}`,
          kind: 'agent.turn.started',
          timestamp: new Date().toISOString(),
          projectId: req.projectIds[0] ?? snapshot.projects[0]?.id ?? 'workspace',
          projectName: snapshot.projects[0]?.name ?? path.basename(snapshot.rootPath),
          provider: req.provider,
          sessionId: req.sessionId,
          actor: req.provider,
          summary: `${req.provider.toUpperCase()} turn started (${req.mode}): ${req.prompt.slice(0, 72)}`,
          affectedUids: req.selectedUids
        });

        for (const uid of req.selectedUids) {
          const item = snapshot.items.find((i) => i.uid === uid);
          if (item) {
            monitor.recordAgentOverlay(
              item.id.toLowerCase(),
              {
                provider: req.provider,
                sessionId: req.sessionId ?? turnId,
                actorName: `${req.provider}:${(req.sessionId ?? turnId).slice(0, 8)}`,
                runState: 'running',
                currentAction: req.mode === 'preview' ? 'planning changes' : 'updating task',
                startedAt: new Date().toISOString(),
                lastHeartbeatAt: new Date().toISOString()
              },
              45_000
            );
          }
        }

        void adapter
          .runTurn({
            turnId,
            sessionId: req.sessionId,
            prompt,
            cwd,
            addDirs,
            mode: req.mode,
            signal: controller.signal,
            onChunk: (chunk) => {
              httpServer.broadcast({ type: 'chat.chunk', chunk });
              if (chunk.kind === 'tool') {
                void monitor.syncNow(false);
              }
            },
            onBeadMention: (beadId, action) => {
              monitor.recordAgentOverlay(
                beadId,
                {
                  provider: req.provider,
                  sessionId: req.sessionId ?? turnId,
                  actorName: `${req.provider}:${(req.sessionId ?? turnId).slice(0, 8)}`,
                  runState: 'running',
                  currentAction: action,
                  lastHeartbeatAt: new Date().toISOString()
                },
                20_000
              );
            }
          })
          .catch((err) => {
            httpServer.broadcast({
              type: 'chat.chunk',
              chunk: {
                turnId,
                provider: req.provider,
                sessionId: req.sessionId,
                kind: 'error',
                text: err instanceof Error ? err.message : 'Agent turn failed',
                timestamp: new Date().toISOString()
              }
            });
          })
          .finally(() => {
            activeTurns.delete(turnId);
            monitor.pushExternalEvent({
              id: `ev-turn-done-${turnId}`,
              kind: 'agent.turn.finished',
              timestamp: new Date().toISOString(),
              projectId: req.projectIds[0] ?? snapshot.projects[0]?.id ?? 'workspace',
              projectName: snapshot.projects[0]?.name ?? path.basename(snapshot.rootPath),
              provider: req.provider,
              sessionId: req.sessionId,
              actor: req.provider,
              summary: `${req.provider.toUpperCase()} turn completed`
            });
            void monitor.syncNow(true);
            void listAllSessions().then((res) => {
              httpServer.broadcast({
                type: 'sessions.list',
                sessions: res.sessions,
                availability: res.availability
              });
            });
          });

        ctx.sendJson(202, { turnId });
        return true;
      }

      if (ctx.method === 'POST' && ctx.pathname === '/api/chat/cancel') {
        const parsed = cancelTurnSchema.safeParse(await ctx.readJsonBody());
        if (!parsed.ok) {
          ctx.sendJson(400, { error: parsed.error });
          return true;
        }
        const ctrl = activeTurns.get(parsed.data.turnId);
        if (ctrl) {
          ctrl.abort();
          activeTurns.delete(parsed.data.turnId);
        }
        ctx.sendJson(200, { cancelled: Boolean(ctrl) });
        return true;
      }

      return false;
    }
  });

  const host = config.host ?? process.env.HOST ?? '127.0.0.1';
  const port = config.port ?? Number(process.env.PORT ?? 4310);
  const bound = await httpServer.start(host, port);

  void monitor.start().then((snap) => {
    httpServer.broadcast({
      type: 'snapshot.full',
      snapshot: snap,
      recentEvents: monitor.getRecentEvents(),
      navigation: historyStore.getNavigationState(monitor.getRootPath())
    });
  });

  return {
    host: bound.host,
    port: bound.port,
    url: `http://${bound.host}:${bound.port}`,
    monitor,
    httpServer,
    async stop() {
      for (const ctrl of activeTurns.values()) ctrl.abort();
      activeTurns.clear();
      await monitor.stop();
      await httpServer.stop();
    }
  };
}

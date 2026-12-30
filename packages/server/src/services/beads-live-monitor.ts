import path from 'node:path';
import {
  computeGraphAnalytics,
  diffWorkspaceSnapshots,
  type DependencyEdge,
  type LiveAgentPresence,
  type ProjectSummary,
  type RealtimeTransitionEvent,
  type WorkspaceSnapshot,
  type WorkItemNode
} from '@beads-viz/shared';
import type { FileWatcherHandle, FileWatcherPort } from '../adapters/file-watcher.js';
import type { AgentSessionPort } from '../ports/agent-session-port.js';
import type { DiscoveredProject, TaskSourcePort } from '../ports/task-source-port.js';

export interface LiveMonitorOptions {
  rootPath: string;
  taskSource: TaskSourcePort;
  fileWatcher: FileWatcherPort;
  agentAdapters: AgentSessionPort[];
  debounceMs?: number;
  pollActiveMs?: number;
  pollIdleMs?: number;
  staleLeaseMs?: number;
  onUpdate: (snapshot: WorkspaceSnapshot, events: RealtimeTransitionEvent[]) => void;
}

const UNBLOCK_HIGHLIGHT_MS = 8_000;
const MAX_RECENT_EVENTS = 120;

export class BeadsLiveMonitor {
  private rootPath: string;
  private mode: 'single' | 'multi' = 'single';
  private discoveredProjects: DiscoveredProject[] = [];
  private watcherHandle: FileWatcherHandle | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private inFlightSync: Promise<WorkspaceSnapshot> | null = null;
  private suppressWatchUntil = 0;
  private stopped = false;

  private revision = 0;
  private lastHash = '';
  private currentSnapshot: WorkspaceSnapshot | null = null;
  private recentEvents: RealtimeTransitionEvent[] = [];
  private justUnblockedUntil = new Map<string, number>();
  private transientAgentOverlays = new Map<string, { presence: LiveAgentPresence; expiresAt: number }>();

  constructor(private readonly options: LiveMonitorOptions) {
    this.rootPath = path.resolve(options.rootPath);
  }

  getSnapshot(): WorkspaceSnapshot | null {
    return this.currentSnapshot;
  }

  getRecentEvents(): RealtimeTransitionEvent[] {
    return [...this.recentEvents];
  }

  getRootPath(): string {
    return this.rootPath;
  }

  getProjectPaths(): string[] {
    return this.discoveredProjects.map((p) => p.path);
  }

  async start(): Promise<WorkspaceSnapshot> {
    this.stopped = false;
    await this.rediscoverAndWatch();
    const snapshot = await this.syncNow(true);
    this.scheduleNextPoll();
    return snapshot;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.watcherHandle) {
      await this.watcherHandle.close();
      this.watcherHandle = null;
    }
  }

  async setRootPath(nextRootPath: string): Promise<WorkspaceSnapshot> {
    this.rootPath = path.resolve(nextRootPath);
    this.lastHash = '';
    this.currentSnapshot = null;
    this.recentEvents = [];
    this.justUnblockedUntil.clear();
    this.transientAgentOverlays.clear();
    await this.rediscoverAndWatch();
    const snapshot = await this.syncNow(true);
    this.scheduleNextPoll();
    return snapshot;
  }

  recordAgentOverlay(beadIdLower: string, presence: LiveAgentPresence, ttlMs = 15_000): void {
    this.transientAgentOverlays.set(beadIdLower, {
      presence,
      expiresAt: Date.now() + ttlMs
    });
    void this.syncNow(false);
  }

  pushExternalEvent(event: RealtimeTransitionEvent): void {
    this.recentEvents = [event, ...this.recentEvents].slice(0, MAX_RECENT_EVENTS);
    if (this.currentSnapshot) {
      this.options.onUpdate(this.currentSnapshot, [event]);
    }
  }

  async syncNow(forceEmit = false): Promise<WorkspaceSnapshot> {
    if (this.inFlightSync) {
      await this.inFlightSync;
      if (this.stopped) return this.currentSnapshot ?? this.emptySnapshot();
    }

    const run = this.executeSync(forceEmit);
    this.inFlightSync = run;
    try {
      return await run;
    } finally {
      this.inFlightSync = null;
      // Ignore lock/access touches produced by our own read-only bd invocation
      this.suppressWatchUntil = Date.now() + 300;
    }
  }

  private async executeSync(forceEmit: boolean): Promise<WorkspaceSnapshot> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

      // Prune expired transient overlays and unblock pulses
      for (const [key, entry] of this.transientAgentOverlays) {
        if (entry.expiresAt <= nowMs) this.transientAgentOverlays.delete(key);
      }
      for (const [key, until] of this.justUnblockedUntil) {
        if (until <= nowMs) this.justUnblockedUntil.delete(key);
      }

      const loadResults = await Promise.all(
        this.discoveredProjects.map((proj) => this.options.taskSource.loadProject(proj))
      );

      const allItems: WorkItemNode[] = [];
      const allEdges: DependencyEdge[] = [];
      const allReadyUids = new Set<string>();
      const rawProjects: ProjectSummary[] = [];

      for (const res of loadResults) {
        rawProjects.push(res.project);
        for (const item of res.items) allItems.push(item);
        for (const edge of res.edges) allEdges.push(edge);
        for (const uid of res.readyUids) allReadyUids.add(uid);
      }

      // Resolve cross-project links via externalRef matching sibling bead IDs
      const uidByBeadId = new Map<string, WorkItemNode>();
      for (const item of allItems) {
        uidByBeadId.set(item.id.toLowerCase(), item);
      }
      for (const item of allItems) {
        if (!item.externalRef) continue;
        const refTarget = uidByBeadId.get(item.externalRef.toLowerCase());
        if (refTarget && refTarget.projectId !== item.projectId) {
          allEdges.push({
            id: `${refTarget.uid}--relates-to-->${item.uid}`,
            sourceUid: refTarget.uid,
            targetUid: item.uid,
            kind: 'relates-to',
            isCrossProject: true,
            isOnCriticalPath: false
          });
        }
      }

      // Overlay live agent presences from external sessions + active embedded chat turns
      const projectPaths = this.discoveredProjects.map((p) => p.path);
      const externalPresenceMaps = await Promise.all(
        this.options.agentAdapters.map((a) => a.getActivePresences(projectPaths).catch(() => new Map<string, LiveAgentPresence[]>()))
      );

      for (const item of allItems) {
        const key = item.id.toLowerCase();
        for (const map of externalPresenceMaps) {
          const matches = map.get(key);
          if (matches) {
            for (const presence of matches) {
              if (!item.liveAgents.some((existing) => existing.sessionId === presence.sessionId && existing.provider === presence.provider)) {
                item.liveAgents.push(presence);
              }
            }
          }
        }
        const overlay = this.transientAgentOverlays.get(key);
        if (overlay) {
          const idx = item.liveAgents.findIndex(
            (a) => a.provider === overlay.presence.provider && a.sessionId === overlay.presence.sessionId
          );
          if (idx >= 0) item.liveAgents[idx] = overlay.presence;
          else item.liveAgents.push(overlay.presence);
        }
      }

      const analytics = computeGraphAnalytics(allItems, allEdges, rawProjects, {
        nowMs,
        staleLeaseMs: this.options.staleLeaseMs,
        readyUids: allReadyUids
      });

      const activeAgentCount = analytics.items.reduce(
        (sum, item) => sum + (item.liveAgents.length > 0 ? 1 : 0),
        0
      );

      const candidateSnapshot: WorkspaceSnapshot = {
        rootPath: this.rootPath,
        mode: this.mode,
        generatedAt: nowIso,
        revision: this.revision + 1,
        projects: analytics.projects,
        items: analytics.items,
        edges: analytics.edges,
        summary: {
          projectCount: analytics.projects.length,
          totalCount: analytics.projects.reduce((s, p) => s + p.totalCount, 0),
          doneCount: analytics.projects.reduce((s, p) => s + p.doneCount, 0),
          inProgressCount: analytics.projects.reduce((s, p) => s + p.inProgressCount, 0),
          readyCount: analytics.projects.reduce((s, p) => s + p.readyCount, 0),
          blockedCount: analytics.projects.reduce((s, p) => s + p.blockedCount, 0),
          criticalPathLength: analytics.criticalPathLength,
          cycleCount: analytics.cycleCount,
          staleCount: analytics.staleCount,
          activeAgentCount
        }
      };

      const diff = diffWorkspaceSnapshots(this.currentSnapshot, candidateSnapshot);
      for (const sourceUid of diff.newlyUnblockedEdgeSources) {
        this.justUnblockedUntil.set(sourceUid, nowMs + UNBLOCK_HIGHLIGHT_MS);
      }

      for (const edge of candidateSnapshot.edges) {
        const until = this.justUnblockedUntil.get(edge.sourceUid);
        if (until && until > nowMs) {
          edge.justUnblocked = true;
        }
      }

      const contentHash = computeSnapshotHash(candidateSnapshot);
      const changed = contentHash !== this.lastHash || diff.events.length > 0;

      if (changed || forceEmit || !this.currentSnapshot) {
        this.revision += 1;
        candidateSnapshot.revision = this.revision;
        this.lastHash = contentHash;
        this.currentSnapshot = candidateSnapshot;
        if (diff.events.length > 0) {
          this.recentEvents = [...diff.events.reverse(), ...this.recentEvents].slice(0, MAX_RECENT_EVENTS);
        }
        this.options.onUpdate(candidateSnapshot, diff.events);
      }

      return this.currentSnapshot;
  }

  private async rediscoverAndWatch(): Promise<void> {
    if (this.watcherHandle) {
      await this.watcherHandle.close();
      this.watcherHandle = null;
    }
    const discovered = await this.options.taskSource.discoverProjects(this.rootPath);
    this.mode = discovered.mode;
    this.discoveredProjects = discovered.projects;

    const watchPaths = discovered.projects.flatMap((p) => p.watchPaths);
    this.watcherHandle = this.options.fileWatcher.watch(watchPaths, {
      debounceMs: this.options.debounceMs ?? 120,
      onChange: () => {
        if (this.inFlightSync || Date.now() < this.suppressWatchUntil) return;
        void this.syncNow(false);
      }
    });
  }

  private scheduleNextPoll(): void {
    if (this.stopped) return;
    if (this.pollTimer) clearTimeout(this.pollTimer);

    const hasActiveAgents =
      (this.currentSnapshot?.summary.inProgressCount ?? 0) > 0 ||
      this.transientAgentOverlays.size > 0;

    const intervalMs = hasActiveAgents
      ? (this.options.pollActiveMs ?? 2000)
      : (this.options.pollIdleMs ?? 8000);

    this.pollTimer = setTimeout(async () => {
      if (this.stopped) return;
      try {
        // Periodically check if a new .beads project appeared in multi-project mode
        if (this.mode === 'multi') {
          const latest = await this.options.taskSource.discoverProjects(this.rootPath);
          if (latest.projects.length !== this.discoveredProjects.length) {
            await this.rediscoverAndWatch();
          }
        }
        await this.syncNow(false);
      } finally {
        this.scheduleNextPoll();
      }
    }, intervalMs);
  }

  private emptySnapshot(): WorkspaceSnapshot {
    return {
      rootPath: this.rootPath,
      mode: this.mode,
      generatedAt: new Date().toISOString(),
      revision: this.revision,
      projects: [],
      items: [],
      edges: [],
      summary: {
        projectCount: 0,
        totalCount: 0,
        doneCount: 0,
        inProgressCount: 0,
        readyCount: 0,
        blockedCount: 0,
        criticalPathLength: 0,
        cycleCount: 0,
        staleCount: 0,
        activeAgentCount: 0
      }
    };
  }
}

function computeSnapshotHash(snapshot: WorkspaceSnapshot): string {
  return JSON.stringify({
    p: snapshot.projects.map((p) => [p.id, p.totalCount, p.doneCount, p.inProgressCount, p.error ?? '']),
    i: snapshot.items.map((i) => [
      i.uid,
      i.status,
      i.statusCategory,
      i.priority,
      i.title,
      i.parentUid ?? '',
      i.assignee ?? '',
      i.updatedAt,
      i.liveAgents.map((a) => `${a.provider}:${a.sessionId ?? a.actorName}:${a.runState}:${a.lastHeartbeatAt ?? ''}:${a.currentAction ?? ''}`),
      i.hints.isReadyFrontier,
      i.hints.isOnCriticalPath,
      i.hints.isStaleInProgress
    ]),
    e: snapshot.edges.map((e) => [e.id, e.isOnCriticalPath, Boolean(e.justUnblocked)])
  });
}

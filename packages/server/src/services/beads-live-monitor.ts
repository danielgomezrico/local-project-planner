import path from 'node:path';
import {
  computeGraphAnalytics,
  type DependencyEdge,
  diffWorkspaceSnapshots,
  type LiveAgentPresence,
  PROJECT_FILE,
  type ProjectFolder,
  type ProjectSummary,
  type RealtimeTransitionEvent,
  type WorkItemNode,
  type WorkspaceSnapshot,
  w
} from '@local-project-planner/shared';
import type { FileWatcherHandle, FileWatcherPort } from '../adapters/file-watcher.js';
import { runWithConcurrency } from '../adapters/run-with-concurrency.js';
import type { AgentSessionPort } from '../ports/agent-session-port.js';
import type { LastCommitPort } from '../ports/last-commit-port.js';
import type { ProjectProfilePort } from '../ports/project-profile-port.js';
import type {
  DiscoveredProject,
  ProjectLoadResult,
  TaskSourcePort
} from '../ports/task-source-port.js';

export interface LiveMonitorOptions {
  folders: string[];
  taskSource: TaskSourcePort;
  profileSource: ProjectProfilePort;
  lastCommitSource: LastCommitPort;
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
const MAX_CONCURRENT_BD_LOADS = 3;
const REDISCOVERY_INTERVAL_MS = 60_000;
const RETRY_FIRST_MS = 5_000;
const RETRY_MAX_MS = 300_000;

export class BeadsLiveMonitor {
  private folders: string[];
  private unreadableFolders: string[] = [];
  private rediscovery: Promise<void> = Promise.resolve();
  private mode: 'single' | 'multi' = 'single';
  private discoveredProjects: DiscoveredProject[] = [];
  private projectCache = new Map<string, ProjectLoadResult>();
  private dirtyProjectIds = new Set<string>();
  private failedReads = new Map<string, { attempts: number; retryAt: number }>();
  private lastLoadedIds = new Set<string>();
  private lastRediscoveryAt = 0;
  private watcherHandle: FileWatcherHandle | null = null;
  private pollTimer: NodeJS.Timeout | null = null;
  private inFlightSync: Promise<WorkspaceSnapshot> | null = null;
  private suppressWatchUntil = 0;
  private stopped = false;
  private lastCommits = new Map<string, string | null>();

  private revision = 0;
  private lastHash = '';
  private currentSnapshot: WorkspaceSnapshot | null = null;
  private recentEvents: RealtimeTransitionEvent[] = [];
  private justUnblockedUntil = new Map<string, number>();
  private transientAgentOverlays = new Map<
    string,
    { presence: LiveAgentPresence; expiresAt: number }
  >();

  constructor(private readonly options: LiveMonitorOptions) {
    this.folders = [...options.folders];
  }

  getSnapshot(): WorkspaceSnapshot | null {
    return this.currentSnapshot;
  }

  getRecentEvents(): RealtimeTransitionEvent[] {
    return [...this.recentEvents];
  }

  getFolders(): string[] {
    return [...this.folders];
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

  async setFolders(folders: string[]): Promise<WorkspaceSnapshot> {
    while (this.inFlightSync) await this.inFlightSync;
    this.folders = [...folders];
    await this.rediscoverAndWatch();
    await this.refreshLastCommits();
    return this.syncNow(true, false);
  }

  recordAgentOverlay(beadIdLower: string, presence: LiveAgentPresence, ttlMs = 15_000): void {
    this.transientAgentOverlays.set(beadIdLower, {
      presence,
      expiresAt: Date.now() + ttlMs
    });
    void this.syncNow(false, false);
  }

  pushExternalEvent(event: RealtimeTransitionEvent): void {
    this.recentEvents = [event, ...this.recentEvents].slice(0, MAX_RECENT_EVENTS);
    if (this.currentSnapshot) {
      this.options.onUpdate(this.currentSnapshot, [event]);
    }
  }

  async syncNow(forceEmit = false, reloadAll = true): Promise<WorkspaceSnapshot> {
    while (this.inFlightSync) {
      await this.inFlightSync;
      if (this.stopped) return this.currentSnapshot ?? this.emptySnapshot();
    }

    const run = this.executeSync(forceEmit, reloadAll);
    this.inFlightSync = run;
    try {
      return await run;
    } finally {
      this.inFlightSync = null;

      this.suppressWatchUntil = Date.now() + 300;
    }
  }

  private async executeSync(forceEmit: boolean, reloadAll: boolean): Promise<WorkspaceSnapshot> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    for (const [key, entry] of this.transientAgentOverlays) {
      if (entry.expiresAt <= nowMs) this.transientAgentOverlays.delete(key);
    }
    for (const [key, until] of this.justUnblockedUntil) {
      if (until <= nowMs) this.justUnblockedUntil.delete(key);
    }

    const toLoad = this.discoveredProjects.filter((proj) => {
      if (reloadAll) return true;
      if (!this.projectCache.has(proj.id)) return true;
      return this.dirtyProjectIds.has(proj.id);
    });
    for (const proj of toLoad) {
      this.dirtyProjectIds.delete(proj.id);
    }

    this.lastLoadedIds = new Set(toLoad.map((proj) => proj.id));
    if (toLoad.length > 0) {
      const freshResults = await runWithConcurrency(toLoad, MAX_CONCURRENT_BD_LOADS, (proj) =>
        this.options.taskSource.loadProject(proj)
      );
      for (const res of freshResults) this.storeRead(res);
    }
    if (reloadAll) await this.refreshLastCommits();

    const loadResults: ProjectLoadResult[] = [];
    for (const proj of this.discoveredProjects) {
      const cached = this.projectCache.get(proj.id);
      if (cached) {
        loadResults.push({
          ...cached,
          project: {
            ...cached.project,
            worktreeOf: proj.worktreeOf,
            lastCommitAt: this.lastCommits.get(proj.path) ?? undefined,
            ...(await this.readProfile(proj))
          }
        });
      }
    }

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

    const projectPaths = this.discoveredProjects.map((p) => p.path);
    const externalPresenceMaps = await Promise.all(
      this.options.agentAdapters.map((a) =>
        a.getActivePresences(projectPaths).catch(() => new Map<string, LiveAgentPresence[]>())
      )
    );

    for (const item of allItems) {
      const key = item.id.toLowerCase();
      for (const map of externalPresenceMaps) {
        const matches = map.get(key);
        if (matches) {
          for (const presence of matches) {
            if (
              !item.liveAgents.some(
                (existing) =>
                  existing.sessionId === presence.sessionId &&
                  existing.provider === presence.provider
              )
            ) {
              item.liveAgents.push(presence);
            }
          }
        }
      }
      const overlay = this.transientAgentOverlays.get(key);
      if (overlay) {
        const idx = item.liveAgents.findIndex(
          (a) =>
            a.provider === overlay.presence.provider && a.sessionId === overlay.presence.sessionId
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
      folders: this.shownFolders(),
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
        this.recentEvents = [...diff.events.reverse(), ...this.recentEvents].slice(
          0,
          MAX_RECENT_EVENTS
        );
      }
      this.options.onUpdate(candidateSnapshot, diff.events);
    }

    return this.currentSnapshot;
  }

  private async refreshLastCommits(): Promise<boolean> {
    let hasNew = false;
    const read = await this.options.lastCommitSource.readAll(this.getProjectPaths());
    for (const [projectPath, moment] of read) {
      if ((this.lastCommits.get(projectPath) ?? null) !== moment) hasNew = true;
      this.lastCommits.set(projectPath, moment);
    }
    return hasNew;
  }

  private async readProfile(
    project: DiscoveredProject
  ): Promise<Pick<ProjectSummary, 'profile' | 'profileError'>> {
    const main = this.discoveredProjects.find(({ id }) => id === project.worktreeOf) ?? project;
    const read = await this.options.profileSource.read(main.path);
    if (read.state === 'good') return { profile: read.profile };
    return read.state === 'bad' ? { profileError: read.error } : {};
  }

  private storeRead(res: ProjectLoadResult): void {
    const { id, error } = res.project;
    if (!error) {
      this.failedReads.delete(id);
      this.projectCache.set(id, res);
      return;
    }
    const attempts = (this.failedReads.get(id)?.attempts ?? 0) + 1;
    const delayMs = Math.min(RETRY_FIRST_MS * 2 ** (attempts - 1), RETRY_MAX_MS);
    this.failedReads.set(id, { attempts, retryAt: Date.now() + delayMs });
    const lastGood = this.projectCache.get(id);
    this.projectCache.set(
      id,
      lastGood ? { ...lastGood, project: { ...lastGood.project, error } } : res
    );
    w(`Read of ${res.project.path} failed (${attempts}): ${error}`);
  }

  private shownFolders(): ProjectFolder[] {
    return this.folders.map((folder) => ({
      path: folder,
      isReadable: !this.unreadableFolders.includes(folder)
    }));
  }

  private rediscoverAndWatch(): Promise<void> {
    const turn = this.rediscovery.catch(() => {}).then(() => this.rediscoverNow());
    this.rediscovery = turn;
    return turn;
  }

  private async rediscoverNow(): Promise<void> {
    if (this.watcherHandle) {
      await this.watcherHandle.close();
      this.watcherHandle = null;
    }
    const discovered = await this.options.taskSource.discoverProjects(this.folders);
    const hadTickets = new Map(this.discoveredProjects.map((p) => [p.id, p.hasTickets]));
    this.mode = discovered.mode;
    this.unreadableFolders = discovered.unreadableFolders;
    this.discoveredProjects = discovered.projects;
    for (const { id, hasTickets } of discovered.projects) {
      if (hadTickets.has(id) && hadTickets.get(id) !== hasTickets) this.dirtyProjectIds.add(id);
    }
    this.lastRediscoveryAt = Date.now();

    const pathById = new Map(discovered.projects.map((p) => [p.id, p.path]));
    for (const [id, { project }] of this.projectCache) {
      if (pathById.get(id) === project.path) continue;
      this.projectCache.delete(id);
      this.failedReads.delete(id);
    }

    const watchPaths = discovered.projects.flatMap((p) => p.watchPaths);
    this.watcherHandle = this.options.fileWatcher.watch(watchPaths, {
      debounceMs: this.options.debounceMs ?? 120,
      onChange: (changedPaths) => {
        const isProfile = (changedPath: string) =>
          this.discoveredProjects.some((p) => changedPath === path.join(p.path, PROJECT_FILE));
        const ticketPaths = changedPaths.filter((changedPath) => !isProfile(changedPath));
        const syncIsRecent = this.inFlightSync || Date.now() < this.suppressWatchUntil;
        const changed = this.discoveredProjects.filter(
          (p) =>
            !(syncIsRecent && this.lastLoadedIds.has(p.id)) &&
            ticketPaths.some((changedPath) => changedPath.startsWith(`${p.path}${path.sep}`))
        );
        if (changed.length === 0 && ticketPaths.length === changedPaths.length) return;
        for (const p of changed) this.dirtyProjectIds.add(p.id);
        void this.syncNow(false, false);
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
      ? (this.options.pollActiveMs ?? 2500)
      : (this.options.pollIdleMs ?? 10_000);

    this.pollTimer = setTimeout(async () => {
      if (this.stopped) return;
      try {
        if (
          this.mode === 'multi' &&
          Date.now() - this.lastRediscoveryAt >= REDISCOVERY_INTERVAL_MS
        ) {
          const latest = await this.options.taskSource.discoverProjects(this.folders);
          this.lastRediscoveryAt = Date.now();
          const isNewList =
            projectListKey(latest.projects) !== projectListKey(this.discoveredProjects) ||
            latest.unreadableFolders.join() !== this.unreadableFolders.join();
          if (isNewList) await this.rediscoverAndWatch();
          const hasNewCommits = await this.refreshLastCommits();
          if (isNewList || hasNewCommits) await this.syncNow(false, false);
        }

        if (this.currentSnapshot) {
          for (const p of this.currentSnapshot.projects) {
            if (p.inProgressCount > 0 || p.activeAgents.length > 0) {
              this.dirtyProjectIds.add(p.id);
            }
          }
        }
        for (const [id, failed] of this.failedReads) {
          if (failed.retryAt <= Date.now()) this.dirtyProjectIds.add(id);
        }
        if (
          this.dirtyProjectIds.size > 0 ||
          this.projectCache.size < this.discoveredProjects.length
        ) {
          await this.syncNow(false, false);
        }
      } finally {
        this.scheduleNextPoll();
      }
    }, intervalMs);
  }

  private emptySnapshot(): WorkspaceSnapshot {
    return {
      folders: this.shownFolders(),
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

function projectListKey(projects: DiscoveredProject[]): string {
  return projects.map((p) => `${p.path}>${p.worktreeOf ?? ''}>${p.hasTickets}`).join('|');
}

function computeSnapshotHash(snapshot: WorkspaceSnapshot): string {
  return JSON.stringify({
    f: snapshot.folders,
    p: snapshot.projects.map((p) => [
      p.id,
      p.totalCount,
      p.doneCount,
      p.inProgressCount,
      p.error ?? '',
      p.profile ?? p.profileError ?? '',
      p.worktreeOf ?? '',
      p.lastCommitAt ?? ''
    ]),
    i: snapshot.items.map((i) => [
      i.uid,
      i.status,
      i.statusCategory,
      i.priority,
      i.title,
      i.parentUid ?? '',
      i.assignee ?? '',
      i.updatedAt,
      i.liveAgents.map(
        (a) =>
          `${a.provider}:${a.sessionId ?? a.actorName}:${a.runState}:${a.lastHeartbeatAt ?? ''}:${a.currentAction ?? ''}`
      ),
      i.hints.isReadyFrontier,
      i.hints.isOnCriticalPath,
      i.hints.isStaleInProgress
    ]),
    e: snapshot.edges.map((e) => [e.id, e.isOnCriticalPath, Boolean(e.justUnblocked)])
  });
}

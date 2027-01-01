import { configureLoggerSink, type WorkspaceSnapshot } from '@local-project-planner/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { BeadsLiveMonitor } from '../src/index.js';
import type { LastCommitPort } from '../src/ports/last-commit-port.js';
import type { ProjectProfilePort } from '../src/ports/project-profile-port.js';
import type {
  DiscoveredProject,
  ProjectLoadResult,
  TaskSourcePort
} from '../src/ports/task-source-port.js';

const READ_AT = '2026-12-31T10:00:00Z';

function goodRead(): ProjectLoadResult {
  return {
    project: WorkspaceMother.project({ lastSyncedAt: READ_AT }),
    items: [WorkspaceMother.item({ id: 'a-1' }), WorkspaceMother.item({ id: 'a-2' })],
    edges: [],
    readyUids: new Set()
  };
}

function failedRead(): ProjectLoadResult {
  return {
    project: WorkspaceMother.project({ error: 'bd gave no answer in 15 s and was stopped' }),
    items: [],
    edges: [],
    readyUids: new Set()
  };
}

function subject(reads: ProjectLoadResult[], names = ['alpha']) {
  const loadProject = vi.fn(async (_project: DiscoveredProject) => reads.shift() ?? goodRead());
  const taskSource: TaskSourcePort = {
    kind: 'beads',
    discoverProjects: async () => ({
      mode: 'multi',
      projects: names.map((id) => ({
        id,
        name: id,
        path: `/tmp/${id}`,
        watchPaths: [],
        sourceKind: 'beads',
        hasTickets: true
      })),
      unreadableFolders: []
    }),
    loadProject
  };
  const profileSource = {
    read: vi.fn<ProjectProfilePort['read']>(async () => ({ state: 'missing' }))
  };
  const lastCommitSource = { readAll: vi.fn<LastCommitPort['readAll']>(async () => new Map()) };
  let change: (paths: string[]) => void = () => {};
  const updates: { snapshot: WorkspaceSnapshot; eventCount: number }[] = [];
  const monitor = new BeadsLiveMonitor({
    folders: ['/tmp'],
    taskSource,
    profileSource,
    lastCommitSource,
    fileWatcher: {
      watch: (_paths, { onChange }) => {
        change = onChange;
        return { close: async () => {} };
      }
    },
    agentAdapters: [],
    pollIdleMs: 1_000,
    onUpdate: (snapshot, events) => updates.push({ snapshot, eventCount: events.length })
  });
  return {
    monitor,
    loadProject,
    profileSource,
    lastCommitSource,
    updates,
    change: (paths: string[]) => change(paths)
  };
}

describe('BeadsLiveMonitor reads', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    configureLoggerSink(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps the last good tickets and the time of that read when a later read fails', async () => {
    const { monitor } = subject([goodRead(), failedRead()]);
    await monitor.start();

    const after = await monitor.syncNow(true);

    expect(after.items).toHaveLength(2);
    expect(after.projects[0]).toMatchObject({
      totalCount: 2,
      lastSyncedAt: READ_AT,
      error: 'bd gave no answer in 15 s and was stopped'
    });
    await monitor.stop();
  });

  it('reads a failed project again with a growing delay, with no file change', async () => {
    const { monitor, loadProject } = subject([failedRead(), failedRead(), goodRead()]);
    await monitor.start();
    expect(loadProject).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(4_000);
    expect(loadProject).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(loadProject).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(loadProject).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4_000);
    expect(loadProject).toHaveBeenCalledTimes(3);

    expect(monitor.getSnapshot()?.projects[0].error).toBeUndefined();
    expect(monitor.getSnapshot()?.items).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(loadProject).toHaveBeenCalledTimes(3);
    await monitor.stop();
  });

  it('does not report the first good read of a project as newly created tickets', async () => {
    const { monitor, updates } = subject([failedRead(), goodRead()]);
    await monitor.start();

    await monitor.syncNow(true);

    expect(updates.at(-1)?.snapshot.items).toHaveLength(2);
    expect(updates.map((u) => u.eventCount)).toEqual([0, 0]);
    await monitor.stop();
  });

  it('shows a working agent without reading the projects again', async () => {
    const { monitor, loadProject, updates } = subject([]);
    await monitor.start();
    loadProject.mockClear();

    monitor.recordAgentOverlay('a-1', {
      provider: 'claude',
      sessionId: 's-1',
      actorName: 'claude',
      runState: 'running'
    });
    await vi.advanceTimersByTimeAsync(1);

    const item = updates.at(-1)?.snapshot.items.find(({ id }) => id === 'a-1');
    expect(item?.liveAgents.map(({ sessionId }) => sessionId)).toEqual(['s-1']);
    expect(loadProject).not.toHaveBeenCalled();
    await monitor.stop();
  });

  it('shows an edit of project.yaml without a read of the tickets', async () => {
    const { monitor, loadProject, profileSource, updates, change } = subject([]);
    await monitor.start();
    loadProject.mockClear();
    profileSource.read.mockResolvedValue({
      state: 'good',
      profile: { name: 'Alpha', status: 'beta' }
    });

    change(['/tmp/alpha/project.yaml']);
    await vi.advanceTimersByTimeAsync(1);

    expect(updates.at(-1)?.snapshot.projects[0].profile?.status).toBe('beta');
    expect(loadProject).not.toHaveBeenCalled();
    await monitor.stop();
  });

  it('keeps the tickets of a project whose project.yaml is wrong', async () => {
    const { monitor, profileSource } = subject([]);
    profileSource.read.mockResolvedValue({ state: 'bad', error: 'status: Required' });

    const snapshot = await monitor.start();

    expect(snapshot.projects[0]).toMatchObject({ profileError: 'status: Required', totalCount: 2 });
    expect(snapshot.items).toHaveLength(2);
    await monitor.stop();
  });

  it('shows a new commit within a minute, without a read of the tickets', async () => {
    const { monitor, loadProject, lastCommitSource, updates } = subject([]);
    lastCommitSource.readAll.mockResolvedValue(
      new Map([['/tmp/alpha', '2026-12-30T10:00:00.000Z']])
    );
    const first = await monitor.start();
    expect(first.projects[0].lastCommitAt).toBe('2026-12-30T10:00:00.000Z');
    loadProject.mockClear();

    lastCommitSource.readAll.mockResolvedValue(
      new Map([['/tmp/alpha', '2026-12-31T10:00:00.000Z']])
    );
    await vi.advanceTimersByTimeAsync(62_000);

    expect(updates.at(-1)?.snapshot.projects[0].lastCommitAt).toBe('2026-12-31T10:00:00.000Z');
    expect(loadProject).not.toHaveBeenCalled();
    await monitor.stop();
  });

  it('keeps the last known commit when git gives no answer', async () => {
    const { monitor, lastCommitSource } = subject([]);
    lastCommitSource.readAll.mockResolvedValue(
      new Map([['/tmp/alpha', '2026-12-30T10:00:00.000Z']])
    );
    await monitor.start();
    lastCommitSource.readAll.mockResolvedValue(new Map());

    const after = await monitor.syncNow(true);

    expect(after.projects[0].lastCommitAt).toBe('2026-12-30T10:00:00.000Z');
    expect(after.items).toHaveLength(2);
    await monitor.stop();
  });

  it('never reads one project twice at the same time', async () => {
    const { monitor, loadProject } = subject([]);
    let running = 0;
    let most = 0;
    loadProject.mockImplementation(async () => {
      running += 1;
      most = Math.max(most, running);
      await Promise.resolve();
      running -= 1;
      return goodRead();
    });
    await monitor.start();

    await Promise.all([monitor.syncNow(), monitor.syncNow(), monitor.syncNow()]);

    expect(loadProject).toHaveBeenCalledTimes(4);
    expect(most).toBe(1);
    await monitor.stop();
  });

  it('reads every project that changed together, and not one with a longer name', async () => {
    const { monitor, loadProject, change } = subject([], ['alpha', 'alpha-two', 'beta']);
    await monitor.start();
    await vi.advanceTimersByTimeAsync(400);
    loadProject.mockClear();

    change(['/tmp/alpha-two/.beads/x', '/tmp/beta/.beads/x']);
    await vi.advanceTimersByTimeAsync(1);

    expect(loadProject.mock.calls.map(([project]) => project.id)).toEqual(['alpha-two', 'beta']);
    await monitor.stop();
  });
});

import { configureLoggerSink, type WorkspaceSnapshot } from '@beads-viz/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { BeadsLiveMonitor } from '../src/index.js';
import type { ProjectLoadResult, TaskSourcePort } from '../src/ports/task-source-port.js';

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

function subject(reads: ProjectLoadResult[]) {
  const loadProject = vi.fn(async () => reads.shift() ?? goodRead());
  const taskSource: TaskSourcePort = {
    kind: 'beads',
    discoverProjects: async () => ({
      mode: 'multi',
      projects: [
        { id: 'alpha', name: 'alpha', path: '/tmp/alpha', watchPaths: [], sourceKind: 'beads' }
      ]
    }),
    loadProject
  };
  const updates: { snapshot: WorkspaceSnapshot; eventCount: number }[] = [];
  const monitor = new BeadsLiveMonitor({
    rootPath: '/tmp',
    taskSource,
    fileWatcher: { watch: () => ({ close: async () => {} }) },
    agentAdapters: [],
    pollIdleMs: 1_000,
    onUpdate: (snapshot, events) => updates.push({ snapshot, eventCount: events.length })
  });
  return { monitor, loadProject, updates };
}

describe('BeadsLiveMonitor failed reads', () => {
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
});

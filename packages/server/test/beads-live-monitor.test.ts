import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { RealtimeTransitionEvent, WorkspaceSnapshot } from '@beads-viz/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { ChokidarFileWatcher } from '../src/adapters/file-watcher.js';
import { NodeProcessRunner } from '../src/adapters/process-runner.js';
import { BeadsCliTaskSource, BeadsLiveMonitor, YamlProfileSource } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await fs.rm(dir, { recursive: true, force: true });
  }
});

describe('BeadsLiveMonitor multi-project real-time integration', () => {
  it('discovers multiple bd projects, builds hierarchy + hints, and emits live transitions', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'beads-viz-ws-'));
    const tempHome = await fs.mkdtemp(path.join(os.tmpdir(), 'beads-viz-home-'));
    tempDirs.push(root, tempHome);

    const alphaDir = path.join(root, 'proj-alpha');
    const betaDir = path.join(root, 'proj-beta');
    await fs.mkdir(alphaDir, { recursive: true });
    await fs.mkdir(betaDir, { recursive: true });

    const runner = new NodeProcessRunner();
    const env = { ...process.env, HOME: tempHome };

    // Init two separate bd projects
    await runner.streamLines('bd', ['init', '--quiet', '--prefix', 'alpha'], {
      cwd: alphaDir,
      env,
      stdinText: 'n\n',
      onLine: () => {}
    });
    await runner.streamLines('bd', ['init', '--quiet', '--prefix', 'beta'], {
      cwd: betaDir,
      env,
      stdinText: 'n\n',
      onLine: () => {}
    });

    const mRes = await runner.exec(
      'bd',
      ['create', 'M1 Core', '--type', 'milestone', '--priority', '1', '--silent'],
      { cwd: alphaDir, env }
    );
    const mId = mRes.stdout.trim();
    const eRes = await runner.exec(
      'bd',
      ['create', 'Auth Epic', '--type', 'epic', '--parent', mId, '--priority', '1', '--silent'],
      { cwd: alphaDir, env }
    );
    const eId = eRes.stdout.trim();
    const t1Res = await runner.exec(
      'bd',
      ['create', 'Build signer', '--type', 'task', '--parent', eId, '--priority', '1', '--silent'],
      { cwd: alphaDir, env }
    );
    const t1Id = t1Res.stdout.trim();
    const t2Res = await runner.exec(
      'bd',
      [
        'create',
        'Wire login',
        '--type',
        'task',
        '--parent',
        eId,
        '--deps',
        `blocked-by:${t1Id}`,
        '--priority',
        '2',
        '--silent'
      ],
      { cwd: alphaDir, env }
    );
    const t2Id = t2Res.stdout.trim();

    await runner.exec(
      'bd',
      ['create', 'Beta bootstrap', '--type', 'task', '--priority', '2', '--silent'],
      { cwd: betaDir, env }
    );

    const observedEvents: RealtimeTransitionEvent[] = [];
    let latestSnapshot: WorkspaceSnapshot | null = null;

    const monitor = new BeadsLiveMonitor({
      folders: [root],
      taskSource: new BeadsCliTaskSource(runner, { env }),
      profileSource: new YamlProfileSource(),
      lastCommitSource: { readAll: async () => new Map() },
      fileWatcher: new ChokidarFileWatcher(),
      agentAdapters: [],
      debounceMs: 80,
      pollActiveMs: 1000,
      pollIdleMs: 5000,
      onUpdate: (snap, events) => {
        latestSnapshot = snap;
        observedEvents.push(...events);
      }
    });

    try {
      const initial = await monitor.start();
      expect(initial.mode).toBe('multi');
      expect(initial.projects.map((p) => p.name)).toEqual(['proj-alpha', 'proj-beta']);
      expect(initial.summary.criticalPathLength).toBe(2);

      const t1Initial = initial.items.find((i) => i.id === t1Id);
      const t2Initial = initial.items.find((i) => i.id === t2Id);
      expect(t1Initial?.hints.isReadyFrontier).toBe(true);
      expect(t2Initial?.statusCategory).toBe('blocked');

      // Agent starts task t1
      await runner.exec(
        'bd',
        ['update', t1Id, '--status', 'in_progress', '--assignee', 'agy-agent'],
        { cwd: alphaDir, env }
      );
      await monitor.syncNow(false);

      expect(observedEvents.some((e) => e.kind === 'task.started' && e.itemId === t1Id)).toBe(true);

      // Agent finishes task t1 -> unblocks t2
      const closeRes = await runner.exec('bd', ['close', t1Id, '--force'], { cwd: alphaDir, env });
      expect(closeRes.exitCode, closeRes.stderr).toBe(0);
      await monitor.syncNow(false);

      expect(observedEvents.some((e) => e.kind === 'task.completed' && e.itemId === t1Id)).toBe(
        true
      );
      expect(observedEvents.some((e) => e.kind === 'task.unblocked' && e.itemId === t2Id)).toBe(
        true
      );
      expect(
        latestSnapshot?.edges.some((e) => e.sourceUid.endsWith(`:${t1Id}`) && e.justUnblocked)
      ).toBe(true);
    } finally {
      await monitor.stop();
    }
  }, 45_000);
});

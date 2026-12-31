import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  emptyVisualHints,
  type WorkspaceNavigationState,
  type WorkspaceSnapshot
} from '@beads-viz/shared';
import { describe, expect, it } from 'vitest';
import type { FileWatcherPort } from '../../src/adapters/file-watcher.js';
import { startVisualizerServer, type TaskSourcePort } from '../../src/index.js';
import { buildBreadcrumbs } from '../../src/services/workspace-history-store.js';
import { type VisualizerDriver, VisualizerRobot } from './robots/visualizer-robot.js';

function createMockDriver(rootDir: string, childDir: string): VisualizerDriver {
  let currentPath = childDir;

  const makeSnap = (p: string): WorkspaceSnapshot => ({
    rootPath: p,
    mode: p === rootDir ? 'multi' : 'single',
    generatedAt: '2026-12-30T10:00:00Z',
    revision: 1,
    projects: [
      {
        id: 'alpha',
        name: 'alpha',
        path: childDir,
        sourceKind: 'beads',
        lastSyncedAt: '2026-12-30T10:00:00Z',
        totalCount: 1,
        doneCount: 0,
        inProgressCount: 0,
        readyCount: 1,
        blockedCount: 0,
        activeAgents: [],
        hasRisk: false
      }
    ],
    items: [
      {
        uid: 'alpha:a-1',
        id: 'a-1',
        projectId: 'alpha',
        projectName: 'alpha',
        projectPath: childDir,
        kind: 'task',
        title: 'Seed task',
        status: 'open',
        statusCategory: 'ready',
        priority: 1,
        labels: [],
        createdAt: '2026-12-30T10:00:00Z',
        updatedAt: '2026-12-30T10:00:00Z',
        liveAgents: [],
        hints: { ...emptyVisualHints(), isReadyFrontier: true }
      }
    ],
    edges: [],
    summary: {
      projectCount: 1,
      totalCount: 1,
      doneCount: 0,
      inProgressCount: 0,
      readyCount: 1,
      blockedCount: 0,
      criticalPathLength: 1,
      cycleCount: 0,
      staleCount: 0,
      activeAgentCount: 0
    }
  });

  const makeNav = (p: string): WorkspaceNavigationState => ({
    currentPath: p,
    parentPath: path.dirname(p) !== p ? path.dirname(p) : null,
    breadcrumbs: buildBreadcrumbs(p),
    recentPaths: [p]
  });

  return {
    async getSnapshot() {
      return { snapshot: makeSnap(currentPath), navigation: makeNav(currentPath) };
    },
    async switchWorkspace(nextPath: string) {
      currentPath = nextPath;
      return { snapshot: makeSnap(currentPath), navigation: makeNav(currentPath) };
    },
    async navigateUp() {
      currentPath = path.dirname(currentPath);
      return { snapshot: makeSnap(currentPath), navigation: makeNav(currentPath) };
    },
    async listSessions() {
      return { sessions: [], availability: { agy: true, claude: false } };
    },
    async close() {}
  };
}

async function createRealDriver(rootDir: string, childDir: string): Promise<VisualizerDriver> {
  const stateFile = path.join(rootDir, 'state.json');
  const fakeSource: TaskSourcePort = {
    kind: 'beads',
    async discoverProjects(targetPath: string) {
      const isChild = path.resolve(targetPath) === path.resolve(childDir);
      return {
        mode: isChild ? 'single' : 'multi',
        projects: [
          {
            id: 'alpha',
            name: 'alpha',
            path: childDir,
            watchPaths: [],
            sourceKind: 'beads',
            hasTickets: true
          }
        ]
      };
    },
    async loadProject(project) {
      return {
        project: {
          id: project.id,
          name: project.name,
          path: project.path,
          sourceKind: 'beads',
          lastSyncedAt: '2026-12-30T10:00:00Z',
          totalCount: 1,
          doneCount: 0,
          inProgressCount: 0,
          readyCount: 1,
          blockedCount: 0,
          activeAgents: [],
          hasRisk: false
        },
        items: [
          {
            uid: 'alpha:a-1',
            id: 'a-1',
            projectId: project.id,
            projectName: project.name,
            projectPath: project.path,
            kind: 'task',
            title: 'Seed task',
            status: 'open',
            statusCategory: 'ready',
            priority: 1,
            labels: [],
            createdAt: '2026-12-30T10:00:00Z',
            updatedAt: '2026-12-30T10:00:00Z',
            liveAgents: [],
            hints: emptyVisualHints()
          }
        ],
        edges: [],
        readyUids: new Set(['alpha:a-1'])
      };
    }
  };
  const noopWatcher: FileWatcherPort = {
    watch() {
      return { async close() {} };
    }
  };

  const server = await startVisualizerServer({
    rootPath: childDir,
    stateFilePath: stateFile,
    host: '127.0.0.1',
    port: 0,
    taskSource: fakeSource,
    fileWatcher: noopWatcher,
    agentAdapters: []
  });

  return {
    async getSnapshot() {
      const res = await fetch(`${server.url}/api/snapshot`);
      return (await res.json()) as {
        snapshot: WorkspaceSnapshot | null;
        navigation?: WorkspaceNavigationState;
      };
    },
    async switchWorkspace(nextPath: string) {
      const res = await fetch(`${server.url}/api/workspace`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rootPath: nextPath })
      });
      return (await res.json()) as {
        snapshot: WorkspaceSnapshot;
        navigation?: WorkspaceNavigationState;
      };
    },
    async navigateUp() {
      const res = await fetch(`${server.url}/api/workspace/up`, { method: 'POST', body: '{}' });
      return (await res.json()) as {
        snapshot: WorkspaceSnapshot;
        navigation?: WorkspaceNavigationState;
      };
    },
    async listSessions() {
      const res = await fetch(`${server.url}/api/sessions`);
      return (await res.json()) as {
        sessions: [];
        availability: { agy: boolean; claude: boolean };
      };
    },
    async close() {
      await server.stop();
      await fs.rm(rootDir, { recursive: true, force: true });
    }
  };
}

async function subject() {
  const mode = process.env.E2E_MODE === 'real' ? 'real' : 'mock';
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'beads-viz-e2e-'));
  const childDir = path.join(rootDir, 'alpha');
  await fs.mkdir(childDir, { recursive: true });
  const driver =
    mode === 'real'
      ? await createRealDriver(rootDir, childDir)
      : createMockDriver(rootDir, childDir);
  return {
    robot: new VisualizerRobot(driver),
    rootDir,
    childDir,
    cleanup: async () => {
      await driver.close();
      await fs.rm(rootDir, { recursive: true, force: true });
    }
  };
}

describe('Beads Visualizer dual-mode E2E scenarios', () => {
  it('switches from a single project up to its parent multi-project folder', async () => {
    const { robot, rootDir, childDir, cleanup } = await subject();
    try {
      const opened = await robot.openWorkspace(childDir);
      expect(opened.snapshot.mode).toBe('single');
      expect(opened.navigation?.parentPath).toBe(rootDir);

      const parentView = await robot.goUpToParentFolder();
      expect(parentView.snapshot.rootPath).toBe(rootDir);
      expect(parentView.snapshot.mode).toBe('multi');
    } finally {
      await cleanup();
    }
  });

  it('supports two parallel isolated instances without port or state collision', async () => {
    const [a, b] = await Promise.all([subject(), subject()]);
    try {
      const [resA, resB] = await Promise.all([
        a.robot.openWorkspace(a.childDir),
        b.robot.openWorkspace(b.childDir)
      ]);
      expect(resA.snapshot.rootPath).toBe(a.childDir);
      expect(resB.snapshot.rootPath).toBe(b.childDir);
    } finally {
      await Promise.all([a.cleanup(), b.cleanup()]);
    }
  });
});

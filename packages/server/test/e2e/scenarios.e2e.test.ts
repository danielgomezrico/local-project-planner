import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { WorkspaceSnapshot } from '@local-project-planner/shared';
import { describe, expect, it } from 'vitest';
import { WorkspaceMother } from '../../../shared/test/mothers/workspace-mother.js';
import { BeadsCliTaskSource, startVisualizerServer } from '../../src/index.js';
import { type VisualizerDriver, VisualizerRobot } from './robots/visualizer-robot.js';

const PROJECTS = { home: 'shop', work: 'api' };

function createMockDriver(root: string): VisualizerDriver {
  let folders = [path.join(root, 'home')];
  const view = (): WorkspaceSnapshot =>
    WorkspaceMother.snapshot({
      folders: folders.map((folder) => ({ path: folder, isReadable: true })),
      projects: Object.entries(PROJECTS)
        .filter(([folder]) => folders.includes(path.join(root, folder)))
        .map(([, name]) => WorkspaceMother.project({ id: name, name }))
    });
  return {
    getSnapshot: async () => ({ snapshot: view() }),
    async setFolders(next) {
      const isKnown = (folder: string) => path.basename(folder) in PROJECTS;
      if (!next.every(isKnown)) return { error: 'It is not a folder on this computer' };
      folders = next;
      return { snapshot: view() };
    },
    listSessions: async () => ({ sessions: [], availability: { agy: true, claude: false } }),
    close: async () => {}
  };
}

async function createRealDriver(root: string): Promise<VisualizerDriver> {
  const server = await startVisualizerServer({
    defaultFolder: path.join(root, 'home'),
    stateFilePath: path.join(root, 'state.json'),
    host: '127.0.0.1',
    port: 0,
    taskSource: new BeadsCliTaskSource({
      exec: async () => ({ stdout: '[]', stderr: '', exitCode: 0 }),
      streamLines: async () => ({ exitCode: 0 }),
      binaryExists: async () => true
    }),
    fileWatcher: { watch: () => ({ close: async () => {} }) },
    agentAdapters: []
  });
  const ask = async (address: string, body?: unknown) => {
    const answer = await fetch(`${server.url}${address}`, {
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {})
    });
    return answer.json();
  };
  return {
    getSnapshot: () => ask('/api/snapshot'),
    setFolders: (folders) => ask('/api/folders', { folders }),
    listSessions: () => ask('/api/sessions'),
    close: () => server.stop()
  };
}

async function subject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-e2e-'));
  for (const [folder, project] of Object.entries(PROJECTS)) {
    await fs.mkdir(path.join(root, folder, project, '.beads'), { recursive: true });
  }
  const isReal = process.env.E2E_MODE === 'real';
  const robot = new VisualizerRobot(isReal ? await createRealDriver(root) : createMockDriver(root));
  return {
    robot,
    home: path.join(root, 'home'),
    work: path.join(root, 'work'),
    gone: path.join(root, 'gone'),
    cleanup: async () => {
      await robot.teardown();
      await fs.rm(root, { recursive: true, force: true });
    }
  };
}

describe('Local Project Planner dual-mode E2E scenarios', () => {
  it('shows the projects of each folder that is set, and refuses one that does not exist', async () => {
    const { robot, home, work, gone, cleanup } = await subject();
    try {
      expect(await robot.keepProjectsIn(home, work)).toEqual({ projects: ['shop', 'api'] });
      expect(await robot.keepProjectsIn(home, gone)).toMatchObject({
        projects: null,
        error: expect.stringContaining('is not a folder')
      });
      expect(await robot.keepProjectsIn(work)).toEqual({ projects: ['api'] });
    } finally {
      await cleanup();
    }
  });

  it('supports two parallel isolated instances without port or state collision', async () => {
    const [a, b] = await Promise.all([subject(), subject()]);
    try {
      await Promise.all([a.robot.keepProjectsIn(a.work), b.robot.keepProjectsIn(b.home)]);
      const [viewA, viewB] = await Promise.all([
        a.robot.readCurrentView(),
        b.robot.readCurrentView()
      ]);
      expect(viewA.snapshot?.folders.map((folder) => folder.path)).toEqual([a.work]);
      expect(viewB.snapshot?.folders.map((folder) => folder.path)).toEqual([b.home]);
    } finally {
      await Promise.all([a.cleanup(), b.cleanup()]);
    }
  });
});

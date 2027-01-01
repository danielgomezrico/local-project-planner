import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { WorkspaceSnapshot } from '@local-project-planner/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BeadsCliTaskSource, BeadsLiveMonitor } from '../src/index.js';

const cleanups: (() => Promise<unknown>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function subject(projects: string[], folders: string[]) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-many-'));
  cleanups.push(() => fs.rm(root, { recursive: true, force: true }));
  const inRoot = (names: string[]) => names.map((name) => path.join(root, name));
  for (const project of inRoot(projects)) {
    await fs.mkdir(path.join(project, '.beads'), { recursive: true });
  }
  const exec = vi.fn(async (_bin: string, _args: string[]) => ({
    stdout: '[]',
    stderr: '',
    exitCode: 0
  }));
  const monitor = new BeadsLiveMonitor({
    folders: inRoot(folders),
    taskSource: new BeadsCliTaskSource({
      exec,
      streamLines: async () => ({ exitCode: 0 }),
      binaryExists: async () => true
    }),
    profileSource: { read: async () => ({ state: 'missing' }) },
    lastCommitSource: { readAll: async () => new Map() },
    fileWatcher: { watch: () => ({ close: async () => {} }) },
    agentAdapters: [],
    onUpdate: () => {}
  });
  cleanups.push(() => monitor.stop());
  return {
    root,
    first: await monitor.start(),
    setFolders: (names: string[]) => monitor.setFolders(inRoot(names)),
    takeReads: () => {
      const read = exec.mock.calls.map(([, args]) => path.relative(root, args[1]));
      exec.mockClear();
      return read;
    }
  };
}

const named = ({ projects }: WorkspaceSnapshot) => projects.map(({ id, name }) => [id, name]);

describe('projects in several folders', () => {
  it('lists the projects of all folders, and names the folder when two are called the same', async () => {
    const { first } = await subject(['home/shop', 'work/api', 'work/shop'], ['home', 'work']);

    expect(named(first)).toEqual([
      ['shop', 'shop'],
      ['api', 'api'],
      ['shop-work', 'shop (work)']
    ]);
    expect(first.mode).toBe('multi');
  });

  it('lists a project once when one folder is inside another, and a folder that is a project', async () => {
    const { first } = await subject(
      ['home/work/api', 'home/tea', 'solo'],
      ['home', 'home/work', 'solo']
    );

    expect(named(first).map(([, name]) => name)).toEqual(['tea', 'work/api', 'solo']);
  });

  it('reads only the projects of a folder that is added, and drops those of one that is removed', async () => {
    const { setFolders, takeReads } = await subject(['home/shop', 'work/api'], ['home']);
    expect(takeReads()).toEqual(['home/shop']);

    expect(named(await setFolders(['home', 'work'])).map(([id]) => id)).toEqual(['shop', 'api']);
    expect(takeReads()).toEqual(['work/api']);

    expect(named(await setFolders(['work'])).map(([id]) => id)).toEqual(['api']);
    expect(takeReads()).toEqual([]);
  });

  it('never shows the tickets of one project under another that takes its id', async () => {
    const { setFolders, takeReads } = await subject(['home/shop', 'work/shop'], ['home']);
    takeReads();

    const { projects } = await setFolders(['work']);

    expect(projects.map(({ path: place }) => path.basename(path.dirname(place)))).toEqual(['work']);
    expect(takeReads()).toEqual(['work/shop']);
  });

  it('says which folder cannot be read, and shows the projects of the others', async () => {
    const { first } = await subject(['home/shop'], ['gone', 'home']);

    expect(first.folders.map(({ isReadable }) => isReadable)).toEqual([false, true]);
    expect(named(first)).toEqual([['shop', 'shop']]);
  });
});

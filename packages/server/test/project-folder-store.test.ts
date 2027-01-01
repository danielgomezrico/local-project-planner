import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProjectFolderStore, type ProjectFolderStoreOptions } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function subject() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-folders-'));
  tempDirs.push(home);
  for (const name of ['projects', 'work']) await fs.mkdir(path.join(home, name));
  const open = (options: ProjectFolderStoreOptions = {}) =>
    new ProjectFolderStore({
      homeDir: home,
      stateFilePath: path.join(home, 'config', 'state.json'),
      ...options
    });
  return { home, open, projects: path.join(home, 'projects'), work: path.join(home, 'work') };
}

describe('the folders where the projects are', () => {
  it('is the folder projects of the user until another one is set', async () => {
    const { open, projects, work } = await subject();

    expect(await open().load()).toEqual([projects]);
    expect(await open({ defaultFolder: work }).load()).toEqual([work]);
  });

  it('keeps the chosen folders after a restart, each once', async () => {
    const { open, projects, work } = await subject();
    const store = open();
    await store.load();

    expect(await store.change(['~/projects', ' work ', `${work}/`])).toEqual({
      ok: true,
      folders: [projects, work]
    });
    expect(await open().load()).toEqual([projects, work]);
  });

  it('refuses a folder that does not exist, and an empty list', async () => {
    const { open, projects } = await subject();
    const store = open();
    await store.load();

    expect(await store.change([projects, '~/gone'])).toMatchObject({ ok: false });
    expect(await store.change([])).toMatchObject({ ok: false });
    expect(await open().load()).toEqual([projects]);
  });

  it('keeps a saved folder whose drive is away', async () => {
    const { open, projects, work } = await subject();
    const store = open();
    await store.load();
    await store.change([projects, work]);
    await fs.rm(work, { recursive: true });

    expect(await open().load()).toEqual([projects, work]);
    expect(await store.change([work, projects])).toMatchObject({ ok: true });
  });

  it('does not save the folder of one run', async () => {
    const { open, projects, work } = await subject();
    const store = open({ onlyFolder: work });

    expect(await store.load()).toEqual([work]);
    await store.change([work, projects]);
    expect(await open().load()).toEqual([projects]);
  });
});

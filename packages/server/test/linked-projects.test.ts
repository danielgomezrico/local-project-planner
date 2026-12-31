import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BeadsCliTaskSource } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function twoDrives(): Promise<{ root: string; drive: string }> {
  const [root, drive] = await Promise.all(
    ['root', 'drive'].map((name) => fs.mkdtemp(path.join(os.tmpdir(), `beads-viz-${name}-`)))
  );
  tempDirs.push(root, drive);
  return { root, drive };
}

async function addProject(dir: string, gitPointer?: string): Promise<void> {
  await fs.mkdir(path.join(dir, '.beads'), { recursive: true });
  if (gitPointer) await fs.writeFile(path.join(dir, '.git'), gitPointer);
}

async function subject(root: string) {
  const source = new BeadsCliTaskSource({
    exec: async () => ({ stdout: '[]', stderr: '', exitCode: 0 }),
    streamLines: async () => ({ exitCode: 0 }),
    binaryExists: async () => true
  });
  const { projects } = await source.discoverProjects(root);
  return Object.fromEntries(projects.map((p) => [p.name, p.worktreeOf ?? null]));
}

describe('projects behind a link', () => {
  it('finds a project behind a link once, and prefers its real folder', async () => {
    const { root, drive } = await twoDrives();
    await addProject(path.join(drive, 'shop'));
    await addProject(path.join(root, 'tea'));
    await fs.symlink(path.join(drive, 'shop'), path.join(root, 'shop'));
    await fs.symlink(path.join(drive, 'shop'), path.join(root, 'shop-again'));
    await fs.symlink(path.join(root, 'tea'), path.join(root, 'a-tea'));
    await fs.symlink(root, path.join(root, 'loop'));
    await fs.symlink(path.join(drive, 'gone'), path.join(root, 'broken'));

    expect(await subject(root)).toEqual({ shop: null, tea: null });
  });

  it('folds a linked worktree copy under its linked project', async () => {
    const { root, drive } = await twoDrives();
    await addProject(path.join(drive, 'shop'));
    await addProject(
      path.join(drive, 'copies', 'photos'),
      `gitdir: ${drive}/shop/.git/worktrees/photos\n`
    );
    await fs.symlink(path.join(drive, 'shop'), path.join(root, 'shop'));
    await fs.symlink(path.join(drive, 'copies'), path.join(root, 'copies'));

    expect(await subject(root)).toEqual({ shop: null, 'copies/photos': 'shop' });
  });
});

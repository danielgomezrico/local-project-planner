import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { BeadsCliTaskSource } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function subject(gitPointers: Record<string, (root: string) => string | null>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-wt-'));
  tempDirs.push(root);
  for (const [name, pointer] of Object.entries(gitPointers)) {
    await fs.mkdir(path.join(root, name, '.beads', 'embeddeddolt'), { recursive: true });
    await fs.writeFile(path.join(root, name, '.beads', 'config.yaml'), '');
    const text = pointer(root);
    if (text === null) await fs.mkdir(path.join(root, name, '.git'));
    else await fs.writeFile(path.join(root, name, '.git'), text);
  }
  const source = new BeadsCliTaskSource({
    exec: async () => ({ stdout: '[]', stderr: '', exitCode: 0 }),
    streamLines: async () => ({ exitCode: 0 }),
    binaryExists: async () => true
  });
  const { projects } = await source.discoverProjects([root]);
  return Object.fromEntries(projects.map((p) => [p.name, p.worktreeOf]));
}

describe('worktree copies of a project', () => {
  it('names the main project of each worktree and leaves other projects alone', async () => {
    const found = await subject({
      shop: () => null,
      'shop-photos': (root) => `gitdir: ${root}/shop/.git/worktrees/shop-photos\n`,
      'shop-relative': () => 'gitdir: ../shop/.git/worktrees/shop-relative\n',
      submodule: (root) => `gitdir: ${root}/shop/.git/modules/submodule\n`,
      stray: () => 'gitdir: /somewhere/else/.git/worktrees/stray\n'
    });

    expect(found).toEqual({
      shop: undefined,
      'shop-photos': 'shop',
      'shop-relative': 'shop',
      submodule: undefined,
      stray: undefined
    });
  });
});

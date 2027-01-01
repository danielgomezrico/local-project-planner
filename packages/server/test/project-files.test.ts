import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BeadsCliTaskSource, BeadsLiveMonitor, YamlProfileSource } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

async function subject(files: Record<string, string>) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-files-'));
  tempDirs.push(root);
  for (const [name, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(root, name)), { recursive: true });
    await fs.writeFile(path.join(root, name), text);
  }
  const exec = vi.fn(async (_bin: string, _args: string[]) => ({
    stdout: '[]',
    stderr: '',
    exitCode: 0
  }));
  const monitor = new BeadsLiveMonitor({
    folders: [root],
    taskSource: new BeadsCliTaskSource({
      exec,
      streamLines: async () => ({ exitCode: 0 }),
      binaryExists: async () => true
    }),
    profileSource: new YamlProfileSource(),
    lastCommitSource: { readAll: async () => new Map() },
    fileWatcher: { watch: () => ({ close: async () => {} }) },
    agentAdapters: [],
    onUpdate: () => {}
  });
  const { projects } = await monitor.start();
  await monitor.stop();
  return { root, exec, projects };
}

describe('project.yaml in the folders of a workspace', () => {
  it('lists an idea that has only project.yaml, and asks bd nothing about it', async () => {
    const { root, exec, projects } = await subject({
      'idea/project.yaml': 'name: Tea clock\nstatus: idea\n',
      'shop/.beads/config.yaml': '',
      'notes/readme.md': ''
    });

    expect(projects.map((p) => [p.name, p.profile?.name])).toEqual([
      ['idea', 'Tea clock'],
      ['shop', undefined]
    ]);
    expect(exec.mock.calls.map(([, args]) => args[1])).toEqual([path.join(root, 'shop')]);
  });

  it('gives a worktree copy the file of its main project', async () => {
    const { projects } = await subject({
      'shop/.beads/config.yaml': '',
      'shop/.git/HEAD': '',
      'shop/project.yaml': 'name: Shop\nstatus: prod\n',
      'copy/.beads/config.yaml': '',
      'copy/.git': 'gitdir: ../shop/.git/worktrees/copy\n',
      'copy/project.yaml': 'name: Shop\nstatus: idea\n'
    });

    expect(projects.map((p) => [p.name, p.profile?.status])).toEqual([
      ['copy', 'prod'],
      ['shop', 'prod']
    ]);
  });

  it('says what is wrong in a file that is not YAML', async () => {
    const { projects } = await subject({ 'shop/project.yaml': 'name: [Shop\nstatus: prod' });

    expect(projects[0].profile).toBeUndefined();
    expect(projects[0].profileError).toContain('line');
  });
});

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { WorkspaceMother } from '../../shared/test/mothers/workspace-mother.js';
import { runProjectCommand } from '../src/index.js';

const tempDirs: string[] = [];
const UNUSED_PORT = 1;

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

const workspace = WorkspaceMother.snapshot({
  projects: [
    WorkspaceMother.project({
      lastCommitAt: '2026-12-31T10:00:00.000Z',
      profile: {
        name: 'Alpha shop',
        status: 'beta',
        deployments: [{ name: 'Web', url: 'https://alpha.example' }]
      }
    }),
    WorkspaceMother.project({ id: 'copy', name: 'copy', worktreeOf: 'alpha' }),
    WorkspaceMother.project({ id: 'beta', name: 'beta' })
  ],
  items: [
    WorkspaceMother.item({ id: 'a-1', status: 'closed', statusCategory: 'done' }),
    WorkspaceMother.item({ id: 'a-2' })
  ]
});

async function subject(...args: string[]) {
  const lines: string[] = [];
  const exitCode = await runProjectCommand(args, {
    print: (line) => lines.push(line),
    port: UNUSED_PORT,
    readFolders: async () => workspace
  });
  return { exitCode, output: lines.join('\n') };
}

async function folderWith(text?: string): Promise<string> {
  const folder = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-check-'));
  tempDirs.push(folder);
  if (text) await fs.writeFile(path.join(folder, 'project.yaml'), text);
  return folder;
}

describe('the project commands', () => {
  it('prints the details and the progress of each project as JSON, without worktree copies', async () => {
    const { exitCode, output } = await subject('projects', '--json');

    expect(exitCode).toBe(0);
    expect(JSON.parse(output)).toMatchObject([
      {
        name: 'Alpha shop',
        status: 'beta',
        lastCommitAt: '2026-12-31T10:00:00.000Z',
        deployments: [{ url: 'https://alpha.example' }],
        tickets: { implemented: 1, planned: 1 },
        percentImplemented: 50,
        problems: []
      },
      { name: 'beta', percentImplemented: null, problems: ['project.yaml is missing'] }
    ]);
  });

  it('checks one project.yaml and fails with the reason', async () => {
    const good = await folderWith('name: Shop\nstatus: wip\n');
    expect(await subject('project', 'check', good)).toMatchObject({ exitCode: 0 });
    expect(await subject('project', 'check', path.join(good, 'project.yaml'))).toMatchObject({
      exitCode: 0
    });

    const bad = await subject('project', 'check', await folderWith('name: Shop\nstatus: live\n'));
    expect(bad.exitCode).toBe(1);
    expect(bad.output).toContain('status');
    const missing = await subject('project', 'check', await folderWith());
    expect(missing).toMatchObject({ exitCode: 1 });
    expect(missing.output).toContain('does not exist');
  });

  it('refuses prod when the only address is a default one of Cloudflare', async () => {
    const fileWith = (status: string, url: string) =>
      folderWith(`name: Shop\nstatus: ${status}\ndeployments:\n  - name: Web\n    url: ${url}\n`);

    const folder = await fileWith('prod', 'https://shop.someone.workers.dev');
    const refused = await subject('project', 'check', folder);
    expect(refused.exitCode).toBe(1);
    expect(refused.output).toContain(`${path.join(folder, 'project.yaml')} is wrong: status`);
    for (const [status, url] of [
      ['internal', 'https://shop.someone.workers.dev'],
      ['prod', 'https://shop.example']
    ]) {
      const accepted = await subject('project', 'check', await fileWith(status, url));
      expect(accepted).toMatchObject({ exitCode: 0 });
    }
  });

  it('accepts every sample of the guide', async () => {
    const guide = await fs.readFile(new URL('../../../docs/MANIFESTO.md', import.meta.url), 'utf8');
    const samples = [...guide.matchAll(/```yaml\n([\s\S]*?)```/g)].map(([, sample]) => sample);

    expect(samples).toHaveLength(2);
    for (const sample of samples) {
      const result = await subject('project', 'check', await folderWith(sample));
      expect(result).toMatchObject({ exitCode: 0 });
    }
  });

  it('leaves every other argument to the server', async () => {
    expect((await subject('--port', '4310')).exitCode).toBeNull();
    expect((await subject('/tmp/projects')).exitCode).toBeNull();
  });
});

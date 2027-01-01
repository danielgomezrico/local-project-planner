import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { configureLoggerSink } from '@local-project-planner/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { NodeProcessRunner } from '../src/adapters/process-runner.js';
import { GitLastCommitSource } from '../src/index.js';

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => fs.rm(dir, { recursive: true, force: true })));
});

interface Commit {
  branch: string;
  date: string;
  file: string;
  from?: string;
  merge?: string;
}

function streamOf({ branch, date, file, from, merge }: Commit) {
  const zone = /[+-]\d\d:\d\d$/.exec(date)?.[0].replace(':', '') ?? '+0000';
  return [
    `commit refs/heads/${branch}`,
    `committer dan <dan@example.com> ${Date.parse(date) / 1000} ${zone}`,
    `data ${file.length}`,
    file,
    ...(from ? [`from refs/heads/${from}`] : []),
    ...(merge ? [`merge refs/heads/${merge}`] : []),
    `M 100644 inline ${file}`,
    'data 0',
    ''
  ].join('\n');
}

async function subject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-commits-'));
  tempDirs.push(root);
  const runner = new NodeProcessRunner();
  const outside = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
  );
  const git = async (args: string[], stdinText?: string) => {
    const said: string[] = [];
    const { exitCode } = await runner.streamLines('git', ['-C', root, ...args], {
      env: { ...outside, GIT_CONFIG_GLOBAL: '/dev/null' },
      stdinText,
      onLine: () => {},
      onStderrLine: (line) => said.push(line)
    });
    if (exitCode !== 0) throw new Error(said.join('\n'));
  };
  const open = (branch: string) => git(['init', '-q', '--template=', '-b', branch]);
  const commit = (...commits: Commit[]) =>
    git(['fast-import', '--quiet'], commits.map(streamOf).join('\n'));
  const lastCommit = async (projectPath = root) =>
    (await new GitLastCommitSource(runner).readAll([projectPath])).get(projectPath);
  return { root, git, open, commit, lastCommit };
}

describe('the last commit of a project', () => {
  it('is the one of the default branch, also while a newer branch is open', async () => {
    const { open, commit, lastCommit } = await subject();
    await open('feature');
    await commit(
      { branch: 'main', file: 'a.txt', date: '2026-12-01T10:00:00-05:00' },
      { branch: 'feature', from: 'main', file: 'b.txt', date: '2026-12-20T10:00:00-05:00' }
    );
    expect(await lastCommit()).toBe('2026-12-01T15:00:00.000Z');

    await commit({
      branch: 'main',
      from: 'main^0',
      merge: 'feature^0',
      file: 'b.txt',
      date: '2026-12-21T10:00:00Z'
    });
    expect(await lastCommit()).toBe('2026-12-21T10:00:00.000Z');
  });

  it('follows the default branch of the remote before the usual names', async () => {
    const { git, open, commit, lastCommit } = await subject();
    await open('main');
    await commit(
      { branch: 'develop', file: 'a.txt', date: '2026-12-01T10:00:00Z' },
      { branch: 'main', from: 'develop', file: 'b.txt', date: '2026-12-20T10:00:00Z' }
    );
    expect(await lastCommit()).toBe('2026-12-20T10:00:00.000Z');

    await git(['update-ref', 'refs/remotes/origin/develop', 'develop']);
    await git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop']);
    expect(await lastCommit()).toBe('2026-12-01T10:00:00.000Z');
  });

  it('takes the open branch when no default branch is known', async () => {
    const { open, commit, lastCommit } = await subject();
    await open('trunk');
    await commit({ branch: 'trunk', file: 'a.txt', date: '2026-12-01T10:00:00Z' });
    expect(await lastCommit()).toBe('2026-12-01T10:00:00.000Z');
  });

  it('counts only the commits of its own folder inside a larger repository', async () => {
    const { root, open, commit, lastCommit } = await subject();
    await open('main');
    await commit(
      { branch: 'main', file: 'shop/a.txt', date: '2026-12-01T10:00:00Z' },
      { branch: 'main', file: 'other/b.txt', date: '2026-12-20T10:00:00Z' }
    );
    await fs.mkdir(path.join(root, 'shop'));

    expect(await lastCommit(path.join(root, 'shop'))).toBe('2026-12-01T10:00:00.000Z');
  });

  it('is unknown without a repository and without a commit', async () => {
    const { open, lastCommit } = await subject();
    expect(await lastCommit()).toBeNull();
    await open('main');
    expect(await lastCommit()).toBeNull();
  });

  it('is left out, not empty, when git gives no answer', async () => {
    configureLoggerSink(() => {});
    const runner = new NodeProcessRunner();
    runner.exec = async () => ({ stdout: '', stderr: 'git gave no answer', exitCode: 1 });
    expect((await new GitLastCommitSource(runner).readAll(['/tmp'])).has('/tmp')).toBe(false);
  });
});

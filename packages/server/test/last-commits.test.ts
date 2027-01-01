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

async function subject() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-commits-'));
  tempDirs.push(root);
  const runner = new NodeProcessRunner();
  const outside = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
  );
  const git = async (args: string[], date = '') => {
    const { exitCode, stderr } = await runner.exec('git', ['-C', root, ...args], {
      env: {
        ...outside,
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_AUTHOR_NAME: 'dan',
        GIT_AUTHOR_EMAIL: 'dan@example.com',
        GIT_COMMITTER_NAME: 'dan',
        GIT_COMMITTER_EMAIL: 'dan@example.com',
        GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
        GIT_COMMITTER_DATE: date
      }
    });
    if (exitCode !== 0) throw new Error(stderr);
  };
  const commit = async (file: string, date: string) => {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), date);
    await git(['add', '.']);
    await git(['commit', '-q', '-m', file], date);
  };
  const lastCommit = async (projectPath = root) =>
    (await new GitLastCommitSource(runner).readAll([projectPath])).get(projectPath);
  return { root, git, commit, lastCommit };
}

describe('the last commit of a project', () => {
  it('is the one of the default branch, also while a newer branch is open', async () => {
    const { git, commit, lastCommit } = await subject();
    await git(['init', '-q', '-b', 'main']);
    await commit('a.txt', '2026-12-01T10:00:00-05:00');
    await git(['checkout', '-q', '-b', 'feature']);
    await commit('b.txt', '2026-12-20T10:00:00-05:00');
    expect(await lastCommit()).toBe('2026-12-01T15:00:00.000Z');

    await git(['checkout', '-q', 'main']);
    await git(['merge', '-q', '--no-ff', '-m', 'merge', 'feature'], '2026-12-21T10:00:00Z');
    expect(await lastCommit()).toBe('2026-12-21T10:00:00.000Z');
  });

  it('follows the default branch of the remote before the usual names', async () => {
    const { git, commit, lastCommit } = await subject();
    await git(['init', '-q', '-b', 'develop']);
    await commit('a.txt', '2026-12-01T10:00:00Z');
    await git(['checkout', '-q', '-b', 'main']);
    await commit('b.txt', '2026-12-20T10:00:00Z');
    expect(await lastCommit()).toBe('2026-12-20T10:00:00.000Z');

    await git(['update-ref', 'refs/remotes/origin/develop', 'develop']);
    await git(['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop']);
    expect(await lastCommit()).toBe('2026-12-01T10:00:00.000Z');
  });

  it('takes the open branch when no default branch is known', async () => {
    const { git, commit, lastCommit } = await subject();
    await git(['init', '-q', '-b', 'trunk']);
    await commit('a.txt', '2026-12-01T10:00:00Z');
    expect(await lastCommit()).toBe('2026-12-01T10:00:00.000Z');
  });

  it('counts only the commits of its own folder inside a larger repository', async () => {
    const { root, git, commit, lastCommit } = await subject();
    await git(['init', '-q', '-b', 'main']);
    await commit('shop/a.txt', '2026-12-01T10:00:00Z');
    await commit('other/b.txt', '2026-12-20T10:00:00Z');

    expect(await lastCommit(path.join(root, 'shop'))).toBe('2026-12-01T10:00:00.000Z');
  });

  it('is unknown without a repository and without a commit', async () => {
    const { git, lastCommit } = await subject();
    expect(await lastCommit()).toBeNull();
    await git(['init', '-q', '-b', 'main']);
    expect(await lastCommit()).toBeNull();
  });

  it('is left out, not empty, when git gives no answer', async () => {
    configureLoggerSink(() => {});
    const runner = new NodeProcessRunner();
    runner.exec = async () => ({ stdout: '', stderr: 'git gave no answer', exitCode: 1 });
    expect((await new GitLastCommitSource(runner).readAll(['/tmp'])).has('/tmp')).toBe(false);
  });
});

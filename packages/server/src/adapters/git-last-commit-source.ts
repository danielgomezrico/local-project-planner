import fs from 'node:fs/promises';
import path from 'node:path';
import { w } from '@local-project-planner/shared';
import type { LastCommitPort } from '../ports/last-commit-port.js';
import type { ProcessRunnerPort } from './process-runner.js';
import { runWithConcurrency } from './run-with-concurrency.js';

const MAX_CONCURRENT_READS = 6;
const GIT_TIMEOUT_MS = 5_000;
const NOTHING_TO_READ = 128;
const REMOTE_DEFAULT = 'refs/remotes/origin/HEAD';
const REMOTE_BRANCHES = 'refs/remotes/origin/';
const USUAL_DEFAULTS = ['refs/heads/main', 'refs/heads/master'];

export class GitLastCommitSource implements LastCommitPort {
  constructor(private readonly runner: ProcessRunnerPort) {}

  async readAll(projectPaths: string[]): Promise<ReadonlyMap<string, string | null>> {
    const moments = new Map<string, string | null>();
    await runWithConcurrency(projectPaths, MAX_CONCURRENT_READS, async (projectPath) => {
      try {
        moments.set(projectPath, await this.read(projectPath));
      } catch (failure) {
        w(`The last commit of ${projectPath} cannot be read: ${(failure as Error).message}`);
      }
    });
    return moments;
  }

  private async read(projectPath: string): Promise<string | null> {
    const ownsRepository = await fs.stat(path.join(projectPath, '.git')).then(
      () => true,
      () => false
    );
    const branches = await this.git(projectPath, [
      'for-each-ref',
      '--format=%(refname) %(symref)',
      'refs/heads',
      REMOTE_DEFAULT
    ]);
    if (branches === null) return null;
    const moment = await this.git(projectPath, [
      'log',
      '-1',
      '--format=%cI',
      defaultBranchOf(branches),
      '--',
      ...(ownsRepository ? [] : ['.'])
    ]);
    const time = Date.parse(moment?.trim() ?? '');
    return Number.isNaN(time) ? null : new Date(time).toISOString();
  }

  private async git(projectPath: string, args: string[]): Promise<string | null> {
    const { stdout, stderr, exitCode } = await this.runner.exec(
      'git',
      ['-C', projectPath, ...args],
      { env: envWithoutGit(), timeoutMs: GIT_TIMEOUT_MS }
    );
    if (exitCode === NOTHING_TO_READ) return null;
    if (exitCode !== 0) throw new Error(stderr);
    return stdout;
  }
}

function defaultBranchOf(branches: string): string {
  const targetOf = new Map(
    branches.split('\n').map((line): [string, string] => {
      const [name, target = ''] = line.trim().split(' ');
      return [name, target];
    })
  );
  const remote = targetOf.get(REMOTE_DEFAULT);
  const local = remote?.replace(REMOTE_BRANCHES, 'refs/heads/');
  const known = [local, ...USUAL_DEFAULTS].find((name) => name && targetOf.has(name));
  return known ?? (remote || 'HEAD');
}

function envWithoutGit(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
  );
}

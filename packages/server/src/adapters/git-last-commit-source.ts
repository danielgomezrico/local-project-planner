import fs from 'node:fs/promises';
import path from 'node:path';
import { w } from '@beads-viz/shared';
import type { LastCommitPort } from '../ports/last-commit-port.js';
import type { ProcessRunnerPort } from './process-runner.js';
import { runWithConcurrency } from './run-with-concurrency.js';

const MAX_CONCURRENT_READS = 6;
const GIT_TIMEOUT_MS = 5_000;
const NOTHING_TO_READ = 128;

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
    const { stdout, stderr, exitCode } = await this.runner.exec(
      'git',
      [
        '-C',
        projectPath,
        'log',
        '-1',
        '--format=%cI',
        '--branches',
        'HEAD',
        ...(ownsRepository ? [] : ['--', '.'])
      ],
      { env: envWithoutGit(), timeoutMs: GIT_TIMEOUT_MS }
    );
    if (exitCode === NOTHING_TO_READ) return null;
    if (exitCode !== 0) throw new Error(stderr);
    const time = Date.parse(stdout.trim());
    return Number.isNaN(time) ? null : new Date(time).toISOString();
  }
}

function envWithoutGit(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))
  );
}

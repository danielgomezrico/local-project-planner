import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pick, verdict } from './pick.mjs';

const suites = process.argv.slice(2);
const only = process.env.ONLY ?? '';
const folder = mkdtempSync(path.join(tmpdir(), 'local-project-planner-tests-'));
const report = path.join(folder, 'report.json');
const files = globSync(['packages/*/test/**/*.test.ts', 'scripts/*/*.test.mjs']);

const { status } = spawnSync(
  'node_modules/.bin/vitest',
  [
    'run',
    ...pick(only, files),
    ...suites.flatMap((suite) => ['--project', suite]),
    ...(suites.includes('real') ? ['--no-file-parallelism'] : []),
    '--passWithNoTests',
    '--reporter=dot',
    '--reporter=json',
    `--outputFile=${report}`
  ],
  { stdio: 'inherit' }
);

function readCounts() {
  try {
    const { numPassedTests, numFailedTests, numFailedTestSuites } = JSON.parse(
      readFileSync(report, 'utf8')
    );
    return { passed: numPassedTests, failed: numFailedTests || numFailedTestSuites };
  } catch {
    return { passed: 0, failed: 0 };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

const { code, line } = verdict({ only, exitCode: status, ...readCounts() });
console.log(`${suites.join(' + ')}: ${line}`);
process.exitCode = code || (status ? 1 : 0);

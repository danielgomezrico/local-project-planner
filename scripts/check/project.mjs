import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const CLI = 'packages/server/dist/cli.js';
const REPEATED =
  /^(?:#+\s*(?:status|deployments?|platforms?)\b|\W*(?:status|deployed (?:at|to))\W*:)/i;
const FENCED = /^```[\s\S]*?^```/gm;

const readme = readFileSync('README.md', 'utf8').replace(FENCED, (block) =>
  block.replace(/[^\n]/g, '')
);
const problems = readme
  .split('\n')
  .flatMap((line, at) =>
    REPEATED.test(line) ? [`README.md:${at + 1}: "${line.trim()}" belongs in project.yaml`] : []
  );

const check = spawnSync(process.execPath, [CLI, 'project', 'check', '.'], { encoding: 'utf8' });
if (!existsSync(CLI)) {
  problems.push('project.yaml: was not checked, the command is not built. Run make build_server');
} else if (check.status !== 0) {
  const told = `${check.stdout}${check.stderr}`.trim().split('\n').filter(Boolean);
  problems.push(...told.map((line) => `project.yaml: ${line}`));
}

console.log(problems.join('\n') || 'project.yaml says what the project is.');
process.exitCode = problems.length ? 1 : 0;

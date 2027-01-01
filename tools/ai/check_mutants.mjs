import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { finish, listFiles } from './source.mjs';

const HOME = 'packages/shared';
const NO_RULES = ['index', 'domain', 'published-page', 'project-standard'];
const RULES = new Set(
  listFiles(
    [`${HOME}/src/*.ts`],
    NO_RULES.map((name) => `${HOME}/src/${name}.ts`)
  )
);
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: Infinity });

function changedLines() {
  const base = git('branch', '--list', 'main') ? 'main' : 'origin/main';
  const start = git('merge-base', base, 'HEAD').trim();
  const ranges = [];
  let file = '';
  const diff = git(
    'diff',
    '--unified=0',
    '--no-color',
    '--no-ext-diff',
    start,
    '--',
    `${HOME}/src`
  );
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) file = line.replace(/^\+\+\+ (?:b\/)?/, '');
    const [, from, count = '1'] = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line) ?? [];
    if (!from || !RULES.has(file) || count === '0') continue;
    ranges.push([file, Number(from), Number(from) + Number(count) - 1]);
  }
  const unknown = git('ls-files', '--others', '--exclude-standard', '--', `${HOME}/src`);
  for (const name of unknown.split('\n').filter((each) => RULES.has(each)))
    ranges.push([name, 1, readFileSync(name, 'utf8').split('\n').length]);
  return ranges.map(([name, from, to]) => `${name.slice(HOME.length + 1)}:${from}-${to}`);
}

function survivors(ranges) {
  const args = ['run', '--mutate', ranges.join(','), '--logLevel', 'error'];
  const run = spawnSync('node_modules/.bin/stryker', args, { cwd: HOME, encoding: 'utf8' });
  if (run.status !== 0) {
    process.stderr.write(run.stdout + run.stderr);
    process.exit(run.status || 2);
  }
  const { files } = JSON.parse(readFileSync(`${HOME}/.stryker/report.json`, 'utf8'));
  return Object.entries(files).flatMap(([name, { mutants }]) =>
    mutants
      .filter(({ status }) => status === 'Survived' || status === 'NoCoverage')
      .map(({ location, replacement }) => {
        const change = replacement.replace(/\s+/g, ' ');
        return `${HOME}/${name}:${location.start.line}: no test fails with: ${change}`;
      })
  );
}

const ranges = changedLines();
finish(ranges.length ? survivors(ranges) : []);

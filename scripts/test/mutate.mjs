import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';

const HOME = 'packages/shared';
const only = process.env.ONLY ? `src/${basename(process.env.ONLY)}` : '';
if (only && !existsSync(`${HOME}/${only}`)) {
  console.error(`${HOME}/${only} does not exist, so nothing was tried.`);
  process.exit(1);
}

const args = ['run', '--logLevel', 'warn', ...(only ? ['--mutate', only] : [])];
const { status } = spawnSync('node_modules/.bin/stryker', args, { cwd: HOME, stdio: 'inherit' });
if (status !== 0) process.exit(status ?? 1);

const { files } = JSON.parse(readFileSync(`${HOME}/.stryker/report.json`, 'utf8'));
const mutants = Object.entries(files).flatMap(([name, file]) =>
  file.mutants.map((mutant) => ({ name, ...mutant }))
);
if (!mutants.length) {
  console.error('Nothing in it can be broken, so nothing was tried.');
  process.exit(1);
}
const unseen = mutants.filter((each) => ['Survived', 'NoCoverage'].includes(each.status));
if (only)
  for (const { name, location, replacement } of unseen)
    console.log(`${HOME}/${name}:${location.start.line}: ${replacement.replace(/\s+/g, ' ')}`);
else console.log('ONLY="<file>" lists each break that no test sees.');
console.log(`${mutants.length} breaks, ${unseen.length} that no test sees.`);

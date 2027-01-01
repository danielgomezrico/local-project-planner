import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { privateNames } from './private-names.mjs';

const NOTHING = /^0+$/;
const MORE = 1024 ** 3;
const { found } = privateNames();
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: MORE });

const tips = readFileSync(0, 'utf8')
  .split('\n')
  .map((line) => line.split(' ')[1])
  .filter((tip) => tip && !NOTHING.test(tip));

const names = tips.flatMap((tip) =>
  found(git('log', '-p', '--format=%H %an %ae %cn %ce%n%B', tip, '--not', '--remotes=origin'))
);

if (names.length) {
  console.error(`push: the new commits hold private names: ${[...new Set(names)].join(', ')}`);
  console.error(
    'The names are in ~/.config/local-project-planner/private.json. Clean the commits.'
  );
  process.exit(1);
}

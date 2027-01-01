import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { finish, importsOf, listFiles } from './source.mjs';

const CODE = ['packages/**/*.{ts,tsx,mjs}', 'scripts/**/*.mjs', 'tools/ai/*.mjs', '*.{ts,mjs}'];
const OWN = { '@local-project-planner/shared': 'packages/shared/src/index.ts' };
const layers = JSON.parse(readFileSync('tools/ai/layers.json', 'utf8'));
const files = listFiles(CODE);
const findings = [];

const shapes = layers.map(({ files: globs }) =>
  globs.map((glob) => new RegExp(`^${glob.replaceAll('.', '\\.').replaceAll('*', '.*')}$`))
);
const layerOf = (file) =>
  layers[shapes.findIndex((list) => list.some((shape) => shape.test(file)))];

function targetOf(file, name) {
  if (OWN[name]) return OWN[name];
  if (!name.startsWith('.')) return undefined;
  const base = path.posix.join(path.posix.dirname(file), name);
  const stem = base.replace(/\.js$/, '');
  return [base, `${stem}.ts`, `${stem}.tsx`, `${stem}/index.ts`].find(
    (candidate) => existsSync(candidate) && path.posix.extname(candidate)
  );
}

const uses = new Map(
  files.map((file) => [
    file,
    importsOf(file)
      .map(({ name, line }) => ({ line, name, target: targetOf(file, name) }))
      .filter(({ name, target }) => target || name.startsWith('.'))
  ])
);

for (const file of files) {
  const layer = layerOf(file);
  if (!layer) findings.push(`${file}:1: no layer of tools/ai/layers.json has this file`);
  for (const { line, name, target } of layer ? uses.get(file) : []) {
    const other = target && layerOf(target);
    if (!target) findings.push(`${file}:${line}: ${name} does not exist`);
    if (!other || other.seen_by_all) continue;
    if (layer.may_use.includes('*') || layer.may_use.includes(other.name)) continue;
    findings.push(`${file}:${line}: ${layer.name} may not use ${other.name} (${target})`);
  }
}

const done = new Set();
function findCircle(file, way) {
  if (way.includes(file)) {
    const circle = [...way.slice(way.indexOf(file)), file].join(' -> ');
    findings.push(`${file}:1: a circle of imports: ${circle}`);
    return;
  }
  if (done.has(file)) return;
  for (const { target } of uses.get(file) ?? []) if (target) findCircle(target, [...way, file]);
  done.add(file);
}
for (const file of files) findCircle(file, []);

finish(findings);

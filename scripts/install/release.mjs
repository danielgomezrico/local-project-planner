import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import path from 'node:path';

const CLI = 'packages/server/dist/cli.js';
const [repo, share, shim] = process.argv.slice(2);
const releases = path.join(share, 'releases');
const current = path.join(share, 'current');
const id = new Date().toISOString().replace(/\D/g, '');
const next = path.join(releases, `.next-${id}`);

function fail(message) {
  console.error(`install: ${message}. The installed command did not change`);
  process.exit(1);
}

function copyParts(from, to, parts) {
  for (const part of parts) {
    const source = path.join(from, part);
    if (!existsSync(source)) fail(`${source} does not exist`);
    cpSync(source, path.join(to, part), { recursive: true });
  }
}

function folderOf(name, from) {
  for (let folder = from; folder !== path.dirname(folder); folder = path.dirname(folder)) {
    const candidate = path.join(folder, 'node_modules', name);
    if (existsSync(candidate)) return realpathSync(candidate);
  }
  return fail(`${name}, which ${from} needs, is not there`);
}

function copyPackages(from, modules, copied = new Map()) {
  const { dependencies = {} } = JSON.parse(readFileSync(path.join(from, 'package.json'), 'utf8'));
  for (const name of Object.keys(dependencies)) {
    const source = folderOf(name, from);
    if (copied.has(name)) {
      if (copied.get(name) !== source) fail(`${name} is there in two versions`);
      continue;
    }
    copied.set(name, source);
    const isOwn = name.startsWith('@local-project-planner/');
    const parts = isOwn
      ? ['package.json', 'dist']
      : readdirSync(source).filter((part) => part !== 'node_modules');
    copyParts(source, path.join(modules, name), parts);
    copyPackages(source, modules, copied);
  }
}

function replace(target, write) {
  const fresh = `${target}.next`;
  rmSync(fresh, { force: true });
  write(fresh);
  renameSync(fresh, target);
}

function writeShim(file) {
  const command = `exec "${process.execPath}" "${path.join(current, CLI)}" "$@"`;
  writeFileSync(file, `#!/bin/sh\n${command}\n`);
  chmodSync(file, 0o755);
}

process.on('exit', () => rmSync(next, { recursive: true, force: true }));
mkdirSync(next, { recursive: true });
copyParts(repo, next, [
  'packages/server/package.json',
  'packages/server/dist',
  'packages/web/dist'
]);
copyPackages(path.join(repo, 'packages/server'), path.join(next, 'node_modules'));

const trial = spawnSync(process.execPath, [path.join(next, CLI), 'project', 'check', repo], {
  encoding: 'utf8'
});
if (trial.status !== 0) fail(`the new build does not work: ${trial.stdout}${trial.stderr}`);

const before = existsSync(current) ? path.basename(readlinkSync(current)) : undefined;
renameSync(next, path.join(releases, id));
replace(current, (link) => symlinkSync(path.join('releases', id), link));
mkdirSync(path.dirname(shim), { recursive: true });
replace(shim, writeShim);
for (const name of readdirSync(releases)) {
  if (name !== id && name !== before) rmSync(path.join(releases, name), { recursive: true });
}
console.log(`Installed the command: ${shim}`);

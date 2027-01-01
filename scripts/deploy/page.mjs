import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  globSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { privateNames } from '../privacy/private-names.mjs';

const REPO = 'danielgomezrico/local-project-planner';
const BRANCH = 'gh-pages';
const URL_OF_PAGE =
  process.env.PAGE_URL ?? 'https://danielgomezrico.github.io/local-project-planner/';
const REMOTE = process.env.PAGE_REMOTE ?? `https://github.com/${REPO}.git`;
const BUILD = process.env.PAGE_BUILD ?? 'packages/web/dist-page';
const WAIT_MS = Number(process.env.PAGE_WAIT_MS ?? 5000);
const TRIES = Number(process.env.PAGE_TRIES ?? 60);
const HISTORY = 50;
const { found } = privateNames();
const PRIVATE = /\/Users\/|\.beads\/issues|\b(?:workers|pages)\.dev\b/;
const SUBJECT = /^build\(page\): (?:publish|back to) (\S+)$/;
const SIGN_IN = ['-c', 'credential.helper=', '-c', 'credential.helper=!gh auth git-credential'];

const site = mkdtempSync(path.join(tmpdir(), 'local-project-planner-page-'));
process.on('exit', () => rmSync(site, { recursive: true, force: true }));

function fail(message) {
  console.error(`deploy: ${message}`);
  process.exit(1);
}

function ask(command, ...args) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit']
  }).trim();
}

function works(command, ...args) {
  try {
    execFileSync(command, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const inSite = (...args) => ask('git', '-C', site, '-c', 'core.hooksPath=/dev/null', ...args);

function openSite() {
  inSite('init', '-q', '-b', BRANCH);
  inSite('remote', 'add', 'origin', REMOTE);
  if (!works('git', '-C', site, ...SIGN_IN, 'ls-remote', '--exit-code', 'origin', BRANCH)) return;
  inSite(...SIGN_IN, 'fetch', '-q', '--depth', String(HISTORY), 'origin', BRANCH);
  inSite('reset', '-q', '--hard', 'FETCH_HEAD');
}

function history() {
  if (!works('git', '-C', site, 'rev-parse', 'HEAD')) return [];
  return inSite('log', '--format=%H %s')
    .split('\n')
    .map((line) => ({ commit: line.slice(0, 40), subject: line.slice(41) }))
    .map(({ commit, subject }) => ({
      commit,
      version: SUBJECT.exec(subject)?.[1] ?? fail(`${BRANCH} holds something else: ${subject}`),
      isNew: subject.includes(': publish ')
    }));
}

function versionBefore(versions) {
  const at = versions.findIndex(({ version, isNew }) => isNew && version === versions[0]?.version);
  return versions.slice(at + 1).find(({ isNew }) => isNew);
}

function push(message) {
  inSite('add', '-A');
  if (works('git', '-C', site, 'diff', '--cached', '--quiet')) return;
  inSite('config', 'user.name', ask('gh', 'api', 'user', '-q', '.login'));
  const email = '"\\(.id)+\\(.login)@users.noreply.github.com"';
  inSite('config', 'user.email', ask('gh', 'api', 'user', '-q', email));
  inSite('-c', 'commit.gpgsign=false', 'commit', '-q', '-m', `build(page): ${message}`);
  inSite(...SIGN_IN, 'push', '-q', 'origin', BRANCH);
}

const clear = () => works('git', '-C', site, 'rm', '-rq', '.');
const filesOf = (folder) =>
  globSync('**/*', { cwd: folder, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(folder, path.join(entry.parentPath, entry.name)));

async function serves(name) {
  const address = new URL(name === 'index.html' ? '' : name, URL_OF_PAGE);
  address.searchParams.set('v', String(Date.now()));
  try {
    const response = await fetch(address, { headers: { 'Cache-Control': 'no-cache' } });
    const body = Buffer.from(await response.arrayBuffer());
    return response.ok && body.equals(readFileSync(path.join(site, name)));
  } catch {
    return false;
  }
}

async function isLive(tries = TRIES) {
  const names = filesOf(site).filter((name) => !name.startsWith('.git'));
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const answers = await Promise.all(names.map(serves));
    if (answers.every(Boolean)) return true;
    if (attempt < tries) await new Promise((done) => setTimeout(done, WAIT_MS));
  }
  return false;
}

async function goBack({ commit, version }) {
  clear();
  inSite('checkout', commit, '--', '.');
  push(`back to ${version}`);
  if (!(await isLive()))
    fail(`${URL_OF_PAGE} does not show ${version} yet. See make deploy_status`);
}

function checkTree() {
  if (ask('git', 'status', '--porcelain')) fail('commit your changes first');
  if (ask('git', 'branch', '--show-current') !== 'main') fail('only main is published');
  if (!works('gh', 'auth', 'status')) fail('sign in first: gh auth login');
}

function checkBuild() {
  if (!existsSync(path.join(BUILD, 'index.html'))) fail(`${BUILD} has no page`);
  const text = (name) => readFileSync(path.join(BUILD, name), 'utf8');
  if (!text('index.html').includes('Content-Security-Policy'))
    fail('the page has no content policy');
  const leaks = filesOf(BUILD).filter(
    (name) => PRIVATE.test(text(name)) || found(text(name)).length
  );
  if (leaks.length) fail(`these files hold private data: ${leaks.join(', ')}`);
}

function checkPlace() {
  if (REMOTE.startsWith('https:') && !works('gh', 'repo', 'view', REPO))
    fail(`${REPO} does not exist`);
}

async function release() {
  checkTree();
  checkBuild();
  checkPlace();
  const version = ask('git', 'rev-parse', '--short', 'HEAD');
  openSite();
  const [before] = history();
  clear();
  cpSync(BUILD, site, { recursive: true });
  writeFileSync(path.join(site, '.nojekyll'), '');
  push(`publish ${version}`);
  console.log(`Waiting until ${URL_OF_PAGE} shows ${version}`);
  if (await isLive()) return console.log(`live: ${version}`);
  if (!before) fail(`${version} does not answer, and there is no version before it`);
  await goBack(before);
  fail(`${version} did not answer, so ${before.version} is live again`);
}

async function rollback() {
  openSite();
  const target = versionBefore(history());
  if (!target) fail('there is no version before this one');
  await goBack(target);
  console.log(`live: ${target.version}`);
}

async function status() {
  openSite();
  const versions = history();
  const [newest] = versions;
  const isSame = newest && (await isLive(1));
  console.log(`${URL_OF_PAGE}\nlive: ${isSame ? newest.version : 'nothing that is known here'}`);
  for (const { version, isNew } of versions.slice(0, 5)) {
    console.log(`  ${isNew ? 'published' : 'back to'} ${version}`);
  }
  process.exitCode = isSame ? 0 : 1;
}

const orders = { release, rollback, status };
const order = orders[process.argv[2]] ?? fail('usage: page.mjs release|rollback|status');
await order();

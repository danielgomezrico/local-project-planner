import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const KEY = '0123456789abcdef0123456789abcdef';
const cleanups = [];

function git(folder, ...args) {
  const author = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'];
  return execFileSync('git', ['-C', folder, ...author, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    env: { PATH: process.env.PATH, HOME: folder }
  }).trim();
}

function listen(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler).listen(0, '127.0.0.1', () => {
      cleanups.push(() => server.close());
      resolve(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

function write(folder, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), text);
  }
}

function servedBranch(remote) {
  let seen;
  const look = () => {
    const head = readFileSync(path.join(remote, 'refs/heads/gh-pages'), 'utf8').trim();
    if (seen?.head === head) return seen;
    const names = git(remote, 'ls-tree', '-r', '--name-only', head).split('\n');
    const show = (name) =>
      execFileSync('git', ['-C', remote, 'show', `${head}:${name}`], { encoding: 'utf8' });
    const files = new Map(names.map((name) => [name, show(name)]));
    seen = {
      head,
      files,
      version: git(remote, 'log', '-1', '--format=%s', head).split(' ').at(-1)
    };
    return seen;
  };
  return { file: (name) => look().files.get(name), version: () => look().version };
}

async function subject() {
  const root = mkdtempSync(path.join(tmpdir(), 'local-project-planner-deploy-'));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  const [repo, remote, build] = ['repo', 'remote.git', 'build'].map((name) =>
    path.join(root, name)
  );
  mkdirSync(remote);
  mkdirSync(repo);
  git(remote, 'init', '-q', '--bare');
  git(repo, 'init', '-q', '-b', 'main');
  write(root, { 'bin/gh': '#!/bin/sh\necho stub\n' });
  chmodSync(path.join(root, 'bin/gh'), 0o755);

  const branch = servedBranch(remote);
  const state = { broken: '', pings: [], hasKey: true };
  const site = await listen((request, response) => {
    const name = new URL(request.url, 'http://x').pathname.replace('/shop/', '') || 'index.html';
    const body = branch.file(name);
    const isHidden = branch.version() === state.broken || (name.endsWith('.txt') && !state.hasKey);
    if (isHidden || body === undefined) response.writeHead(404).end();
    else response.end(body);
  });
  const index = await listen((request, response) => {
    let body = '';
    request.on('data', (part) => {
      body += part;
    });
    request.on('end', () => {
      state.pings.push(JSON.parse(body));
      response.writeHead(202).end();
    });
  });

  const publish = (version, files = {}) => {
    rmSync(build, { recursive: true, force: true });
    write(build, {
      'index.html': `<meta http-equiv="Content-Security-Policy"><script src="assets/index-${version}.js"></script>\n`,
      [`assets/index-${version}.js`]: `"${version}"\n`,
      'sitemap.xml': `<urlset><url><loc>${site}/shop/</loc></url></urlset>\n`,
      [`${KEY}.txt`]: `${KEY}\n`,
      ...files
    });
    write(repo, { 'page.txt': version });
    git(repo, 'add', '-A');
    git(repo, 'commit', '-q', '--allow-empty', '-m', version);
    return git(repo, 'rev-parse', '--short', 'HEAD');
  };
  const run = (script, ...args) =>
    new Promise((resolve) => {
      const child = spawn(process.execPath, [path.resolve(script), ...args], {
        cwd: repo,
        env: {
          HOME: root,
          PATH: `${path.join(root, 'bin')}:${process.env.PATH}`,
          PAGE_URL: `${site}/shop/`,
          PAGE_REMOTE: remote,
          PAGE_BUILD: build,
          PAGE_WAIT_MS: '5',
          PAGE_TRIES: '3',
          INDEXNOW_URL: `${index}/indexnow`
        }
      });
      let output = '';
      for (const stream of [child.stdout, child.stderr])
        stream.on('data', (part) => {
          output += part;
        });
      child.on('close', (code) => resolve({ code, output }));
    });
  return {
    site,
    state,
    repo,
    publish,
    page: (order) => run('scripts/deploy/page.mjs', order),
    ping: () => run('scripts/seo/ping.mjs'),
    live: async () => (await fetch(`${site}/shop/`)).text(),
    commits: () => git(remote, 'log', '--format=%s', 'gh-pages').split('\n')
  };
}

afterEach(() => {
  for (const clean of cleanups.splice(0)) clean();
});

describe('make deploy', () => {
  it('publishes the build once, and says that it is live', async () => {
    const shop = await subject();
    const version = shop.publish('one');
    const released = await shop.page('release');
    expect(released).toMatchObject({ code: 0 });
    expect(await shop.live()).toContain('index-one.js');
    expect((await shop.page('release')).code).toBe(0);
    expect(shop.commits()).toEqual([`build(page): publish ${version}`]);
  });

  it('puts the version before back when the new one does not answer', async () => {
    const shop = await subject();
    const good = shop.publish('one');
    await shop.page('release');
    shop.state.broken = shop.publish('two');
    const released = await shop.page('release');
    expect(released.code).not.toBe(0);
    expect(released.output).toContain(good);
    expect(await shop.live()).toContain('index-one.js');
  });

  it('goes back one version for each rollback, and never to the one it left', async () => {
    const shop = await subject();
    const versions = [];
    for (const name of ['one', 'two', 'three']) {
      versions.push(shop.publish(name));
      await shop.page('release');
    }
    expect((await shop.page('status')).output).toContain(`live: ${versions[2]}`);
    for (const back of [1, 0]) {
      expect((await shop.page('rollback')).code).toBe(0);
      expect((await shop.page('status')).output).toContain(`live: ${versions[back]}`);
    }
    expect((await shop.page('rollback')).code).not.toBe(0);
  });

  it('refuses data of this computer, other hosts, changes without a commit and another branch', async () => {
    const shop = await subject();
    for (const text of [
      '/Users/someone/x',
      '.beads/issues.jsonl',
      'shop.acme.app',
      'a.workers.dev'
    ]) {
      shop.publish('one', { 'assets/extra.js': text });
      const released = await shop.page('release');
      expect(released.code).not.toBe(0);
      expect(released.output).toContain('assets/extra.js');
    }
    shop.publish('one');
    writeFileSync(path.join(shop.repo, 'page.txt'), 'not saved');
    expect((await shop.page('release')).output).toContain('commit');
    git(shop.repo, 'checkout', '-q', '-f', '-b', 'trial');
    expect((await shop.page('release')).output).toContain('main');
    expect((await shop.page('status')).output).toContain('live: nothing');
  });
});

describe('make seo_ping', () => {
  it('sends each address of the live sitemap with the key', async () => {
    const shop = await subject();
    shop.publish('one');
    await shop.page('release');
    expect(await shop.ping()).toMatchObject({ code: 0 });
    expect(shop.state.pings).toEqual([
      {
        host: new URL(shop.site).host,
        key: KEY,
        keyLocation: `${shop.site}/shop/${KEY}.txt`,
        urlList: [`${shop.site}/shop/`]
      }
    ]);
  });

  it('sends nothing before the key is live, or for an address of another site', async () => {
    const shop = await subject();
    shop.publish('one');
    await shop.page('release');
    shop.state.hasKey = false;
    expect((await shop.ping()).code).not.toBe(0);
    shop.state.hasKey = true;
    const foreign = '<urlset><url><loc>https://other.example/</loc></url></urlset>';
    shop.publish('two', { 'sitemap.xml': foreign });
    await shop.page('release');
    expect((await shop.ping()).code).not.toBe(0);
    expect(shop.state.pings).toEqual([]);
  });
});

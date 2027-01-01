import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const SCRIPTS = path.resolve('scripts/install');
const COMMAND = `import { word } from '@local-project-planner/shared';
import { end } from 'ender';
console.log(word + end + process.argv.slice(2).join(' '));
process.exitCode = process.argv[4] === 'wrong' ? 1 : 0;
`;
const folders = [];

function writeAll(root, files) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), text);
  }
}

function pack(name, dependencies = {}) {
  return JSON.stringify({ name, type: 'module', main: './dist/index.js', dependencies });
}

function checkout(root) {
  writeAll(root, {
    'project.yaml': 'name: Shop\n',
    'packages/server/package.json': pack('server', {
      '@local-project-planner/shared': '*',
      ender: '1'
    }),
    'packages/server/dist/cli.js': COMMAND,
    'packages/web/dist/index.html': 'page',
    'packages/shared/package.json': pack('@local-project-planner/shared', { ender: '1' }),
    'packages/shared/dist/index.js': "export const word = 'hello';",
    'store/ender/package.json': pack('ender'),
    'store/ender/dist/index.js': "export const end = '! ';"
  });
  const link = (target, name) => {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    symlinkSync(path.join(root, target), path.join(root, name));
  };
  link('packages/shared', 'packages/server/node_modules/@local-project-planner/shared');
  link('store/ender', 'packages/server/node_modules/ender');
  link('store/ender', 'packages/shared/node_modules/ender');
}

function subject({ answers = true, address = true } = {}) {
  const root = mkdtempSync(path.join(tmpdir(), 'local-project-planner-install-'));
  folders.push(root);
  const at = (name) => path.join(root, name);
  const calls = at('calls.txt');
  checkout(at('repo'));
  writeAll(root, {
    'calls.txt': '',
    'etc/hosts': '127.0.0.1 localhost\n',
    'etc/pf.conf': 'rdr-anchor "com.apple/*"\nanchor "com.apple/*"\n',
    'home/.keep': '',
    'stubs/launchctl': `#!/bin/sh\necho "launchctl $1" >> "${calls}"\n`,
    'stubs/curl': `#!/bin/sh\necho curl >> "${calls}"\n[ -f "${at('answers')}" ]\n`,
    'stubs/sudo': `#!/bin/sh\necho "sudo $*" >> "${calls}"\nexit 1\n`,
    'stubs/sleep': '#!/bin/sh\n'
  });
  for (const name of readdirSync(at('stubs'))) chmodSync(at(`stubs/${name}`), 0o755);
  const setAnswers = (isUp) =>
    isUp ? writeFileSync(at('answers'), '') : rmSync(at('answers'), { force: true });
  setAnswers(answers);

  const run = (script, ...args) =>
    spawnSync('/bin/bash', [path.join(SCRIPTS, script), ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        HOME: at('home'),
        PATH: `${at('stubs')}:${path.join(at('repo'), 'node_modules/.bin')}:/usr/bin:/bin:/usr/sbin`,
        NODE: process.execPath,
        ETC_DIR: at('etc'),
        REPO_DIR: at('repo')
      }
    });
  if (address) {
    const rules = spawnSync('/bin/bash', [path.join(SCRIPTS, 'address.sh'), 'print'], {
      encoding: 'utf8',
      env: { PATH: '/usr/bin:/bin', ETC_DIR: at('etc') }
    });
    writeAll(root, {
      'etc/hosts': '127.0.0.1 localhost\n127.0.0.1 tasks.local\n::1 tasks.local\n',
      'etc/pf.conf':
        'rdr-anchor "com.apple/*"\nrdr-anchor "local-project-planner"\nanchor "com.apple/*"\nanchor "local-project-planner"\n',
      'etc/pf.anchors/local-project-planner': rules.stdout
    });
  }
  return {
    at,
    setAnswers,
    install: () => run('install.sh'),
    address: (order) => run('address.sh', order),
    uninstall: () => run('uninstall.sh'),
    calls: () => readFileSync(calls, 'utf8'),
    releases: () => readdirSync(at('home/.local/share/local-project-planner/releases')),
    command: (...args) =>
      spawnSync(at('home/.local/bin/local-project-planner'), args, {
        encoding: 'utf8',
        env: { PATH: '/usr/bin:/bin' }
      })
  };
}

afterEach(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

describe('make install', () => {
  it('asks no password when the address is set, and the command works without the checkout', () => {
    const machine = subject();
    const installed = machine.install();
    expect(installed).toMatchObject({ status: 0 });
    expect(machine.calls()).not.toContain('sudo');

    rmSync(machine.at('repo'), { recursive: true });
    const right = machine.command('project', 'check', 'right');
    expect(right).toMatchObject({ status: 0, stdout: 'hello! project check right\n' });
    expect(machine.command('project', 'check', 'wrong').status).toBe(1);
    const plist = readFileSync(
      machine.at('home/Library/LaunchAgents/com.local-project-planner.server.plist'),
      'utf8'
    );
    expect(plist).toContain('/current/packages/server/dist/cli.js');
    expect(plist).not.toContain(machine.at('repo'));
  });

  it('keeps the release before this one and no older one', () => {
    const machine = subject();
    const seen = [1, 2, 3].map(() => {
      expect(machine.install().status).toBe(0);
      return machine.releases();
    });
    expect(seen.map((names) => names.length)).toEqual([1, 2, 2]);
    expect(seen[2]).toEqual(expect.arrayContaining(seen[1].filter((name) => name !== seen[0][0])));
  });

  it('leaves the installed command alone when the new build does not start', () => {
    const machine = subject();
    machine.install();
    writeFileSync(machine.at('repo/packages/server/dist/cli.js'), 'throw new Error("broken")');
    expect(machine.install().status).not.toBe(0);
    expect(machine.command('project', 'check', 'right').status).toBe(0);
    expect(machine.releases()).toHaveLength(1);
  });

  it('says which command to run when the address needs a password that nobody can type', () => {
    const machine = subject({ address: false, answers: false });
    const installed = machine.install();
    expect(installed.status).not.toBe(0);
    expect(installed.stderr).toContain('sudo -v && make install');
    expect(machine.calls()).not.toMatch(/sudo (?!-n)/);
    expect(machine.command('project', 'check', 'right').status).toBe(0);
  });

  it('points at the log, and not at the password, when the server does not answer', () => {
    const installed = subject({ answers: false }).install();
    expect(installed.status).not.toBe(0);
    expect(installed.stderr).toContain('make logs_server');
  });
});

describe('the address', () => {
  it('is added once, repairs a glued line, and goes away without a trace', () => {
    const machine = subject({ address: false });
    writeFileSync(machine.at('stubs/sudo'), '#!/bin/sh\n[ "$1" = -n ] && shift\nexec "$@"\n');
    for (const name of ['dscacheutil', 'killall', 'pfctl']) {
      writeFileSync(machine.at(`stubs/${name}`), '#!/bin/sh\n');
      chmodSync(machine.at(`stubs/${name}`), 0o755);
    }
    mkdirSync(machine.at('etc/pf.anchors'));
    const filter = readFileSync(machine.at('etc/pf.conf'), 'utf8');
    writeFileSync(machine.at('etc/hosts'), '10.0.0.9 nas127.0.0.1 tasks.local');

    expect(machine.address('check').status).not.toBe(0);
    for (const _ of [1, 2]) expect(machine.address('add').status).toBe(0);
    expect(machine.address('check').status).toBe(0);
    expect(readFileSync(machine.at('etc/hosts'), 'utf8')).toBe(
      '10.0.0.9 nas\n127.0.0.1 tasks.local\n::1 tasks.local\n'
    );
    expect(
      readFileSync(machine.at('etc/pf.conf'), 'utf8').match(/^anchor "local-project-planner"/gm)
    ).toHaveLength(1);

    expect(machine.address('remove').status).toBe(0);
    expect(readFileSync(machine.at('etc/hosts'), 'utf8')).toBe('10.0.0.9 nas\n');
    expect(readFileSync(machine.at('etc/pf.conf'), 'utf8')).toBe(filter);
  });
});

describe('make uninstall', () => {
  it('removes the command, the releases and the server, and keeps the saved settings', () => {
    const machine = subject();
    machine.install();
    cpSync(machine.at('etc/hosts'), machine.at('home/.config/local-project-planner/state.json'));
    writeFileSync(machine.at('etc/hosts'), '127.0.0.1 localhost\n');
    writeFileSync(machine.at('etc/pf.conf'), 'anchor "com.apple/*"\n');
    rmSync(machine.at('etc/pf.anchors'), { recursive: true });
    expect(machine.uninstall().status).toBe(0);
    expect(existsSync(machine.at('home/.local/bin/local-project-planner'))).toBe(false);
    expect(existsSync(machine.at('home/.local/share/local-project-planner'))).toBe(false);
    expect(existsSync(machine.at('home/.config/local-project-planner/state.json'))).toBe(true);
    expect(machine.calls()).not.toContain('sudo');
  });
});

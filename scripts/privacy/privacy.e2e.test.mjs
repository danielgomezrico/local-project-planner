import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const cleanups = [];
const script = (name) => path.join(import.meta.dirname, name);

function subject(replace) {
  const root = mkdtempSync(path.join(tmpdir(), 'local-project-planner-privacy-'));
  cleanups.push(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(path.join(root, 'local-project-planner'));
  if (replace)
    writeFileSync(
      path.join(root, 'local-project-planner/private.json'),
      JSON.stringify({ replace })
    );
  const env = { PATH: process.env.PATH, HOME: root, XDG_CONFIG_HOME: root };
  const author = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'];
  const git = (...args) =>
    execFileSync('git', [...author, ...args], { cwd: root, env, encoding: 'utf8' }).trim();
  const run = (name, input) =>
    spawnSync(process.execPath, [script(name)], { cwd: root, env, input, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  return {
    clean: (text) => run('clean.mjs', text).stdout,
    save: (text, message = 'work') => {
      writeFileSync(path.join(root, 'notes.txt'), text);
      git('add', 'notes.txt');
      git('commit', '-q', '-m', message);
    },
    markPushed: () => git('update-ref', 'refs/remotes/origin/main', 'main'),
    push: () =>
      run('check-push.mjs', `refs/heads/main ${git('rev-parse', 'main')} refs/heads/main 0000\n`)
  };
}

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

describe('the private names of this computer', () => {
  it('become sample names in the saved tickets, as whole words and the longest first', () => {
    const { clean } = subject({
      secret: 'sample',
      'secret-shop': 'store',
      'me@home.example': 'me'
    });
    expect(clean('secret-shop, secret/x, secretary, me@home.example')).toBe(
      'store, sample/x, secretary, me'
    );
  });

  it('change nothing on a computer without the file', () => {
    const { clean, save, push } = subject();
    save('secret');
    expect(clean('secret')).toBe('secret');
    expect(push().status).toBe(0);
  });

  it('stop a push in a file, a message or an older commit, and not what is public already', () => {
    const repo = subject({ secret: 'sample' });
    repo.save('open');
    expect(repo.push().status).toBe(0);
    repo.save('Secret plan');
    repo.save('open again');
    expect(repo.push()).toMatchObject({ status: 1, stderr: expect.stringContaining('Secret') });
    repo.markPushed();
    expect(repo.push().status).toBe(0);
    repo.save('more', 'for secret');
    expect(repo.push().status).toBe(1);
  });
});

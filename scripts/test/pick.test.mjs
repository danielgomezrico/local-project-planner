import { describe, expect, it } from 'vitest';
import { pick, verdict } from './pick.mjs';

const FILES = ['packages/a/test/order.test.ts', 'packages/b/test/price.test.ts'];

function subject(only) {
  return pick(only, FILES);
}

describe('the tests that ONLY names', () => {
  it('are all tests without a name, a file by a part of its path, else a test by its words', () => {
    expect(subject('')).toEqual([]);
    expect(subject('price.test')).toEqual([FILES[1]]);
    expect(subject('keeps 100% (all)')).toEqual(['-t', 'keeps 100% \\(all\\)']);
  });

  it('are red when nothing ran, also when the runner says that all is fine', () => {
    const nothing = verdict({ only: 'typo', exitCode: 0, passed: 0, failed: 0 });
    expect(nothing).toMatchObject({ code: 1, line: expect.stringContaining('typo') });
    expect(verdict({ only: '', exitCode: 1, passed: 3, failed: 1 }).code).toBe(1);
    expect(verdict({ only: '', exitCode: 1, passed: 3, failed: 0 }).code).toBe(1);
    expect(verdict({ only: '', exitCode: 0, passed: 3, failed: 0 }).code).toBe(0);
  });
});

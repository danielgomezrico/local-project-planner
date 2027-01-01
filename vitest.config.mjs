import { configDefaults, defineConfig } from 'vitest/config';

const TESTS = ['packages/*/test/**/*.test.ts', 'scripts/*/*.test.mjs'];
const SCENARIOS = ['packages/*/test/e2e/*.e2e.test.ts', 'scripts/*/*.e2e.test.mjs'];
const REAL = ['packages/*/test/**/*.real.test.ts'];
const NEVER = [...configDefaults.exclude, '.worktrees/**'];

const measured = process.env.OWN_TIMES
  ? {
      setupFiles: ['tools/ai/own_time_of_file.mjs'],
      globalSetup: ['tools/ai/own_time_of_main.mjs']
    }
  : {};

const suite = (name, include, exclude = [], env = {}) => ({
  test: {
    ...measured,
    name,
    include,
    exclude: [...NEVER, ...exclude],
    env,
    ...(env.E2E_MODE ? { testTimeout: 60_000 } : { testTimeout: 30_000, hookTimeout: 30_000 })
  }
});

export default defineConfig({
  test: {
    projects: [
      suite('unit', TESTS, [...SCENARIOS, ...REAL]),
      suite('mocked', SCENARIOS, [], { E2E_MODE: 'mock' }),
      suite('real', [...SCENARIOS, ...REAL], [], { E2E_MODE: 'real' })
    ]
  }
});

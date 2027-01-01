import { appendFileSync } from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { afterAll, beforeAll, expect } from 'vitest';

let start;

beforeAll(() => {
  start = performance.eventLoopUtilization();
});

afterAll(() => {
  const { user, system } = process.threadCpuUsage();
  const { idle } = performance.eventLoopUtilization(start);
  const file = path.relative(process.cwd(), expect.getState().testPath);
  const row = {
    worker: process.env.VITEST_POOL_ID,
    file,
    seconds: (user + system) / 1e6 + idle / 1000
  };
  appendFileSync(process.env.OWN_TIMES, `${JSON.stringify(row)}\n`);
});

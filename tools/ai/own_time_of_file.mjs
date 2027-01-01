import { appendFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { afterAll } from 'vitest';

const start = performance.eventLoopUtilization();

afterAll(() => {
  const { user, system } = process.threadCpuUsage();
  const { idle } = performance.eventLoopUtilization(start);
  const row = { worker: process.env.VITEST_POOL_ID, ms: (user + system) / 1000 + idle };
  appendFileSync(process.env.OWN_TIMES, `${JSON.stringify(row)}\n`);
});

import { appendFileSync } from 'node:fs';

export function teardown() {
  const { user, system } = process.threadCpuUsage();
  const row = { seconds: (user + system) / 1e6 };
  appendFileSync(process.env.OWN_TIMES, `${JSON.stringify(row)}\n`);
}

import { appendFileSync } from 'node:fs';

export function teardown() {
  const { user, system } = process.threadCpuUsage();
  const row = { worker: 'main', ms: (user + system) / 1000 };
  appendFileSync(process.env.OWN_TIMES, `${JSON.stringify(row)}\n`);
}

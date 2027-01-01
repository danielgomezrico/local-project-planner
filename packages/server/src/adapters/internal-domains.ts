import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export async function readInternalDomains(): Promise<string[]> {
  const configRoot = process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), '.config');
  const file = path.join(configRoot, 'local-project-planner', 'private.json');
  const text = await fs.readFile(file, 'utf8').catch(() => '{}');
  const { internalDomains = [] } = JSON.parse(text) as { internalDomains?: string[] };
  return internalDomains;
}

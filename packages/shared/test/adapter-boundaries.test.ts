import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_DIRECT_IMPORTS = [
  '@xyflow/react',
  'elkjs',
  'chokidar',
  'ws',
  'yaml',
  'zod',
  'lucide-react',
  'node:child_process'
];

async function collectSourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'test') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await collectSourceFiles(full)));
    } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
      out.push(full);
    }
  }
  return out;
}

describe('Third-party adapter isolation boundary', () => {
  it('ensures third-party libraries are only imported inside */adapters/*', async () => {
    const packagesDir = path.resolve(import.meta.dirname, '../../');
    const files = await collectSourceFiles(packagesDir);
    const violations: string[] = [];

    for (const file of files) {
      const normalized = file.replace(/\\/g, '/');
      if (normalized.includes('/adapters/')) continue;
      const content = await fs.readFile(file, 'utf8');
      for (const lib of FORBIDDEN_DIRECT_IMPORTS) {
        const re = new RegExp(`from\\s+['"]${lib}(?:/[^'"]*)?['"]`);
        if (re.test(content)) {
          violations.push(`${path.relative(packagesDir, file)} imports ${lib} directly`);
        }
      }
    }

    expect(violations).toEqual([]);
  });
});

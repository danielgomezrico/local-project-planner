import fs from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import {
  FULL_PROJECT_FILE,
  PROJECT_FILE_KEYS,
  PROJECT_STATUS_MEANINGS,
  PROJECT_STATUSES,
  SMALLEST_PROJECT_FILE
} from '../src/index.js';

function subject() {
  return fs.readFile(new URL('../../../docs/CALLSIGN.md', import.meta.url), 'utf8');
}

describe('the project standard on the page', () => {
  it('has the samples, the keys and the statuses of the CALLSIGN guide, word for word', async () => {
    const guide = await subject();

    const samples = [...guide.matchAll(/```yaml\n([\s\S]*?)```/g)].map(([, sample]) => sample);
    expect(samples).toEqual([SMALLEST_PROJECT_FILE, FULL_PROJECT_FILE]);

    const keys = [...guide.matchAll(/^\| `(\w+)` \| (.+) \|$/gm)].map(([, key, write]) => [
      key,
      write
    ]);
    expect(keys).toEqual(Object.entries(PROJECT_FILE_KEYS).map(([key, { write }]) => [key, write]));

    const statuses = [...guide.matchAll(/^\d\. `(\w+)`: (.+)$/gm)].map(([, status, meaning]) => [
      status,
      meaning
    ]);
    expect(statuses).toEqual(
      PROJECT_STATUSES.map((status) => [status, PROJECT_STATUS_MEANINGS[status]])
    );
  });
});

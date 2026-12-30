import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  buildBreadcrumbs,
  WorkspaceHistoryStore
} from '../src/services/workspace-history-store.js';

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    await fs.rm(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe('WorkspaceHistoryStore', () => {
  it('persists lastRootPath, deduplicates recentPaths, and resumes last visited folder', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'beads-viz-history-'));
    const child = path.join(tmp, 'proj-a');
    await fs.mkdir(child, { recursive: true });
    tempDirs.push(tmp);

    const stateFile = path.join(tmp, 'state.json');
    const store1 = new WorkspaceHistoryStore(stateFile);
    await store1.recordVisit(tmp);
    const nav = await store1.recordVisit(child);

    expect(nav.currentPath).toBe(child);
    expect(nav.parentPath).toBe(tmp);
    expect(nav.recentPaths).toEqual([child, tmp]);
    expect(nav.breadcrumbs[nav.breadcrumbs.length - 1]).toEqual({ label: 'proj-a', path: child });

    // Reopen fresh store instance and verify it remembers the last visited directory
    const store2 = new WorkspaceHistoryStore(stateFile);
    const resumed = await store2.resolveInitialPath(undefined, '/fallback');
    expect(resumed).toBe(child);

    // Explicit path still overrides remembered path
    const explicit = await store2.resolveInitialPath(tmp, '/fallback');
    expect(explicit).toBe(tmp);
  });

  it('builds ancestor breadcrumbs up to root', () => {
    const crumbs = buildBreadcrumbs('/Users/someone/projects/app');
    expect(crumbs.map((c) => c.label)).toEqual(['/', 'Users', 'dan', 'projects', 'app']);
    expect(crumbs[3].path).toBe('/Users/someone/projects');
  });
});

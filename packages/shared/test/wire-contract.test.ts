import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { computeGraphAnalytics } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

const MAX_GZIP_BYTES_FOR_50_TASKS = 8_192;

function subject() {
  const projects = [
    WorkspaceMother.project({ id: 'api', name: 'api' }),
    WorkspaceMother.project({ id: 'web', name: 'web' })
  ];
  const items = Array.from({ length: 50 }, (_, idx) => {
    const projectId = idx < 25 ? 'api' : 'web';
    return WorkspaceMother.item({
      id: `${projectId}-${idx}`,
      projectId,
      projectName: projectId,
      title: `Work item ${idx}`
    });
  });
  const edges = items
    .slice(1)
    .filter((_, idx) => idx % 2 === 0)
    .map((item, idx) => WorkspaceMother.edge(items[idx].uid, item.uid));

  const analyzed = computeGraphAnalytics(items, edges, projects);
  return WorkspaceMother.snapshot({
    projects: analyzed.projects,
    items: analyzed.items,
    edges: analyzed.edges
  });
}

describe('wire payload contract and byte budget', () => {
  it('keeps a 50-task multi-project snapshot within its compressed wire budget', () => {
    const snapshot = subject();
    const json = JSON.stringify({ type: 'snapshot.full', snapshot, recentEvents: [] });
    const gzBytes = gzipSync(Buffer.from(json, 'utf8')).byteLength;
    expect(gzBytes).toBeLessThan(MAX_GZIP_BYTES_FOR_50_TASKS);
  });
});

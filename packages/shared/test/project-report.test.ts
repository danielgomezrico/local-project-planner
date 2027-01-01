import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { type ProjectSummary, reportProjects } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

function subject(project: Partial<ProjectSummary> = {}, items = [WorkspaceMother.item()]) {
  return reportProjects(
    WorkspaceMother.snapshot({ items, projects: [WorkspaceMother.project(project)] })
  );
}

describe('the report of all projects', () => {
  it('counts each ticket at most once, and the percentage stays between 0 and 100', () => {
    fc.assert(
      fc.property(WorkspaceMother.hierarchyArbitrary(), ({ anyLinks }) => {
        const [report] = subject({}, anyLinks.items);
        const counted = Object.values(report.tickets).reduce((sum, count) => sum + count, 0);
        expect(counted).toBeLessThanOrEqual(anyLinks.items.length);
        expect(report.percentImplemented === null).toBe(counted === 0);
        expect(report.percentImplemented ?? 0).toBeGreaterThanOrEqual(0);
        expect(report.percentImplemented ?? 0).toBeLessThanOrEqual(100);
      })
    );
  });

  it('leaves out worktrees, takes the name of the file, and names each problem', () => {
    expect(subject({ worktreeOf: 'beta' })).toEqual([]);
    const profile = WorkspaceMother.profile();
    expect(subject({ profile })).toMatchObject([{ name: 'Alpha shop', problems: [] }]);
    expect(subject({ error: 'locked' })[0].problems).toEqual([
      'project.yaml is missing',
      'tickets: locked'
    ]);
    expect(subject({ profileError: 'status: wrong' })[0].problems).toEqual([
      'project.yaml: status: wrong'
    ]);
  });
});

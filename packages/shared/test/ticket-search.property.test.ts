import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildTicketIndex, searchJumpTargets, type WorkspaceSnapshot } from '../src/index.js';
import { WorkspaceMother } from './mothers/workspace-mother.js';

function subject(snapshot: WorkspaceSnapshot, query: string, limit: number) {
  return searchJumpTargets(buildTicketIndex(snapshot), query, { currentProjectId: 'alpha', limit });
}

describe('the search for a project or a ticket', () => {
  it('finds only what has all words, in any order and any case, and no more than the limit', () => {
    const query = fc.constantFrom('card', 'DECK beta', 'beta deck', 'shop-1', 'nothing has this');
    fc.assert(
      fc.property(
        WorkspaceMother.hierarchyArbitrary(),
        query,
        fc.integer({ min: 0, max: 20 }),
        ({ anyLinks }, words, limit) => {
          const found = subject(anyLinks, words, limit);
          const has = ({ title, id }: { title: string; id: string }) =>
            words
              .toLowerCase()
              .split(' ')
              .every((word) => `${title} ${id} alpha`.toLowerCase().includes(word));
          const expected = anyLinks.items.filter(has).length;
          expect(found).toHaveLength(Math.min(limit, expected));
          expect(found.every((result) => result.kind === 'ticket' && has(result.item))).toBe(true);
        }
      )
    );
  });
});

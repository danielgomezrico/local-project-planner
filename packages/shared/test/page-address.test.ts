import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatAddress, type Page, PROJECT_VIEWS, parseAddress } from '../src/index.js';

const name = fc.string({ minLength: 1 });
const pages = fc.oneof(
  fc.constant<Page>({ name: 'home' }),
  fc.record<Page>(
    {
      name: fc.constant('project' as const),
      projectId: name,
      view: fc.constantFrom(...PROJECT_VIEWS),
      ticketUid: name
    },
    { requiredKeys: ['name', 'projectId', 'view'] }
  )
);

function subject(page: Page): Page {
  return parseAddress(formatAddress(page));
}

describe('the address of a page', () => {
  it('opens the same page again, with any sign in a name', () => {
    fc.assert(
      fc.property(pages, (page) => {
        expect(subject(page)).toEqual(page);
      })
    );
  });

  it('opens a page for any text that somebody types', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const page = parseAddress(text);
        expect(subject(page)).toEqual(page);
      })
    );
    expect(parseAddress('#project=shop&view=old')).toEqual(
      subject({ name: 'project', projectId: 'shop', view: 'overview' })
    );
  });
});

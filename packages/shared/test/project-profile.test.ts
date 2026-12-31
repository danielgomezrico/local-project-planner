import { describe, expect, it } from 'vitest';
import { checkProfile } from '../src/index.js';

function subject(change: Record<string, unknown> = {}) {
  return checkProfile({ name: 'Banjen', status: 'prod', ...change });
}

function errorOf(change: Record<string, unknown>): string {
  const read = subject(change);
  return read.state === 'bad' ? read.error : '';
}

describe('the content of project.yaml', () => {
  it('needs only a name and a status', () => {
    expect(subject()).toEqual({ state: 'good', profile: { name: 'Banjen', status: 'prod' } });
    expect(checkProfile(null).state).toBe('bad');
  });

  it('keeps several deployments and a status for each platform', () => {
    const details = {
      platforms: { android: 'prod', ios: 'wip' },
      deployments: [
        { name: 'Web', url: 'https://banjen.app', host: 'Cloudflare Workers' },
        { name: 'Local', url: 'http://tasks.local', access: 'this computer' }
      ]
    };
    expect(subject(details)).toMatchObject({ state: 'good', profile: details });
  });

  it('names the wrong part of the file', () => {
    expect(errorOf({ status: 'live' })).toContain('status');
    expect(errorOf({ platfroms: {} })).toContain('platfroms');
    expect(errorOf({ platforms: { ios: 'soon' } })).toContain('platforms.ios');
    expect(errorOf({ deployments: [{ name: 'Web' }] })).toContain('deployments.0.url');
  });

  it('refuses an address that a browser would run as code', () => {
    expect(errorOf({ links: { repo: 'javascript://x/%0aalert(1)' } })).toContain('links.repo');
    expect(errorOf({ deployments: [{ name: 'Web', url: 'data:text/html,x' }] })).toContain('url');
  });
});

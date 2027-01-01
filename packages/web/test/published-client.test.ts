import { LOCAL_SERVER_URL } from '@local-project-planner/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserRealtimeClient } from '../src/adapters/realtime-client-adapter.js';

function subject(baseUrl: string, answer: () => Promise<Response>) {
  const fetch = vi.fn((_url: string) => answer());
  vi.stubGlobal('fetch', fetch);
  return { client: new BrowserRealtimeClient(baseUrl), fetch };
}

describe('the client of the published page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the tickets from the server on this computer', async () => {
    const { client, fetch } = subject(LOCAL_SERVER_URL, async () => Response.json({}));

    await client.fetchSnapshot();

    expect(fetch.mock.calls[0][0]).toBe('http://127.0.0.1:4310/api/snapshot');
  });

  it('says how to start the local server when it does not answer', async () => {
    const { client } = subject(LOCAL_SERVER_URL, () => Promise.reject(new TypeError('failed')));

    await expect(client.fetchSnapshot()).rejects.toThrow('Start it with make run');
  });
});

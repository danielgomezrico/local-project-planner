import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { PUBLISHED_PAGE_ORIGIN } from '@local-project-planner/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { NodeHttpRealtimeServer } from '../src/adapters/http-realtime-bus.js';
import { startVisualizerServer } from '../src/index.js';
import type { AgentSessionPort } from '../src/ports/agent-session-port.js';

const stops: (() => Promise<void>)[] = [];

async function subject() {
  const server = new NodeHttpRealtimeServer({
    localDomain: 'tasks.local',
    onClientConnect: () => {},
    onApiRequest: async ({ sendJson, isLocalPage }) => {
      sendJson(200, { isLocalPage });
      return true;
    }
  });
  const { port } = await server.start('127.0.0.1', 0);
  stops.push(() => server.stop());
  return { port, own: `127.0.0.1:${port}` };
}

function get(port: number, headers: Record<string, string>) {
  return new Promise<{ status?: number; allowed?: string; body: string }>((resolve, reject) => {
    const request = http.get({ host: '127.0.0.1', port, path: '/api/snapshot', headers }, (res) => {
      let body = '';
      res.on('data', (part) => {
        body += part;
      });
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          allowed: res.headers['access-control-allow-origin'],
          body
        })
      );
    });
    request.on('error', reject);
  });
}

function connects(port: number, origin: string) {
  return new Promise<boolean>((resolve) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, { origin });
    socket.on('open', () => {
      socket.close();
      resolve(true);
    });
    socket.on('error', () => resolve(false));
  });
}

describe('who may use the local server', () => {
  afterEach(async () => {
    for (const stop of stops.splice(0)) await stop();
  });

  it('refuses another site, and a foreign name that points to this computer', async () => {
    const { port, own } = await subject();

    const refused = await Promise.all([
      get(port, { host: own, origin: 'https://evil.example' }),
      get(port, { host: own, origin: 'null' }),
      get(port, { host: own, origin: 'http://127.0.0.1:9999' }),
      get(port, { host: own, origin: `${PUBLISHED_PAGE_ORIGIN}.evil.example` }),
      get(port, { host: `evil.example:${port}`, origin: `http://evil.example:${port}` }),
      get(port, { host: `evil.example:${port}` })
    ]);

    expect(refused.map(({ status }) => status)).toEqual([403, 403, 403, 403, 403, 403]);
    expect(refused.every(({ allowed }) => allowed === undefined)).toBe(true);
  });

  it('answers its own page by address and by name, and the published page', async () => {
    const { port, own } = await subject();

    const [byAddress, byName, noOrigin, published] = await Promise.all([
      get(port, { host: own, origin: `http://${own}` }),
      get(port, { host: 'tasks.local', origin: 'http://tasks.local' }),
      get(port, { host: `[::1]:${port}` }),
      get(port, { host: own, origin: PUBLISHED_PAGE_ORIGIN })
    ]);

    expect([byAddress, byName, noOrigin].map(({ body }) => JSON.parse(body))).toEqual([
      { isLocalPage: true },
      { isLocalPage: true },
      { isLocalPage: true }
    ]);
    expect(JSON.parse(published.body)).toEqual({ isLocalPage: false });
    expect(published.allowed).toBe(PUBLISHED_PAGE_ORIGIN);
  });

  it('applies the same check to the live connection', async () => {
    const { port, own } = await subject();

    expect(await connects(port, 'https://evil.example')).toBe(false);
    expect(await connects(port, `http://${own}`)).toBe(true);
    expect(await connects(port, PUBLISHED_PAGE_ORIGIN)).toBe(true);
  });

  it('starts an agent for its own page and never for the published page', async () => {
    const rootPath = await fs.mkdtemp(path.join(os.tmpdir(), 'local-project-planner-access-'));
    const runTurn = vi.fn(async () => ({}));
    const agent = (provider: 'agy' | 'claude'): AgentSessionPort => ({
      provider,
      isAvailable: async () => true,
      listSessions: async () => [],
      getActivePresences: async () => new Map(),
      runTurn
    });
    const server = await startVisualizerServer({
      onlyFolder: rootPath,
      stateFilePath: path.join(rootPath, 'state.json'),
      port: 0,
      taskSource: {
        kind: 'beads',
        discoverProjects: async () => ({ mode: 'multi', projects: [], unreadableFolders: [] }),
        loadProject: () => Promise.reject(new Error('no projects'))
      },
      fileWatcher: { watch: () => ({ close: async () => {} }) },
      agentAdapters: [agent('agy'), agent('claude')]
    });
    stops.push(async () => {
      await server.stop();
      await fs.rm(rootPath, { recursive: true, force: true });
    });
    const send = (origin: string) =>
      fetch(`${server.url}/api/chat/turn`, {
        method: 'POST',
        headers: { origin },
        body: JSON.stringify({
          provider: 'claude',
          mode: 'execute',
          prompt: 'close it',
          selectedUids: [],
          projectIds: []
        })
      });

    expect((await send(PUBLISHED_PAGE_ORIGIN)).status).toBe(403);
    expect(runTurn).not.toHaveBeenCalled();
    expect((await send(server.url)).status).toBe(202);
    expect(runTurn).toHaveBeenCalledTimes(1);
  });
});

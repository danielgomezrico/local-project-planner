import fs from 'node:fs/promises';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { PUBLISHED_PAGE_ORIGIN, type ServerPushMessage } from '@local-project-planner/shared';
import { WebSocket, WebSocketServer } from 'ws';
import { requestAccess } from './request-access.js';

export interface RouteContext {
  method: string;
  pathname: string;
  searchParams: URLSearchParams;
  isLocalPage: boolean;
  readJsonBody: () => Promise<unknown>;
  sendJson: (status: number, payload: unknown) => void;
}

export interface HttpRealtimeServerPort {
  start(host: string, port: number): Promise<{ host: string; port: number }>;
  stop(): Promise<void>;
  broadcast(message: ServerPushMessage): void;
  clientCount(): number;
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

export class NodeHttpRealtimeServer implements HttpRealtimeServerPort {
  private server: http.Server | null = null;
  private ipv6Server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();

  constructor(
    private readonly options: {
      staticDir?: string;
      localDomain: string;
      onApiRequest: (ctx: RouteContext) => Promise<boolean>;
      onClientConnect: (send: (msg: ServerPushMessage) => void) => void;
    }
  ) {}

  async start(host: string, port: number): Promise<{ host: string; port: number }> {
    this.server = http.createServer((req, res) => {
      void this.handleHttp(req, res);
    });

    this.wss = new WebSocketServer({ noServer: true });
    this.wss.on('connection', (ws) => {
      this.clients.add(ws);
      const send = (msg: ServerPushMessage) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      };
      this.options.onClientConnect(send);
      ws.on('close', () => {
        this.clients.delete(ws);
      });
    });

    const attachUpgrade = (srv: http.Server) => {
      srv.on('upgrade', (req, socket, head) => {
        const parsed = new URL(req.url ?? '/', 'http://127.0.0.1');
        const access = requestAccess(req.headers, this.options.localDomain);
        if (parsed.pathname !== '/ws' || !this.wss || access === 'refused') {
          socket.destroy();
          return;
        }
        this.wss.handleUpgrade(req, socket, head, (ws) => {
          this.wss!.emit('connection', ws, req);
        });
      });
    };
    attachUpgrade(this.server);

    const bound = await new Promise<{ host: string; port: number }>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(port, host, () => {
        const addr = this.server!.address();
        const boundPort = typeof addr === 'object' && addr ? addr.port : port;
        resolve({ host, port: boundPort });
      });
    });

    if (host === '127.0.0.1' && bound.port > 0) {
      const v6 = http.createServer((req, res) => {
        void this.handleHttp(req, res);
      });
      attachUpgrade(v6);
      await new Promise<void>((resolve) => {
        v6.once('error', () => resolve());
        v6.listen(bound.port, '::1', () => {
          this.ipv6Server = v6;
          resolve();
        });
      });
    }

    return bound;
  }

  async stop(): Promise<void> {
    for (const client of this.clients) {
      client.close();
    }
    this.clients.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss!.close(() => resolve()));
      this.wss = null;
    }
    if (this.ipv6Server) {
      await new Promise<void>((resolve) => this.ipv6Server!.close(() => resolve()));
      this.ipv6Server = null;
    }
    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
      this.server = null;
    }
  }

  broadcast(message: ServerPushMessage): void {
    const serialized = JSON.stringify(message);
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  }

  clientCount(): number {
    return this.clients.size;
  }

  private async handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const access = requestAccess(req.headers, this.options.localDomain);
    res.setHeader('Vary', 'Origin');
    if (access === 'refused') {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('This site may not use the Local Project Planner server');
      return;
    }
    if (access === 'published') {
      res.setHeader('Access-Control-Allow-Origin', PUBLISHED_PAGE_ORIGIN);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const parsedUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    const sendJson = (status: number, payload: unknown) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(payload));
    };

    if (parsedUrl.pathname.startsWith('/api/')) {
      try {
        const handled = await this.options.onApiRequest({
          method: req.method ?? 'GET',
          pathname: parsedUrl.pathname,
          searchParams: parsedUrl.searchParams,
          isLocalPage: access === 'local',
          readJsonBody: () => readJsonBody(req),
          sendJson
        });
        if (!handled) {
          sendJson(404, { error: 'Not found' });
        }
      } catch (err) {
        sendJson(500, { error: err instanceof Error ? err.message : 'Internal server error' });
      }
      return;
    }

    if (this.options.staticDir) {
      await this.serveStatic(parsedUrl.pathname, res);
      return;
    }

    sendJson(404, { error: 'Static web bundle not built yet. Run pnpm build.' });
  }

  private async serveStatic(pathname: string, res: ServerResponse): Promise<void> {
    const staticDir = path.resolve(this.options.staticDir!);
    const safeRel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const candidate = path.resolve(staticDir, safeRel);
    const target = candidate.startsWith(staticDir) ? candidate : path.join(staticDir, 'index.html');

    try {
      const stat = await fs.stat(target);
      const filePath = stat.isFile() ? target : path.join(staticDir, 'index.html');
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
      res.end(data);
    } catch {
      try {
        const indexHtml = await fs.readFile(path.join(staticDir, 'index.html'));
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(indexHtml);
      } catch {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
      }
    }
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

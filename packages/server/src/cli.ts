#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startVisualizerServer } from './server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv: string[]): { rootPath: string; port: number; host: string } {
  let rootPath = process.cwd();
  let port = Number(process.env.PORT ?? 4310);
  let host = process.env.HOST ?? '127.0.0.1';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') {
      port = Number(argv[++i] ?? port);
    } else if (arg === '--host') {
      host = argv[++i] ?? host;
    } else if (!arg.startsWith('-')) {
      rootPath = path.resolve(arg);
    }
  }

  return { rootPath, port, host };
}

async function main() {
  const { rootPath, port, host } = parseArgs(process.argv.slice(2));
  const candidateWebDist = path.resolve(__dirname, '../../web/dist');
  const staticDir = fs.existsSync(candidateWebDist) ? candidateWebDist : undefined;

  const running = await startVisualizerServer({
    rootPath,
    host,
    port,
    staticDir
  });

  process.stdout.write(`Beads Visualizer listening on ${running.url}\nWatching: ${rootPath}\n`);

  const shutdown = async () => {
    await running.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();

#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runProjectCommand } from './project-commands.js';
import { startVisualizerServer } from './server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv: string[]): {
  rootPath: string;
  rememberLastWorkspace: boolean;
  port: number;
  host: string;
  localDomain: string | undefined;
} {
  let explicitPath: string | undefined;
  let defaultWorkspace = process.cwd();
  let port = Number(process.env.PORT ?? 4310);
  let host = process.env.HOST ?? '127.0.0.1';
  let localDomain: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' || arg === '-p') {
      port = Number(argv[++i] ?? port);
    } else if (arg === '--host') {
      host = argv[++i] ?? host;
    } else if (arg === '--domain') {
      localDomain = argv[++i];
    } else if (arg === '--default-workspace') {
      defaultWorkspace = path.resolve(argv[++i] ?? defaultWorkspace);
    } else if (!arg.startsWith('-')) {
      explicitPath = path.resolve(arg);
    }
  }

  return {
    rootPath: explicitPath ?? defaultWorkspace,
    rememberLastWorkspace: !explicitPath,
    port,
    host,
    localDomain
  };
}

async function main() {
  const exitCode = await runProjectCommand(process.argv.slice(2), {
    print: (line) => process.stdout.write(`${line}\n`),
    port: Number(process.env.PORT ?? 4310)
  });
  if (exitCode !== null) {
    process.exitCode = exitCode;
    return;
  }
  const { rootPath, rememberLastWorkspace, port, host, localDomain } = parseArgs(
    process.argv.slice(2)
  );
  const candidateWebDist = path.resolve(__dirname, '../../web/dist');
  const staticDir = fs.existsSync(candidateWebDist) ? candidateWebDist : undefined;

  const running = await startVisualizerServer({
    rootPath,
    rememberLastWorkspace,
    host,
    port,
    staticDir,
    localDomain
  });

  process.stdout.write(
    `Beads Visualizer listening on ${running.url}\nWatching: ${running.monitor.getRootPath()}\n`
  );

  const shutdown = async () => {
    await running.stop();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void main();

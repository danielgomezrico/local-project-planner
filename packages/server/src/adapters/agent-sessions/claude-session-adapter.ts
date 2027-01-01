import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { DiscoveredAgentSession, LiveAgentPresence } from '@local-project-planner/shared';
import type { AgentSessionPort, AgentTurnDispatch } from '../../ports/agent-session-port.js';
import type { ProcessRunnerPort } from '../process-runner.js';
import { parseStreamJsonLine } from './agy-session-adapter.js';

const ACTIVE_MTIME_WINDOW_MS = 25_000;
const MAX_SESSIONS = 30;
const SUMMARY_TAIL_BYTES = 256 * 1024;
const BEAD_ID_RE = /\b([a-z][a-z0-9_-]{1,12}-[a-z0-9]{2,10}(?:\.\d+)*)\b/gi;

interface SessionFile {
  id: string;
  filePath: string;
  projectPath: string;
  modifiedAt: Date;
  size: number;
}

export class ClaudeSessionAdapter implements AgentSessionPort {
  readonly provider = 'claude' as const;

  constructor(
    private readonly runner: ProcessRunnerPort,
    private readonly options: { claudeBin?: string; projectsRootDir?: string } = {}
  ) {}

  private get bin(): string {
    return this.options.claudeBin ?? process.env.CLAUDE_BIN ?? 'claude';
  }

  private get claudeProjectsDir(): string {
    return this.options.projectsRootDir ?? path.join(os.homedir(), '.claude', 'projects');
  }

  async isAvailable(): Promise<boolean> {
    return this.runner.binaryExists(this.bin);
  }

  async listSessions(workspacePaths: string[]): Promise<DiscoveredAgentSession[]> {
    const now = Date.now();
    const files = await Promise.all(workspacePaths.map((path) => this.sessionFiles(path)));
    const newest = files
      .flat()
      .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime())
      .slice(0, MAX_SESSIONS);

    return Promise.all(
      newest.map(async ({ id, filePath, projectPath, modifiedAt, size }) => ({
        id,
        provider: 'claude' as const,
        title: await readSessionSummary(filePath, size, id),
        runState:
          now - modifiedAt.getTime() < ACTIVE_MTIME_WINDOW_MS
            ? ('running' as const)
            : ('idle' as const),
        projectPath,
        updatedAt: modifiedAt.toISOString()
      }))
    );
  }

  private async sessionFiles(projectPath: string): Promise<SessionFile[]> {
    const dir = path.join(this.claudeProjectsDir, encodeClaudeProjectDir(projectPath));
    const names = await fs.readdir(dir).catch(() => []);
    const files = await Promise.all(
      names
        .filter((name) => name.endsWith('.jsonl'))
        .map(async (name): Promise<SessionFile[]> => {
          const filePath = path.join(dir, name);
          const stat = await fs.stat(filePath).catch(() => null);
          if (!stat?.isFile()) return [];
          const id = name.replace(/\.jsonl$/, '');
          return [{ id, filePath, projectPath, modifiedAt: stat.mtime, size: stat.size }];
        })
    );
    return files.flat();
  }

  async getActivePresences(workspacePaths: string[]): Promise<Map<string, LiveAgentPresence[]>> {
    const presences = new Map<string, LiveAgentPresence[]>();
    const sessions = await this.listSessions(workspacePaths);

    for (const s of sessions) {
      if (s.runState !== 'running') continue;
      const matches = s.title.match(BEAD_ID_RE) ?? [];
      for (const beadId of matches) {
        const key = beadId.toLowerCase();
        const list = presences.get(key) ?? [];
        list.push({
          provider: 'claude',
          sessionId: s.id,
          actorName: `claude:${s.id.slice(0, 6)}`,
          runState: 'running',
          currentAction: s.title,
          lastHeartbeatAt: s.updatedAt ?? new Date().toISOString()
        });
        presences.set(key, list);
      }
    }
    return presences;
  }

  async runTurn(dispatch: AgentTurnDispatch): Promise<{ sessionId?: string }> {
    const available = await this.isAvailable();
    if (!available) {
      dispatch.onChunk({
        turnId: dispatch.turnId,
        provider: 'claude',
        sessionId: dispatch.sessionId,
        kind: 'error',
        text: `Claude CLI ("${this.bin}") was not found in PATH. Install Claude Code CLI or set CLAUDE_BIN in .env.`,
        timestamp: new Date().toISOString()
      });
      return { sessionId: dispatch.sessionId };
    }

    const args: string[] = ['-p', '--output-format', 'stream-json', '--verbose'];

    if (dispatch.sessionId) {
      args.push('--resume', dispatch.sessionId);
    }
    if (dispatch.mode === 'preview') {
      args.push('--permission-mode', 'plan');
    }
    for (const dir of dispatch.addDirs) {
      args.push('--add-dir', dir);
    }

    let resolvedSessionId = dispatch.sessionId;

    dispatch.onChunk({
      turnId: dispatch.turnId,
      provider: 'claude',
      sessionId: resolvedSessionId,
      kind: 'start',
      timestamp: new Date().toISOString()
    });

    const { exitCode } = await this.runner.streamLines(this.bin, args, {
      cwd: dispatch.cwd,
      stdinText: dispatch.prompt,
      signal: dispatch.signal,
      onLine: (line) => {
        const parsed = parseStreamJsonLine(line);
        if (parsed.sessionId) resolvedSessionId = parsed.sessionId;

        if (parsed.toolName) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'claude',
            sessionId: resolvedSessionId,
            kind: 'tool',
            toolName: parsed.toolName,
            text: parsed.text,
            timestamp: new Date().toISOString()
          });
          for (const m of (parsed.text ?? '').matchAll(BEAD_ID_RE)) {
            dispatch.onBeadMention?.(m[1].toLowerCase(), parsed.toolName);
          }
          return;
        }

        if (parsed.text) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'claude',
            sessionId: resolvedSessionId,
            kind: 'delta',
            text: parsed.text,
            timestamp: new Date().toISOString()
          });
          for (const m of parsed.text.matchAll(BEAD_ID_RE)) {
            dispatch.onBeadMention?.(m[1].toLowerCase(), 'updating tasks');
          }
        }
      },
      onStderrLine: (line) => {
        if (line.trim()) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'claude',
            sessionId: resolvedSessionId,
            kind: 'delta',
            text: `[stderr] ${line}\n`,
            timestamp: new Date().toISOString()
          });
        }
      }
    });

    dispatch.onChunk({
      turnId: dispatch.turnId,
      provider: 'claude',
      sessionId: resolvedSessionId,
      kind: exitCode === 0 ? 'done' : 'error',
      text: exitCode === 0 ? undefined : `claude exited with code ${exitCode}`,
      timestamp: new Date().toISOString()
    });

    return { sessionId: resolvedSessionId };
  }
}

function encodeClaudeProjectDir(absPath: string): string {
  return path.resolve(absPath).replace(/[/\\]/g, '-');
}

async function readTail(filePath: string, size: number): Promise<string> {
  const length = Math.min(size, SUMMARY_TAIL_BYTES);
  const file = await fs.open(filePath, 'r');
  try {
    const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, size - length);
    return buffer.toString('utf8', 0, bytesRead);
  } finally {
    await file.close();
  }
}

async function readSessionSummary(
  filePath: string,
  size: number,
  fallbackId: string
): Promise<string> {
  try {
    const content = await readTail(filePath, size);
    const lines = content.split('\n').filter(Boolean);
    for (let i = lines.length - 1; i >= Math.max(0, lines.length - 12); i--) {
      try {
        const obj = JSON.parse(lines[i]) as {
          summary?: string;
          message?: { content?: string | Array<{ text?: string }> };
        };
        if (typeof obj.summary === 'string' && obj.summary.trim()) {
          return obj.summary.trim().slice(0, 90);
        }
        if (typeof obj.message?.content === 'string' && obj.message.content.trim()) {
          return obj.message.content.trim().slice(0, 90);
        }
      } catch {}
    }
  } catch {}
  return `Claude ${fallbackId.slice(0, 8)}`;
}

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ChatStreamChunk } from '@beads-viz/shared';
import { describe, expect, it } from 'vitest';
import type {
  ExecResult,
  ProcessRunnerPort,
  StreamProcessOptions
} from '../src/adapters/process-runner.js';
import { AgySessionAdapter, ClaudeSessionAdapter, parseStreamJsonLine } from '../src/index.js';

class FakeRunner implements ProcessRunnerPort {
  public lastCommand = '';
  public lastArgs: string[] = [];
  constructor(
    private readonly lines: string[],
    private readonly binaryPresent = true
  ) {}

  async exec(): Promise<ExecResult> {
    return { stdout: '', stderr: '', exitCode: 0 };
  }

  async streamLines(
    command: string,
    args: string[],
    options: StreamProcessOptions
  ): Promise<{ exitCode: number }> {
    this.lastCommand = command;
    this.lastArgs = args;
    for (const line of this.lines) {
      options.onLine(line);
    }
    return { exitCode: 0 };
  }

  async binaryExists(): Promise<boolean> {
    return this.binaryPresent;
  }
}

describe('AgentSession adapters', () => {
  it('parses stream-json lines and attributes bead IDs for AGY turns', async () => {
    const runner = new FakeRunner([
      JSON.stringify({
        session_id: 'conv-123',
        type: 'tool_use',
        name: 'run_command',
        input: { cmd: 'bd update alpha-a1 --status in_progress' }
      }),
      JSON.stringify({ session_id: 'conv-123', delta: 'Updated alpha-a1 and unblocked alpha-a2.' })
    ]);
    const adapter = new AgySessionAdapter(runner, { agyBin: 'agy' });

    const chunks: ChatStreamChunk[] = [];
    const mentions: Array<{ beadId: string; action: string }> = [];

    const result = await adapter.runTurn({
      turnId: 't-1',
      sessionId: 'conv-000',
      prompt: 'Start alpha-a1',
      cwd: '/tmp/alpha',
      addDirs: ['/tmp/alpha'],
      mode: 'execute',
      onChunk: (c) => chunks.push(c),
      onBeadMention: (beadId, action) => mentions.push({ beadId, action })
    });

    expect(result.sessionId).toBe('conv-123');
    expect(runner.lastCommand).toBe('agy');
    expect(runner.lastArgs).toContain('--conversation');
    expect(runner.lastArgs).toContain('conv-000');
    expect(runner.lastArgs).toContain('--add-dir');
    expect(chunks.map((c) => c.kind)).toEqual(['start', 'tool', 'delta', 'done']);
    expect(mentions.some((m) => m.beadId === 'alpha-a1' && m.action === 'run_command')).toBe(true);
    expect(mentions.some((m) => m.beadId === 'alpha-a2')).toBe(true);
  });

  it('reports helpful error chunk when claude binary is missing', async () => {
    const runner = new FakeRunner([], false);
    const adapter = new ClaudeSessionAdapter(runner, { claudeBin: 'claude' });
    const chunks: ChatStreamChunk[] = [];

    await adapter.runTurn({
      turnId: 't-2',
      prompt: 'Plan tasks',
      cwd: '/tmp/alpha',
      addDirs: ['/tmp/alpha'],
      mode: 'preview',
      onChunk: (c) => chunks.push(c)
    });

    expect(chunks).toHaveLength(1);
    expect(chunks[0].kind).toBe('error');
    expect(chunks[0].text).toContain('not found in PATH');
  });

  it('parses Claude message content blocks cleanly', () => {
    const parsed = parseStreamJsonLine(
      JSON.stringify({
        session_id: 'cl-99',
        message: { content: [{ type: 'text', text: 'Closed bd-99' }] }
      })
    );
    expect(parsed.sessionId).toBe('cl-99');
    expect(parsed.text).toBe('Closed bd-99');
  });

  it('lists the newest Claude sessions and reads only the end of a long transcript', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'beads-viz-claude-'));
    const dir = path.join(root, '-tmp-alpha');
    await fs.mkdir(dir);
    const writeSession = async (id: string, minutesAgo: number, lines: string[]) => {
      const file = path.join(dir, `${id}.jsonl`);
      await fs.writeFile(file, lines.join('\n'));
      const time = new Date(Date.now() - minutesAgo * 60_000);
      await fs.utimes(file, time, time);
    };
    const early = JSON.stringify({ summary: 'An early title' });
    const filler = Array.from({ length: 11 }, () => JSON.stringify({ noise: 'x'.repeat(30_000) }));
    await writeSession('long', 0, [early, ...filler]);
    await writeSession('short', 5, [JSON.stringify({ summary: 'Work on alpha-a1' })]);
    await Promise.all(
      Array.from({ length: 40 }, (_, n) => writeSession(`old-${n}`, 100 + n, ['{}']))
    );
    const adapter = new ClaudeSessionAdapter(new FakeRunner([]), { projectsRootDir: root });

    const sessions = await adapter.listSessions(['/tmp/alpha', '/tmp/no-sessions']);

    await fs.rm(root, { recursive: true, force: true });
    expect(sessions).toHaveLength(30);
    expect(sessions.slice(0, 3).map((s) => [s.id, s.title, s.runState])).toEqual([
      ['long', 'Claude long', 'running'],
      ['short', 'Work on alpha-a1', 'idle'],
      ['old-0', 'Claude old-0', 'idle']
    ]);
  });
});

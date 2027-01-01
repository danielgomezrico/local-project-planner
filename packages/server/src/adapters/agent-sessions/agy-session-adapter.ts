import type { DiscoveredAgentSession, LiveAgentPresence } from '@local-project-planner/shared';
import type { AgentSessionPort, AgentTurnDispatch } from '../../ports/agent-session-port.js';
import type { ProcessRunnerPort } from '../process-runner.js';

interface ConversationServiceRow {
  id: string;
  annotations?: { title?: string; archived?: boolean };
  state?: { summary?: string; runState?: string; updateTime?: string };
}

const BEAD_ID_RE = /\b([a-z][a-z0-9_-]{1,12}-[a-z0-9]{2,10}(?:\.\d+)*)\b/gi;

export class AgySessionAdapter implements AgentSessionPort {
  readonly provider = 'agy' as const;

  constructor(
    private readonly runner: ProcessRunnerPort,
    private readonly options: { agyBin?: string; lsAddress?: string; csrfToken?: string } = {}
  ) {}

  private get bin(): string {
    return this.options.agyBin ?? process.env.AGY_BIN ?? 'agy';
  }

  private get lsAddress(): string | undefined {
    return this.options.lsAddress ?? process.env.ANTIGRAVITY_LS_ADDRESS;
  }

  private get csrfToken(): string | undefined {
    return this.options.csrfToken ?? process.env.ANTIGRAVITY_CSRF_TOKEN;
  }

  async isAvailable(): Promise<boolean> {
    if (this.lsAddress && this.csrfToken) return true;
    return this.runner.binaryExists(this.bin);
  }

  async listSessions(_workspacePaths: string[]): Promise<DiscoveredAgentSession[]> {
    const viaApi = await this.listViaConversationService();
    if (viaApi !== null) return viaApi;

    const res = await this.runner.exec(
      this.bin,
      ['conversations', 'list', '--limit', '20', '--sort', 'age'],
      {
        timeoutMs: 5000
      }
    );
    if (res.exitCode !== 0) return [];

    const sessions: DiscoveredAgentSession[] = [];
    for (const line of res.stdout.split('\n')) {
      const match = line.match(
        /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i
      );
      if (!match) continue;
      const id = match[1];
      const title = line.replace(id, '').trim().slice(0, 80) || `AGY ${id.slice(0, 8)}`;
      sessions.push({
        id,
        provider: 'agy',
        title,
        runState: 'idle'
      });
    }
    return sessions;
  }

  async getActivePresences(_workspacePaths: string[]): Promise<Map<string, LiveAgentPresence[]>> {
    const presences = new Map<string, LiveAgentPresence[]>();
    const sessions = await this.listViaConversationService();
    if (!sessions) return presences;

    for (const s of sessions) {
      if (s.runState !== 'running') continue;
      const matches = s.title.match(BEAD_ID_RE) ?? [];
      for (const beadId of matches) {
        const list = presences.get(beadId.toLowerCase()) ?? [];
        list.push({
          provider: 'agy',
          sessionId: s.id,
          actorName: `agy:${s.id.slice(0, 6)}`,
          runState: 'running',
          currentAction: s.title,
          lastHeartbeatAt: s.updatedAt ?? new Date().toISOString()
        });
        presences.set(beadId.toLowerCase(), list);
      }
    }
    return presences;
  }

  async runTurn(dispatch: AgentTurnDispatch): Promise<{ sessionId?: string }> {
    const args: string[] = [
      '-p',
      '--output-format',
      'stream-json',
      '--input-format',
      'stream-json'
    ];

    if (dispatch.sessionId) {
      args.push('--conversation', dispatch.sessionId);
    }
    if (dispatch.mode === 'preview') {
      args.push('--mode', 'plan');
    } else {
      args.push('--mode', 'accept-edits');
    }
    for (const dir of dispatch.addDirs) {
      args.push('--add-dir', dir);
    }

    let resolvedSessionId = dispatch.sessionId;

    dispatch.onChunk({
      turnId: dispatch.turnId,
      provider: 'agy',
      sessionId: resolvedSessionId,
      kind: 'start',
      timestamp: new Date().toISOString()
    });

    const ndjsonInput = `${JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: dispatch.prompt }] } })}\n`;

    const { exitCode } = await this.runner.streamLines(this.bin, args, {
      cwd: dispatch.cwd,
      stdinText: ndjsonInput,
      signal: dispatch.signal,
      onLine: (line) => {
        const parsed = parseStreamJsonLine(line);
        if (parsed.sessionId) resolvedSessionId = parsed.sessionId;

        if (parsed.toolName) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'agy',
            sessionId: resolvedSessionId,
            kind: 'tool',
            toolName: parsed.toolName,
            text: parsed.text,
            timestamp: new Date().toISOString()
          });
          notifyBeadMentions(
            parsed.text ?? parsed.toolName,
            parsed.toolName,
            dispatch.onBeadMention
          );
          return;
        }

        if (parsed.text) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'agy',
            sessionId: resolvedSessionId,
            kind: 'delta',
            text: parsed.text,
            timestamp: new Date().toISOString()
          });
          notifyBeadMentions(parsed.text, 'updating tasks', dispatch.onBeadMention);
        }
      },
      onStderrLine: (line) => {
        if (line.trim()) {
          dispatch.onChunk({
            turnId: dispatch.turnId,
            provider: 'agy',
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
      provider: 'agy',
      sessionId: resolvedSessionId,
      kind: exitCode === 0 ? 'done' : 'error',
      text: exitCode === 0 ? undefined : `agy exited with code ${exitCode}`,
      timestamp: new Date().toISOString()
    });

    return { sessionId: resolvedSessionId };
  }

  private async listViaConversationService(): Promise<DiscoveredAgentSession[] | null> {
    if (!this.lsAddress || !this.csrfToken) return null;
    try {
      const res = await fetch(
        `http://${this.lsAddress}/product.v1.ConversationService/ListConversations`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Connect-Protocol-Version': '1',
            'x-antigravity-csrf-token': this.csrfToken
          },
          body: JSON.stringify({ pageSize: 30, includeArchived: false }),
          signal: AbortSignal.timeout(2500)
        }
      );
      if (!res.ok) return null;
      const body = (await res.json()) as { conversations?: ConversationServiceRow[] };
      return (body.conversations ?? []).map((conv) => ({
        id: conv.id,
        provider: 'agy',
        title: conv.annotations?.title || conv.state?.summary || `AGY ${conv.id.slice(0, 8)}`,
        runState: conv.state?.runState === 'RUN_STATE_RUNNING' ? 'running' : 'idle',
        updatedAt: conv.state?.updateTime
      }));
    } catch {
      return null;
    }
  }
}

export function parseStreamJsonLine(line: string): {
  sessionId?: string;
  text?: string;
  toolName?: string;
} {
  try {
    const obj = JSON.parse(line) as Record<string, unknown>;
    const sessionId =
      typeof obj.session_id === 'string'
        ? obj.session_id
        : typeof obj.conversation_id === 'string'
          ? obj.conversation_id
          : typeof obj.conversationId === 'string'
            ? obj.conversationId
            : undefined;

    if (obj.type === 'tool_use' || obj.type === 'tool_call') {
      const name = typeof obj.name === 'string' ? obj.name : 'tool';
      const detail =
        typeof obj.input === 'object' && obj.input ? JSON.stringify(obj.input) : undefined;
      return { sessionId, toolName: name, text: detail };
    }

    if (typeof obj.delta === 'string') {
      return { sessionId, text: obj.delta };
    }
    if (typeof obj.result === 'string') {
      return { sessionId, text: obj.result };
    }
    if (obj.message && typeof obj.message === 'object') {
      const msg = obj.message as {
        content?: Array<{ type?: string; text?: string; name?: string; input?: unknown }>;
      };
      if (Array.isArray(msg.content)) {
        const texts: string[] = [];
        let toolName: string | undefined;
        for (const part of msg.content) {
          if (part.type === 'text' && typeof part.text === 'string') texts.push(part.text);
          if (part.type === 'tool_use' && typeof part.name === 'string') {
            toolName = part.name;
            if (part.input) texts.push(JSON.stringify(part.input));
          }
        }
        if (texts.length > 0 || toolName) {
          return { sessionId, toolName, text: texts.join('') };
        }
      }
    }
    if (typeof obj.text === 'string') {
      return { sessionId, text: obj.text };
    }
    return { sessionId };
  } catch {
    return { text: `${line}\n` };
  }
}

function notifyBeadMentions(
  text: string,
  action: string,
  onBeadMention?: (beadId: string, action: string) => void
) {
  if (!onBeadMention) return;
  const seen = new Set<string>();
  for (const match of text.matchAll(BEAD_ID_RE)) {
    const id = match[1].toLowerCase();
    if (seen.has(id)) continue;
    seen.add(id);
    onBeadMention(id, action);
  }
}

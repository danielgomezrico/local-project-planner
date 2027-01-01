import type { ChatStreamChunk, WorkItemNode } from '@local-project-planner/shared';
import { useCallback, useRef, useState } from 'react';
import type { RealtimeClientPort } from './adapters/realtime-client-adapter.js';
import type { ChatTurnParams, ChatTurnRecord } from './components/AgentChatWorkbench.js';

function applyChunk(turns: ChatTurnRecord[], chunk: ChatStreamChunk): ChatTurnRecord[] {
  const known = turns.find((turn) => turn.id === chunk.turnId && turn.role === 'agent');
  const base: ChatTurnRecord = known ?? {
    id: chunk.turnId,
    role: 'agent',
    provider: chunk.provider,
    mode: 'execute',
    text: '',
    tools: [],
    status: 'streaming',
    timestamp: chunk.timestamp
  };
  const hasText = !known || chunk.kind === 'delta' || chunk.kind === 'error';
  const isNewTool = chunk.toolName && !base.tools.includes(chunk.toolName);
  const next: ChatTurnRecord = {
    ...base,
    sessionId: chunk.sessionId ?? base.sessionId,
    text: hasText ? base.text + (chunk.text ?? '') : base.text,
    tools: chunk.toolName && isNewTool ? [...base.tools, chunk.toolName] : base.tools,
    status: chunk.kind === 'done' || chunk.kind === 'error' ? chunk.kind : base.status
  };
  return known ? turns.map((turn) => (turn === known ? next : turn)) : [...turns, next];
}

export function useAgentChat(client: RealtimeClientPort) {
  const [turns, setTurns] = useState<ChatTurnRecord[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [contextUids, setContextUids] = useState<ReadonlySet<string>>(() => new Set());
  const finishedTurnIds = useRef(new Set<string>());

  const receive = useCallback((chunk: ChatStreamChunk) => {
    setTurns((known) => applyChunk(known, chunk));
    if (chunk.kind === 'done' || chunk.kind === 'error') {
      finishedTurnIds.current.add(chunk.turnId);
      setActiveTurnId((active) => (active === chunk.turnId ? null : active));
    }
  }, []);

  const send = useCallback(
    async (params: ChatTurnParams, context: WorkItemNode[]) => {
      const now = new Date().toISOString();
      const { prompt, ...target } = params;
      setTurns((known) => [
        ...known,
        {
          ...target,
          id: `user-${now}`,
          role: 'user',
          text: prompt,
          tools: [],
          status: 'done',
          timestamp: now
        }
      ]);
      try {
        const { turnId } = await client.sendChatTurn({
          ...params,
          selectedUids: context.map((item) => item.uid),
          projectIds: [...new Set(context.map((item) => item.projectId))]
        });
        if (!finishedTurnIds.current.has(turnId)) setActiveTurnId(turnId);
      } catch (error) {
        setTurns((known) => [
          ...known,
          {
            ...target,
            id: `failed-${now}`,
            role: 'agent',
            text: error instanceof Error ? error.message : 'The message was not sent',
            tools: [],
            status: 'error',
            timestamp: now
          }
        ]);
      }
    },
    [client]
  );

  const toggleContext = useCallback((uid: string) => {
    setContextUids((known) => {
      const next = new Set(known);
      if (!next.delete(uid)) next.add(uid);
      return next;
    });
  }, []);

  const clearContext = useCallback(() => setContextUids(new Set()), []);
  const cancel = useCallback((turnId: string) => void client.cancelChatTurn(turnId), [client]);

  return { turns, activeTurnId, contextUids, receive, send, toggleContext, clearContext, cancel };
}

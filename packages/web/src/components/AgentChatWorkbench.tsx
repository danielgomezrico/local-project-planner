import { useState, type FormEvent } from 'react';
import type {
  DiscoveredAgentSession,
  WorkspaceSnapshot
} from '@beads-viz/shared';
import {
  Bot,
  Play,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  Terminal,
  X
} from '../adapters/icon-adapter.js';

export interface ChatTurnRecord {
  id: string;
  role: 'user' | 'agent';
  provider: 'agy' | 'claude';
  sessionId?: string;
  mode: 'execute' | 'preview';
  text: string;
  tools: string[];
  status: 'streaming' | 'done' | 'error';
  timestamp: string;
}

export interface AgentChatWorkbenchProps {
  snapshot: WorkspaceSnapshot | null;
  selectedUids: ReadonlySet<string>;
  selectedProjectIds: ReadonlySet<string>;
  sessions: DiscoveredAgentSession[];
  availability: { agy: boolean; claude: boolean };
  turns: ChatTurnRecord[];
  activeTurnId: string | null;
  onRemoveSelectedUid: (uid: string) => void;
  onClearContext: () => void;
  onRefreshSessions: () => void;
  onSendTurn: (params: {
    provider: 'agy' | 'claude';
    sessionId?: string;
    mode: 'execute' | 'preview';
    prompt: string;
  }) => void;
  onCancelTurn: (turnId: string) => void;
  onClose: () => void;
}

const QUICK_PROMPTS = [
  'Break selected epic into actionable tasks with dependencies',
  'Start working on the highest-priority ready task and update bd status',
  'Re-prioritize critical path blockers and flag stale claims'
];

export function AgentChatWorkbench(props: AgentChatWorkbenchProps) {
  const {
    snapshot,
    selectedUids,
    selectedProjectIds,
    sessions,
    availability,
    turns,
    activeTurnId,
    onRemoveSelectedUid,
    onClearContext,
    onRefreshSessions,
    onSendTurn,
    onCancelTurn,
    onClose
  } = props;

  const [provider, setProvider] = useState<'agy' | 'claude'>('agy');
  const [sessionChoice, setSessionChoice] = useState<string>('new');
  const [customSessionId, setCustomSessionId] = useState<string>('');
  const [mode, setMode] = useState<'execute' | 'preview'>('execute');
  const [prompt, setPrompt] = useState<string>('');

  const providerSessions = sessions.filter((s) => s.provider === provider);
  const selectedNodes = (snapshot?.items ?? []).filter((i) => selectedUids.has(i.uid));

  const resolvedSessionId =
    sessionChoice === 'new'
      ? undefined
      : sessionChoice === 'custom'
        ? customSessionId.trim() || undefined
        : sessionChoice;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || activeTurnId) return;
    onSendTurn({
      provider,
      sessionId: resolvedSessionId,
      mode,
      prompt: prompt.trim()
    });
    setPrompt('');
  };

  return (
    <aside className="chat-dock" aria-label="Agent chat workbench">
      <div className="chat-dock__header">
        <div className="chat-dock__title">
          <Terminal size={15} />
          <span>Agent task workbench</span>
        </div>
        <button type="button" className="graphite-btn" onClick={onClose} aria-label="Hide chat panel">
          <X size={13} />
        </button>
      </div>

      <div className="chat-controls">
        <div className="chat-controls__row">
          <button
            type="button"
            className={`graphite-btn${provider === 'agy' ? ' is-active' : ''}`}
            onClick={() => {
              setProvider('agy');
              setSessionChoice('new');
            }}
          >
            <Bot size={13} />
            <span>AGY{availability.agy ? '' : ' (offline)'}</span>
          </button>
          <button
            type="button"
            className={`graphite-btn${provider === 'claude' ? ' is-active' : ''}`}
            onClick={() => {
              setProvider('claude');
              setSessionChoice('new');
            }}
          >
            <Sparkles size={13} />
            <span>Claude{availability.claude ? '' : ' (not in PATH)'}</span>
          </button>

          <button
            type="button"
            className={`graphite-btn${mode === 'execute' ? ' is-active' : ''}`}
            onClick={() => setMode(mode === 'execute' ? 'preview' : 'execute')}
            title="Toggle between executing bd mutations directly or previewing a plan"
          >
            <Play size={12} />
            <span>{mode === 'execute' ? 'Execute live' : 'Preview plan'}</span>
          </button>
        </div>

        <div className="chat-controls__row">
          <select
            className="graphite-select"
            aria-label="Target agent session"
            value={sessionChoice}
            onChange={(e) => setSessionChoice(e.target.value)}
          >
            <option value="new">New {provider.toUpperCase()} session</option>
            {providerSessions.map((s) => (
              <option key={s.id} value={s.id}>
                {s.runState === 'running' ? '[running] ' : ''}
                {s.title} ({s.id.slice(0, 8)})
              </option>
            ))}
            <option value="custom">Resume by session ID…</option>
          </select>
          <button
            type="button"
            className="graphite-btn"
            onClick={onRefreshSessions}
            aria-label="Refresh discovered sessions"
            title="Refresh discovered sessions"
          >
            <RefreshCw size={12} />
          </button>
        </div>

        {sessionChoice === 'custom' && (
          <input
            type="text"
            className="graphite-input"
            placeholder={`Paste ${provider.toUpperCase()} conversation / session ID`}
            value={customSessionId}
            onChange={(e) => setCustomSessionId(e.target.value)}
          />
        )}

        <div className="context-chips">
          {selectedNodes.length === 0 && selectedProjectIds.size === 0 ? (
            <span className="context-chip">Scope: entire workspace</span>
          ) : (
            <>
              {selectedNodes.map((n) => (
                <span key={n.uid} className="context-chip">
                  <span>{n.id}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${n.id} from chat context`}
                    onClick={() => onRemoveSelectedUid(n.uid)}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {selectedNodes.length > 0 && (
                <button type="button" className="graphite-btn" onClick={onClearContext}>
                  Clear
                </button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="chat-stream" role="log" aria-live="polite">
        {turns.length === 0 ? (
          <div className="chat-msg">
            <div className="chat-msg__meta">
              <span>Ready</span>
              <span>{provider.toUpperCase()}</span>
            </div>
            <div className="chat-msg__body">
              Select any project, milestone, epic, or tasks on the canvas (Cmd/Ctrl+Click to multi-select), describe the task changes you want, and dispatch directly into an AGY or Claude session. The graph updates live as bd mutates.
            </div>
          </div>
        ) : (
          turns.map((turn) => (
            <article
              key={turn.id}
              className={`chat-msg${turn.role === 'user' ? ' chat-msg--user' : ''}`}
            >
              <div className="chat-msg__meta">
                <span>
                  {turn.role === 'user' ? 'You' : `${turn.provider.toUpperCase()} agent`}
                  {turn.sessionId ? ` (${turn.sessionId.slice(0, 8)})` : ''}
                </span>
                <span>{turn.status}</span>
              </div>
              {turn.tools.length > 0 && (
                <div className="chat-msg__tools">
                  {turn.tools.map((t, idx) => (
                    <span key={`${t}-${idx}`} className="chat-tool-tag">
                      {t}
                    </span>
                  ))}
                </div>
              )}
              <div className="chat-msg__body">{turn.text || (turn.status === 'streaming' ? 'Thinking…' : '')}</div>
            </article>
          ))
        )}
      </div>

      <form className="chat-composer" onSubmit={handleSubmit}>
        <div className="chat-quick-prompts">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              className="graphite-btn"
              onClick={() => setPrompt(q)}
            >
              {q.slice(0, 34)}…
            </button>
          ))}
        </div>
        <textarea
          className="chat-textarea"
          aria-label="Describe task changes to send to agent"
          placeholder="Describe changes across tasks, milestones, epics, or dependencies…"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
              handleSubmit(e);
            }
          }}
        />
        <div className="chat-composer__footer">
          <span className="bp-metric-text">Cmd+Enter to send</span>
          {activeTurnId ? (
            <button
              type="button"
              className="graphite-btn"
              onClick={() => onCancelTurn(activeTurnId)}
            >
              <Square size={12} />
              <span>Stop turn</span>
            </button>
          ) : (
            <button
              type="submit"
              className="graphite-btn is-active"
              disabled={!prompt.trim()}
            >
              <Send size={12} />
              <span>Send to {provider.toUpperCase()}</span>
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}

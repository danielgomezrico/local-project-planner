import {
  compareTickets,
  TICKET_STATE_NAMES,
  type TicketIndex,
  ticketState,
  type WorkItemNode
} from '@local-project-planner/shared';
import { Children, type ReactNode } from 'react';
import { Bot, StateIcon } from '../adapters/icon-adapter.js';

export interface TicketDetailsProps {
  index: TicketIndex;
  item: WorkItemNode;
  isInChat: boolean;
  onToggleChat: () => void;
  onJump: (uid: string) => void;
}

export function TicketDetails({ index, item, isInChat, onToggleChat, onJump }: TicketDetailsProps) {
  const state = ticketState(item);
  const parent = index.parentOf.get(item.uid);
  const contains = [...(index.childrenOf.get(item.uid) ?? [])].sort(compareTickets);

  const relations = (title: string, items: readonly WorkItemNode[] = []) =>
    items.length > 0 && (
      <section>
        <h3>{title}</h3>
        {items.map((other) => (
          <button
            key={other.uid}
            type="button"
            className="relation"
            onClick={() => onJump(other.uid)}
          >
            <StateIcon state={ticketState(other)} />
            <span>{other.title}</span>
          </button>
        ))}
      </section>
    );

  return (
    <article className="details">
      <span className="details__id">{item.id}</span>
      <h2>{item.title}</h2>
      <p className="details__facts">
        <span>
          <StateIcon state={state} />
          {state === 'set-aside' ? item.status : TICKET_STATE_NAMES[state]}
        </span>
        <span>{item.kind}</span>
        <span>P{item.priority}</span>
        <span>{item.assignee ?? 'Nobody assigned'}</span>
      </p>
      {item.hints.isOnCriticalPath && (
        <p className="details__critical">
          On the critical path. {item.hints.transitiveUnblockCount} open tickets come after it.
        </p>
      )}
      {item.liveAgents.map((agent) => (
        <p
          key={`${agent.provider} ${agent.sessionId ?? agent.actorName}`}
          className="details__agent"
        >
          <Bot size={14} aria-hidden="true" />
          {agent.actorName}: {agent.currentAction ?? agent.runState}
        </p>
      ))}
      <button type="button" className="primary-button" onClick={onToggleChat}>
        {isInChat ? 'Remove from agent chat' : 'Add to agent chat'}
      </button>
      {relations('Part of', parent && [parent])}
      {relations('Waits for', index.waitsFor.get(item.uid))}
      {relations('Unblocks', index.unblocks.get(item.uid))}
      <Prose title="Description" text={item.description} />
      <Prose title="Acceptance criteria" text={item.acceptanceCriteria} />
      <Prose title="Notes" text={item.notes} />
      {relations('Contains', contains)}
    </article>
  );
}

interface ProseLine {
  id: number;
  kind: 'heading' | 'bullet' | 'plain';
  text: string;
}

function proseLines(text: string | undefined): ProseLine[] {
  return (text ?? '')
    .split(/\n+/)
    .filter((line) => line.trim())
    .map((line, id) => {
      const [, marker, content] = line.match(/^\s*([-*]\s+|#+\s+)?(.*)$/) ?? [];
      const kind = marker?.startsWith('#') ? 'heading' : marker ? 'bullet' : 'plain';
      return { id, kind, text: content ?? line };
    });
}

function Prose({ title, text }: { title: string; text: string | undefined }) {
  const lines = proseLines(text);
  if (lines.length === 0) return null;
  return (
    <section className="prose">
      <h3>{title}</h3>
      {lines.map((line) => (
        <p key={line.id} className={`prose__${line.kind}`}>
          {inlineProse(line.text)}
        </p>
      ))}
    </section>
  );
}

function inlineProse(text: string): ReactNode[] {
  const parts = text.split(/(\*\*.+?\*\*|`[^`]+`)/);
  return Children.toArray(
    parts.map((part) => {
      if (/^\*\*.+\*\*$/.test(part)) return <b>{part.slice(2, -2)}</b>;
      if (/^`.+`$/.test(part)) return <code>{part.slice(1, -1)}</code>;
      return part;
    })
  );
}

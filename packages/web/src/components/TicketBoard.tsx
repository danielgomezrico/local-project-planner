import {
  type BoardColumn,
  laneGroupOf,
  type ProjectBoard,
  type StateCounts,
  shortTicketId,
  TICKET_STATE_NAMES,
  type TicketIndex,
  ticketFlags,
  ticketState,
  type WorkItemNode
} from '@local-project-planner/shared';
import { type KeyboardEvent, useLayoutEffect, useRef } from 'react';
import { StateIcon } from '../adapters/icon-adapter.js';

export interface TicketBoardProps {
  index: TicketIndex;
  board: ProjectBoard;
  counts: StateCounts;
  byEpic: boolean;
  selectedUid: string | undefined;
  onOpenTicket: (uid: string) => void;
}

interface CardPlace {
  state: string;
  x: number;
  y: number;
}

function cardsOf(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>('.card')];
}

function useMovingCards() {
  const boardRef = useRef<HTMLDivElement>(null);
  const places = useRef(new Map<string, CardPlace>());
  const focusedUid = useRef<string | null>(null);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const origin = board.getBoundingClientRect();
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const next = new Map<string, CardPlace>();
    for (const card of cardsOf(board)) {
      const uid = card.dataset.uid ?? '';
      const box = card.getBoundingClientRect();
      const place = { state: card.dataset.state ?? '', x: box.x - origin.x, y: box.y - origin.y };
      next.set(uid, place);
      const before = places.current.get(uid);
      if (!before || before.state === place.state) continue;
      if (focusedUid.current === uid && document.activeElement === document.body) {
        card.focus({ preventScroll: true });
      }
      if (isStill) continue;
      const shift = `translate(${before.x - place.x}px, ${before.y - place.y}px)`;
      card.animate(
        [
          { transform: shift, background: 'var(--color-changed)', zIndex: 5 },
          { transform: 'none', background: 'var(--color-changed)', zIndex: 5, offset: 0.45 },
          { transform: 'none', zIndex: 5 }
        ],
        { duration: 900, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
    }
    places.current = next;
  });

  return { boardRef, focusedUid };
}

function nextCard(board: HTMLElement, card: HTMLElement, key: string): HTMLElement | undefined {
  const cards = cardsOf(board);
  const sameColumn = cards.filter((other) => other.dataset.state === card.dataset.state);
  const position = sameColumn.indexOf(card);
  if (key === 'ArrowDown') return sameColumn[position + 1];
  if (key === 'ArrowUp') return sameColumn[position - 1];
  const box = card.getBoundingClientRect();
  const isAhead = (other: HTMLElement) => {
    const left = other.getBoundingClientRect().left;
    return key === 'ArrowRight' ? left > box.left : left < box.left;
  };
  const distance = (other: HTMLElement) => {
    const place = other.getBoundingClientRect();
    return Math.abs(place.left - box.left) * 1_000 + Math.abs(place.top - box.top);
  };
  return cards.filter(isAhead).sort((a, b) => distance(a) - distance(b))[0];
}

export function TicketBoard(props: TicketBoardProps) {
  const { index, board, counts, byEpic, selectedUid, onOpenTicket } = props;
  const { boardRef, focusedUid } = useMovingCards();

  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    const card = (event.target as Element).closest<HTMLElement>('.card');
    if (!card || !event.key.startsWith('Arrow') || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    event.preventDefault();
    const next = nextCard(event.currentTarget, card, event.key);
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };

  const card = (item: WorkItemNode) => {
    const epic = byEpic ? null : laneGroupOf(index, item);
    return (
      <li key={item.uid}>
        <button
          type="button"
          className="card"
          data-uid={item.uid}
          data-state={ticketState(item)}
          aria-current={item.uid === selectedUid ? 'true' : undefined}
          title={item.title}
          onFocus={() => {
            focusedUid.current = item.uid;
          }}
          onClick={() => onOpenTicket(item.uid)}
        >
          <span className="card__title">{item.title}</span>
          {epic && <span className="card__epic">{epic.title}</span>}
          <span className="card__foot">
            <span>{shortTicketId(index, item)}</span>
            <span className={`priority${item.priority < 2 ? ' is-high' : ''}`}>
              P{item.priority}
            </span>
            <span className="flags">
              {ticketFlags(index, item).map((flag) => (
                <span key={flag.text} className={`is-${flag.tone}`}>
                  {flag.text}
                </span>
              ))}
            </span>
          </span>
        </button>
      </li>
    );
  };

  const cells = (columns: BoardColumn[]) => (
    <div className="board__columns">
      {columns.map((column) => (
        <div key={column.state} className="board__cell">
          {column.tickets.length > 0 ? (
            <ul aria-label={TICKET_STATE_NAMES[column.state]}>{column.tickets.map(card)}</ul>
          ) : (
            !byEpic && <p>None</p>
          )}
        </div>
      ))}
    </div>
  );

  return (
    <section
      ref={boardRef}
      className="board"
      aria-label="Board"
      style={{ '--columns': board.columns.length } as React.CSSProperties}
      onKeyDown={handleKey}
    >
      <div className="board__columns board__head">
        {board.columns.map((column) => (
          <h2 key={column.state}>
            <StateIcon state={column.state} />
            {TICKET_STATE_NAMES[column.state]}
            <em>
              {column.tickets.length < counts[column.state]
                ? `${column.tickets.length} of ${counts[column.state]}`
                : column.tickets.length}
            </em>
          </h2>
        ))}
      </div>
      {byEpic
        ? board.lanes.map((lane) => (
            <section key={lane.group?.uid ?? 'no-epic'} className="lane">
              <h3>
                {lane.group?.title ?? 'No epic'}
                <span>
                  {lane.closedTickets} of {lane.totalTickets} closed
                </span>
              </h3>
              {cells(lane.columns)}
            </section>
          ))
        : cells(board.columns)}
    </section>
  );
}

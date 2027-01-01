import {
  countStates,
  descendantTickets,
  isContainer,
  type OutlineNode,
  type ProjectOutline,
  shortTicketId,
  type TicketIndex,
  ticketFlags,
  ticketState
} from '@local-project-planner/shared';
import { type KeyboardEvent, type MouseEvent, useState } from 'react';
import { ChevronRight, ProgressGlyph, StateIcon } from '../adapters/icon-adapter.js';

export function looseGroupKey(projectId: string): string {
  return `no-epic:${projectId}`;
}

export interface TicketOutlineProps {
  index: TicketIndex;
  projectId: string;
  outline: ProjectOutline;
  collapsed: ReadonlySet<string>;
  selectedUid: string | undefined;
  changedUids: ReadonlySet<string>;
  onToggle: (key: string) => void;
  onOpenTicket: (uid: string) => void;
}

function visibleRows(tree: HTMLElement): HTMLElement[] {
  return [...tree.querySelectorAll<HTMLElement>('[role=treeitem]')].filter(
    (row) => !row.closest('[inert]')
  );
}

function allKeys(nodes: OutlineNode[]): string[] {
  return nodes.flatMap((node) => [node.item.uid, ...allKeys(node.children)]);
}

export function TicketOutline(props: TicketOutlineProps) {
  const { index, projectId, outline, collapsed, selectedUid, onToggle, onOpenTicket } = props;
  const [focusedKey, setFocusedKey] = useState<string | null>(null);
  const looseKey = looseGroupKey(projectId);
  const keys = [
    ...allKeys(outline.groups),
    ...(outline.loose.length > 0 ? [looseKey, ...allKeys(outline.loose)] : [])
  ];
  const tabStop = [focusedKey, selectedUid].find((key) => key && keys.includes(key)) ?? keys[0];

  const activate = (key: string) => (key === looseKey ? onToggle(key) : onOpenTicket(key));

  const handleClick = (event: MouseEvent, key: string) => {
    const onChevron = (event.target as Element).closest('.row__chevron');
    if (onChevron?.hasChildNodes()) onToggle(key);
    else activate(key);
  };

  const handleKey = (event: KeyboardEvent<HTMLElement>) => {
    const row = (event.target as Element).closest<HTMLElement>('[role=treeitem]');
    const key = row?.dataset.uid;
    if (!row || !key || event.metaKey || event.ctrlKey || event.altKey) return;
    const rows = visibleRows(event.currentTarget);
    const position = rows.indexOf(row);
    const expanded = row.getAttribute('aria-expanded');
    const focus = (next: HTMLElement | null | undefined) => {
      next?.focus({ preventScroll: true });
      next?.scrollIntoView({ block: 'nearest' });
    };
    const parentRow = () =>
      row.parentElement?.closest('.row-group')?.previousElementSibling as HTMLElement | null;
    const actions: Record<string, () => void> = {
      ArrowDown: () => focus(rows[position + 1]),
      ArrowUp: () => focus(rows[position - 1]),
      Home: () => focus(rows[0]),
      End: () => focus(rows.at(-1)),
      ArrowRight: () => (expanded === 'false' ? onToggle(key) : focus(rows[position + 1])),
      ArrowLeft: () => (expanded === 'true' ? onToggle(key) : focus(parentRow())),
      Enter: () => activate(key),
      ' ': () => activate(key)
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  };

  const rowProps = (key: string, depth: number, isGroup: boolean, hasChildren: boolean) => ({
    'data-uid': key,
    role: 'treeitem',
    tabIndex: key === tabStop ? 0 : -1,
    'aria-level': depth + 1,
    'aria-expanded': hasChildren ? !collapsed.has(key) : undefined,
    'aria-selected': key === selectedUid,
    className: [
      'row',
      isGroup && `row--group row--depth-${depth}`,
      props.changedUids.has(key) && 'is-changed'
    ]
      .filter(Boolean)
      .join(' '),
    style: { '--depth': depth } as React.CSSProperties,
    onClick: (event: MouseEvent) => handleClick(event, key),
    onFocus: () => setFocusedKey(key)
  });

  const group = (key: string, depth: number, nodes: OutlineNode[]) => {
    const isOpen = !collapsed.has(key);
    return (
      <div
        className={`row-group${isOpen ? ' is-open' : ''}`}
        style={{ '--depth': depth } as React.CSSProperties}
      >
        <div inert={!isOpen}>{nodes.map((node) => branch(node, depth + 1))}</div>
      </div>
    );
  };

  const branch = (
    { item, isGroup, children, closedTickets, totalTickets }: OutlineNode,
    depth: number
  ) => {
    const state = ticketState(item);
    const hidesState = isContainer(item) && state !== 'closed' && state !== 'running';
    return (
      <div key={item.uid} role="none">
        <div {...rowProps(item.uid, depth, isGroup, children.length > 0)} data-state={state}>
          <span className="row__chevron">
            {children.length > 0 && <ChevronRight size={14} className="chevron" />}
          </span>
          {hidesState ? <span /> : <StateIcon state={state} />}
          <span className="row__id">{shortTicketId(index, item)}</span>
          <span className="row__title" title={item.title}>
            {item.title}
          </span>
          <span className="flags">
            {totalTickets > 0 ? (
              <>
                <span>
                  {closedTickets} of {totalTickets} closed
                </span>
                <span className="is-minor">
                  <ProgressGlyph counts={countStates(descendantTickets(index, item.uid))} />
                </span>
              </>
            ) : (
              ticketFlags(index, item).map((flag) => (
                <span
                  key={flag.text}
                  className={`is-${flag.tone}${flag.isMinor ? ' is-minor' : ''}`}
                >
                  {flag.text}
                </span>
              ))
            )}
          </span>
          <span className="row__assignee" title={item.assignee ?? 'Nobody assigned'}>
            {initialsOf(item.assignee)}
          </span>
          <span className={`priority${item.priority < 2 ? ' is-high' : ''}`}>P{item.priority}</span>
        </div>
        {children.length > 0 && group(item.uid, depth, children)}
      </div>
    );
  };

  return (
    <div role="tree" aria-label="Tickets" tabIndex={-1} onKeyDown={handleKey}>
      {outline.groups.map((node) => branch(node, 0))}
      {outline.loose.length > 0 && (
        <div role="none">
          <div {...rowProps(looseKey, 0, true, true)}>
            <span className="row__chevron">
              <ChevronRight size={14} className="chevron" />
            </span>
            <span />
            <span className="row__id" />
            <span className="row__title">No epic</span>
            <span className="flags">
              {outline.loose.length} {outline.loose.length > 1 ? 'tickets' : 'ticket'}
            </span>
            <span className="row__assignee" />
            <span />
          </div>
          {group(looseKey, 0, outline.loose)}
        </div>
      )}
    </div>
  );
}

function initialsOf(name: string | undefined): string {
  return (name ?? '')
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .slice(0, 2)
    .join('');
}

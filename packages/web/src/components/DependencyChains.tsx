import {
  type ChainLink,
  type ChainNode,
  type DependencyChain,
  type ProjectChains,
  ticketState
} from '@local-project-planner/shared';
import { useId, useState } from 'react';
import { ChevronRight, StateIcon } from '../adapters/icon-adapter.js';

const NODE = { width: 212, height: 60 };
const STEP = { column: 268, row: 76 };

export interface DependencyChainsProps {
  chains: ProjectChains;
  selectedUid: string | undefined;
  changedUids: ReadonlySet<string>;
  onOpenTicket: (uid: string) => void;
}

export function DependencyChains(props: DependencyChainsProps) {
  const { chains, selectedUid } = props;
  const [toggled, setToggled] = useState<ReadonlyMap<string, boolean>>(() => new Map());

  return (
    <div className="chains">
      <p className="chains__note">
        Work flows from left to right. {chains.linkedCount} tickets have dependencies. The other{' '}
        {chains.unlinkedCount} are only in the outline and on the board.
      </p>
      {chains.sections.map((section, position) => {
        const key = section.group?.uid ?? 'no-epic';
        const hasSelected = section.chains.some((chain) =>
          chain.nodes.some((node) => node.item.uid === selectedUid)
        );
        const isOpen =
          toggled.get(key) ?? (section.openTickets > 0 || position === 0 || hasSelected);
        return (
          <section key={key} className="chain-section">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setToggled((known) => new Map(known).set(key, !isOpen))}
            >
              <ChevronRight size={14} className="chevron" aria-hidden="true" />
              <b>{section.group?.title ?? 'No epic'}</b>
              <span>
                {section.openTickets > 0
                  ? `${section.openTickets} open of ${section.totalTickets}`
                  : `${section.totalTickets} tickets, all closed`}
              </span>
            </button>
            {isOpen &&
              section.chains.map((chain) => (
                <Chain key={chain.nodes[0].item.uid} chain={chain} {...props} />
              ))}
          </section>
        );
      })}
    </div>
  );
}

function tracedNodes(links: ChainLink[], start: ChainNode): Set<ChainNode> {
  const walk = (from: 'source' | 'target', to: 'source' | 'target') => {
    const seen = new Set([start]);
    for (const node of seen) {
      for (const link of links) if (link[from] === node) seen.add(link[to]);
    }
    return seen;
  };
  return new Set([...walk('source', 'target'), ...walk('target', 'source')]);
}

function Chain(props: DependencyChainsProps & { chain: DependencyChain }) {
  const { chain, selectedUid, changedUids, onOpenTicket } = props;
  const [tracedUid, setTracedUid] = useState<string | null>(null);
  const arrowId = useId();
  const start = chain.nodes.find((node) => node.item.uid === tracedUid);
  const traced = start ? tracedNodes(chain.links, start) : null;

  return (
    <div className={`chain${traced ? ' is-traced' : ''}`}>
      <div
        className="chain__canvas"
        style={{
          width: chain.columnCount * STEP.column - (STEP.column - NODE.width),
          height: chain.rowCount * STEP.row - (STEP.row - NODE.height)
        }}
      >
        <svg aria-hidden="true">
          <defs>
            <marker
              id={arrowId}
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M1 1l6 3-6 3" fill="none" stroke="context-stroke" strokeWidth="1.4" />
            </marker>
          </defs>
          {chain.links.map((link) => {
            const isOn = traced?.has(link.source) && traced.has(link.target);
            return (
              <path
                key={`${link.source.item.uid} ${link.target.item.uid}`}
                className={`link${link.isOpen ? ' is-open' : ''}${isOn ? ' is-on' : ''}`}
                markerEnd={`url(#${arrowId})`}
                d={linkPath(link)}
              />
            );
          })}
        </svg>
        {chain.nodes.map((node) => {
          const { uid, id, title } = node.item;
          const state = ticketState(node.item);
          const classes = [
            'chain-node',
            traced?.has(node) && 'is-on',
            changedUids.has(uid) && 'is-changed'
          ];
          return (
            <button
              key={uid}
              type="button"
              className={classes.filter(Boolean).join(' ')}
              data-uid={uid}
              data-state={state}
              aria-current={uid === selectedUid ? 'true' : undefined}
              title={`${id} ${title}`}
              style={{ left: node.column * STEP.column, top: node.row * STEP.row }}
              onClick={() => onOpenTicket(uid)}
              onMouseEnter={() => setTracedUid(uid)}
              onMouseLeave={() => setTracedUid(null)}
              onFocus={() => setTracedUid(uid)}
              onBlur={() => setTracedUid(null)}
            >
              <StateIcon state={state} />
              <span>{title}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function linkPath({ source, target }: ChainLink): string {
  const startX = source.column * STEP.column + NODE.width;
  const startY = source.row * STEP.row + NODE.height / 2;
  const endX = target.column * STEP.column - 1;
  const endY = target.row * STEP.row + NODE.height / 2;
  const bend = Math.max(24, (endX - startX) / 2);
  return `M${startX} ${startY}C${startX + bend} ${startY} ${endX - bend} ${endY} ${endX} ${endY}`;
}

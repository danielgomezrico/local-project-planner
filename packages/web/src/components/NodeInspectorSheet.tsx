import type { DependencyEdge, WorkItemNode } from '@beads-viz/shared';
import { Bot, MessageSquare, X } from '../adapters/icon-adapter.js';

export interface NodeInspectorSheetProps {
  node: WorkItemNode;
  allItems: WorkItemNode[];
  edges: DependencyEdge[];
  inChatContext: boolean;
  onAddToChat: (uid: string) => void;
  onFocusItem: (uid: string) => void;
  onClose: () => void;
}

export function NodeInspectorSheet({
  node,
  allItems,
  edges,
  inChatContext,
  onAddToChat,
  onFocusItem,
  onClose
}: NodeInspectorSheetProps) {
  const byUid = new Map(allItems.map((i) => [i.uid, i]));
  const parent = node.parentUid ? byUid.get(node.parentUid) : undefined;
  const blockers = edges
    .filter((e) => e.targetUid === node.uid && (e.kind === 'blocks' || e.kind === 'waits-for'))
    .map((e) => byUid.get(e.sourceUid))
    .filter((x): x is WorkItemNode => Boolean(x));
  const dependents = edges
    .filter((e) => e.sourceUid === node.uid && (e.kind === 'blocks' || e.kind === 'waits-for'))
    .map((e) => byUid.get(e.targetUid))
    .filter((x): x is WorkItemNode => Boolean(x));

  return (
    <aside className="inspector-sheet" aria-label={`Inspect ${node.id}`}>
      <div className="inspector-sheet__header">
        <div>
          <span className="bp-mono-id">{node.id}</span>
          <h3>{node.title}</h3>
        </div>
        <button
          type="button"
          className="bp-collapse-btn"
          onClick={onClose}
          aria-label="Close inspector"
        >
          <X size={14} />
        </button>
      </div>

      <div className="inspector-sheet__body">
        <dl className="inspector-kv">
          <dt>Project</dt>
          <dd>{node.projectName}</dd>
          <dt>Type</dt>
          <dd>{node.kind}</dd>
          <dt>Status</dt>
          <dd>{node.status}</dd>
          <dt>Priority</dt>
          <dd className="num">P{node.priority}</dd>
          <dt>Assignee</dt>
          <dd>{node.assignee ?? 'Unassigned'}</dd>
          {parent && (
            <>
              <dt>Parent</dt>
              <dd>
                <button
                  type="button"
                  className="bp-key bp-key--ghost"
                  onClick={() => onFocusItem(parent.uid)}
                >
                  <span className="bp-mono-id">{parent.id}</span>
                  <span>{parent.title}</span>
                </button>
              </dd>
            </>
          )}
          <dt>Blast radius</dt>
          <dd className="num">{node.hints.transitiveUnblockCount} open downstream</dd>
          <dt>Critical path</dt>
          <dd>
            {node.hints.isOnCriticalPath ? `Yes (depth ${node.hints.criticalPathDepth})` : 'No'}
          </dd>
        </dl>

        {node.liveAgents.length > 0 && (
          <div>
            <strong>Live agents</strong>
            {node.liveAgents.map((a) => (
              <div
                key={`${a.provider}-${a.sessionId ?? a.actorName}`}
                className="bp-hint bp-hint--agent"
              >
                <Bot size={12} />
                <span>
                  {a.provider} ({a.actorName}) — {a.currentAction ?? a.runState}
                </span>
              </div>
            ))}
          </div>
        )}

        {node.description && (
          <div>
            <strong>Description</strong>
            <p>{node.description}</p>
          </div>
        )}

        {blockers.length > 0 && (
          <div>
            <strong>Blocked by</strong>
            <div className="bp-card__hints">
              {blockers.map((b) => (
                <button
                  key={b.uid}
                  type="button"
                  className="bp-key"
                  onClick={() => onFocusItem(b.uid)}
                >
                  <span className="bp-mono-id">{b.id}</span>
                  <span>{b.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {dependents.length > 0 && (
          <div>
            <strong>Unblocks</strong>
            <div className="bp-card__hints">
              {dependents.map((d) => (
                <button
                  key={d.uid}
                  type="button"
                  className="bp-key"
                  onClick={() => onFocusItem(d.uid)}
                >
                  <span className="bp-mono-id">{d.id}</span>
                  <span>{d.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          type="button"
          className={`bp-key ${inChatContext ? 'bp-key--active' : 'bp-key--primary'}`}
          onClick={() => onAddToChat(node.uid)}
        >
          <MessageSquare size={14} />
          <span>{inChatContext ? 'Selected in agent chat' : 'Add to agent chat context'}</span>
        </button>
      </div>
    </aside>
  );
}

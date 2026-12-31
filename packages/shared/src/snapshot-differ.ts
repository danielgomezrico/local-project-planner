import type { RealtimeTransitionEvent, WorkItemNode, WorkspaceSnapshot } from './domain.js';
import { isItemClosed } from './graph-analytics.js';

let eventSeq = 0;
function nextEventId(timestamp: string): string {
  eventSeq += 1;
  return `ev-${Date.parse(timestamp) || Date.now()}-${eventSeq}`;
}

export function diffWorkspaceSnapshots(
  prev: WorkspaceSnapshot | null,
  next: WorkspaceSnapshot
): { events: RealtimeTransitionEvent[]; newlyUnblockedEdgeSources: Set<string> } {
  const events: RealtimeTransitionEvent[] = [];
  const newlyUnblockedEdgeSources = new Set<string>();

  if (!prev) {
    return { events, newlyUnblockedEdgeSources };
  }

  const prevMap = new Map<string, WorkItemNode>(prev.items.map((item) => [item.uid, item]));
  const timestamp = next.generatedAt;
  const firstReadIds = new Set(
    prev.projects.filter((p) => p.error && p.totalCount === 0).map((p) => p.id)
  );
  const knownIds = new Set(prev.projects.map((p) => p.id));
  for (const p of next.projects) {
    if (!knownIds.has(p.id)) firstReadIds.add(p.id);
  }

  for (const cur of next.items) {
    const old = prevMap.get(cur.uid);
    const primaryAgent = cur.liveAgents[0];

    if (!old) {
      if (firstReadIds.has(cur.projectId)) continue;
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.created',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee ?? primaryAgent?.actorName,
        provider: primaryAgent?.provider,
        summary: `Created ${cur.kind} ${cur.id}: ${cur.title}`
      });
      continue;
    }

    const wasClosed = isItemClosed(old);
    const isClosed = isItemClosed(cur);

    if (!wasClosed && isClosed) {
      newlyUnblockedEdgeSources.add(cur.uid);
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.completed',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee ?? primaryAgent?.actorName,
        provider: primaryAgent?.provider,
        summary: `Completed ${cur.id}: ${cur.title}`
      });
      continue;
    }

    if (wasClosed && !isClosed) {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.reopened',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee ?? primaryAgent?.actorName,
        summary: `Reopened ${cur.id}: ${cur.title}`
      });
      continue;
    }

    if (old.status !== 'in_progress' && cur.status === 'in_progress') {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.started',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee ?? primaryAgent?.actorName ?? 'agent',
        provider: primaryAgent?.provider ?? 'beads-worker',
        sessionId: primaryAgent?.sessionId,
        summary: `${cur.assignee ?? primaryAgent?.actorName ?? 'Agent'} started ${cur.id}: ${cur.title}`
      });
      continue;
    }

    if (!old.hints.isReadyFrontier && cur.hints.isReadyFrontier) {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.unblocked',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        summary: `Unblocked ${cur.id} (ready frontier)`
      });
      continue;
    }

    if (old.statusCategory !== 'blocked' && cur.statusCategory === 'blocked') {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.blocked',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        summary: `Blocked ${cur.id}: ${cur.title}`
      });
      continue;
    }

    const oldHb = old.liveAgents[0]?.lastHeartbeatAt ?? '';
    const newHb = primaryAgent?.lastHeartbeatAt ?? '';
    if (cur.status === 'in_progress' && newHb && newHb !== oldHb) {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.heartbeat',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee ?? primaryAgent?.actorName,
        provider: primaryAgent?.provider,
        summary: `Heartbeat on ${cur.id} (${cur.assignee ?? primaryAgent?.actorName ?? 'worker'})`
      });
      continue;
    }

    if (
      old.title !== cur.title ||
      old.priority !== cur.priority ||
      old.assignee !== cur.assignee ||
      old.status !== cur.status
    ) {
      events.push({
        id: nextEventId(timestamp),
        kind: 'task.updated',
        timestamp,
        projectId: cur.projectId,
        projectName: cur.projectName,
        itemUid: cur.uid,
        itemId: cur.id,
        itemTitle: cur.title,
        actor: cur.assignee,
        summary: `Updated ${cur.id}: ${cur.title}`
      });
    }
  }

  return { events, newlyUnblockedEdgeSources };
}

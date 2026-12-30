import {
  emptyRollup,
  HIERARCHY_CONTAINER_KINDS,
  type DependencyEdge,
  type LiveAgentPresence,
  type ProjectSummary,
  type WorkItemNode
} from './domain.js';

export interface AnalyticsOptions {
  nowMs?: number;
  staleLeaseMs?: number;
  readyUids?: ReadonlySet<string>;
}

const DEFAULT_STALE_LEASE_MS = 20 * 60 * 1000;

export function isItemClosed(item: Pick<WorkItemNode, 'status' | 'statusCategory'>): boolean {
  return item.status === 'closed' || item.statusCategory === 'done';
}

export function computeGraphAnalytics(
  rawItems: WorkItemNode[],
  rawEdges: DependencyEdge[],
  projects: ProjectSummary[],
  options: AnalyticsOptions = {}
): {
  items: WorkItemNode[];
  edges: DependencyEdge[];
  projects: ProjectSummary[];
  criticalPathLength: number;
  cycleCount: number;
  staleCount: number;
} {
  const nowMs = options.nowMs ?? Date.now();
  const staleLeaseMs = options.staleLeaseMs ?? DEFAULT_STALE_LEASE_MS;
  const readySet = options.readyUids ?? new Set<string>();

  const itemMap = new Map<string, WorkItemNode>();
  const items: WorkItemNode[] = rawItems.map((item) => {
    const clone: WorkItemNode = {
      ...item,
      liveAgents: [...item.liveAgents],
      hints: {
        isReadyFrontier: false,
        isOnCriticalPath: false,
        criticalPathDepth: 0,
        transitiveUnblockCount: 0,
        isBottleneck: false,
        hasCycle: false,
        isStaleInProgress: false,
        isOverdue: false,
        isOrphan: false,
        rollup: emptyRollup()
      }
    };
    itemMap.set(clone.uid, clone);
    return clone;
  });

  // Deduplicate edges referencing known items
  const edges: DependencyEdge[] = [];
  const seenEdgeIds = new Set<string>();
  for (const edge of rawEdges) {
    if (!itemMap.has(edge.sourceUid) || !itemMap.has(edge.targetUid)) continue;
    if (edge.sourceUid === edge.targetUid) continue;
    if (seenEdgeIds.has(edge.id)) continue;
    seenEdgeIds.add(edge.id);
    edges.push({ ...edge, isOnCriticalPath: false });
  }

  // Adjacency for blocking edges (sourceUid blocks targetUid)
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const allDegree = new Map<string, number>();

  for (const item of items) {
    outgoing.set(item.uid, []);
    incoming.set(item.uid, []);
    allDegree.set(item.uid, 0);
  }

  for (const edge of edges) {
    allDegree.set(edge.sourceUid, (allDegree.get(edge.sourceUid) ?? 0) + 1);
    allDegree.set(edge.targetUid, (allDegree.get(edge.targetUid) ?? 0) + 1);
    if (edge.kind === 'blocks' || edge.kind === 'waits-for') {
      outgoing.get(edge.sourceUid)!.push(edge.targetUid);
      incoming.get(edge.targetUid)!.push(edge.sourceUid);
    }
  }

  // 1. Cycle detection via Tarjan SCC
  const cycleNodes = detectCycleNodes(items.map((i) => i.uid), outgoing);
  for (const uid of cycleNodes) {
    const node = itemMap.get(uid);
    if (node) node.hints.hasCycle = true;
  }

  // 2. Ready frontier, overdue, stale in_progress
  let staleCount = 0;
  for (const item of items) {
    const closed = isItemClosed(item);
    const openBlockers = (incoming.get(item.uid) ?? []).filter((srcUid) => {
      const src = itemMap.get(srcUid);
      return src && !isItemClosed(src);
    });

    if (!closed && item.dueAt) {
      const dueMs = Date.parse(item.dueAt);
      if (!Number.isNaN(dueMs) && dueMs < nowMs) {
        item.hints.isOverdue = true;
      }
    }

    if (item.status === 'in_progress') {
      const latestActivity = item.liveAgents.reduce<number>((acc, agent) => {
        const ts = Date.parse(agent.lastHeartbeatAt ?? agent.startedAt ?? '');
        return Number.isNaN(ts) ? acc : Math.max(acc, ts);
      }, Date.parse(item.updatedAt));

      const hasFreshRunningAgent = item.liveAgents.some((a) => a.runState === 'running');
      if (!hasFreshRunningAgent && !Number.isNaN(latestActivity) && nowMs - latestActivity > staleLeaseMs) {
        item.hints.isStaleInProgress = true;
        staleCount += 1;
      }
    }

    const deferredInFuture = item.deferUntil ? Date.parse(item.deferUntil) > nowMs : false;
    const computedReady =
      !closed &&
      item.status === 'open' &&
      !deferredInFuture &&
      openBlockers.length === 0 &&
      !item.hints.hasCycle;

    // Containers (milestone/epic) are structural; ready frontier highlights actionable work items
    if (!HIERARCHY_CONTAINER_KINDS.has(item.kind)) {
      item.hints.isReadyFrontier = readySet.size > 0
        ? (readySet.has(item.uid) || computedReady)
        : computedReady;
    }

    if (!closed && openBlockers.length > 0 && item.status !== 'in_progress') {
      item.statusCategory = 'blocked';
    } else if (item.hints.isReadyFrontier) {
      item.statusCategory = 'ready';
    }
  }

  // 3. Transitive open downstream unblock count (blast radius)
  for (const item of items) {
    if (isItemClosed(item)) continue;
    const visited = new Set<string>();
    const stack = [...(outgoing.get(item.uid) ?? [])];
    while (stack.length > 0) {
      const nextUid = stack.pop()!;
      if (visited.has(nextUid) || nextUid === item.uid) continue;
      visited.add(nextUid);
      const nextNode = itemMap.get(nextUid);
      if (nextNode && !isItemClosed(nextNode)) {
        for (const dep of outgoing.get(nextUid) ?? []) {
          stack.push(dep);
        }
      }
    }
    let openCount = 0;
    for (const vUid of visited) {
      const node = itemMap.get(vUid);
      if (node && !isItemClosed(node)) openCount += 1;
    }
    item.hints.transitiveUnblockCount = openCount;
    item.hints.isBottleneck = openCount >= 2;
  }

  // 4. Critical path spine over unclosed acyclic blocking subgraph
  const memoDepth = new Map<string, number>();
  const nextCritical = new Map<string, string | null>();
  const visiting = new Set<string>();

  function longestOpenChain(uid: string): number {
    if (memoDepth.has(uid)) return memoDepth.get(uid)!;
    const node = itemMap.get(uid);
    if (!node || isItemClosed(node) || node.hints.hasCycle) {
      memoDepth.set(uid, 0);
      return 0;
    }
    if (visiting.has(uid)) return 0;
    visiting.add(uid);

    let bestChildLen = 0;
    let bestChild: string | null = null;
    for (const targetUid of outgoing.get(uid) ?? []) {
      const target = itemMap.get(targetUid);
      if (!target || isItemClosed(target) || target.hints.hasCycle) continue;
      const candidateLen = longestOpenChain(targetUid);
      if (
        candidateLen > bestChildLen ||
        (candidateLen === bestChildLen &&
          bestChild !== null &&
          target.priority < (itemMap.get(bestChild)?.priority ?? 99))
      ) {
        bestChildLen = candidateLen;
        bestChild = targetUid;
      }
    }

    visiting.delete(uid);
    const total = 1 + bestChildLen;
    memoDepth.set(uid, total);
    nextCritical.set(uid, bestChild);
    return total;
  }

  let maxChainLen = 0;
  for (const item of items) {
    if (isItemClosed(item) || item.hints.hasCycle) continue;
    const len = longestOpenChain(item.uid);
    item.hints.criticalPathDepth = len;
    if (len > maxChainLen) maxChainLen = len;
  }

  if (maxChainLen >= 2) {
    const criticalEdgePairs = new Set<string>();
    for (const item of items) {
      if (item.hints.criticalPathDepth === maxChainLen) {
        let cursor: string | null = item.uid;
        while (cursor) {
          const curNode = itemMap.get(cursor);
          if (curNode) curNode.hints.isOnCriticalPath = true;
          const nxt: string | null = nextCritical.get(cursor) ?? null;
          if (nxt) {
            criticalEdgePairs.add(`${cursor}->${nxt}`);
          }
          cursor = nxt;
        }
      }
    }
    for (const edge of edges) {
      if (criticalEdgePairs.has(`${edge.sourceUid}->${edge.targetUid}`)) {
        edge.isOnCriticalPath = true;
      }
    }
  }

  // 5. Hierarchical parent-child tree & bottom-up rollups
  const childrenByParent = new Map<string, WorkItemNode[]>();
  const projectHasContainers = new Set<string>();
  for (const item of items) {
    if (HIERARCHY_CONTAINER_KINDS.has(item.kind)) {
      projectHasContainers.add(item.projectId);
    }
    if (item.parentUid && itemMap.has(item.parentUid)) {
      const list = childrenByParent.get(item.parentUid) ?? [];
      list.push(item);
      childrenByParent.set(item.parentUid, list);
    }
  }

  const rollupVisited = new Set<string>();
  function computeRollup(uid: string): WorkItemNode['hints']['rollup'] {
    const node = itemMap.get(uid)!;
    if (rollupVisited.has(uid)) return node.hints.rollup;
    rollupVisited.add(uid);

    const children = childrenByParent.get(uid) ?? [];
    if (children.length === 0) return node.hints.rollup;

    let totalDescendantCount = 0;
    let doneCount = 0;
    let inProgressCount = 0;
    let readyCount = 0;
    let blockedCount = 0;
    let hasChildRisk = false;
    const activeAgentsMap = new Map<string, LiveAgentPresence>();

    for (const child of children) {
      const childRollup = computeRollup(child.uid);
      const isContainer = HIERARCHY_CONTAINER_KINDS.has(child.kind) && childRollup.totalDescendantCount > 0;

      if (isContainer) {
        totalDescendantCount += childRollup.totalDescendantCount;
        doneCount += childRollup.doneCount;
        inProgressCount += childRollup.inProgressCount;
        readyCount += childRollup.readyCount;
        blockedCount += childRollup.blockedCount;
      } else {
        totalDescendantCount += 1;
        if (isItemClosed(child)) doneCount += 1;
        else if (child.status === 'in_progress') inProgressCount += 1;
        else if (child.statusCategory === 'blocked') blockedCount += 1;
        else if (child.hints.isReadyFrontier) readyCount += 1;
      }

      if (
        childRollup.hasChildRisk ||
        child.statusCategory === 'blocked' ||
        child.hints.isStaleInProgress ||
        child.hints.isOverdue ||
        child.hints.hasCycle
      ) {
        hasChildRisk = true;
      }

      for (const agent of [...child.liveAgents, ...childRollup.activeAgents]) {
        activeAgentsMap.set(`${agent.provider}:${agent.sessionId ?? agent.actorName}`, agent);
      }
    }

    node.hints.rollup = {
      totalDescendantCount,
      doneCount,
      inProgressCount,
      readyCount,
      blockedCount,
      activeAgents: [...activeAgentsMap.values()],
      hasChildRisk
    };
    return node.hints.rollup;
  }

  for (const item of items) {
    computeRollup(item.uid);
    // Leaf task in a project that uses milestones/epics, yet has no parent and no edges
    if (
      !HIERARCHY_CONTAINER_KINDS.has(item.kind) &&
      !item.parentUid &&
      (allDegree.get(item.uid) ?? 0) === 0 &&
      projectHasContainers.has(item.projectId)
    ) {
      item.hints.isOrphan = true;
    }
  }

  // 6. Project-level rollups
  const itemsByProject = new Map<string, WorkItemNode[]>();
  for (const item of items) {
    const list = itemsByProject.get(item.projectId) ?? [];
    list.push(item);
    itemsByProject.set(item.projectId, list);
  }

  const enrichedProjects: ProjectSummary[] = projects.map((proj) => {
    const projItems = itemsByProject.get(proj.id) ?? [];
    const leafItems = projItems.filter((i) => !HIERARCHY_CONTAINER_KINDS.has(i.kind));
    const metricItems = leafItems.length > 0 ? leafItems : projItems;
    const activeAgentsMap = new Map<string, LiveAgentPresence>();

    let doneCount = 0;
    let inProgressCount = 0;
    let readyCount = 0;
    let blockedCount = 0;
    let hasRisk = false;

    for (const item of metricItems) {
      if (isItemClosed(item)) doneCount += 1;
      else if (item.status === 'in_progress') inProgressCount += 1;
      else if (item.statusCategory === 'blocked') blockedCount += 1;
      else if (item.hints.isReadyFrontier) readyCount += 1;

      if (item.statusCategory === 'blocked' || item.hints.isStaleInProgress || item.hints.isOverdue || item.hints.hasCycle) {
        hasRisk = true;
      }
      for (const a of item.liveAgents) {
        activeAgentsMap.set(`${a.provider}:${a.sessionId ?? a.actorName}`, a);
      }
    }

    return {
      ...proj,
      totalCount: metricItems.length,
      doneCount,
      inProgressCount,
      readyCount,
      blockedCount,
      activeAgents: [...activeAgentsMap.values()],
      hasRisk
    };
  });

  return {
    items,
    edges,
    projects: enrichedProjects,
    criticalPathLength: maxChainLen,
    cycleCount: cycleNodes.size,
    staleCount
  };
}

function detectCycleNodes(uids: string[], outgoing: Map<string, string[]>): Set<string> {
  let index = 0;
  const indices = new Map<string, number>();
  const lowlink = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const inCycle = new Set<string>();

  function strongConnect(v: string) {
    indices.set(v, index);
    lowlink.set(v, index);
    index += 1;
    stack.push(v);
    onStack.add(v);

    for (const w of outgoing.get(v) ?? []) {
      if (!indices.has(w)) {
        strongConnect(w);
        lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
      } else if (onStack.has(w)) {
        lowlink.set(v, Math.min(lowlink.get(v)!, indices.get(w)!));
      }
    }

    if (lowlink.get(v) === indices.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);

      if (component.length > 1) {
        for (const node of component) inCycle.add(node);
      }
    }
  }

  for (const uid of uids) {
    if (!indices.has(uid)) strongConnect(uid);
  }
  return inCycle;
}

import {
  type DependencyEdge,
  HIERARCHY_CONTAINER_KINDS,
  type ProjectSummary,
  type WorkItemNode,
  type WorkspaceSnapshot
} from './domain.js';
import { isItemClosed } from './graph-analytics.js';

export const TICKET_STATES = ['running', 'ready', 'blocked', 'set-aside', 'closed'] as const;
export type TicketState = (typeof TICKET_STATES)[number];
export type StateCounts = Record<TicketState, number>;

export const TICKET_STATE_NAMES: Record<TicketState, string> = {
  running: 'Running',
  ready: 'Ready',
  blocked: 'Blocked',
  'set-aside': 'Set aside',
  closed: 'Closed'
};

export interface TicketFlag {
  text: string;
  tone: 'plain' | 'warning' | 'blocked';
  isMinor: boolean;
}

export interface TicketIndex {
  byUid: ReadonlyMap<string, WorkItemNode>;
  projects: ReadonlyMap<string, ProjectSummary>;
  itemsByProject: ReadonlyMap<string, WorkItemNode[]>;
  rootsByProject: ReadonlyMap<string, WorkItemNode[]>;
  childrenOf: ReadonlyMap<string, WorkItemNode[]>;
  parentOf: ReadonlyMap<string, WorkItemNode>;
  waitsFor: ReadonlyMap<string, WorkItemNode[]>;
  unblocks: ReadonlyMap<string, WorkItemNode[]>;
  idPrefixByProject: ReadonlyMap<string, string>;
}

export function ticketState(item: WorkItemNode): TicketState {
  if (isItemClosed(item)) return 'closed';
  if (item.status === 'in_progress') return 'running';
  if (item.statusCategory === 'blocked') return 'blocked';
  return item.hints.isReadyFrontier ? 'ready' : 'set-aside';
}

export function isContainer(item: WorkItemNode): boolean {
  return HIERARCHY_CONTAINER_KINDS.has(item.kind);
}

export function countStates(items: Iterable<WorkItemNode>): StateCounts {
  const counts: StateCounts = { running: 0, ready: 0, blocked: 0, 'set-aside': 0, closed: 0 };
  for (const item of items) counts[ticketState(item)] += 1;
  return counts;
}

export function openCount(counts: StateCounts): number {
  return counts.running + counts.ready + counts.blocked + counts['set-aside'];
}

export function projectTickets(index: TicketIndex, projectId: string): WorkItemNode[] {
  return (index.itemsByProject.get(projectId) ?? []).filter((item) => !isContainer(item));
}

export function shortTicketId(index: TicketIndex, item: WorkItemNode): string {
  const prefix = index.idPrefixByProject.get(item.projectId);
  return prefix && item.id.startsWith(prefix) ? item.id.slice(prefix.length) : item.id;
}

export function ticketFlags(index: TicketIndex, item: WorkItemNode): TicketFlag[] {
  const state = ticketState(item);
  if (state === 'closed') return [];
  const isOpen = (other: WorkItemNode) => ticketState(other) !== 'closed';
  const waits = (index.waitsFor.get(item.uid) ?? []).filter(isOpen);
  const unblocks = (index.unblocks.get(item.uid) ?? []).filter(isOpen);
  const flags: TicketFlag[] = [];
  if (item.hints.isStaleInProgress) {
    flags.push({ text: 'no recent update', tone: 'warning', isMinor: true });
  }
  if (state === 'set-aside') {
    const text = isContainer(item) ? 'no tickets yet' : item.status;
    flags.push({ text, tone: 'plain', isMinor: false });
  }
  if (waits.length > 0) {
    const others = waits.length > 1 ? ` +${waits.length - 1}` : '';
    const text = `waits for ${shortTicketId(index, waits[0])}${others}`;
    flags.push({ text, tone: 'blocked', isMinor: false });
  }
  if (unblocks.length > 0) {
    flags.push({ text: `unblocks ${unblocks.length}`, tone: 'plain', isMinor: true });
  }
  return flags;
}

export function compareTickets(a: WorkItemNode, b: WorkItemNode): number {
  return (
    TICKET_STATES.indexOf(ticketState(a)) - TICKET_STATES.indexOf(ticketState(b)) ||
    a.priority - b.priority ||
    a.id.localeCompare(b.id, undefined, { numeric: true })
  );
}

export function ancestorsOf(index: TicketIndex, uid: string): WorkItemNode[] {
  const ancestors: WorkItemNode[] = [];
  let parent = index.parentOf.get(uid);
  while (parent) {
    ancestors.push(parent);
    parent = index.parentOf.get(parent.uid);
  }
  return ancestors;
}

export function descendantTickets(index: TicketIndex, uid: string): WorkItemNode[] {
  return (index.childrenOf.get(uid) ?? []).flatMap((child) => [
    ...(isContainer(child) ? [] : [child]),
    ...descendantTickets(index, child.uid)
  ]);
}

export function topGroupOf(index: TicketIndex, item: WorkItemNode): WorkItemNode | null {
  const top = ancestorsOf(index, item.uid).at(-1);
  if (top) return top;
  return isContainer(item) || index.childrenOf.has(item.uid) ? item : null;
}

export function buildTicketIndex(
  snapshot: Pick<WorkspaceSnapshot, 'projects' | 'items' | 'edges'>
): TicketIndex {
  const byUid = new Map(snapshot.items.map((item) => [item.uid, item]));
  const parentOf = parentsWithoutLoops(snapshot.items, byUid);
  const itemsByProject = new Map<string, WorkItemNode[]>();
  const rootsByProject = new Map<string, WorkItemNode[]>();
  const childrenOf = new Map<string, WorkItemNode[]>();

  for (const item of snapshot.items) {
    append(itemsByProject, item.projectId, item);
    const parent = parentOf.get(item.uid);
    if (parent) append(childrenOf, parent.uid, item);
    else append(rootsByProject, item.projectId, item);
  }

  const { waitsFor, unblocks } = linkDependencies(snapshot.edges, byUid);
  return {
    byUid,
    projects: new Map(snapshot.projects.map((project) => [project.id, project])),
    itemsByProject,
    rootsByProject,
    childrenOf,
    parentOf,
    waitsFor,
    unblocks,
    idPrefixByProject: new Map(
      [...itemsByProject].map(([projectId, items]) => [projectId, commonIdPrefix(items)])
    )
  };
}

function append<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

function parentsWithoutLoops(
  items: WorkItemNode[],
  byUid: ReadonlyMap<string, WorkItemNode>
): Map<string, WorkItemNode> {
  const parentOf = new Map<string, WorkItemNode>();
  for (const item of items) {
    const parent = item.parentUid ? byUid.get(item.parentUid) : undefined;
    if (!parent || parent.projectId !== item.projectId) continue;
    let ancestor: WorkItemNode | undefined = parent;
    while (ancestor && ancestor.uid !== item.uid) ancestor = parentOf.get(ancestor.uid);
    if (!ancestor) parentOf.set(item.uid, parent);
  }
  return parentOf;
}

function linkDependencies(
  edges: DependencyEdge[],
  byUid: ReadonlyMap<string, WorkItemNode>
): Pick<TicketIndex, 'waitsFor' | 'unblocks'> {
  const waitsFor = new Map<string, WorkItemNode[]>();
  const unblocks = new Map<string, WorkItemNode[]>();
  const seen = new Set<string>();
  for (const edge of edges) {
    const source = byUid.get(edge.sourceUid);
    const target = byUid.get(edge.targetUid);
    const key = `${edge.sourceUid} ${edge.targetUid}`;
    if (edge.kind === 'relates-to' || !source || !target || source === target || seen.has(key)) {
      continue;
    }
    seen.add(key);
    append(waitsFor, target.uid, source);
    append(unblocks, source.uid, target);
  }
  return { waitsFor, unblocks };
}

function commonIdPrefix(items: WorkItemNode[]): string {
  const uses = new Map<string, number>();
  for (const { id } of items) {
    const cut = id.lastIndexOf('-') + 1;
    if (cut > 0 && cut < id.length)
      uses.set(id.slice(0, cut), (uses.get(id.slice(0, cut)) ?? 0) + 1);
  }
  return [...uses].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}

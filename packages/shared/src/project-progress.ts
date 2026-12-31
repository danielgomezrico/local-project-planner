import type { WorkItemNode } from './domain.js';
import {
  ancestorsOf,
  compareTickets,
  projectTickets,
  type TicketIndex,
  ticketState
} from './ticket-index.js';

export const PROGRESS_STAGES = ['implemented', 'in-progress', 'planned', 'backlog'] as const;
export type ProgressStage = (typeof PROGRESS_STAGES)[number];
export type StageCounts = Record<ProgressStage, number>;

export const PROGRESS_STAGE_NAMES: Record<ProgressStage, string> = {
  implemented: 'implemented',
  'in-progress': 'in progress',
  planned: 'planned',
  backlog: 'in the backlog'
};

const BACKLOG_PRIORITY = 4;
const DROPPED_STATUS = 'not-possible';

export interface EpicProgress {
  epic: WorkItemNode;
  counts: StageCounts;
}

export interface MilestoneProgress {
  milestone: WorkItemNode | null;
  counts: StageCounts;
  epics: EpicProgress[];
  loose: StageCounts;
}

export interface ProjectProgress {
  counts: StageCounts;
  milestones: MilestoneProgress[];
}

export function progressStage(item: WorkItemNode): ProgressStage | null {
  if (item.status === DROPPED_STATUS) return null;
  const state = ticketState(item);
  if (state === 'closed') return 'implemented';
  if (state === 'running') return 'in-progress';
  const isLater = item.statusCategory === 'deferred' || item.priority >= BACKLOG_PRIORITY;
  return isLater ? 'backlog' : 'planned';
}

export function countStages(items: Iterable<WorkItemNode>): StageCounts {
  const counts: StageCounts = { implemented: 0, 'in-progress': 0, planned: 0, backlog: 0 };
  for (const item of items) {
    const stage = progressStage(item);
    if (stage) counts[stage] += 1;
  }
  return counts;
}

export function stageTotal(counts: StageCounts): number {
  return PROGRESS_STAGES.reduce((sum, stage) => sum + counts[stage], 0);
}

export function percentImplemented(counts: StageCounts): number | null {
  const total = stageTotal(counts);
  return total === 0 ? null : Math.floor((counts.implemented / total) * 100);
}

export function buildProjectProgress(index: TicketIndex, projectId: string): ProjectProgress {
  const items = index.itemsByProject.get(projectId) ?? [];
  const tickets = projectTickets(index, projectId);
  const placeByUid = new Map(items.map((item) => [item.uid, placeOf(index, item)]));
  const isIn = (item: WorkItemNode, milestone: WorkItemNode | null) =>
    placeByUid.get(item.uid)?.milestone === milestone;

  const groupOf = (milestone: WorkItemNode | null): MilestoneProgress => {
    const inGroup = tickets.filter((ticket) => isIn(ticket, milestone));
    const under = (epic: WorkItemNode | null) =>
      countStages(inGroup.filter((ticket) => placeByUid.get(ticket.uid)?.epic === epic));
    const epics = items
      .filter((item) => item.kind === 'epic' && isIn(item, milestone))
      .filter((item) => !placeByUid.get(item.uid)?.epic)
      .sort(compareTickets)
      .map((epic) => ({ epic, counts: under(epic) }));
    return { milestone, counts: countStages(inGroup), epics, loose: under(null) };
  };

  const milestones = items.filter((item) => item.kind === 'milestone').sort(compareTickets);
  const rest = groupOf(null);
  const hasRest = rest.epics.length > 0 || stageTotal(rest.loose) > 0;
  return {
    counts: countStages(tickets),
    milestones: [...milestones.map(groupOf), ...(hasRest ? [rest] : [])]
  };
}

function placeOf(
  index: TicketIndex,
  item: WorkItemNode
): { milestone: WorkItemNode | null; epic: WorkItemNode | null } {
  const ancestors = ancestorsOf(index, item.uid);
  const position = ancestors.findIndex((ancestor) => ancestor.kind === 'milestone');
  const below = position < 0 ? ancestors : ancestors.slice(0, position);
  return {
    milestone: ancestors[position] ?? null,
    epic: below.filter((ancestor) => ancestor.kind === 'epic').at(-1) ?? null
  };
}

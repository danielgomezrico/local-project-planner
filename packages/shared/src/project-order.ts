import type { ProjectSummary } from './domain.js';
import { compareProjects, PROJECT_STATUSES } from './project-profile.js';
import { countStages, percentImplemented } from './project-progress.js';
import { countStates, openCount, projectTickets, type TicketIndex } from './ticket-index.js';

export const PROJECT_ORDERS = [
  'last-commit',
  'last-ticket-change',
  'status',
  'open-tickets',
  'percent-done',
  'name'
] as const;
export type ProjectOrder = (typeof PROJECT_ORDERS)[number];

export const DEFAULT_PROJECT_ORDER: ProjectOrder = 'last-commit';

export const PROJECT_ORDER_NAMES: Record<ProjectOrder, string> = {
  'last-commit': 'Last commit',
  'last-ticket-change': 'Last ticket change',
  status: 'Status',
  'open-tickets': 'Open tickets',
  'percent-done': 'Percent done',
  name: 'Name'
};

const UNKNOWN_RANK = -1;

const RANKS: Record<ProjectOrder, (index: TicketIndex, project: ProjectSummary) => number> = {
  'last-commit': (_index, project) => momentRank(project.lastCommitAt),
  'last-ticket-change': (index, project) => momentRank(lastTicketChange(index, project.id)),
  status: (_index, { profile }) =>
    profile ? PROJECT_STATUSES.length - PROJECT_STATUSES.indexOf(profile.status) : UNKNOWN_RANK,
  'open-tickets': (index, project) => openCount(countStates(projectTickets(index, project.id))),
  'percent-done': (index, project) =>
    percentImplemented(countStages(projectTickets(index, project.id))) ?? UNKNOWN_RANK,
  name: () => 0
};

export function isProjectOrder(value: unknown): value is ProjectOrder {
  return PROJECT_ORDERS.some((order) => order === value);
}

export function lastTicketChange(index: TicketIndex, projectId: string): string | undefined {
  let last: string | undefined;
  for (const { updatedAt } of index.itemsByProject.get(projectId) ?? []) {
    if (momentRank(updatedAt) > momentRank(last)) last = updatedAt;
  }
  return last;
}

export function orderMoment(
  index: TicketIndex,
  project: ProjectSummary,
  order: ProjectOrder
): string | undefined {
  if (order === 'last-commit') return project.lastCommitAt;
  return order === 'last-ticket-change' ? lastTicketChange(index, project.id) : undefined;
}

export function sortProjects(index: TicketIndex, order: ProjectOrder): ProjectSummary[] {
  return [...index.projects.values()]
    .map((project) => ({ project, rank: RANKS[order](index, project) }))
    .sort((a, b) => b.rank - a.rank || compareProjects(a.project, b.project))
    .map(({ project }) => project);
}

function momentRank(moment: string | undefined): number {
  const time = moment ? Date.parse(moment) : Number.NaN;
  return Number.isNaN(time) ? UNKNOWN_RANK : time;
}

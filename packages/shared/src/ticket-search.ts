import type { ProjectSummary, WorkItemNode } from './domain.js';
import { projectTitle } from './project-profile.js';
import { compareTickets, isContainer, type TicketIndex, ticketState } from './ticket-index.js';

export type JumpResult =
  | { kind: 'project'; project: ProjectSummary }
  | { kind: 'ticket'; item: WorkItemNode; project: ProjectSummary };

export function searchJumpTargets(
  index: TicketIndex,
  query: string,
  options: { currentProjectId: string | null; limit: number }
): JumpResult[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const hasWords = (text: string) => words.every((word) => text.toLowerCase().includes(word));
  const mainProjects = [...index.projects.values()].filter((project) => !project.worktreeOf);

  const projects =
    words.length > 0
      ? mainProjects.filter((project) => hasWords(`${projectTitle(project)} ${project.name}`))
      : [];
  const tickets = mainProjects
    .flatMap((project) =>
      (index.itemsByProject.get(project.id) ?? []).map((item) => ({ item, project }))
    )
    .filter(({ item, project }) =>
      words.length > 0
        ? hasWords(`${item.title} ${item.id} ${projectTitle(project)} ${project.name}`)
        : !isContainer(item) && ticketState(item) === 'running'
    )
    .sort(
      (a, b) =>
        Number(b.project.id === options.currentProjectId) -
          Number(a.project.id === options.currentProjectId) || compareTickets(a.item, b.item)
    );

  return [
    ...projects.map((project): JumpResult => ({ kind: 'project', project })),
    ...tickets.map(({ item, project }): JumpResult => ({ kind: 'ticket', item, project }))
  ].slice(0, options.limit);
}

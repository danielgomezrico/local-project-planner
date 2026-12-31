import type { WorkspaceSnapshot } from './domain.js';
import { type ProjectProfile, projectTitle } from './project-profile.js';
import { countStages, percentImplemented, type StageCounts } from './project-progress.js';
import { buildTicketIndex, projectTickets } from './ticket-index.js';

export interface ProjectReport extends Partial<ProjectProfile> {
  name: string;
  path: string;
  lastCommitAt?: string;
  tickets: StageCounts;
  percentImplemented: number | null;
  problems: string[];
}

export function reportProjects(snapshot: WorkspaceSnapshot): ProjectReport[] {
  const index = buildTicketIndex(snapshot);
  return snapshot.projects
    .filter((project) => !project.worktreeOf)
    .map((project) => {
      const tickets = countStages(projectTickets(index, project.id));
      return {
        ...project.profile,
        name: projectTitle(project),
        path: project.path,
        lastCommitAt: project.lastCommitAt,
        tickets,
        percentImplemented: percentImplemented(tickets),
        problems: [
          project.profileError && `project.yaml: ${project.profileError}`,
          !project.profile && !project.profileError && 'project.yaml is missing',
          project.error && `tickets: ${project.error}`
        ].filter((problem): problem is string => Boolean(problem))
      };
    });
}

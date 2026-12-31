import {
  compareProjects,
  countStages,
  PROJECT_STATUS_NAMES,
  PROJECT_STATUSES,
  type ProjectSummary,
  projectTickets,
  projectTitle,
  stageTotal,
  type TicketIndex
} from '@beads-viz/shared';
import { OutsideLink, PlatformList } from './ProjectFacts.js';
import { StageBar, StagePercent } from './StageBar.js';

export interface ProjectHomeProps {
  index: TicketIndex;
  onOpenProject: (projectId: string) => void;
}

export function ProjectHome({ index, onOpenProject }: ProjectHomeProps) {
  const projects = [...index.projects.values()]
    .filter((project) => !project.worktreeOf)
    .sort(compareProjects);
  const groups = [
    ...PROJECT_STATUSES.map((status) => ({
      name: PROJECT_STATUS_NAMES[status],
      projects: projects.filter((project) => project.profile?.status === status)
    })),
    { name: 'No status yet', projects: projects.filter((project) => !project.profile) }
  ].filter((group) => group.projects.length > 0);

  return (
    <div className="home">
      {groups.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h2>
            {group.name} <span>{group.projects.length}</span>
          </h2>
          <ul>
            {group.projects.map((project) => (
              <HomeRow
                key={project.id}
                index={index}
                project={project}
                onOpen={() => onOpenProject(project.id)}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

interface HomeRowProps {
  index: TicketIndex;
  project: ProjectSummary;
  onOpen: () => void;
}

function HomeRow({ index, project, onOpen }: HomeRowProps) {
  const counts = countStages(projectTickets(index, project.id));
  const total = stageTotal(counts);
  const { profile, profileError } = project;
  return (
    <li className="home-row" data-home-project={project.id}>
      <div className="home-row__name">
        <button type="button" onClick={onOpen}>
          {projectTitle(project)}
        </button>
        {profileError ? (
          <p className="is-wrong">project.yaml is wrong. {profileError}</p>
        ) : (
          <p>{profile ? profile.summary : 'No project.yaml'}</p>
        )}
      </div>
      <PlatformList platforms={profile?.platforms} />
      <ul className="home-row__places">
        {(profile?.deployments ?? []).map((deployment) => (
          <li key={`${deployment.name} ${deployment.url}`}>
            <OutsideLink url={deployment.url}>{deployment.name}</OutsideLink>
          </li>
        ))}
      </ul>
      <div className="home-row__progress">
        <StageBar counts={counts} />
        <span>{total === 0 ? 'No tickets' : `${counts.implemented} of ${total}`}</span>
        <StagePercent counts={counts} />
      </div>
    </li>
  );
}

import {
  countStages,
  lastTicketChange,
  PROJECT_ORDER_NAMES,
  PROJECT_STATUS_NAMES,
  PROJECT_STATUSES,
  type ProjectOrder,
  type ProjectSummary,
  projectTickets,
  projectTitle,
  sortProjects,
  stageTotal,
  type TicketIndex
} from '@local-project-planner/shared';
import { useMemo } from 'react';
import {
  OutsideLink,
  PlatformList,
  StageBar,
  StagePercent,
  StatusTag,
  shownDay
} from '../adapters/project-marks.js';
import { useRowMotion } from '../adapters/row-motion.js';

export interface ProjectHomeProps {
  index: TicketIndex;
  order: ProjectOrder;
  onOpenProject: (projectId: string) => void;
}

export function ProjectHome({ index, order, onOpenProject }: ProjectHomeProps) {
  const homeRef = useRowMotion<HTMLDivElement>();
  const projects = useMemo(
    () => sortProjects(index, order).filter((project) => !project.worktreeOf),
    [index, order]
  );
  const row = (project: ProjectSummary) => (
    <HomeRow
      key={project.id}
      index={index}
      project={project}
      order={order}
      onOpen={() => onOpenProject(project.id)}
    />
  );
  if (order !== 'status') {
    return (
      <div ref={homeRef} className="home">
        <section className="is-flat" aria-label={`By ${PROJECT_ORDER_NAMES[order].toLowerCase()}`}>
          <ul>{projects.map(row)}</ul>
        </section>
      </div>
    );
  }

  const groups = [
    ...PROJECT_STATUSES.map((status) => ({
      name: PROJECT_STATUS_NAMES[status],
      projects: projects.filter((project) => project.profile?.status === status)
    })),
    { name: 'No status yet', projects: projects.filter((project) => !project.profile) }
  ].filter((group) => group.projects.length > 0);

  return (
    <div ref={homeRef} className="home">
      {groups.map((group) => (
        <section key={group.name} aria-label={group.name}>
          <h2>
            {group.name} <span>{group.projects.length}</span>
          </h2>
          <ul>{group.projects.map(row)}</ul>
        </section>
      ))}
    </div>
  );
}

interface HomeRowProps {
  index: TicketIndex;
  project: ProjectSummary;
  order: ProjectOrder;
  onOpen: () => void;
}

function HomeRow({ index, project, order, onOpen }: HomeRowProps) {
  const counts = countStages(projectTickets(index, project.id));
  const total = stageTotal(counts);
  const { profile, profileError } = project;
  const isByTicket = order === 'last-ticket-change';
  const moment = isByTicket ? lastTicketChange(index, project.id) : project.lastCommitAt;
  return (
    <li className="home-row" data-home-project={project.id} data-row={project.id}>
      <div className="home-row__name">
        <div className="home-row__title">
          <button type="button" onClick={onOpen}>
            {projectTitle(project)}
          </button>
          {profile && order !== 'status' && <StatusTag status={profile.status} />}
          <span className="home-row__moment">
            {isByTicket ? 'Ticket changed' : 'Committed'}{' '}
            {moment ? <time dateTime={moment}>{shownDay(moment)}</time> : 'never'}
          </span>
        </div>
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

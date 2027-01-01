import {
  countStates,
  openCount,
  orderMoment,
  type ProjectOrder,
  type ProjectSummary,
  projectTickets,
  projectTitle,
  sortProjects,
  type TicketIndex
} from '@local-project-planner/shared';
import { type ReactNode, useMemo, useState } from 'react';
import { ChevronRight, ProgressGlyph, Search, StateIcon } from '../adapters/icon-adapter.js';
import { shownDay } from '../adapters/project-marks.js';
import { useRowMotion } from '../adapters/row-motion.js';

const LISTED_STATES = ['running', 'ready', 'blocked'] as const;

export interface ProjectListProps {
  index: TicketIndex | null;
  currentProjectId: string | null;
  folderMenu: ReactNode;
  isHome: boolean;
  order: ProjectOrder;
  orderChoice: ReactNode;
  onOpenHome: () => void;
  onOpenProject: (projectId: string) => void;
  onJump: () => void;
}

export function ProjectList(props: ProjectListProps) {
  const { index, currentProjectId, folderMenu, order, onOpenProject, onJump } = props;
  const [openCopies, setOpenCopies] = useState<ReadonlySet<string>>(() => new Set());
  const [showEmpty, setShowEmpty] = useState(false);
  const listRef = useRowMotion<HTMLDivElement>();

  const projects = useMemo(() => (index ? sortProjects(index, order) : []), [index, order]);
  const isMain = (project: ProjectSummary) => !project.worktreeOf;
  const hasTickets = (project: ProjectSummary) => Boolean(index?.itemsByProject.has(project.id));
  const isShown = (project: ProjectSummary) =>
    hasTickets(project) || Boolean(project.profile ?? project.profileError);
  const listed = projects.filter((project) => isMain(project) && isShown(project));
  const empty = projects.filter((project) => isMain(project) && !isShown(project));

  const toggleCopies = (projectId: string) =>
    setOpenCopies((known) => {
      const next = new Set(known);
      if (!next.delete(projectId)) next.add(projectId);
      return next;
    });

  const entry = (project: ProjectSummary) =>
    index && (
      <ProjectEntry
        key={project.id}
        index={index}
        project={project}
        order={order}
        isCurrent={project.id === currentProjectId}
        onOpen={() => onOpenProject(project.id)}
      />
    );

  return (
    <nav className="projects" aria-label="Projects">
      {folderMenu}
      <button type="button" className="jump-button" onClick={onJump}>
        <Search size={14} aria-hidden="true" />
        Jump to a ticket
        <kbd>⌘K</kbd>
      </button>
      <div className="projects__head">
        <button
          type="button"
          className="home-button"
          aria-current={props.isHome ? 'page' : undefined}
          onClick={props.onOpenHome}
        >
          All projects
        </button>
        {props.orderChoice}
      </div>
      <div ref={listRef} className="projects__list">
        {!index &&
          ['a', 'b', 'c', 'd', 'e'].map((key) => (
            <div key={key} className="skeleton skeleton--project" />
          ))}
        {listed.map((project) => {
          const copies = projects.filter((copy) => copy.worktreeOf === project.id);
          const isOpen =
            openCopies.has(project.id) || copies.some((copy) => copy.id === currentProjectId);
          return (
            <div key={project.id} data-row={project.id}>
              {entry(project)}
              {copies.length > 0 && (
                <button
                  type="button"
                  className="fold-button"
                  aria-expanded={isOpen}
                  onClick={() => toggleCopies(project.id)}
                >
                  <ChevronRight size={13} className="chevron" aria-hidden="true" />
                  {copies.length} worktree {copies.length > 1 ? 'copies' : 'copy'}
                </button>
              )}
              {isOpen && <div className="projects__copies">{copies.map(entry)}</div>}
            </div>
          );
        })}
        {empty.length > 0 && (
          <div className="projects__empty">
            <button
              type="button"
              className="fold-button"
              aria-expanded={showEmpty}
              onClick={() => setShowEmpty(!showEmpty)}
            >
              <ChevronRight size={13} className="chevron" aria-hidden="true" />
              {empty.length} with nothing to show
            </button>
            {showEmpty &&
              empty.map((project) => (
                <p key={project.id} className="projects__reason">
                  {project.name}
                  <small>{project.error ?? 'No tickets yet'}</small>
                </p>
              ))}
          </div>
        )}
      </div>
    </nav>
  );
}

interface ProjectEntryProps {
  index: TicketIndex;
  project: ProjectSummary;
  order: ProjectOrder;
  isCurrent: boolean;
  onOpen: () => void;
}

function ProjectEntry({ index, project, order, isCurrent, onOpen }: ProjectEntryProps) {
  const moment = orderMoment(index, project, order);
  const counts = countStates(projectTickets(index, project.id));
  return (
    <button
      type="button"
      className="project"
      data-project={project.id}
      aria-current={isCurrent ? 'page' : undefined}
      onClick={onOpen}
    >
      <span className="project__name">
        <span>{projectTitle(project)}</span>
        <em>{openCount(counts)} open</em>
      </span>
      <ProgressGlyph counts={counts} />
      <span className="project__counts">
        {LISTED_STATES.filter((state) => counts[state] > 0).map((state) => (
          <span key={state}>
            <StateIcon state={state} />
            {counts[state]}
          </span>
        ))}
        {project.error && <span className="project__stale">not up to date</span>}
        {moment && !project.error && <time dateTime={moment}>{shownDay(moment)}</time>}
      </span>
    </button>
  );
}

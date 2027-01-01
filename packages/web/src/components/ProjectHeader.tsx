import {
  openCount,
  PROJECT_VIEWS,
  type ProjectSummary,
  type ProjectView,
  type StateCounts
} from '@local-project-planner/shared';
import { Activity, AlertTriangle, Menu, MessageSquare } from '../adapters/icon-adapter.js';

const VIEW_NAMES: Record<ProjectView, string> = {
  overview: 'Overview',
  outline: 'Outline',
  board: 'Board',
  dependencies: 'Dependencies'
};

export type PanelTab = 'details' | 'chat' | 'activity';

export interface ProjectHeaderProps {
  name: string;
  project: ProjectSummary | undefined;
  counts: StateCounts | null;
  view: ProjectView | null;
  linkedCount: number;
  panelTab: PanelTab | null;
  contextCount: number;
  onChangeView: (view: ProjectView) => void;
  onTogglePanel: (tab: PanelTab) => void;
  onOpenProjects: () => void;
}

export function ProjectHeader(props: ProjectHeaderProps) {
  const { name, project, counts, view, linkedCount, panelTab, contextCount } = props;
  return (
    <header className="project-header">
      <div className="project-header__title">
        <button
          type="button"
          className="projects-button"
          aria-label="Projects"
          onClick={props.onOpenProjects}
        >
          <Menu size={16} aria-hidden="true" />
        </button>
        <h1>{name}</h1>
        {counts && (
          <p>
            {openCount(counts)} open, {counts.closed} closed
          </p>
        )}
        <div className="project-header__actions">
          <button
            type="button"
            className="quiet-button"
            aria-pressed={panelTab === 'chat'}
            aria-label="Agent chat"
            onClick={() => props.onTogglePanel('chat')}
          >
            <MessageSquare size={14} aria-hidden="true" />
            <span>Agent chat{contextCount > 0 ? ` (${contextCount})` : ''}</span>
          </button>
          <button
            type="button"
            className="quiet-button"
            aria-pressed={panelTab === 'activity'}
            aria-label="Activity"
            onClick={() => props.onTogglePanel('activity')}
          >
            <Activity size={14} aria-hidden="true" />
            <span>Activity</span>
          </button>
        </div>
      </div>
      {project?.error && counts && (
        <p className="stale-note" role="status">
          <AlertTriangle size={14} aria-hidden="true" />
          Not updated since {formatMoment(project.lastSyncedAt)}. {project.error}. It is tried again
          by itself.
        </p>
      )}
      {view && (
        <nav className="tabs" aria-label="Views">
          {PROJECT_VIEWS.map((name) => (
            <button
              key={name}
              type="button"
              aria-current={view === name ? 'page' : undefined}
              onClick={() => props.onChangeView(name)}
            >
              {VIEW_NAMES[name]}
              {name === 'dependencies' && linkedCount > 0 && ` ${linkedCount}`}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}

function formatMoment(iso: string): string {
  const moment = new Date(iso);
  const time = moment.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const isToday = moment.toDateString() === new Date().toDateString();
  return isToday
    ? time
    : `${moment.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${time}`;
}

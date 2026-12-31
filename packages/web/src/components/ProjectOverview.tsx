import {
  type EpicProgress,
  type MilestoneProgress,
  type ProjectProgress,
  type ProjectSummary,
  percentImplemented,
  type StageCounts,
  stageTotal,
  ticketState
} from '@beads-viz/shared';
import { type ReactNode, useState } from 'react';
import { AlertTriangle, ChevronRight } from '../adapters/icon-adapter.js';
import { ProjectFacts } from './ProjectFacts.js';
import { StageBar, StageLegend, StagePercent } from './StageBar.js';

export interface ProjectOverviewProps {
  project: ProjectSummary;
  progress: ProjectProgress;
  onOpenEpic: (uid: string) => void;
}

export function ProjectOverview({ project, progress, onOpenEpic }: ProjectOverviewProps) {
  const percent = percentImplemented(progress.counts);
  return (
    <div className="overview">
      {project.profileError && (
        <p className="stale-note" role="alert">
          <AlertTriangle size={14} aria-hidden="true" />
          project.yaml is wrong. {project.profileError}
        </p>
      )}
      {project.profile && <ProjectFacts profile={project.profile} />}
      {!project.profile && !project.profileError && (
        <p className="overview__hint">
          No details yet. Add a <code>project.yaml</code> with <code>name</code> and{' '}
          <code>status</code> to {project.path}.
        </p>
      )}
      <section aria-label="Progress">
        {percent === null ? (
          <p className="overview__hint">
            No tickets yet. Create the first one with <code>bd create</code>.
          </p>
        ) : (
          <div className="overview__total">
            <p>
              <b>{percent}%</b> implemented
            </p>
            <StageBar counts={progress.counts} />
            <StageLegend counts={progress.counts} />
          </div>
        )}
        {progress.milestones.map((group) => (
          <Milestone key={group.milestone?.uid ?? 'none'} group={group} onOpenEpic={onOpenEpic} />
        ))}
      </section>
    </div>
  );
}

interface MilestoneProps {
  group: MilestoneProgress;
  onOpenEpic: (uid: string) => void;
}

function Milestone({ group, onOpenEpic }: MilestoneProps) {
  const { milestone, counts, epics, loose } = group;
  const [showFinished, setShowFinished] = useState(false);
  const isFinished = ({ epic }: EpicProgress) => ticketState(epic) === 'closed';
  const finished = epics.filter(isFinished);
  const title = milestone?.title ?? 'No milestone';

  const row = ({ epic, counts: epicCounts }: EpicProgress) => (
    <li key={epic.uid}>
      <button
        type="button"
        className="progress-row"
        data-epic={epic.uid}
        onClick={() => onOpenEpic(epic.uid)}
      >
        <ProgressCells
          name={epic.title}
          counts={epicCounts}
          empty={isFinished({ epic, counts: epicCounts }) ? 'Closed' : 'Not split yet'}
        />
      </button>
    </li>
  );

  return (
    <section className="milestone" aria-label={title}>
      <h2 className="progress-row">
        {milestone ? (
          <button type="button" onClick={() => onOpenEpic(milestone.uid)}>
            {title}
          </button>
        ) : (
          <span>{title}</span>
        )}
        <Cells counts={counts} empty={epics.length > 0 ? '' : 'No epics yet'} />
      </h2>
      <ul>
        {epics.filter((epic) => !isFinished(epic)).map(row)}
        {stageTotal(loose) > 0 && (
          <li className="progress-row is-loose">
            <ProgressCells name="No epic" counts={loose} empty="" />
          </li>
        )}
      </ul>
      {finished.length > 0 && (
        <>
          <button
            type="button"
            className="fold-button"
            aria-expanded={showFinished}
            onClick={() => setShowFinished(!showFinished)}
          >
            <ChevronRight size={13} className="chevron" aria-hidden="true" />
            {finished.length} finished {finished.length > 1 ? 'epics' : 'epic'}
          </button>
          {showFinished && <ul className="milestone__finished">{finished.map(row)}</ul>}
        </>
      )}
    </section>
  );
}

interface CellsProps {
  counts: StageCounts;
  empty: string;
}

function ProgressCells({ name, ...cells }: CellsProps & { name: ReactNode }) {
  return (
    <>
      <span className="progress-row__name">{name}</span>
      <Cells {...cells} />
    </>
  );
}

function Cells({ counts, empty }: CellsProps) {
  const total = stageTotal(counts);
  if (total === 0) return <span className="progress-row__empty">{empty}</span>;
  return (
    <>
      <StageBar counts={counts} />
      <span className="progress-row__count">
        {counts.implemented} of {total}
      </span>
      <StagePercent counts={counts} />
    </>
  );
}

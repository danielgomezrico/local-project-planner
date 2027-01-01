import {
  PROGRESS_STAGE_NAMES,
  PROGRESS_STAGES,
  PROJECT_STATUS_NAMES,
  type ProjectProfile,
  type ProjectStatus,
  percentImplemented,
  type StageCounts,
  stageTotal
} from '@local-project-planner/shared';
import type { ReactNode } from 'react';
import { ExternalLink } from './icon-adapter.js';

const SPECIAL_NAMES: Record<string, string> = { cli: 'CLI', ios: 'iOS', macos: 'macOS' };

export function shownName(key: string): string {
  return SPECIAL_NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

export function StatusTag({ status }: { status: ProjectStatus }) {
  return <span className={`status-tag is-${status}`}>{PROJECT_STATUS_NAMES[status]}</span>;
}

export function shownDay(iso: string, now = new Date()): string {
  const moment = new Date(iso);
  if (moment.toDateString() === now.toDateString()) {
    return moment.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  }
  const isThisYear = moment.getFullYear() === now.getFullYear();
  return moment.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    ...(isThisYear ? {} : { year: 'numeric' })
  });
}

export function OutsideLink({ url, children }: { url: string; children: ReactNode }) {
  return (
    <a className="outside-link" href={url} target="_blank" rel="noreferrer" title={url}>
      {children}
      <ExternalLink size={12} aria-hidden="true" />
    </a>
  );
}

export function PlatformList({ platforms }: Pick<ProjectProfile, 'platforms'>) {
  return (
    <ul className="platforms">
      {Object.entries(platforms ?? {}).map(([platform, status]) => (
        <li key={platform}>
          {shownName(platform)}
          <StatusTag status={status} />
        </li>
      ))}
    </ul>
  );
}

function describe(counts: StageCounts): string {
  return PROGRESS_STAGES.filter((stage) => counts[stage] > 0)
    .map((stage) => `${counts[stage]} ${PROGRESS_STAGE_NAMES[stage]}`)
    .join(', ');
}

export function StageBar({ counts }: { counts: StageCounts }) {
  const total = stageTotal(counts);
  if (total === 0) return <span className="stages is-empty" aria-hidden="true" />;
  const text = describe(counts);
  return (
    <span className="stages" role="img" aria-label={text} title={text}>
      {PROGRESS_STAGES.map((stage) => (
        <span
          key={stage}
          className={`is-${stage}`}
          style={{ width: `${(counts[stage] / total) * 100}%` }}
        />
      ))}
    </span>
  );
}

export function StageLegend({ counts }: { counts: StageCounts }) {
  return (
    <ul className="stage-legend">
      {PROGRESS_STAGES.map((stage) => (
        <li key={stage}>
          <i className={`is-${stage}`} aria-hidden="true" />
          <b>{counts[stage]}</b> {PROGRESS_STAGE_NAMES[stage]}
        </li>
      ))}
    </ul>
  );
}

export function StagePercent({ counts }: { counts: StageCounts }) {
  const percent = percentImplemented(counts);
  return <span className="stage-percent">{percent === null ? '' : `${percent}%`}</span>;
}

import {
  PROGRESS_STAGE_NAMES,
  PROGRESS_STAGES,
  percentImplemented,
  type StageCounts,
  stageTotal
} from '@beads-viz/shared';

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

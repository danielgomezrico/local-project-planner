import {
  openCount,
  type StateCounts,
  TICKET_STATE_NAMES,
  type TicketFilter
} from '@local-project-planner/shared';
import { StateIcon } from '../adapters/icon-adapter.js';

const FILTER_STATES = ['running', 'ready', 'blocked', 'set-aside'] as const;

export interface TicketToolsProps {
  view: 'outline' | 'board';
  counts: StateCounts;
  filter: TicketFilter;
  hasCollapsed: boolean;
  byEpic: boolean;
  onChangeFilter: (change: Partial<Pick<TicketFilter, 'state' | 'query'>>) => void;
  onToggleClosed: () => void;
  onToggleByEpic: () => void;
  onCollapseAll: () => void;
  onExpandAll: () => void;
}

export function TicketTools(props: TicketToolsProps) {
  const { view, counts, filter, hasCollapsed, byEpic, onChangeFilter } = props;
  return (
    <div className="tools">
      {view === 'outline' ? (
        <>
          <button
            type="button"
            className="filter"
            aria-pressed={filter.state === 'open'}
            onClick={() => onChangeFilter({ state: 'open' })}
          >
            All open {openCount(counts)}
          </button>
          {FILTER_STATES.filter((state) => state !== 'set-aside' || counts[state] > 0).map(
            (state) => (
              <button
                key={state}
                type="button"
                className="filter"
                aria-pressed={filter.state === state}
                onClick={() => onChangeFilter({ state })}
              >
                <StateIcon state={state} />
                {TICKET_STATE_NAMES[state]} {counts[state]}
              </button>
            )
          )}
        </>
      ) : (
        <button
          type="button"
          className="filter"
          aria-pressed={byEpic}
          onClick={props.onToggleByEpic}
        >
          Group by epic
        </button>
      )}
      {counts.closed > 0 && (
        <button type="button" className="filter" onClick={props.onToggleClosed}>
          {filter.showClosed ? 'Hide' : 'Show'} closed ({counts.closed})
        </button>
      )}
      {view === 'outline' && (
        <button
          type="button"
          className="filter"
          onClick={hasCollapsed ? props.onExpandAll : props.onCollapseAll}
        >
          {hasCollapsed ? 'Expand all' : 'Collapse all'}
        </button>
      )}
      <input
        type="search"
        aria-label="Filter this project"
        placeholder="Filter this project"
        value={filter.query}
        onChange={(event) => onChangeFilter({ query: event.target.value })}
      />
    </div>
  );
}

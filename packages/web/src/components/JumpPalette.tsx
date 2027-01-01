import {
  type JumpResult,
  projectTitle,
  searchJumpTargets,
  type TicketIndex,
  ticketState
} from '@local-project-planner/shared';
import { type KeyboardEvent, useEffect, useMemo, useState } from 'react';
import { Folder, StateIcon } from '../adapters/icon-adapter.js';

const MAX_RESULTS = 40;

export interface JumpPaletteProps {
  index: TicketIndex;
  currentProjectId: string | null;
  onPick: (result: JumpResult) => void;
  onClose: () => void;
}

export function JumpPalette({ index, currentProjectId, onPick, onClose }: JumpPaletteProps) {
  const [query, setQuery] = useState('');
  const [position, setPosition] = useState(0);
  const results = useMemo(
    () => searchJumpTargets(index, query, { currentProjectId, limit: MAX_RESULTS }),
    [index, query, currentProjectId]
  );
  const active = Math.min(position, results.length - 1);

  useEffect(() => {
    document.getElementById(`jump-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const handleKey = (event: KeyboardEvent) => {
    const actions: Record<string, () => void> = {
      Escape: onClose,
      ArrowDown: () => setPosition(Math.min(active + 1, results.length - 1)),
      ArrowUp: () => setPosition(Math.max(active - 1, 0)),
      Enter: () => results[active] && onPick(results[active]),
      Tab: () => {}
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action();
  };

  return (
    <div className="palette">
      <button type="button" className="palette__scrim" aria-label="Close" onClick={onClose} />
      <div className="palette__box" role="dialog" aria-modal="true" aria-label="Jump to a ticket">
        <input
          ref={(input) => input?.focus()}
          role="combobox"
          aria-label="Ticket or project"
          aria-expanded="true"
          aria-controls="jump-results"
          aria-activedescendant={results.length > 0 ? `jump-${active}` : undefined}
          placeholder="Ticket title, id or project"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPosition(0);
          }}
          onKeyDown={handleKey}
        />
        <div id="jump-results" className="palette__results" role="listbox" aria-label="Results">
          {results.length === 0 && (
            <p>{query ? 'No ticket has these words.' : 'Nothing runs now. Type to search.'}</p>
          )}
          {results.map((result, place) => (
            <button
              key={result.kind === 'project' ? result.project.id : result.item.uid}
              id={`jump-${place}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={place === active}
              onClick={() => onPick(result)}
            >
              {result.kind === 'project' ? (
                <Folder size={14} aria-hidden="true" />
              ) : (
                <StateIcon state={ticketState(result.item)} />
              )}
              <span>
                {result.kind === 'project' ? projectTitle(result.project) : result.item.title}
              </span>
              <small>{result.kind === 'project' ? 'Project' : projectTitle(result.project)}</small>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

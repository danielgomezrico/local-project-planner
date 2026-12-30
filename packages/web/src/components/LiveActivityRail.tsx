import type { RealtimeTransitionEvent } from '@beads-viz/shared';
import { useState } from 'react';
import { Activity, ChevronDown, ChevronRight } from '../adapters/icon-adapter.js';

export interface LiveActivityRailProps {
  events: RealtimeTransitionEvent[];
  onFocusItem: (uid: string) => void;
}

export function LiveActivityRail({ events, onFocusItem }: LiveActivityRailProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <section
      className={`activity-rail${collapsed ? ' is-collapsed' : ''}`}
      aria-label="Real-time agent activity"
    >
      <div className="activity-rail__header">
        <button
          type="button"
          className="bp-key bp-key--ghost"
          onClick={() => setCollapsed((c) => !c)}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
          <span className="activity-rail__title">
            <Activity size={13} />
            <span>Live activity stream</span>
          </span>
        </button>
        <span className="bp-metric-text num">{events.length} events</span>
      </div>

      {!collapsed && (
        <div className="activity-rail__list">
          {events.length === 0 ? (
            <div className="activity-row" role="note">
              <span className="activity-row__time">--:--:--</span>
              <span className="activity-row__proj">watcher</span>
              <span>
                Listening for agent claims, heartbeats, completions, and dependency changes
              </span>
              <span className="activity-row__kind">idle</span>
            </div>
          ) : (
            events.slice(0, 40).map((ev) => {
              const timeStr = formatTime(ev.timestamp);
              const kindClass =
                ev.kind === 'task.completed' || ev.kind === 'task.unblocked'
                  ? ' activity-row--completed'
                  : ev.kind === 'task.blocked'
                    ? ' activity-row--blocked'
                    : '';

              return (
                <button
                  key={ev.id}
                  type="button"
                  className={`activity-row${kindClass}`}
                  onClick={() => {
                    if (ev.itemUid) onFocusItem(ev.itemUid);
                  }}
                  disabled={!ev.itemUid}
                >
                  <span className="activity-row__time num">{timeStr}</span>
                  <span className="activity-row__proj">{ev.projectName}</span>
                  <span>{ev.summary}</span>
                  <span className="activity-row__kind">{ev.kind}</span>
                </button>
              );
            })
          )}
        </div>
      )}
    </section>
  );
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '--:--:--';
  return d.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

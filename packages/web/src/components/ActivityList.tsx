import type { RealtimeTransitionEvent } from '@local-project-planner/shared';

export interface ActivityListProps {
  events: RealtimeTransitionEvent[];
  canOpen: (uid: string) => boolean;
  onJump: (uid: string) => void;
}

export function ActivityList({ events, canOpen, onJump }: ActivityListProps) {
  if (events.length === 0) {
    return <p className="panel__hint">Nothing changed yet. Changes in any project appear here.</p>;
  }
  return (
    <ol className="activity">
      {events.map((event) => {
        const uid = event.itemUid;
        return (
          <li key={event.id}>
            <button
              type="button"
              disabled={!uid || !canOpen(uid)}
              onClick={() => uid && onJump(uid)}
            >
              <time dateTime={event.timestamp}>{clockTime(event.timestamp)}</time>
              <span>
                {event.itemTitle ?? event.summary}
                <small>
                  {event.kind.split('.').slice(1).join(' ')} in {event.projectName}
                </small>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

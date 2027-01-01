import {
  openCount,
  type StateCounts,
  TICKET_STATE_NAMES,
  type TicketState
} from '@local-project-planner/shared';
import type { ReactNode } from 'react';

export {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Bot,
  Check,
  ChevronRight,
  Copy,
  ExternalLink,
  Folder,
  Menu,
  MessageSquare,
  Play,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Square,
  X
} from 'lucide-react';

const RING = <circle cx="8" cy="8" r="6" />;

const STATE_SHAPES: Record<TicketState, ReactNode> = {
  running: (
    <>
      {RING}
      <circle className="state-icon__pulse" cx="8" cy="8" r="2.6" />
    </>
  ),
  ready: RING,
  blocked: (
    <>
      {RING}
      <path d="M5 8h6" />
    </>
  ),
  'set-aside': <circle cx="8" cy="8" r="6" strokeDasharray="2 2.7" />,
  closed: <path d="m3.5 8.5 3 3 6-7" />
};

export function StateIcon({ state }: { state: TicketState }) {
  return (
    <svg className={`state-icon is-${state}`} viewBox="0 0 16 16" role="img">
      <title>{TICKET_STATE_NAMES[state]}</title>
      {STATE_SHAPES[state]}
    </svg>
  );
}

export function ProgressGlyph({ counts }: { counts: StateCounts }) {
  const total = openCount(counts) + counts.closed || 1;
  return (
    <span className="progress" aria-hidden="true">
      <span className="progress__closed" style={{ width: `${(counts.closed / total) * 100}%` }} />
      <span className="progress__running" style={{ width: `${(counts.running / total) * 100}%` }} />
    </span>
  );
}

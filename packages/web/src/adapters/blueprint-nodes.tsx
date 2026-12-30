import type { ProjectSummary, WorkItemNode } from '@beads-viz/shared';
import { Handle, type Node, type NodeProps, Position, useStore } from '@xyflow/react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleDot,
  Clock,
  FolderOpen,
  Layers,
  ShieldAlert,
  Zap
} from './icon-adapter.js';

export type HintLens = 'overview' | 'live-agents' | 'critical-path' | 'ready-frontier';

export interface ProjectFrameData extends Record<string, unknown> {
  project: ProjectSummary;
  collapsed: boolean;
  childCount: number;
  lens: HintLens;
  onToggleCollapse: (id: string) => void;
  onSelectProject: (projectId: string) => void;
  onOpenProjectFolder?: (projectPath: string) => void;
}

export interface GroupFrameData extends Record<string, unknown> {
  item: WorkItemNode;
  collapsed: boolean;
  childCount: number;
  lens: HintLens;
  selected: boolean;
  onToggleCollapse: (id: string) => void;
  onSelectNode: (uid: string, additive: boolean) => void;
}

export interface TaskCardData extends Record<string, unknown> {
  item: WorkItemNode;
  lens: HintLens;
  selected: boolean;
  onSelectNode: (uid: string, additive: boolean) => void;
}

export function ProjectFrameNode({ id, data }: NodeProps<Node<ProjectFrameData>>) {
  const {
    project,
    collapsed,
    childCount,
    lens,
    onToggleCollapse,
    onSelectProject,
    onOpenProjectFolder
  } = data;
  const pct =
    project.totalCount > 0 ? Math.round((project.doneCount / project.totalCount) * 100) : 0;
  const dimmed =
    lens === 'live-agents' && project.activeAgents.length === 0 && project.inProgressCount === 0;

  return (
    <div
      className={`bp-frame bp-frame--project${collapsed ? ' is-collapsed' : ''}${project.hasRisk ? ' has-risk' : ''}${dimmed ? ' is-dimmed' : ''}`}
    >
      <Handle type="target" position={Position.Left} className="bp-handle" />
      <div className="bp-frame__header">
        <button
          type="button"
          className="bp-collapse-btn"
          aria-label={
            collapsed ? `Expand project ${project.name}` : `Collapse project ${project.name}`
          }
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(id);
          }}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        </button>
        <FolderOpen size={14} className="bp-icon-muted" />
        <button
          type="button"
          className="bp-frame__title-btn"
          title="Click to select project tasks for chat; double-click to open this project folder"
          onClick={(e) => {
            e.stopPropagation();
            onSelectProject(project.id);
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            onOpenProjectFolder?.(project.path);
          }}
        >
          <span className="bp-frame__title">{project.name}</span>
        </button>
        <div className="bp-frame__metrics">
          {project.activeAgents.length > 0 && (
            <span className="bp-chip bp-chip--live">
              <Bot size={12} />
              <span className="num">{project.activeAgents.length}</span>
              <span>running</span>
            </span>
          )}
          {project.hasRisk && (
            <span className="bp-chip bp-chip--risk" title="Blocked, stale, or overdue work inside">
              <AlertTriangle size={12} />
              <span>risk</span>
            </span>
          )}
          <span className="bp-metric-text num">
            {project.doneCount}/{project.totalCount} ({pct}%)
          </span>
        </div>
      </div>
      <div className="bp-progress-track" aria-hidden="true">
        <div className="bp-progress-fill" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      {collapsed && (
        <div className="bp-frame__collapsed-summary">
          <span className="num">{childCount} top items</span>
          <span className="num">{project.readyCount} ready</span>
          <span className="num">{project.blockedCount} blocked</span>
        </div>
      )}
      {project.error && (
        <div className="bp-frame__error" role="alert">
          <ShieldAlert size={13} />
          <span>{project.error}</span>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="bp-handle" />
    </div>
  );
}

export function HierarchyGroupNode({ id, data }: NodeProps<Node<GroupFrameData>>) {
  const { item, collapsed, lens, selected, onToggleCollapse, onSelectNode } = data;
  const rollup = item.hints.rollup;
  const pct =
    rollup.totalDescendantCount > 0
      ? Math.round((rollup.doneCount / rollup.totalDescendantCount) * 100)
      : item.status === 'closed'
        ? 100
        : 0;

  const isActive =
    item.status === 'in_progress' || rollup.inProgressCount > 0 || rollup.activeAgents.length > 0;
  const dimmed =
    (lens === 'live-agents' && !isActive) ||
    (lens === 'critical-path' && !item.hints.isOnCriticalPath && !rollup.hasChildRisk) ||
    (lens === 'ready-frontier' && rollup.readyCount === 0 && !item.hints.isReadyFrontier);

  return (
    <div
      className={`bp-frame bp-frame--${item.kind}${collapsed ? ' is-collapsed' : ''}${selected ? ' is-selected' : ''}${rollup.hasChildRisk ? ' has-risk' : ''}${dimmed ? ' is-dimmed' : ''}`}
    >
      <Handle type="target" position={Position.Left} className="bp-handle" />
      <div className="bp-frame__header">
        <button
          type="button"
          className="bp-collapse-btn"
          aria-label={collapsed ? `Expand ${item.title}` : `Collapse ${item.title}`}
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse(id);
          }}
        >
          {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
        </button>
        <Layers size={13} className="bp-icon-muted" />
        <span className="bp-kind-tag">{item.kind}</span>
        <span className="bp-mono-id">{item.id}</span>
        <button
          type="button"
          className="bp-frame__title-btn"
          title={item.title}
          onClick={(e) => {
            e.stopPropagation();
            onSelectNode(item.uid, e.metaKey || e.ctrlKey || e.shiftKey);
          }}
        >
          <span className="bp-frame__title">{item.title}</span>
        </button>
        <div className="bp-frame__metrics">
          {rollup.activeAgents.length > 0 && (
            <span className="bp-chip bp-chip--live">
              <Bot size={11} />
              <span className="num">{rollup.activeAgents.length}</span>
            </span>
          )}
          {rollup.hasChildRisk && (
            <span className="bp-chip bp-chip--risk" title="Blocked, stale, or cycle inside">
              <AlertTriangle size={11} />
            </span>
          )}
          {rollup.totalDescendantCount > 0 && (
            <span className="bp-metric-text num">
              {rollup.doneCount}/{rollup.totalDescendantCount}
            </span>
          )}
        </div>
      </div>
      <div className="bp-progress-track" aria-hidden="true">
        <div className="bp-progress-fill" style={{ transform: `scaleX(${pct / 100})` }} />
      </div>
      {collapsed && rollup.totalDescendantCount > 0 && (
        <div className="bp-frame__collapsed-summary">
          <span className="num">{rollup.inProgressCount} active</span>
          <span className="num">{rollup.readyCount} ready</span>
          <span className="num">{rollup.blockedCount} blocked</span>
        </div>
      )}
      <Handle type="source" position={Position.Right} className="bp-handle" />
    </div>
  );
}

export function TaskBlueprintNode({ data }: NodeProps<Node<TaskCardData>>) {
  const { item, lens, selected, onSelectNode } = data;
  const zoom = useStore((s) => s.transform[2]);
  const isMacro = zoom < 0.48;

  const isRunning = item.status === 'in_progress' || item.liveAgents.length > 0;
  const isDone = item.status === 'closed' || item.statusCategory === 'done';
  const isBlocked = item.statusCategory === 'blocked' && !isDone;
  const primaryAgent = item.liveAgents[0];

  const dimmed =
    (lens === 'live-agents' && !isRunning) ||
    (lens === 'critical-path' && !item.hints.isOnCriticalPath && !item.hints.isBottleneck) ||
    (lens === 'ready-frontier' && !item.hints.isReadyFrontier);

  return (
    <button
      type="button"
      className={[
        'bp-card',
        isRunning ? 'is-running' : '',
        isDone ? 'is-done' : '',
        isBlocked ? 'is-blocked' : '',
        item.hints.isReadyFrontier ? 'is-ready' : '',
        item.hints.isOnCriticalPath ? 'is-critical' : '',
        item.hints.hasCycle ? 'has-cycle' : '',
        item.hints.isStaleInProgress ? 'is-stale' : '',
        selected ? 'is-selected' : '',
        dimmed ? 'is-dimmed' : '',
        isMacro ? 'is-macro' : ''
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={(e) => {
        e.stopPropagation();
        onSelectNode(item.uid, e.metaKey || e.ctrlKey || e.shiftKey);
      }}
    >
      <Handle type="target" position={Position.Left} className="bp-handle" />
      {isRunning && <div className="bp-card__scanbar" aria-hidden="true" />}

      <div className="bp-card__top">
        <span className="bp-status-icon" title={item.status}>
          {isDone ? (
            <CheckCircle2 size={13} className="bp-icon-done" />
          ) : isRunning ? (
            <CircleDot size={13} className="bp-icon-live" />
          ) : isBlocked ? (
            <ShieldAlert size={13} className="bp-icon-blocked" />
          ) : (
            <Circle size={13} className="bp-icon-open" />
          )}
        </span>
        <span className="bp-mono-id">{item.id}</span>
        <span className="bp-priority num">P{item.priority}</span>
        <span className="bp-kind-label">{item.kind}</span>
      </div>

      <div className="bp-card__title" title={item.title}>
        {item.title}
      </div>

      {!isMacro && (
        <div className="bp-card__hints">
          {primaryAgent && (
            <span
              className="bp-hint bp-hint--agent"
              title={primaryAgent.currentAction ?? primaryAgent.actorName}
            >
              <Bot size={11} />
              <span>
                {primaryAgent.provider === 'beads-worker'
                  ? primaryAgent.actorName
                  : primaryAgent.provider}
              </span>
            </span>
          )}
          {item.hints.isReadyFrontier && !isRunning && (
            <span className="bp-hint bp-hint--ready">
              <Zap size={11} />
              <span>ready</span>
            </span>
          )}
          {item.hints.isBottleneck && (
            <span className="bp-hint bp-hint--bottleneck num">
              unblocks {item.hints.transitiveUnblockCount}
            </span>
          )}
          {item.hints.isStaleInProgress && (
            <span className="bp-hint bp-hint--warn">
              <Clock size={11} />
              <span>stale</span>
            </span>
          )}
          {item.hints.hasCycle && (
            <span className="bp-hint bp-hint--error">
              <AlertTriangle size={11} />
              <span>cycle</span>
            </span>
          )}
          {item.hints.isOrphan && <span className="bp-hint bp-hint--muted">unscoped</span>}
        </div>
      )}

      <Handle type="source" position={Position.Right} className="bp-handle" />
    </button>
  );
}

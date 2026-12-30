import '@xyflow/react/dist/style.css';
import type { DependencyEdge, ProjectSummary, WorkItemNode } from '@beads-viz/shared';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  MiniMap,
  type Node,
  type NodeProps,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useStore
} from '@xyflow/react';
import { useEffect, useMemo } from 'react';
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
import type { LayoutResult, PositionedBlueprintNode } from './layout-engine-adapter.js';

export type HintLens = 'overview' | 'live-agents' | 'critical-path' | 'ready-frontier';

export interface BlueprintCanvasProps {
  layout: LayoutResult;
  lens: HintLens;
  selectedUids: ReadonlySet<string>;
  focusedUid: string | null;
  onSelectNode: (uid: string, additive: boolean) => void;
  onSelectProject: (projectId: string) => void;
  onOpenProjectFolder?: (projectPath: string) => void;
  onToggleCollapse: (nodeId: string) => void;
  onClearSelection: () => void;
}

interface ProjectFrameData extends Record<string, unknown> {
  project: ProjectSummary;
  collapsed: boolean;
  childCount: number;
  lens: HintLens;
  onToggleCollapse: (id: string) => void;
  onSelectProject: (projectId: string) => void;
  onOpenProjectFolder?: (projectPath: string) => void;
}

interface GroupFrameData extends Record<string, unknown> {
  item: WorkItemNode;
  collapsed: boolean;
  childCount: number;
  lens: HintLens;
  selected: boolean;
  onToggleCollapse: (id: string) => void;
  onSelectNode: (uid: string, additive: boolean) => void;
}

interface TaskCardData extends Record<string, unknown> {
  item: WorkItemNode;
  lens: HintLens;
  selected: boolean;
  onSelectNode: (uid: string, additive: boolean) => void;
}

function ProjectFrameNode({ id, data }: NodeProps<Node<ProjectFrameData>>) {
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

function HierarchyGroupNode({ id, data }: NodeProps<Node<GroupFrameData>>) {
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

function TaskBlueprintNode({ data }: NodeProps<Node<TaskCardData>>) {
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

const nodeTypes = {
  project: ProjectFrameNode,
  group: HierarchyGroupNode,
  task: TaskBlueprintNode
};

function CanvasViewportController({
  focusedUid,
  nodes
}: {
  focusedUid: string | null;
  nodes: PositionedBlueprintNode[];
}) {
  const { fitView, setCenter } = useReactFlow();

  useEffect(() => {
    if (!focusedUid) return;
    const target = nodes.find((n) => n.id === focusedUid);
    if (!target) return;

    const byId = new Map(nodes.map((n) => [n.id, n]));
    let absX = target.x + target.width / 2;
    let absY = target.y + target.height / 2;
    let parentId = target.parentId;
    while (parentId) {
      const parent = byId.get(parentId);
      if (!parent) break;
      absX += parent.x;
      absY += parent.y;
      parentId = parent.parentId;
    }

    void setCenter(absX, absY, { zoom: 0.95, duration: 240 });
  }, [focusedUid, nodes, setCenter]);

  useEffect(() => {
    if (nodes.length > 0 && !focusedUid) {
      const t = window.setTimeout(() => {
        void fitView({ padding: 0.14, duration: 220 });
      }, 40);
      return () => window.clearTimeout(t);
    }
  }, [nodes.length, focusedUid, fitView]);

  return null;
}

export function BlueprintGraphCanvas(props: BlueprintCanvasProps) {
  const {
    layout,
    lens,
    selectedUids,
    focusedUid,
    onSelectNode,
    onSelectProject,
    onOpenProjectFolder,
    onToggleCollapse,
    onClearSelection
  } = props;

  const rfNodes = useMemo<Node[]>(() => {
    return layout.nodes.map((n) => {
      if (n.nodeType === 'project' && n.project) {
        return {
          id: n.id,
          type: 'project',
          position: { x: n.x, y: n.y },
          style: { width: n.width, height: n.height },
          draggable: false,
          selectable: false,
          zIndex: 1,
          data: {
            project: n.project,
            collapsed: Boolean(n.collapsed),
            childCount: n.childCount ?? 0,
            lens,
            onToggleCollapse,
            onSelectProject,
            onOpenProjectFolder
          } satisfies ProjectFrameData
        };
      }
      if (n.nodeType === 'group' && n.item) {
        return {
          id: n.id,
          type: 'group',
          parentId: n.parentId,
          extent: n.parentId ? 'parent' : undefined,
          position: { x: n.x, y: n.y },
          style: { width: n.width, height: n.height },
          draggable: false,
          zIndex: 5,
          data: {
            item: n.item,
            collapsed: Boolean(n.collapsed),
            childCount: n.childCount ?? 0,
            lens,
            selected: selectedUids.has(n.item.uid),
            onToggleCollapse,
            onSelectNode
          } satisfies GroupFrameData
        };
      }
      return {
        id: n.id,
        type: 'task',
        parentId: n.parentId,
        extent: n.parentId ? 'parent' : undefined,
        position: { x: n.x, y: n.y },
        style: { width: n.width, height: n.height },
        draggable: false,
        zIndex: 10,
        data: {
          item: n.item!,
          lens,
          selected: n.item ? selectedUids.has(n.item.uid) : false,
          onSelectNode
        } satisfies TaskCardData
      };
    });
  }, [
    layout.nodes,
    lens,
    selectedUids,
    onToggleCollapse,
    onSelectNode,
    onSelectProject,
    onOpenProjectFolder
  ]);

  const rfEdges = useMemo<Edge[]>(() => {
    return layout.edges.map((pe) => {
      const e: DependencyEdge = pe.edge;
      const isCritical = e.isOnCriticalPath;
      const isUnblocked = Boolean(e.justUnblocked);
      const isRelates = e.kind === 'relates-to';

      const strokeColor = isUnblocked
        ? 'var(--color-success)'
        : isCritical
          ? 'var(--color-accent)'
          : e.isCrossProject
            ? 'var(--color-accent-deep)'
            : 'var(--color-ink-2)';

      return {
        id: pe.id,
        source: pe.source,
        target: pe.target,
        type: 'smoothstep',
        animated: isUnblocked || (isCritical && lens === 'critical-path'),
        label: e.isCrossProject ? 'cross-project' : pe.rerouted ? e.kind : undefined,
        labelStyle: {
          fontSize: 10,
          fill: 'var(--color-ink-2)',
          fontFamily: 'var(--font-body)'
        },
        style: {
          stroke: strokeColor,
          strokeWidth: isUnblocked ? 2.4 : isCritical ? 2.1 : 1.2,
          strokeDasharray: isRelates ? '5 4' : undefined,
          opacity: lens === 'live-agents' && !isUnblocked ? 0.25 : 0.9
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          width: 14,
          height: 14,
          color: strokeColor
        }
      };
    });
  }, [layout.edges, lens]);

  return (
    <div className="bp-canvas-host">
      <ReactFlowProvider>
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          minZoom={0.18}
          maxZoom={1.75}
          onPaneClick={onClearSelection}
          proOptions={{ hideAttribution: true }}
          fitView
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1}
            color="var(--color-grid-dot)"
          />
          <Controls showInteractive={false} className="bp-controls" />
          <MiniMap
            pannable
            zoomable
            className="bp-minimap"
            nodeColor={(node) => {
              if (node.type === 'project') return 'var(--color-paper-2)';
              if (node.type === 'group') return 'var(--color-paper-3)';
              const data = node.data as TaskCardData | undefined;
              if (data?.item?.status === 'in_progress') return 'var(--color-accent)';
              if (data?.item?.hints?.isReadyFrontier) return 'var(--color-accent-2)';
              if (data?.item?.statusCategory === 'blocked') return 'var(--color-error)';
              return 'var(--color-rule-2)';
            }}
          />
          <CanvasViewportController focusedUid={focusedUid} nodes={layout.nodes} />
        </ReactFlow>
      </ReactFlowProvider>
    </div>
  );
}

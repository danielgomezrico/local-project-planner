import '@xyflow/react/dist/style.css';
import type { DependencyEdge } from '@beads-viz/shared';
import {
  Background,
  BackgroundVariant,
  Controls,
  type Edge,
  MarkerType,
  MiniMap,
  type Node,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow
} from '@xyflow/react';
import { useEffect, useMemo } from 'react';
import {
  type GroupFrameData,
  HierarchyGroupNode,
  type HintLens,
  type ProjectFrameData,
  ProjectFrameNode,
  TaskBlueprintNode,
  type TaskCardData
} from './blueprint-nodes.js';
import type { LayoutResult, PositionedBlueprintNode } from './layout-engine-adapter.js';

export type { HintLens } from './blueprint-nodes.js';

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

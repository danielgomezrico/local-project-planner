import ELK, { type ElkExtendedEdge, type ElkNode } from 'elkjs/lib/elk.bundled.js';
import {
  HIERARCHY_CONTAINER_KINDS,
  type DependencyEdge,
  type ProjectSummary,
  type WorkspaceSnapshot,
  type WorkItemNode
} from '@beads-viz/shared';

export interface PositionedBlueprintNode {
  id: string;
  parentId?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  nodeType: 'project' | 'group' | 'task';
  project?: ProjectSummary;
  item?: WorkItemNode;
  collapsed?: boolean;
  childCount?: number;
}

export interface PositionedBlueprintEdge {
  id: string;
  source: string;
  target: string;
  edge: DependencyEdge;
  rerouted: boolean;
}

export interface LayoutResult {
  nodes: PositionedBlueprintNode[];
  edges: PositionedBlueprintEdge[];
}

export interface LayoutInput {
  snapshot: WorkspaceSnapshot;
  collapsedIds: ReadonlySet<string>;
  visibleProjectIds: ReadonlySet<string>;
  searchQuery: string;
  statusFilter: string;
}

export interface LayoutEnginePort {
  computeLayout(input: LayoutInput): Promise<LayoutResult>;
}

const LEAF_W = 248;
const LEAF_H = 104;
const COLLAPSED_GROUP_W = 264;
const COLLAPSED_GROUP_H = 82;

export class ElkHierarchicalLayoutEngine implements LayoutEnginePort {
  private readonly elk = new ELK();

  async computeLayout(input: LayoutInput): Promise<LayoutResult> {
    const { snapshot, collapsedIds, visibleProjectIds, searchQuery, statusFilter } = input;
    const query = searchQuery.trim().toLowerCase();

    const activeProjects = snapshot.projects.filter(
      (p) => visibleProjectIds.size === 0 || visibleProjectIds.has(p.id)
    );
    const activeProjectSet = new Set(activeProjects.map((p) => p.id));

    const projectItems = snapshot.items.filter((item) => activeProjectSet.has(item.projectId));
    const itemMap = new Map<string, WorkItemNode>(projectItems.map((i) => [i.uid, i]));

    // Filter leaf items while preserving ancestor containers of matching items
    const matchingUids = new Set<string>();
    for (const item of projectItems) {
      const matchesQuery =
        !query ||
        item.title.toLowerCase().includes(query) ||
        item.id.toLowerCase().includes(query) ||
        item.projectName.toLowerCase().includes(query) ||
        (item.assignee?.toLowerCase().includes(query) ?? false) ||
        item.labels.some((l) => l.toLowerCase().includes(query));

      const matchesStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && item.status !== 'closed') ||
        (statusFilter === 'in_progress' && item.status === 'in_progress') ||
        (statusFilter === 'ready' && item.hints.isReadyFrontier) ||
        (statusFilter === 'blocked' && item.statusCategory === 'blocked') ||
        (statusFilter === 'done' && item.status === 'closed');

      if (matchesQuery && matchesStatus) {
        matchingUids.add(item.uid);
        let parentUid = item.parentUid;
        while (parentUid && itemMap.has(parentUid)) {
          matchingUids.add(parentUid);
          parentUid = itemMap.get(parentUid)!.parentUid;
        }
      }
    }

    const filteredItems = projectItems.filter((i) => matchingUids.has(i.uid));
    const childrenByParent = new Map<string, WorkItemNode[]>();
    for (const item of filteredItems) {
      const parentKey =
        item.parentUid && matchingUids.has(item.parentUid)
          ? item.parentUid
          : `project:${item.projectId}`;
      const list = childrenByParent.get(parentKey) ?? [];
      list.push(item);
      childrenByParent.set(parentKey, list);
    }

    // Track which visible node represents each hidden/collapsed descendant so edges re-route cleanly
    const representativeMap = new Map<string, string>();
    const metaById = new Map<
      string,
      {
        nodeType: 'project' | 'group' | 'task';
        project?: ProjectSummary;
        item?: WorkItemNode;
        collapsed?: boolean;
        childCount?: number;
      }
    >();

    const elkNodeById = new Map<string, ElkNode>();
    const parentOfElkNode = new Map<string, string>();

    const buildItemSubtree = (item: WorkItemNode, parentId: string): ElkNode => {
      const children = childrenByParent.get(item.uid) ?? [];
      const isContainer = HIERARCHY_CONTAINER_KINDS.has(item.kind) || children.length > 0;
      const isCollapsed = isContainer && collapsedIds.has(item.uid);

      parentOfElkNode.set(item.uid, parentId);

      if (!isContainer) {
        representativeMap.set(item.uid, item.uid);
        metaById.set(item.uid, { nodeType: 'task', item });
        const leaf: ElkNode = { id: item.uid, width: LEAF_W, height: LEAF_H };
        elkNodeById.set(item.uid, leaf);
        return leaf;
      }

      metaById.set(item.uid, {
        nodeType: 'group',
        item,
        collapsed: isCollapsed,
        childCount: children.length
      });
      representativeMap.set(item.uid, item.uid);

      if (isCollapsed || children.length === 0) {
        const markHiddenDescendants = (parentUid: string) => {
          for (const ch of childrenByParent.get(parentUid) ?? []) {
            representativeMap.set(ch.uid, item.uid);
            markHiddenDescendants(ch.uid);
          }
        };
        if (isCollapsed) markHiddenDescendants(item.uid);
        const collapsedNode: ElkNode = {
          id: item.uid,
          width: COLLAPSED_GROUP_W,
          height: COLLAPSED_GROUP_H
        };
        elkNodeById.set(item.uid, collapsedNode);
        return collapsedNode;
      }

      const groupNode: ElkNode = {
        id: item.uid,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.padding': '[top=58,left=20,bottom=20,right=20]',
          'elk.spacing.nodeNode': '24',
          'elk.layered.spacing.nodeNodeBetweenLayers': '42',
          'elk.direction': 'RIGHT'
        },
        children: children.map((c) => buildItemSubtree(c, item.uid)),
        edges: []
      };
      elkNodeById.set(item.uid, groupNode);
      return groupNode;
    };

    const projectNodes: ElkNode[] = activeProjects.map((proj) => {
      const projNodeId = `project:${proj.id}`;
      const topItems = childrenByParent.get(projNodeId) ?? [];
      const isCollapsed = collapsedIds.has(projNodeId);

      parentOfElkNode.set(projNodeId, 'root');
      metaById.set(projNodeId, {
        nodeType: 'project',
        project: proj,
        collapsed: isCollapsed,
        childCount: topItems.length
      });

      if (isCollapsed || topItems.length === 0) {
        if (isCollapsed) {
          const markProjectHidden = (parentKey: string) => {
            for (const ch of childrenByParent.get(parentKey) ?? []) {
              representativeMap.set(ch.uid, projNodeId);
              markProjectHidden(ch.uid);
            }
          };
          markProjectHidden(projNodeId);
        }
        const emptyProj: ElkNode = { id: projNodeId, width: 310, height: 96 };
        elkNodeById.set(projNodeId, emptyProj);
        return emptyProj;
      }

      const projNode: ElkNode = {
        id: projNodeId,
        layoutOptions: {
          'elk.algorithm': 'layered',
          'elk.padding': '[top=66,left=24,bottom=24,right=24]',
          'elk.spacing.nodeNode': '28',
          'elk.layered.spacing.nodeNodeBetweenLayers': '52',
          'elk.direction': 'RIGHT'
        },
        children: topItems.map((c) => buildItemSubtree(c, projNodeId)),
        edges: []
      };
      elkNodeById.set(projNodeId, projNode);
      return projNode;
    });

    const graph: ElkNode = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': 'RIGHT',
        'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
        'elk.spacing.nodeNode': '36',
        'elk.layered.spacing.nodeNodeBetweenLayers': '64'
      },
      children: projectNodes,
      edges: []
    };
    elkNodeById.set('root', graph);

    const findLca = (a: string, b: string): string => {
      const ancestorsA = new Set<string>();
      let cur: string | undefined = parentOfElkNode.get(a);
      while (cur) {
        ancestorsA.add(cur);
        cur = parentOfElkNode.get(cur);
      }
      let curB: string | undefined = parentOfElkNode.get(b);
      while (curB) {
        if (ancestorsA.has(curB)) return curB;
        curB = parentOfElkNode.get(curB);
      }
      return 'root';
    };

    const positionedEdges: PositionedBlueprintEdge[] = [];
    const seenRouted = new Set<string>();

    for (const edge of snapshot.edges) {
      const repSource = representativeMap.get(edge.sourceUid);
      const repTarget = representativeMap.get(edge.targetUid);
      if (!repSource || !repTarget || repSource === repTarget) continue;

      const routedKey = `${repSource}->${repTarget}:${edge.kind}`;
      if (seenRouted.has(routedKey)) continue;
      seenRouted.add(routedKey);

      const rerouted = repSource !== edge.sourceUid || repTarget !== edge.targetUid;
      const lcaId = findLca(repSource, repTarget);
      const lcaNode = elkNodeById.get(lcaId) ?? graph;
      const elkEdge: ElkExtendedEdge = {
        id: edge.id,
        sources: [repSource],
        targets: [repTarget]
      };
      lcaNode.edges = [...(lcaNode.edges ?? []), elkEdge];

      positionedEdges.push({
        id: edge.id,
        source: repSource,
        target: repTarget,
        edge,
        rerouted
      });
    }

    const laidOut = await this.elk.layout(graph);

    const nodes: PositionedBlueprintNode[] = [];
    const collect = (node: ElkNode, parentId?: string) => {
      if (node.id !== 'root') {
        const meta = metaById.get(node.id);
        if (meta) {
          nodes.push({
            id: node.id,
            parentId,
            x: node.x ?? 0,
            y: node.y ?? 0,
            width: Math.max(node.width ?? LEAF_W, 180),
            height: Math.max(node.height ?? LEAF_H, 76),
            nodeType: meta.nodeType,
            project: meta.project,
            item: meta.item,
            collapsed: meta.collapsed,
            childCount: meta.childCount
          });
        }
      }
      for (const child of node.children ?? []) {
        collect(child, node.id === 'root' ? undefined : node.id);
      }
    };
    collect(laidOut);

    return { nodes, edges: positionedEdges };
  }
}

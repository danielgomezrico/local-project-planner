import {
  ancestorsOf,
  OPEN_TICKETS,
  type TicketFilter,
  type TicketIndex,
  ticketState,
  type WorkItemNode
} from '@local-project-planner/shared';
import { useCallback, useMemo, useState } from 'react';
import { looseGroupKey } from './components/TicketOutline.js';

type ProjectFilter = Pick<TicketFilter, 'state' | 'query'> & { projectId: string | null };

export function useTicketOptions(index: TicketIndex | null, projectId: string | null) {
  const [projectFilter, setProjectFilter] = useState<ProjectFilter>({ ...OPEN_TICKETS, projectId });
  const [showClosed, setShowClosed] = useState(false);
  const [byEpic, setByEpic] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());

  const filter = useMemo<TicketFilter>(() => {
    const { state, query } =
      projectFilter.projectId === projectId ? projectFilter : { state: 'open' as const, query: '' };
    return { state, query, showClosed };
  }, [projectFilter, projectId, showClosed]);

  const groupKeys = useMemo(() => {
    if (!index || !projectId) return [];
    const items = index.itemsByProject.get(projectId) ?? [];
    const groups = items.filter((item) => index.childrenOf.has(item.uid)).map((item) => item.uid);
    return [...groups, looseGroupKey(projectId)];
  }, [index, projectId]);

  const reveal = useCallback(
    (item: WorkItemNode) => {
      if (!index) return;
      setProjectFilter({ projectId: item.projectId, state: 'open', query: '' });
      if (ticketState(item) === 'closed') setShowClosed(true);
      const opened = new Set([
        looseGroupKey(item.projectId),
        ...ancestorsOf(index, item.uid).map((ancestor) => ancestor.uid)
      ]);
      setCollapsed((known) => new Set([...known].filter((key) => !opened.has(key))));
    },
    [index]
  );

  return {
    filter,
    byEpic,
    collapsed,
    hasCollapsed: groupKeys.some((key) => collapsed.has(key)),
    reveal,
    changeFilter: (change: Partial<Pick<TicketFilter, 'state' | 'query'>>) =>
      setProjectFilter({ state: filter.state, query: filter.query, ...change, projectId }),
    toggleClosed: () => {
      setProjectFilter({ projectId, state: 'open', query: filter.query });
      setShowClosed(!showClosed);
    },
    toggleByEpic: () => setByEpic(!byEpic),
    toggleGroup: (key: string) =>
      setCollapsed((known) => {
        const next = new Set(known);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
    collapseAll: () => setCollapsed((known) => new Set([...known, ...groupKeys])),
    expandAll: () =>
      setCollapsed((known) => new Set([...known].filter((key) => !groupKeys.includes(key))))
  };
}

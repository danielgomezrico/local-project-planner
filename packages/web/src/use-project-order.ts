import {
  DEFAULT_PROJECT_ORDER,
  isProjectOrder,
  type ProjectOrder
} from '@local-project-planner/shared';
import { useState } from 'react';
import type { PreferenceStorePort } from './adapters/preference-store.js';

const PREFERENCE = 'project-order';

export function useProjectOrder(
  preferences: PreferenceStorePort
): [ProjectOrder, (order: ProjectOrder) => void] {
  const [order, setOrder] = useState<ProjectOrder>(() => {
    const kept = preferences.read(PREFERENCE);
    return isProjectOrder(kept) ? kept : DEFAULT_PROJECT_ORDER;
  });
  const choose = (next: ProjectOrder) => {
    preferences.write(PREFERENCE, next);
    setOrder(next);
  };
  return [order, choose];
}

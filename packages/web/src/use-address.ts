import { formatAddress, type Page, parseAddress } from '@local-project-planner/shared';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

const ADDRESS_CHANGE = 'local-project-planner:address';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(ADDRESS_CHANGE, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(ADDRESS_CHANGE, onChange);
  };
}

export type Navigate = (page: Page, mode?: 'push' | 'replace') => void;

export function useAddress(): [Page, Navigate] {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  const page = useMemo(() => parseAddress(hash), [hash]);
  const navigate = useCallback<Navigate>((next, mode = 'push') => {
    const address = formatAddress(next);
    if (address === window.location.hash) return;
    const url = `${window.location.pathname}${address}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    window.dispatchEvent(new Event(ADDRESS_CHANGE));
  }, []);
  return [page, navigate];
}

import { formatAddress, type Page, parseAddress } from '@beads-viz/shared';
import { useCallback, useMemo, useSyncExternalStore } from 'react';

const ADDRESS_CHANGE = 'beads-viz:address';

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
  const search = useSyncExternalStore(subscribe, () => window.location.search);
  const page = useMemo(() => parseAddress(search), [search]);
  const navigate = useCallback<Navigate>((next, mode = 'push') => {
    const address = formatAddress(next);
    if (address === window.location.search) return;
    const url = `${window.location.pathname}${address}`;
    if (mode === 'push') window.history.pushState(null, '', url);
    else window.history.replaceState(null, '', url);
    window.dispatchEvent(new Event(ADDRESS_CHANGE));
  }, []);
  return [page, navigate];
}

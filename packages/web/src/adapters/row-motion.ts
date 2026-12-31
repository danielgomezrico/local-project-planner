import { type RefObject, useLayoutEffect, useRef } from 'react';

const LONGEST_SHIFT_PX = 260;

export function useRowMotion<T extends HTMLElement>(): RefObject<T | null> {
  const listRef = useRef<T>(null);
  const known = useRef({ sequence: '', tops: new Map<string, number>() });

  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const origin = list.getBoundingClientRect().top - list.scrollTop;
    const rows = [...list.querySelectorAll<HTMLElement>('[data-row]')];
    const tops = new Map(
      rows.map((row) => [row.dataset.row ?? '', row.getBoundingClientRect().top - origin])
    );
    const before = known.current;
    known.current = { sequence: [...tops.keys()].join(' '), tops };
    const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isStill || before.sequence === known.current.sequence) return;
    for (const row of rows) {
      const from = before.tops.get(row.dataset.row ?? '');
      const shift = (from ?? 0) - (tops.get(row.dataset.row ?? '') ?? 0);
      if (from === undefined || shift === 0) continue;
      const start = Math.max(-LONGEST_SHIFT_PX, Math.min(LONGEST_SHIFT_PX, shift));
      row.animate(
        [
          { transform: `translateY(${start}px)`, opacity: 0.4 },
          { transform: 'none', opacity: 1 }
        ],
        { duration: 360, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }
      );
    }
  });

  return listRef;
}

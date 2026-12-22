import { useCallback, useEffect, useRef, useState } from 'react';

const LIMIT = 50;

/**
 * Back navigation inside a page: `remember()` before each drill-down saves where you were and
 * adds a browser history entry, so the Back button and the browser's back button both return
 * there. Restoring is up to the caller.
 */
export function useTrail<P>(options: {
  here: P;
  keyOf(place: P): string;
  restore(place: P): void;
}): { remember(): void; back(): void; previous: P | undefined } {
  const trail = useRef<P[]>([]);
  const [, setSize] = useState(0);
  const latest = useRef(options);
  latest.current = options;

  const remember = useCallback(() => {
    const { here, keyOf } = latest.current;
    const last = trail.current.at(-1);
    if (last !== undefined && keyOf(last) === keyOf(here)) return;
    trail.current = [...trail.current.slice(-(LIMIT - 1)), here];
    setSize(trail.current.length);
    window.history.pushState({ linkmapPlace: trail.current.length }, '');
  }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      // The router fires its own untrusted popstate when it changes page; that is not a "back".
      if (!e.isTrusted) return;
      // Entry n was added on leaving trail[n - 1], so it stands for trail[n]; the first entry has no state.
      const depth = typeof e.state?.linkmapPlace === 'number' ? e.state.linkmapPlace : 0;
      if (trail.current.length <= depth) return;
      const to = trail.current[depth];
      trail.current = trail.current.slice(0, depth);
      setSize(depth);
      if (to !== undefined) latest.current.restore(to);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  return { remember, back: () => window.history.back(), previous: trail.current.at(-1) };
}

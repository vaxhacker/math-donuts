/* "Where you are now" for TEXT that follows it (SPEC.md section 18).

   Marks on a figure follow the store's `live` directly, every frame. Lines of numbers do not need
   to: nobody reads a number that changes 60 times a second, and changing text makes the browser lay
   the panel out again every frame. `useSlowLive()` gives the same position at most `perSecond` times
   a second while it is moving, and always the exact last value once it stops (so what is on screen
   when the marker rests is never stale). `useSlowDot()` is the same for the white dot itself (the
   store's `probe`), for text that speaks of the white dot whatever is being measured. */

import { useEffect, useState } from 'react';
import { useStore } from '../store';

type At = { u: number; v: number };

function useSlow(which: 'live' | 'probe', perSecond: number): At {
  const [at, setAt] = useState<At>(() => useStore.getState()[which]);
  useEffect(() => {
    const gap = 1000 / perSecond;
    let timer = 0;
    let last = 0;
    const show = () => {
      timer = 0;
      last = performance.now();
      setAt(useStore.getState()[which]);
    };
    // the position may have moved between the first render and this effect
    show();
    const stop = useStore.subscribe((s, prev) => {
      if (s[which] === prev[which] || timer) return;
      const wait = gap - (performance.now() - last);
      if (wait <= 0) show();
      else timer = window.setTimeout(show, wait);
    });
    return () => { stop(); if (timer) window.clearTimeout(timer); };
  }, [which, perSecond]);
  return at;
}

export function useSlowLive(perSecond = 20): At {
  return useSlow('live', perSecond);
}

/** The white dot's place, at most `perSecond` times a second while it is dragged. */
export function useSlowDot(perSecond = 20): At {
  return useSlow('probe', perSecond);
}

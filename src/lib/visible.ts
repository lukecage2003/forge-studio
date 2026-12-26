import { useLayoutEffect, useState } from 'react';

/** from this many elements on, the timeline only draws those near the screen: an hour of video is 1,500 shots and 3,000 subtitles */
export const MANY = 260;
/** the passage to draw, in pixels: the screen and a screen on each side, moving by halves of a screen (so scrolling redraws little) */
export function visibleSpan(scroll: number, screen: number): [number, number] {
  const half = Math.max(200, screen / 2), k = Math.floor(scroll / half);
  return [(k - 2) * half, (k + 5) * half];
}

/** the seconds of the timeline near the screen; everything when `on` is false (a short video is drawn whole) */
export function useVisible(box: React.RefObject<HTMLDivElement | null>, on: boolean, pps: number): [number, number] {
  const [px, setPx] = useState<[number, number]>([0, 4000]);
  useLayoutEffect(() => {
    const el = box.current; if (!on || !el) return;
    const look = () => { const n = visibleSpan(el.scrollLeft, el.clientWidth); setPx((o) => (o[0] === n[0] && o[1] === n[1] ? o : n)); };
    look(); el.addEventListener('scroll', look, { passive: true });
    const ro = new ResizeObserver(look); ro.observe(el);
    return () => { el.removeEventListener('scroll', look); ro.disconnect(); };
  }, [box, on, pps]);
  return on ? [px[0] / pps, px[1] / pps] : [-Infinity, Infinity];
}

import { useEffect, useMemo, useRef } from 'react';
import { energyOf, softSpots } from '../engine/energy';
import { fmtTime } from '../lib/util';
import type { Project } from '../types';

/**
 * How strong the edit is along the timeline (engine/energy), drawn in the ruler; the passages where nothing happens for
 * too long are marked, one click goes there. Only what is on screen is drawn: an hour of video costs the same as a minute.
 */
export function EnergyLine({ project, pps, width, scroller, onGo }: { project: Project; pps: number; width: number; scroller: React.RefObject<HTMLDivElement | null>; onGo: (t: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), { shots, subtitles } = project;
  const soft = useMemo(() => softSpots(project), [shots, subtitles]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const c = ref.current, box = scroller.current; if (!c || !box) return;
    let raf = 0;
    const draw = () => {
      raf = 0; const e = energyOf(project), x0 = box.scrollLeft, w = Math.min(box.clientWidth, width), h = 22, d = Math.min(2, window.devicePixelRatio || 1), g = c.getContext('2d')!;
      if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); c.style.width = `${w}px`; }
      c.style.transform = `translateX(${x0}px)`; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
      if (e.t.length < 3) return;
      // from the calmest to the strongest passage of this video: what matters is where it rises and falls
      const lo = e.v.reduce((a, b) => Math.min(a, b)), hi = Math.max(lo + 0.15, e.v.reduce((a, b) => Math.max(a, b)));
      const pt = (i: number): [number, number] => [e.t[i] * pps - x0, h - 2 - ((e.v[i] - lo) / (hi - lo)) * (h - 4)];
      let i = 0; while (i < e.t.length - 1 && e.t[i + 1] * pps < x0) i++;
      const a = pt(i); g.beginPath(); g.moveTo(a[0], h); g.lineTo(a[0], a[1]);
      for (; i < e.t.length - 1; i++) { const p = pt(i), q = pt(i + 1), m = (p[0] + q[0]) / 2; g.bezierCurveTo(m, p[1], m, q[1], q[0], q[1]); if (q[0] > w) { i++; break; } }
      g.lineTo(e.t[Math.min(i, e.t.length - 1)] * pps - x0, h); g.closePath();
      g.fillStyle = getComputedStyle(c).color; g.globalAlpha = 0.3; g.fill();
    };
    const ask = () => { raf ||= requestAnimationFrame(draw); };
    draw(); box.addEventListener('scroll', ask, { passive: true });
    const ro = new ResizeObserver(ask); ro.observe(box);
    return () => { box.removeEventListener('scroll', ask); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [shots, subtitles, pps, width, scroller]); // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <canvas ref={ref} className="tl-energy" height={22} aria-hidden="true" />
    {soft.map((s) => <button key={s.from} className="tl-soft" style={{ left: s.from * pps, width: Math.max(8, (s.to - s.from) * pps) }} aria-label={`Passage calme de ${Math.round(s.to - s.from)} secondes à ${fmtTime(s.from, project.fps)}`}
      title={`${Math.round(s.to - s.from)} s où il ne se passe pas grand-chose : essaie un moment fort (clic droit sur une case) ou resserre la voix`} onPointerDown={(e) => { e.stopPropagation(); onGo(s.from); }} />)}
  </>;
}

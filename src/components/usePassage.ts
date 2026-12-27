import { useEffect, useRef, useState } from 'react';
import { startPreviewAudio, stopPreviewAudio } from '../engine/audio';
import type { Part } from '../engine/cuts';
import { ensureLayers } from '../engine/layers';
import { audioCtx, onMediaChange } from '../engine/media';
import { createRenderer } from '../engine/render';
import { layoutShots } from '../engine/timeline';
import { FORMATS, type Project } from '../types';

/** the same passage of several edits, drawn side by side and played with one voice */
export function usePassage(list: { id: string; p: Project }[], part: Part | undefined, heard: string, width = 270) {
  const [playing, setPlaying] = useState(false), canvases = useRef<Record<string, HTMLCanvasElement | null>>({});
  const f = FORMATS[list[0].p.format], W = width, H = Math.round((W * f.h) / f.w);
  useEffect(() => {
    if (!part) return;
    const draw = list.map((d) => ({ ...d, r: createRenderer(W, H) }));
    const paint = (t: number, only?: number) => draw.forEach((d, i) => { if (only !== undefined && i !== only) return; const x = canvases.current[d.id]?.getContext('2d'); if (x) d.r.draw(x, d.p, t); });
    for (const d of draw) for (const t of layoutShots(d.p)) if (t.end > part.s && t.start < part.e && (t.shot.relief || t.shot.stage?.cover)) void ensureLayers(d.p, t.shot);
    const still = part.s + Math.min(1.2, (part.e - part.s) / 2);
    if (!playing) {
      paint(still);
      // drawings and outlines that arrive a moment later
      const off = onMediaChange(() => paint(still));
      return () => { off(); };
    }
    const at = startPreviewAudio((list.find((d) => d.id === heard) ?? list[0]).p, part.s), ctx = audioCtx();
    let raf = 0, turn = 0, slow = false, last = performance.now();
    const loop = () => {
      const t = part.s + Math.max(0, ctx.currentTime - at);
      if (t >= part.e) { setPlaying(false); return; }
      // on a slow computer the pictures take turns: the voice never waits for them
      if (slow) paint(t, turn++ % draw.length); else paint(t);
      const now = performance.now(); if (now - last > 70) slow = true; last = now;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); stopPreviewAudio(); };
  }, [playing, list, part, W, H]); // eslint-disable-line react-hooks/exhaustive-deps
  return { playing, setPlaying, W, H, canvas: (id: string) => (c: HTMLCanvasElement | null) => { canvases.current[id] = c; } };
}

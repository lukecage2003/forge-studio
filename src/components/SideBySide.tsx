import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { getState, useStore } from '../store';
import { FORMATS, type Project } from '../types';
import { createRenderer, loadFonts } from '../engine/render';
import { videoDuration } from '../engine/timeline';
import { compareEdits } from '../engine/exam';
import { ensureMedia } from '../engine/media';
import { pause, seek, toggle } from '../engine/transport';
import { fmtShort } from '../lib/util';

/** the pictures a project needs before it can be drawn; those lost since are left out */
async function awake(p: Project) {
  await loadFonts();
  const used = new Set(p.shots.map((s) => s.pageId));
  await Promise.all([...p.pages.filter((g) => used.has(g.id)).map((g) => g.mediaId), ...(p.overlays ?? []).flatMap((o) => (o.source.kind === 'image' ? [o.source.mediaId] : []))].map((id) => ensureMedia(id, 'image').catch(() => null)));
  await (await import('../engine/viz')).ensureViz(p.shots);
}

/** an older version and the open one, played together at the same second, with the sound of the open one */
export function SideBySide({ before, label }: { before: Project; label: string }) {
  const now = useStore((s) => s.project), playing = useStore((s) => s.ui.playing), t = useStore((s) => s.ui.playhead);
  const a = useRef<HTMLCanvasElement>(null), b = useRef<HTMLCanvasElement>(null), [ready, setReady] = useState(false);
  const long = Math.max(videoDuration(before), videoDuration(now)), { w, h } = FORMATS[now.format], k = 640 / Math.max(w, h), old = FORMATS[before.format], ko = 640 / Math.max(old.w, old.h);
  const cmp = useMemo(() => compareEdits(before, now), [before, now]), most = [...cmp.differs].sort((x, y) => y.d - x.d).slice(0, 6).sort((x, y) => x.t - y.t);
  useEffect(() => { let live = true; void Promise.all([awake(before), awake(getState().project)]).then(() => { if (live) setReady(true); }); return () => { live = false; pause(); }; }, [before]);
  useEffect(() => {
    if (!ready) return;
    const sides = [{ c: a.current, p: () => before }, { c: b.current, p: () => getState().project }].flatMap((s) => (s.c ? [{ ...s, r: createRenderer(s.c.width, s.c.height), x: s.c.getContext('2d')! }] : []));
    let id = 0, last = -1, seen: Project | null = null;
    const draw = () => {
      id = requestAnimationFrame(draw);
      const at = getState().ui.playhead, p = getState().project; if (at === last && p === seen) return; last = at; seen = p;
      for (const s of sides) { const q = s.p(), end = videoDuration(q); s.r.draw(s.x, q, Math.min(at, Math.max(0, end - 0.02))); }
    };
    draw();
    return () => cancelAnimationFrame(id);
  }, [ready, before]);
  return (
    <div className="twin-play">
      <div className="twin-pics">
        <figure><canvas ref={a} width={Math.round(old.w * ko)} height={Math.round(old.h * ko)} aria-label={`Version « ${label} »`} /><figcaption>{label}</figcaption></figure>
        <figure><canvas ref={b} width={Math.round(w * k)} height={Math.round(h * k)} aria-label="Version actuelle" /><figcaption>Maintenant</figcaption></figure>
      </div>
      <div className="twin-bar">
        <button className="btn sm primary" disabled={!ready} onClick={() => void toggle()}>{playing ? <Pause size={13} /> : <Play size={13} />} {!ready ? 'Je prépare les images…' : playing ? 'Pause' : 'Lire les deux'}</button>
        <input type="range" min={0} max={long} step={0.05} value={Math.min(t, long)} aria-label="Moment de la vidéo" onChange={(e) => seek(+e.target.value)} />
        <span>{fmtShort(t)}</span>
      </div>
      <div className="twin-diff"><span>{cmp.differs.length ? `Même image ${Math.round(cmp.share * 100)} % du temps. Différences :` : 'Les mêmes images du début à la fin.'}</span>
        {most.map((d) => <button key={d.t} className="btn sm ghost" title={`Pendant ${d.d.toFixed(1).replace('.', ',')} s`} onClick={() => seek(d.t + 0.05)}>{fmtShort(d.t)}</button>)}</div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { redo, setUI, undo, update, useStore } from '../store';
import type { Rect, Shot } from '../types';
import { layoutShots, type TimedShot } from '../engine/timeline';
import { phrasesOf, stressWords, type Phrase } from '../engine/lettering';
import { keywordsOf } from '../engine/scriptIntel';
import { createRenderer, loadFonts } from '../engine/render';
import { FORMATS } from '../types';
import { getImage } from '../engine/media';
import { pause, play, seek } from '../engine/transport';
import { PanelPicker } from './FxDiagram';
import { withFix } from '../engine/corrections';
import { confirmMatch } from '../actions';
import { toast } from './Toast';

/** a panel of a page, as a thumbnail */
function Crop({ pageId, rect, h }: { pageId: string; rect: Rect; h: number }) {
  const page = useStore((st) => st.project.pages.find((p) => p.id === pageId));
  const a = page && getImage(page.mediaId);
  if (!page || !a) return <div className="crop empty" style={{ height: h }} />;
  const k = h / rect.h;
  const w = Math.min(rect.w * k, h * 1.8);
  const kk = Math.min(k, w / rect.w);
  return <div className="crop" style={{ width: rect.w * kk, height: rect.h * kk, backgroundImage: `url(${a.url})`, backgroundSize: `${page.width * kk}px ${page.height * kk}px`, backgroundPosition: `${-rect.x * kk}px ${-rect.y * kk}px` }} />;
}

type Spot = NonNullable<Shot['letterSpot']>;
const SPOTS: Spot[] = ['tl', 'tr', 'ml', 'mr', 'bl', 'br'];
const SPOT_FR: Record<Spot, string> = { tl: 'Haut gauche', tr: 'Haut droite', ml: 'Milieu gauche', mr: 'Milieu droite', bl: 'Bas gauche', br: 'Bas droite' };

/** the frame as it will be exported (picture, camera, caption box) at time t */
function FinalFrame({ t }: { t: number }) {
  const project = useStore((s) => s.project);
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = FORMATS[project.format];
  const k = 400 / Math.max(w, h), W = Math.round(w * k), H = Math.round(h * k);
  useEffect(() => {
    let live = true;
    void loadFonts().then(() => {
      const c = ref.current;
      if (!live || !c) return;
      createRenderer(W, H).draw(c.getContext('2d')!, project, t);
    });
    return () => { live = false; };
  }, [project, t, W, H]);
  return <canvas ref={ref} width={W} height={H} className="final-frame" aria-label="Image finale à ce moment" />;
}

/**
 * Express review: one doubtful sentence at a time, the panel Forge chose and
 * the other candidates side by side. Keyboard: Enter = right panel, Ctrl+Z = undo, 1–5 =
 * take that alternative, → / ← = next / previous, L = listen, Esc = close.
 * Every choice is undoable and makes the placement the user's (confidence 100 %).
 */
export function ReviewModal() {
  const project = useStore((s) => s.project);
  const lettreur = project.subtitleStyle.mode === 'lettreur' && project.subtitles.length > 0;
  const [all, setAll] = useState(false);
  // phrase by phrase: every lettered phrase with its picture, box and stressed words (Lettreur only)
  const [byPhrase, setByPhrase] = useState(lettreur);
  const [i, setI] = useState(0);
  const [picking, setPicking] = useState(false);
  const timed = layoutShots(project);
  type Item = TimedShot & { phrase?: Phrase; at: number; len: number; text: string };
  const items: Item[] = byPhrase && lettreur
    ? phrasesOf(project.subtitles).map((ph): Item | null => {
      const ts = timed.find((x) => ph.s + 0.05 >= x.start && ph.s + 0.05 < x.end) ?? timed[timed.length - 1];
      return ts ? { ...ts, phrase: ph, at: Math.min(ph.e - 0.05, ph.s + 0.6), len: ph.e - ph.s + 0.3, text: ph.text } : null;
    }).filter((x): x is Item => x !== null)
    : timed.filter((t) => t.shot.match && (all || t.shot.match.conf < 0.5)).map((t) => ({ ...t, at: t.start + Math.min(0.6, t.shot.duration / 2), len: t.shot.duration, text: t.shot.match!.sentence }));
  const cur = items[Math.min(i, Math.max(0, items.length - 1))];
  const keys = lettreur ? keywordsOf(project.subtitles.map((x) => x.text), project.shots.flatMap((x) => x.chars ?? [])) : new Set<string>();
  const words = cur?.phrase ? stressWords(cur.phrase.text, keys, project.subtitleStyle.stress?.[String(Math.round(cur.phrase.s * 1000))]) : [];
  const toggleWord = (j: number) => {
    if (!cur?.phrase) return;
    const k = String(Math.round(cur.phrase.s * 1000));
    const list = words.filter((w, n) => (n === j ? !w.em : w.em)).map((w) => w.w.replace(/[^\p{L}\p{N}'’-]/gu, ''));
    update((p) => ({ ...p, subtitleStyle: { ...p.subtitleStyle, stress: { ...(p.subtitleStyle.stress ?? {}), [k]: list } } }), 'stress' + k);
  };
  const setSpot = (s: Shot, sp: Spot | undefined) => update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === s.id ? { ...x, letterSpot: sp } : x)) }));
  const cycleSpot = (s: Shot) => setSpot(s, SPOTS[(SPOTS.indexOf(s.letterSpot ?? 'br') + 1) % SPOTS.length]);
  const close = () => setUI({ reviewOpen: false });

  const setPanel = (s: Shot, pageId: string, rect: Rect) => {
    update((p) => ({ ...withFix(p, s.id, pageId, rect), shots: p.shots.map((x) => (x.id === s.id ? { ...x, pageId, rect, focus: undefined, zone: undefined, path: undefined, shared: undefined, inPage: undefined, stage: undefined, cutout: x.stage ? undefined : x.cutout, shape: undefined, balloons: undefined, auto: undefined, match: x.match ? { ...x.match, conf: 1 } : undefined, why: 'case choisie à la main (correction express)' } : x)) }));
  };
  const confirm = (s: Shot) => confirmMatch(s.id);
  const next = () => setI((v) => (all || byPhrase ? Math.min(v + 1, items.length - 1) : v));
  const listen = () => {
    if (!cur) return;
    seek((cur.phrase ? Math.max(0, cur.phrase.s - 0.05) : cur.start) + 0.01); play();
    const d = cur.len;
    setTimeout(() => pause(), Math.min(15, d) * 1000);
  };
  const alts = cur?.shot.match?.altPanels ?? [];
  const confirmOrNext = (s: Shot) => { if (s.match) confirm(s); next(); };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!cur || picking) { if (e.key === 'Escape') (picking ? setPicking(false) : close()); return; }
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (e.key === 'Escape') close();
      else if (e.key === 'Enter') { e.preventDefault(); confirmOrNext(cur.shot); }
      else if (e.key === 'ArrowRight') setI((v) => Math.min(v + 1, items.length - 1));
      else if (e.key === 'ArrowLeft') setI((v) => Math.max(0, v - 1));
      else if (e.key.toLowerCase() === 'l') listen();
      else if (e.key.toLowerCase() === 'p' && byPhrase) cycleSpot(cur.shot);
      else if (/^[1-5]$/.test(e.key)) { const a = alts[+e.key - 1]; if (a) { setPanel(cur.shot, a.pageId, a.rect); next(); } }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const tc = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className={`modal review-modal${byPhrase && lettreur ? ' by-phrase' : ''}`} role="dialog" aria-label="Correction express">
        <div className="modal-head">
          <h2>Correction express</h2>
          {lettreur && <label className="toggle small"><input type="checkbox" checked={byPhrase} onChange={(e) => { setByPhrase(e.target.checked); setI(0); }} /><span className="switch" /><span>Phrase par phrase</span></label>}
          {!byPhrase && <label className="toggle small"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); setI(0); }} /><span className="switch" /><span>Revoir toutes les associations</span></label>}
          <button className="btn sm ghost" onClick={close}>Fermer (Échap)</button>
        </div>
        {!cur ? (
          <div className="review-done">
            <p><b>Tout est vérifié.</b> Chaque phrase a sa case.</p>
            <button className="btn" onClick={close}>Terminer</button>
          </div>
        ) : (
          <>
            <div className="review-progress">{Math.min(i, items.length - 1) + 1} / {items.length} · {tc(cur.phrase?.s ?? cur.start)}{cur.shot.match ? ` · confiance ${Math.round(cur.shot.match.conf * 100)} %` : ''}</div>
            {cur.phrase ? (
              <div className="said big phrase-words" aria-label="Clique un mot pour le mettre en gras italique">
                {words.map((w, j) => <button key={j} className={w.em ? 'em' : ''} onClick={() => toggleWord(j)} title="Mot fort : clic pour l’ajouter ou l’enlever">{w.w.toUpperCase()}</button>)}
              </div>
            ) : <blockquote className="said big">« {cur.text} »</blockquote>}
            <div className="review-row">
              {byPhrase && (
                <div className="review-final">
                  <span className="muted">Image finale</span>
                  <FinalFrame t={cur.at} />
                  {cur.shot.pageId && (
                    <div className="spot-grid compact" role="radiogroup" aria-label="Place de l’encadré (P)">
                      {SPOTS.map((sp) => <button key={sp} className={cur.shot.letterSpot === sp ? 'on' : ''} title={SPOT_FR[sp]} aria-label={SPOT_FR[sp]} onClick={() => setSpot(cur.shot, sp)}><span className={`spot-mark s-${sp}`} /></button>)}
                    </div>
                  )}
                  {cur.shot.letterSpot ? <button className="link-btn" onClick={() => setSpot(cur.shot, undefined)}>Place automatique</button> : <small className="muted">Place automatique</small>}
                  {cur.shot.letterSpot && <small className="muted spot-note">Si cette place cache une bulle ou un visage, l’encadré se pose ailleurs.</small>}
                </div>
              )}
              <div className="review-current">
                <span className="muted">Case choisie par Forge</span>
                {cur.shot.pageId && <Crop pageId={cur.shot.pageId} rect={cur.shot.rect} h={230} />}
                <button className="btn" onClick={() => confirmOrNext(cur.shot)}>{byPhrase ? 'Validé, phrase suivante (Entrée)' : 'C’est la bonne (Entrée)'}</button>
              </div>
              <div className="review-alts">
                <span className="muted">Ou plutôt…</span>
                <div className="alts">
                  {alts.map((a, k) => (
                    <button key={k} className="alt" title={a.why} onClick={() => { setPanel(cur.shot, a.pageId, a.rect); next(); }}>
                      <b className="key">{k + 1}</b>
                      <Crop pageId={a.pageId} rect={a.rect} h={110} />
                      <small>{a.why}</small>
                    </button>
                  ))}
                  {!alts.length && <small className="hint">pas d’autre candidate : choisis une case dans les planches</small>}
                </div>
                <button className="btn sm ghost" onClick={() => setPicking(true)}>Choisir une autre case dans les planches…</button>
              </div>
            </div>
            {byPhrase && <p className="help">Entrée : phrase suivante · 1–5 : autre case · P : déplacer l’encadré · clic sur un mot : mot fort · L : écouter · Ctrl+Z : annuler</p>}
            <div className="review-nav">
              <button className="btn sm ghost" onClick={() => setI((v) => Math.max(0, v - 1))}>← Précédente</button>
              <button className="btn sm ghost" onClick={listen}>▶ Écouter la phrase (L)</button>
              <button className="btn sm ghost" onClick={() => setI((v) => Math.min(v + 1, items.length - 1))}>Passer →</button>
            </div>
          </>
        )}
        {picking && cur && <PanelPicker onClose={() => setPicking(false)} onPick={(pageId, rect) => { setPanel(cur.shot, pageId, rect); setPicking(false); next(); toast('Case remplacée'); }} />}
      </div>
    </div>
  );
}

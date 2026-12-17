import { useEffect, useRef, useState } from 'react';
import type { Reaction } from '../types';
import { getState, update, useStore } from '../store';
import { getImage, importImage } from '../engine/media';
import { planReactions } from '../engine/reaction';
import { seek } from '../engine/transport';
import { useMediaVersion } from '../lib/hooks';
import { uid } from '../lib/util';
import { Slider } from './Slider';
import { toast } from './Toast';

/** does the picture have a see-through background? (corners and edges transparent) */
function seeThrough(mediaId: string): boolean | null {
  const a = getImage(mediaId);
  if (!a) return null;
  const c = document.createElement('canvas'); c.width = 32; c.height = 32;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return null;
  x.drawImage(a.img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data;
  let clear = 0, n = 0;
  for (let i = 0; i < 32; i++) for (const [u, v] of [[i, 0], [i, 31], [0, i], [31, i]]) { n++; if (d[(v * 32 + u) * 4 + 3] < 40) clear++; }
  return clear / n > 0.5;
}

/** a small picture of a pose (drawn from the decoded image: the media has no URL) */
function PoseThumb({ mediaId }: { mediaId: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const v = useMediaVersion();
  useEffect(() => {
    const a = getImage(mediaId), c = ref.current;
    if (!a || !c) return;
    const k = Math.min(40 / a.width, 56 / a.height);
    c.width = Math.max(1, Math.round(a.width * k)); c.height = Math.max(1, Math.round(a.height * k));
    c.getContext('2d')?.drawImage(a.img, 0, 0, c.width, c.height);
  }, [mediaId, v]);
  return <canvas ref={ref} className="reaction-thumb" width={40} height={56} />;
}

const fmt = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/**
 * THE REACTION CHARACTER — the user's own cut-out mascot, its poses, its side and size,
 * and the moments it appears (placed by Forge on the funny or provocative words, or by hand)
 */
export function ReactionPanel() {
  const p = useStore((s) => s.project);
  const playhead = useStore((s) => s.ui.playhead);
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const r = p.reaction;
  const set = (patch: Partial<Reaction>, key?: string) => update((x) => ({ ...x, reaction: { poses: [], side: 'right', size: 0.5, moments: [], ...x.reaction, ...patch } }), key);

  const addPose = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const { id } = await importImage(f);
      const n = getState().project.reaction?.poses.length ?? 0;
      const label = f.name.replace(/\.[a-z0-9]+$/i, '') || (n ? `Pose ${n + 1}` : 'Pose normale');
      update((x) => {
        const cur: Reaction = x.reaction ?? { poses: [], side: 'right', size: 0.5, moments: [] };
        const next: Reaction = { ...cur, poses: [...cur.poses, { mediaId: id, label }] };
        // the first picture: the character is placed at once on the video's funny moments
        return { ...x, reaction: n === 0 ? { ...next, moments: planReactions({ ...x, reaction: next }) } : next };
      });
      if (seeThrough(id) === false) toast('Cette image a un fond plein : le personnage apparaîtra dans un rectangle. Utilise un PNG détouré (fond transparent).', 'error');
    } catch (e) { toast((e as Error).message, 'error'); }
    setBusy(false);
  };

  const picker = <input ref={file} type="file" accept="image/png,image/webp,image/gif" hidden onChange={(e) => { void addPose(e.target.files?.[0]); e.target.value = ''; }} />;

  if (!r?.poses.length) {
    return (
      <div className="reaction">
        <p className="hint">Ta mascotte en pied, qui apparaît une seconde ou deux dans un coin quand ta voix dit quelque chose de drôle ou de provocant, puis repart avec la coupe. Prends ta propre image détourée (PNG à fond transparent) : Forge n’en génère pas.</p>
        <button className="btn sm block" disabled={busy} onClick={() => file.current?.click()}>{busy ? 'Import…' : 'Choisir l’image du personnage'}</button>
        {picker}
      </div>
    );
  }

  const replan = () => {
    const moments = planReactions(getState().project);
    set({ moments });
    const n = moments.filter((m) => m.auto).length;
    toast(n ? `${n} apparition${n > 1 ? 's' : ''} placée${n > 1 ? 's' : ''} aux moments drôles ou provocants · Ctrl+Z pour annuler` : (p.subtitles.length ? 'Aucun mot familier, ironique ou d’appel aux spectateurs dans les sous-titres : ajoute les apparitions à la main.' : 'Il faut les sous-titres (transcription) pour trouver les moments ; sinon ajoute-les à la main.'));
  };
  const addHere = () => {
    const t = getState().ui.playhead;
    set({ moments: [...r.moments, { id: uid('rx_'), start: +t.toFixed(3), duration: 1.7 }].sort((a, b) => a.start - b.start) });
  };
  const patchMoment = (id: string, patch: Partial<Reaction['moments'][number]>, key?: string) =>
    set({ moments: r.moments.map((m) => (m.id === id ? { ...m, ...patch, auto: false } : m)) }, key);

  return (
    <div className="reaction">
      <div className="reaction-poses">
        {r.poses.map((ps, i) => {
          return (
            <div key={ps.mediaId} className="reaction-pose">
              <PoseThumb mediaId={ps.mediaId} />
              <input className="input sm" value={ps.label} aria-label="Nom de la pose" onChange={(e) => set({ poses: r.poses.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }, 'rxlabel' + i)} />
              <button className="link-btn" onClick={() => set({ poses: r.poses.filter((_, j) => j !== i), moments: r.moments.map((m) => ({ ...m, pose: m.pose === i ? 0 : m.pose && m.pose > i ? m.pose - 1 : m.pose })) })}>Retirer</button>
            </div>
          );
        })}
        <button className="btn sm ghost block" disabled={busy} onClick={() => file.current?.click()} title="Une autre pose, par exemple bras croisés pour « dites-le en commentaire » (nomme-la « bras croisés » : Forge la met sur les appels aux spectateurs)">Ajouter une pose</button>
        {picker}
      </div>
      <div className="seg" role="radiogroup" aria-label="Côté du personnage">
        <button className={r.side === 'left' ? 'on' : ''} onClick={() => set({ side: 'left' })}>À gauche</button>
        <button className={r.side !== 'left' ? 'on' : ''} onClick={() => set({ side: 'right' })}>À droite</button>
      </div>
      <Slider label="Taille" value={r.size} min={0.3} max={0.8} step={0.02} fmt={(v) => Math.round(v * 100) + ' % de la hauteur'} onChange={(v) => set({ size: v }, 'rxsize')} />
      <div className="reaction-actions">
        <button className="btn sm" onClick={replan} title="Sur les mots familiers, l’exagération, l’ironie et les appels aux spectateurs des sous-titres ; tes apparitions ajoutées à la main restent">Placer aux moments drôles</button>
        <button className="btn sm ghost" onClick={addHere}>Ajouter ici ({fmt(playhead)})</button>
      </div>
      {r.moments.length === 0 && <p className="hint">Aucune apparition pour l’instant.</p>}
      <ul className="reaction-moments">
        {r.moments.map((m) => (
          <li key={m.id}>
            <button className="link-btn" title="Aller à ce moment" onClick={() => seek(m.start + 0.15)}>{fmt(m.start)}</button>
            <input className="input sm" type="number" min={0.4} max={6} step={0.1} value={m.duration} aria-label="Durée en secondes" onChange={(e) => patchMoment(m.id, { duration: Math.max(0.4, Math.min(6, +e.target.value || 1.7)) }, 'rxdur' + m.id)} />
            <span>s</span>
            {r.poses.length > 1 && (
              <select className="input sm" value={m.pose ?? 0} aria-label="Pose" onChange={(e) => patchMoment(m.id, { pose: +e.target.value })}>
                {r.poses.map((ps, i) => <option key={ps.mediaId} value={i}>{ps.label}</option>)}
              </select>
            )}
            <small>{m.auto ? m.why : 'ajouté à la main'}</small>
            <button className="link-btn" onClick={() => set({ moments: r.moments.filter((x) => x.id !== m.id) })}>Retirer</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

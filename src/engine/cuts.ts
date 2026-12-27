/**
 * THREE EDITS OF THE SAME STORY (« Trois versions ») — a calm one, a nervous one, a spectacular one.
 *
 * Same voice, same panels, same length: only the way each idea is put on screen changes. The story is cut into
 * parts (a few sentences each) and every part can come from any of the three, because all of them cut just before
 * the first word of a sentence. Forge proposes its own mix, from what each part says and what the user kept
 * before; the user replaces any part. Pure and deterministic.
 */
import type { FxItem, Overlay, Project, Shot } from '../types';
import { rankAngles, type AngleId } from './angle';
import { openingsFor, type OpeningId } from './identity';
import { narration } from './narration';
import { canStage, freeShare, themesOf, withStagedFinish, type StagingId } from './staging';
import { SUBJECTS, subjectOf } from './subject';
import { layoutShots, videoDuration } from './timeline';

export type TakeId = 'calme' | 'nerveuse' | 'spectaculaire';
interface Take { label: string; hint: string; staging: StagingId; angles: AngleId[]; opening: OpeningId[]; }
export const TAKES: Record<TakeId, Take> = {
  calme: { label: 'Calme', hint: 'Plans tenus, caméra lente, le dessin parle', staging: 'pose', angles: ['intime', 'chronique', 'revelation'], opening: ['detail', 'direct'] },
  nerveuse: { label: 'Nerveuse', hint: 'Plans courts, face à face, le rythme avant tout', staging: 'percutant', angles: ['duel', 'tempete'], opening: ['image', 'question', 'direct'] },
  spectaculaire: { label: 'Spectaculaire', hint: 'La caméra voyage, deux ou trois grands effets sur les temps forts', staging: 'cinema', angles: ['voyage', 'revelation', 'tempete'], opening: ['question', 'image', 'fin', 'direct'] },
};
export const TAKE_IDS = Object.keys(TAKES) as TakeId[];
export const isTakeId = (v: unknown): v is TakeId => typeof v === 'string' && Object.prototype.hasOwnProperty.call(TAKES, v);

const r3 = (v: number) => +v.toFixed(3);
export interface Part { s: number; e: number; text: string }
/** the story in parts of about seven seconds, cut only between two sentences; ten at most */
export function partsOf(p: Project): Part[] {
  const S = narration(p).sentences, total = videoDuration(p);
  if (!S.length || !total) return [];
  const want = Math.max(6, total / 10), out: Part[] = [];
  for (const q of S) {
    const at = out.length ? r3(q.s - 0.05) : 0, last = out[out.length - 1];
    if (last && at - last.s < want) { last.text += ' ' + q.text; continue; }
    if (last) last.e = at;
    out.push({ s: at, e: total, text: q.text });
  }
  // a last part too short to be judged joins the one before
  if (out.length > 1 && total - out[out.length - 1].s < want * 0.5) { const z = out.pop()!; out[out.length - 1].e = total; out[out.length - 1].text += ' ' + z.text; }
  return out;
}

/** true when this edit can be shown three ways: with nearly every shot set by hand, the three would be the same */
export const canTake = (p: Project) => canStage(p) && freeShare(p) > 0.2 && partsOf(p).length > 0;
/** a part the user set by hand: the same in the three versions, because nothing of it is ever replaced */
export const handSet = (p: Project, q: Part) => freeShare(p, q.s, q.e) < 0.2;

/** one of the three, made from the edit as it is */
export function makeTake(p: Project, id: TakeId): Project {
  const T = TAKES[id], bias = SUBJECTS[subjectOf(p)].angles, order = rankAngles(themesOf(p), [], bias).filter((a) => T.angles.includes(a));
  const x = withStagedFinish({ ...p, angle: order[0], opening: undefined, takes: undefined }, T.staging);
  const can = openingsFor(x), opening = T.opening.find((o) => can.includes(o)) ?? 'direct';
  return withStagedFinish({ ...x, opening }, T.staging);
}

/** which take tells each part best: what it says, the subject, then what the user kept before (`taste`, 0..1 each) */
export function adviseTakes(p: Project, taste: Partial<Record<TakeId, number>> = {}): TakeId[] {
  const parts = partsOf(p), sub = subjectOf(p), S = narration(p).sentences;
  const lean: Record<TakeId, number> = { calme: sub === 'explication' ? 0.5 : sub === 'portrait' ? 0.35 : 0, nerveuse: sub === 'explication' ? -0.4 : sub === 'theorie' ? 0.15 : 0.05, spectaculaire: 0.2 };
  const out: TakeId[] = [];
  parts.forEach((q, i) => {
    const own = themesOf({ ...p, aroll: null, script: '', audio: [{ id: 'x', kind: 'voice', name: '', mediaId: '', start: 0, offset: 0, duration: 1e6, sourceDuration: 1e6, volume: 1, fadeIn: 0, fadeOut: 0, words: S.filter((s) => s.s >= q.s - 0.01 && s.s < q.e - 0.01).flatMap((s) => s.words) }] } as Project);
    const score: Record<TakeId, number> = {
      calme: own.look * 1.1 + own.place * 0.3 + (q.text.includes('?') ? 0.25 : 0),
      nerveuse: own.move * 0.9 + own.oppose * 0.9,
      spectaculaire: own.shock * 1.2 + own.reveal * 1.2 + (i === 0 || i === parts.length - 1 ? 0.35 : 0),
    };
    // the same way of filming too long tires the eye: a third part in a row needs a reason
    const run = out[i - 1] && out[i - 1] === out[i - 2] ? out[i - 1] : null;
    out.push(TAKE_IDS.reduce((a, t) => { const v = (k: TakeId) => score[k] + lean[k] + 0.5 * (taste[k] ?? 0) - (run === k ? 0.45 : 0); return v(t) > v(a) + 1e-9 ? t : a; }));
  });
  return out;
}

const root = (id: string) => id.replace(/_s\d+$/, '');
/** the parts of several takes put end to end; the voice, the subtitles and the length do not move */
export function mixTakes(takes: Record<TakeId, Project>, parts: Part[], pick: TakeId[]): Project {
  if (!parts.length) return takes[pick[0] ?? 'spectaculaire'];
  const time: Record<TakeId, number> = { calme: 0, nerveuse: 0, spectaculaire: 0 };
  parts.forEach((q, i) => { time[pick[i]] += q.e - q.s; });
  const main = TAKE_IDS.reduce((a, t) => (time[t] > time[a] ? t : a), pick[0]), base = takes[main];
  if (parts.every((_, i) => pick[i] === main)) return { ...base, takes: { pick: [...pick] } };
  const shots: Shot[] = [], overlays: Overlay[] = [], fx: FxItem[] = [], ids = new Set<string>(), over = new Set<string>();
  const fresh = (id: string) => { let q = id, n = 1; while (ids.has(q)) q = `${root(id)}_s${n++}`; ids.add(q); return q; };
  const clip = (s: number, d: number, q: Part) => { const a = Math.max(s, q.s), z = Math.min(s + d, q.e); return z - a > 0.12 ? { start: r3(a), duration: r3(z - a) } : null; };
  parts.forEach((q, i) => {
    const x = takes[pick[i]], joined = i > 0 && pick[i] !== pick[i - 1];
    let first = true;
    for (const t of layoutShots(x)) {
      const a = Math.max(t.start, q.s), z = Math.min(t.end, q.e);
      if (z - a < 0.02) continue;
      const inner = t.start < q.s - 0.02, d = r3(z - a);
      // a sliver left by a cut moved onto its word: the neighbour takes its time
      if (z - a < 0.2 && shots.length) { const l = shots[shots.length - 1]; l.duration = r3(l.duration + d); if (l.auto) l.auto = { ...l.auto, duration: l.duration }; continue; }
      const s: Shot = { ...t.shot, id: fresh(t.shot.id), duration: d, auto: t.shot.auto && { ...t.shot.auto, duration: d } };
      if (first && (inner || joined) && s.transition === 'glide') { s.transition = 'cut'; s.transitionDur = 0; }
      if (inner) { s.sfx = 'none'; s.shake = 0; }
      if (s.transitionDur > d * 0.5) s.transitionDur = r3(d * 0.5);
      shots.push(s); first = false;
    }
    for (const o of x.overlays ?? []) {
      const c = clip(o.start, o.duration, q);
      if (!o.auto) { if (!over.has(o.id)) { over.add(o.id); overlays.push(o); } } else if (c) overlays.push({ ...o, id: `${o.id}_p${i}`, ...c });
    }
    for (const f of x.fx ?? []) {
      if (!/^(duo|spot|epic)_|^opn_/.test(f.id)) { if (!over.has(f.id)) { over.add(f.id); fx.push(f); } continue; }
      if (f.start < q.s - 0.05 || f.start >= q.e - 0.2) continue;
      const c = clip(f.start, f.duration, q); if (c) fx.push({ ...f, id: ids.has(f.id) ? `${f.id}_p${i}` : f.id, ...c });
    }
  });
  // rounding never lets the picture drift from the voice
  const gap = r3(videoDuration(base) - shots.reduce((n, s) => n + s.duration, 0)), z = shots[shots.length - 1];
  if (z && Math.abs(gap) > 0.0005) z.duration = r3(z.duration + gap);
  const head = takes[pick[0]];
  return { ...base, shots, overlays, fx: fx.sort((a, b) => a.start - b.start), opening: head.opening, openingUnder: head.openingUnder, takes: { pick: [...pick] } };
}

/* ------------------------------------------------------------ two edits of one passage */

/** the part of the story that holds this instant */
export function partAt(p: Project, t: number): { parts: Part[]; i: number } { const parts = partsOf(p); return { parts, i: Math.max(0, parts.findIndex((q) => t < q.e)) }; }
/** `p` with one of its parts taken from `other`; everything else stays */
export function withPart(p: Project, other: Project, parts: Part[], i: number): Project {
  const x = mixTakes({ calme: p, nerveuse: other, spectaculaire: p }, parts, parts.map((_, k) => (k === i ? 'nerveuse' : 'calme')));
  return { ...x, takes: p.takes, staging: p.staging, angle: p.angle, effects: p.effects, subtitleStyle: p.subtitleStyle, musicCurve: p.musicCurve, audio: p.audio };
}
export interface OtherCut { id: 'cases' | TakeId; label: string; hint: string; make: () => Project }
/** the other ways to show this passage: first the same style on other panels, then the three takes; nothing for a passage set by hand */
export function otherCuts(p: Project, q: Part): OtherCut[] {
  if (!canStage(p) || handSet(p, q)) return [];
  const here = layoutShots(p).filter((t) => t.end > q.s + 0.05 && t.start < q.e - 0.05).map((t) => t.shot), shown = new Set(p.shots.filter((s) => s.pageId).map((s) => placeOf(s.pageId!, s.rect)));
  // a panel already in the video is no news; what a character says in his balloon keeps its own
  const swap = new Map<string, { pageId: string; rect: Shot['rect'] }>();
  for (const s of here) { if (!s.pageId || s.match?.quote || !s.auto) continue; const a = (s.match?.altPanels ?? []).find((x) => !shown.has(placeOf(x.pageId, x.rect))); if (a) { swap.set(s.id, a); shown.add(placeOf(a.pageId, a.rect)); } }
  const cases: OtherCut[] = swap.size ? [{ id: 'cases', label: 'Autres cases', hint: 'Le même style, avec les autres cases qui vont sur ces phrases', make: () => {
    const x = { ...p, shots: p.shots.map((s): Shot => { const a = swap.get(s.id); return a ? { ...s, pageId: a.pageId, rect: { ...a.rect }, path: undefined, focus: undefined, zone: undefined, shape: undefined, balloons: undefined, stage: undefined, relief: undefined, group: undefined, why: 'autre case proposée pour cette phrase' } : s; }) };
    return p.staging ? withStagedFinish(x, p.staging) : x;
  } }] : [];
  return [...cases, ...[...TAKE_IDS].reverse().filter((id) => TAKES[id].staging !== p.staging).map((id): OtherCut => ({ id, label: TAKES[id].label, hint: TAKES[id].hint, make: () => makeTake(p, id) }))];
}
const placeOf = (page: string, r: Shot['rect']) => `${page}:${Math.round(r.x / 12)}:${Math.round(r.y / 12)}:${Math.round(r.w / 12)}`;

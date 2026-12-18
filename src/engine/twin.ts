/**
 * THE SAME VIDEO IN THE OTHER LANGUAGE — a copy of the project with the script in the other language:
 * the pictures chosen for each sentence of the original are kept (sentence 1 → the same panel, and so
 * on), the voice, subtitles and texts of the original language are left out, and the prompter waits for
 * the new voice. The auto edit then follows the original's choices instead of matching again
 * (engine/auto). Nothing is translated by Forge: the user (or the Encyclopédie) gives the text.
 */
import type { CutoutPlan, Project, Rect, Shot } from '../types';
import { narration, scriptSentences } from './narration';
import { layoutShots } from './timeline';

export interface TwinPick { pageId: string; rect: Rect;
  /** the cut-out panels of the sentence's shots, in order (an Encyclopédie edit): the copy shows the same */
  cuts?: { pageId: string; cutout: CutoutPlan }[];
  /** how the sentence's panels were filmed: whole on the background, steady drift, strength of the move */
  framing?: 'fit' | 'fill'; linear?: boolean; intensity?: number }

/** the picture on screen at the start of each sentence of an edited project */
export function picturesBySentence(p: Project): (TwinPick | null)[] {
  // the video's own timing: the subtitles' words (the voice as heard), else the narration
  const subWords = p.subtitles.flatMap((s) => s.words).sort((a, b) => a.s - b.s);
  const sents: { s: number }[] = [];
  if (subWords.length) {
    let open = true;
    for (const w of subWords) { if (open) { sents.push({ s: w.s }); open = false; } if (/[.!?…]["”’)»]?$/.test(w.w)) open = true; }
  } else sents.push(...narration(p).sentences);
  const timed = layoutShots(p);
  // the shot on screen a little after each sentence starts (the cut may land just before it)
  const at = sents.map((se) => { const t = se.s + 0.15; return timed.find((x) => t >= x.start && t < x.end && x.shot.pageId) ?? timed.find((x) => x.start >= se.s && x.shot.pageId); });
  return sents.map((_, i) => {
    const ts = at[i];
    if (!ts?.shot.pageId) return null;
    const pick: TwinPick = { pageId: ts.shot.pageId, rect: ts.shot.rect };
    // every shot of the sentence: from that one to the next sentence's
    const nx = at.slice(i + 1).find((x) => x && x !== ts);
    const own = timed.filter((x) => x.shot.pageId && x.start >= ts.start - 0.001 && (!nx || x.start < nx.start - 0.001));
    const cuts = own.filter((x) => x.shot.cutout).map((x) => ({ pageId: x.shot.pageId!, cutout: x.shot.cutout! }));
    if (cuts.length) pick.cuts = cuts;
    // the framing decided for the passage (whole panels, steady drift), not the defaults of every shot
    const s0: Shot = ts.shot;
    if (s0.keepFrame && s0.framing === 'fit') pick.framing = 'fit';
    if (s0.linear) pick.linear = true;
    if (typeof s0.intensity === 'number' && (cuts.length || s0.linear)) pick.intensity = s0.intensity;
    return pick;
  });
}

const iou = (a: Rect, b: Rect) => {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const i = x * y; return i / Math.max(1e-9, a.w * a.h + b.w * b.h - i);
};

/** the panel of the pool that is that picture (same page, most overlap); null when it is gone */
export function resolvePick(pick: TwinPick | null, pool: { id: string; pageId?: string | null; rect: Rect }[]): string | null {
  if (!pick) return null;
  let best: string | null = null, bv = 0.3;
  for (const s of pool) if (s.pageId === pick.pageId) { const v = iou(s.rect, pick.rect); if (v > bv) { bv = v; best = s.id; } }
  return best;
}

/** the picture for sentence i of the copy: the same sentence of the original, or the one at the same place in the story */
export function pickFor(picks: (TwinPick | null)[], i: number, n: number): TwinPick | null {
  if (!picks.length) return null;
  const j = picks.length === n ? i : Math.min(picks.length - 1, Math.round((i * (picks.length - 1)) / Math.max(1, n - 1)));
  return picks[j];
}

export function makeTwin(p: Project, script: string, lang: 'fr' | 'en'): Project {
  const picks = picturesBySentence(p);
  const n = scriptSentences(script).length;
  // « (part 1/2) » follows the language too
  const base = p.name.replace(/\s*\((FR|EN)\)$/i, '').replace(/\((partie|part) (\d)\/2\)/i, (_, _w, n) => `(${lang === 'en' ? 'part' : 'partie'} ${n}/2)`);
  return {
    ...p,
    name: `${base} (${lang.toUpperCase()})`,
    lang, script,
    // the other voice, its subtitles and words on screen belong to the original language
    audio: p.audio.filter((a) => a.kind !== 'voice'),
    subtitles: [],
    fx: (p.fx ?? []).filter((f) => !f.text),
    emphasis: undefined,
    subtitleStyle: { ...p.subtitleStyle, stress: undefined },
    shots: p.shots.map((s) => ({ ...s, caption: { ...s.caption, text: '' } })),
    storyboard: undefined,
    scriptCues: undefined,
    part: undefined,
    twin: { from: p.id, fromName: p.name, picks, sentences: n },
  };
}

/**
 * The copy's shots filmed like the original's: the k-th shot of sentence i shows the k-th cut-out plan of the
 * original's sentence (the last one held when the copy has more shots), with the same framing and drift. Two
 * shots in a row on one stack: the camera goes on from panel to panel (no transition), as in the original.
 */
export function applyTwinLooks(shots: Shot[], sentences: { text: string }[], picks: (TwinPick | null)[]): Shot[] {
  if (!picks.some((x) => x?.cuts?.length || x?.framing || x?.linear)) return shots;
  let si = 0;
  const seen = new Map<number, number>();
  const out = shots.map((s) => {
    if (!s.match?.sentence || !s.pageId) return s;
    // sentences come in order: look forward from the last one met
    let i = -1;
    for (let j = si; j < sentences.length; j++) if (sentences[j].text === s.match.sentence) { i = j; break; }
    if (i < 0) return s;
    si = i;
    const pick = pickFor(picks, i, sentences.length);
    if (!pick) return s;
    const k = seen.get(i) ?? 0;
    seen.set(i, k + 1);
    let x: Shot = s;
    const why: string[] = [];
    const c = pick.cuts?.length ? pick.cuts[Math.min(k, pick.cuts.length - 1)] : undefined;
    if (c) { x = { ...x, pageId: c.pageId, cutout: c.cutout }; why.push(c.cutout.kind === 'pile' ? 'cases découpées empilées' : c.cutout.kind === 'seule' ? 'case seule plein écran' : 'page entière'); }
    if (pick.framing) x = { ...x, framing: pick.framing, keepFrame: pick.framing === 'fit' };
    if (pick.linear) x = { ...x, linear: true };
    if (typeof pick.intensity === 'number') x = { ...x, intensity: pick.intensity };
    return x === s ? s : { ...x, why: `comme dans l’original${why.length ? ` : ${why.join(', ')}` : ''}` };
  });
  return out.map((s, i) => {
    const p = out[i - 1];
    if (!i || !s.cutout || !p?.cutout || p.pageId !== s.pageId || JSON.stringify(p.cutout.rows) !== JSON.stringify(s.cutout.rows)) return s;
    return { ...s, transition: 'cut', transitionDur: 0, sfx: 'none', shake: 0 };
  });
}

/* ---------------------------------------------------------------- pace of the copy */
/** a picture held this long without moving on feels stuck on TikTok / Reels */
export const LONG_HOLD = 6;

/**
 * In the other language a sentence can last much longer than in the original, so its picture stays too long.
 * The shots held over LONG_HOLD seconds (a guided tour of a big panel apart).
 */
export function paceIssues(p: Project): Shot[] {
  return p.shots.filter((s) => s.pageId && !s.diagram && s.duration > LONG_HOLD && s.motion !== 'tour');
}

/**
 * Cut a held shot in two: the second half shows the next panel of the same page in reading order (the one
 * the story goes on to); with no other panel, the same one explored in steps. Same total time: the voice
 * and subtitles stay in sync.
 */
export function splitHeld(p: Project, id: string): Project {
  const i = p.shots.findIndex((s) => s.id === id);
  const s = p.shots[i];
  if (!s?.pageId) return p;
  const pg = p.pages.find((x) => x.id === s.pageId);
  const panels = pg?.panels ?? [];
  const k = panels.findIndex((r) => Math.abs(r.x - s.rect.x) < 4 && Math.abs(r.y - s.rect.y) < 4);
  const next = k >= 0 ? panels[k + 1] ?? panels[k - 1] : panels.find((r) => Math.abs(r.x - s.rect.x) > 4 || Math.abs(r.y - s.rect.y) > 4);
  const a = +(s.duration / 2).toFixed(3), b = +(s.duration - a).toFixed(3);
  const first: Shot = { ...s, duration: a };
  const second: Shot = next
    ? { ...s, id: `${s.id}_suite`, rect: next, duration: b, transition: 'glide', transitionDur: Math.min(0.45, b * 0.3), cutout: undefined, path: undefined, focus: undefined, caption: { ...s.caption, text: '' }, why: 'case suivante de la page : l’image ne reste pas figée (phrase longue dans cette langue)' }
    : { ...s, id: `${s.id}_suite`, duration: b, motion: 'tour', transition: 'cut', caption: { ...s.caption, text: '' }, why: 'même case explorée : l’image ne reste pas figée' };
  const shots = [...p.shots];
  shots.splice(i, 1, first, second);
  return { ...p, shots };
}

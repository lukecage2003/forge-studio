/**
 * THE SAME VIDEO IN THE OTHER LANGUAGE — a copy of the project with the script in the other language:
 * the pictures chosen for each sentence of the original are kept (sentence 1 → the same panel, and so
 * on), the voice, subtitles and texts of the original language are left out, and the prompter waits for
 * the new voice. The auto edit then follows the original's choices instead of matching again
 * (engine/auto). Nothing is translated by Forge: the user (or the Encyclopédie) gives the text.
 */
import type { Project, Rect } from '../types';
import { narration, scriptSentences } from './narration';
import { layoutShots } from './timeline';

export interface TwinPick { pageId: string; rect: Rect }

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
  return sents.map((se) => {
    // a little after the sentence starts: the cut may land just before it
    const t = se.s + 0.15;
    const ts = timed.find((x) => t >= x.start && t < x.end && x.shot.pageId) ?? timed.find((x) => x.start >= se.s && x.shot.pageId);
    return ts?.shot.pageId ? { pageId: ts.shot.pageId, rect: ts.shot.rect } : null;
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

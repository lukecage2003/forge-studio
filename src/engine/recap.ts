/**
 * « PRÉCÉDEMMENT » — about ten seconds of the last episode in front of this one: its strongest sentences, in their order,
 * ending on the last thing that happened. The real voice and the real pictures of that episode, never a word cut, nothing
 * written by Forge. Taken off, the episode is exactly as it was. Pure.
 */
import type { Project, Word } from '../types';
import { energyAt, energyOf } from './energy';
import { excerptOf } from './excerpt';
import { narrationWords } from './narration';
import { layoutShots } from './timeline';
import { clausesOf } from './trailer';

export const RECAP_TIME = 10;
/** the silence before the new episode starts */
export const RECAP_AIR = 0.45;
const TAG = 'rcp_', r3 = (v: number) => +v.toFixed(3);
/** said to the viewer, not part of the story */
const OUTSIDE = /(?<!\p{L})(abonn\p{L}*|like\p{L}*|commentaires?|partag\p{L}*|follow|subscribe|prochaine? (vidéo|épisode|partie)|next (video|episode|part)|à bientôt|dis-moi|dites-moi|vous en pensez|tu en penses|merci)(?!\p{L})/iu;
const LEAN = /^(et|ou|mais|donc|car|qui|que|dont|où|ce|cela|ça|il|elle|ils|elles|and|or|but|who|which|that|he|she|it|they|because)$/i;
interface Line { s: number; e: number; words: Word[]; text: string }
/** whole sentences: a recap must be understood at once */
function linesOf(p: Project): Line[] {
  const out: Line[] = []; let cur: Word[] = [];
  for (const c of clausesOf(narrationWords(p))) { cur.push(...c.words); if (c.end || cur[cur.length - 1].e - cur[0].s > 5.5) { out.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur, text: cur.map((w) => w.w).join(' ') }); cur = []; } }
  if (cur.length) out.push({ s: cur[0].s, e: cur[cur.length - 1].e, words: cur, text: cur.map((w) => w.w).join(' ') });
  return out;
}
export interface RecapRange { s: number; e: number; text: string }
/** what is told again; nothing when the last episode has no voice to show */
export function recapRanges(prev: Project, target = RECAP_TIME): RecapRange[] {
  const words = narrationWords(prev), all = linesOf(prev).filter((l) => !OUTSIDE.test(l.text)), n = energyOf(prev), len = (l: Line) => l.e - l.s + 0.2; if (words.length < 12 || all.length < 3) return [];
  const say = (l: Line): RecapRange => { const i = words.indexOf(l.words[0]), j = i + l.words.length - 1, was = words[i - 1]?.e ?? 0, next = words[j + 1]?.s ?? l.e + 1; return { s: r3(Math.max(0, Math.min(l.s, Math.max(was, l.s - 0.06)))), e: r3(Math.max(l.e, Math.min(next, l.e + 0.16))), text: l.text }; };
  // where the story stopped: the last sentence that tells something, not a question left to the viewer
  const last = [...all].reverse().find((l) => !/\?["”»)]?$/.test(l.text) && len(l) <= target * 0.6 && l.words.length > 3), kept: Line[] = last ? [last] : [];
  let left = target - kept.reduce((t, l) => t + len(l), 0);
  const worth = (l: Line) => energyAt(n, (l.s + l.e) / 2) - (LEAN.test(l.words[0].w.replace(/[^\p{L}]/gu, '')) ? 0.25 : 0) - (/\?["”»)]?$/.test(l.text) ? 0.3 : 0) - (l.words.length < 4 ? 0.3 : 0) + (l === all[0] ? 0.12 : 0);
  for (const l of [...all].sort((a, b) => worth(b) - worth(a) || a.s - b.s)) {
    if (left < 1.4 || kept.length >= 4) break;
    if (kept.includes(l) || len(l) > left || len(l) > target * 0.55 || kept.some((k) => Math.abs(k.s - l.s) < 3)) continue;
    kept.push(l); left -= len(l);
  }
  return kept.sort((a, b) => a.s - b.s).map(say);
}

/** everything of an edit moved in time; the music that ran from the start still does */
function later(p: Project, d: number): Project {
  const sh = (v: number) => r3(v + d);
  return {
    ...p,
    shots: p.shots.map((s) => (s.start != null ? { ...s, start: sh(s.start) } : s)),
    audio: p.audio.map((a) => (a.kind === 'music' && a.start < (d > 0 ? 0.05 : 0.05) && (d < 0 ? a.duration + d > 0.5 : a.offset + a.duration + d <= a.sourceDuration + 0.01) ? { ...a, duration: r3(a.duration + d) } : { ...a, start: sh(a.start) })),
    subtitles: p.subtitles.map((s) => ({ ...s, s: sh(s.s), e: sh(s.e), words: s.words.map((w) => ({ ...w, s: sh(w.s), e: sh(w.e) })) })),
    fx: (p.fx ?? []).map((f) => ({ ...f, start: sh(f.start) })),
    ...(p.overlays ? { overlays: p.overlays.map((o) => ({ ...o, start: sh(o.start) })) } : {}),
    ...(p.emphasis ? { emphasis: p.emphasis.map(sh) } : {}),
    ...(p.musicCurve ? { musicCurve: p.musicCurve.map(([t, v]): [number, number] => [Math.max(0, sh(t)), v]) } : {}),
    ...(p.subtitleStyle.stress ? { subtitleStyle: { ...p.subtitleStyle, stress: Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Number(k) + Math.round(d * 1000)), v])) } } : {}),
  };
}
export const hasRecap = (p: Project) => !!p.recap && p.shots.some((s) => s.id.startsWith(TAG));
/** the episode without it, exactly as it was */
export function withoutRecap(p: Project): Project {
  if (!p.recap) return p;
  const d = p.recap.d, mine = (x: { id: string }) => x.id.startsWith(TAG), pages = new Set(p.recap.pages);
  const x = later({ ...p, shots: p.shots.filter((s) => !mine(s)), audio: p.audio.filter((a) => !mine(a)), overlays: p.overlays?.filter((o) => !mine(o)), fx: (p.fx ?? []).filter((f) => !mine(f)), subtitles: p.subtitles.filter((s) => s.s >= d - 0.02) }, -d);
  const used = new Set(x.shots.map((s) => s.pageId));
  return { ...x, pages: x.pages.filter((g) => !pages.has(g.id) || used.has(g.id)), recap: undefined };
}
/** the new episode with the last one told again in front of it */
export function withRecapOf(next: Project, prev: Project, word = 'Précédemment'): Project | null {
  const p = withoutRecap(next); if (p.aroll || prev.aroll || !p.shots.length) return null;
  const ranges = recapRanges(prev); if (!ranges.length) return null;
  let n = 0; const cut = excerptOf(prev, ranges, (k) => `${TAG}${k}${++n}`); if (!cut.shots.length) return null;
  const d = r3(cut.length + RECAP_AIR), has = new Set(p.pages.map((g) => g.id)), pages = prev.pages.filter((g) => !has.has(g.id) && cut.shots.some((s) => s.pageId === g.id)).map((g) => ({ ...g, skip: true }));
  // nothing of the last one asks for a silence, a loop or an effect of its own any more; its pictures go on until the new one starts
  const shots = cut.shots.map((s, i, l) => { const { moment: _m, ...stage } = s.stage ?? {}; return { ...s, back: undefined, nameTag: undefined, auto: undefined, duration: r3(s.duration + (i === l.length - 1 ? RECAP_AIR : 0)), stage: s.stage && (stage as typeof s.stage), why: `« ${word} » : ${prev.name}` }; });
  const moved = later(p, d), first = layoutShots(p)[0]?.shot.id;
  return {
    ...moved, pages: [...p.pages, ...pages], recap: { d, from: prev.id, name: prev.name, pages: pages.map((g) => g.id) },
    shots: [...shots, ...moved.shots.map((s) => (s.id === first ? { ...s, transition: 'cut' as const, transitionDur: 0 } : s))],
    audio: [...cut.audio, ...moved.audio], subtitles: [...cut.subtitles, ...moved.subtitles], ...(cut.overlays.length || moved.overlays ? { overlays: [...cut.overlays, ...(moved.overlays ?? [])] } : {}),
    fx: [{ id: `${TAG}mot`, kind: 'callout', start: 0, duration: 1.7, text: word, y: 0.13, size: 0.6 }, ...moved.fx],
    // a voice that is hidden in the last episode is never heard bare in this one
    ...(prev.mix?.disguise && !p.mix?.disguise ? { mix: { voiceClean: true, target: -14, ...(p.mix ?? {}), disguise: prev.mix.disguise } } : {}),
  };
}

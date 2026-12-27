/**
 * TWO PARTS — a video too long for TikTok / Reels (over 90 s) cut in two where the story holds its
 * breath: at the end of a sentence near the middle, just before a turn (« But… », « Mais… ») or after
 * a question, so part 1 ends on suspense. Nothing is written on screen (no title card): the part
 * number goes in the publication text only. Pure: the project given is never changed.
 */
import type { AudioClip, CutoutPlan, Project, Shot } from '../types';
import { withoutLoopBack } from './loop';
import { videoDuration } from './timeline';

export const LONG = 90;

export interface SplitPoint { t: number; why: string; before: string }

const TURN = /^(but|and then|until|then|yet|so|mais|puis|alors|pourtant|sauf|jusqu|or)\b/i;

/** where to cut (null when the video is short, has a face cam, or no sentence end fits) */
export function splitPoint(p: Project): SplitPoint | null {
  const dur = videoDuration(p);
  if (dur <= LONG || p.aroll || p.shots.some((s) => s.start != null)) return null;
  const words = p.subtitles.flatMap((s) => s.words).sort((a, b) => a.s - b.s);
  if (words.length < 20) return null;
  let best: SplitPoint | null = null, bc = Infinity;
  for (let i = 0; i < words.length - 1; i++) {
    const w = words[i], nx = words[i + 1];
    if (!/[.!?…]["”’)»]?$/.test(w.w)) continue;
    // between the two: half-way through the pause, never inside a word
    const t = +((w.e + nx.s) / 2).toFixed(3);
    if (t < dur * 0.35 || t > dur * 0.65) continue;
    const next = words.slice(i + 1, i + 8).map((x) => x.w).join(' ');
    const turn = TURN.test(next), question = /\?["”’)»]?$/.test(w.w);
    const c = Math.abs(t - dur / 2) / dur - (turn ? 0.12 : 0) - (question ? 0.12 : 0);
    if (c < bc) { bc = c; best = { t, why: turn ? 'juste avant un retournement : la partie 1 finit en suspens' : question ? 'après une question : la réponse est dans la partie 2' : 'fin de phrase la plus proche du milieu', before: next }; }
  }
  return best;
}

const sameRows = (a?: Shot, b?: Shot) => !!a?.cutout && !!b?.cutout && a.pageId === b.pageId && JSON.stringify(a.cutout.rows) === JSON.stringify(b.cutout.rows);

/** the last row already on screen when a shot with a cut-out plan opens (what the renderer uses) */
function shownBefore(shots: Shot[], i: number): number {
  const plan = shots[i].cutout!;
  if (!sameRows(shots[i - 1], shots[i])) return plan.from ?? (plan.beats?.length || plan.slam ? -1 : Infinity);
  return shots[i - 1].cutout!.upto ?? Infinity;
}

/**
 * The cut-out plan of a shot of duration D kept from lo to hi of its own time. The rows arrive at the same
 * moments of the voice as in the whole video: beats are re-based on the piece kept; rows that would only
 * arrive after the cut are left out (upto); when the piece opens a part (`opening`), the rows already shown
 * stay on screen (from) instead of arriving again, and only the ones still to come land (with their shock).
 */
function cutPlan(plan: CutoutPlan, prevUp: number, D: number, lo: number, hi: number, opening: boolean): CutoutPlan {
  const last = plan.rows.length - 1;
  const up = plan.kind === 'pile' ? Math.min(plan.upto ?? last, last) : 0;
  const beats = plan.beats?.length ? plan.beats : null;
  const arr = (r: number) => (r <= prevUp ? -Infinity : beats ? beats[Math.max(0, Math.min(beats.length - 1, r - prevUp - 1))] * D : 0);
  const L = Math.max(0.01, hi - lo);
  // a row landing in the last 0.15 s of a part would only flash: it waits for the next part
  const inTime = (r: number) => arr(r) < hi - 0.15 || arr(r) <= lo;
  let newUp = -1;
  for (let r = 0; r <= up && inTime(r); r++) newUp = r;
  if (!opening) {
    if (!Number.isFinite(prevUp) || (prevUp >= up && hi >= D - 0.001)) return plan;
    const fresh: number[] = [];
    for (let r = Math.max(0, prevUp + 1); r <= newUp; r++) fresh.push(Math.min(1, Math.max(0, arr(r) / L)));
    const out: CutoutPlan = { ...plan, ...(plan.kind === 'pile' ? { upto: Math.max(newUp, Math.min(prevUp, up)) } : {}) };
    if (beats) { if (fresh.length) out.beats = fresh; else delete out.beats; }
    return out;
  }
  // opening a part: what was on screen at lo stays, the rest arrives in time
  let shown = -1;
  for (let r = 0; r <= newUp; r++) if (arr(r) <= lo + 1e-6 && (lo > 0 || arr(r) === -Infinity)) shown = r;
  const fresh: number[] = [];
  for (let r = shown + 1; r <= newUp; r++) fresh.push(Math.min(1, Math.max(0, (arr(r) - lo) / L)));
  const out: CutoutPlan = { ...plan };
  if (plan.kind === 'pile') out.upto = Math.max(newUp, shown);
  if (shown >= 0) out.from = shown; else delete out.from;
  if (fresh.length && (beats || plan.slam)) { if (beats) out.beats = fresh; else delete out.beats; }
  else { delete out.beats; if (!fresh.length) delete out.slam; if (shown < 0 && !fresh.length) delete out.from; }
  return out;
}

/** the shots of [a, b), cut at the edges, starting at 0 */
function shotsBetween(shots: Shot[], a: number, b: number): Shot[] {
  const out: Shot[] = [];
  let t = 0, held: { key: string; plan: CutoutPlan } | null = null;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const s0 = t, s1 = t + s.duration; t = s1;
    const lo = Math.max(a, s0), hi = Math.min(b, s1);
    if (hi - lo < 0.05) continue;
    let x: Shot = hi - lo < s.duration - 0.01 ? { ...s, duration: +(hi - lo).toFixed(3) } : s;
    if (s.cutout) {
      const key = JSON.stringify(s.cutout);
      // the same plan held over the next shots follows the change (the slow push of a held image goes on)
      if (held && held.key === key && sameRows(out[out.length - 1], s)) x = { ...x, cutout: held.plan };
      else {
        held = null;
        const opening = !out.length && a > 0 && sameRows(shots[i - 1], s) || (!out.length && a > 0 && lo > s0 + 0.001);
        if (opening || hi - lo < s.duration - 0.01) {
          const plan = cutPlan(s.cutout, shownBefore(shots, i), s.duration, lo - s0, hi - s0, opening);
          if (plan !== s.cutout) { x = { ...x, cutout: plan }; held = { key, plan }; }
        }
      }
    } else held = null;
    out.push(x);
  }
  return out;
}

/** the audio of [a, b), trimmed at the edges, moved to start at 0 */
function audioBetween(audio: AudioClip[], a: number, b: number, tag: string): AudioClip[] {
  const out: AudioClip[] = [];
  for (const c of audio) {
    const lo = Math.max(a, c.start), hi = Math.min(b, c.start + c.duration);
    if (hi - lo < 0.02) continue;
    const cutIn = lo > c.start + 0.001, cutOut = hi < c.start + c.duration - 0.001;
    out.push({
      ...c, id: `${c.id}_${tag}`,
      start: +(lo - a).toFixed(3), offset: +(c.offset + (lo - c.start)).toFixed(3), duration: +(hi - lo).toFixed(3),
      // music cut in the middle fades; a voice cut between two sentences only needs a click-free edge
      fadeIn: cutIn ? (c.kind === 'music' ? 0.4 : 0.01) : c.fadeIn,
      fadeOut: cutOut ? (c.kind === 'music' ? 1.2 : 0.02) : c.fadeOut,
    });
  }
  return out;
}

function between(p: Project, a: number, b: number, n: 1 | 2): Project {
  const sh = (v: number) => +(v - a).toFixed(3);
  const subtitles = p.subtitles
    .map((s) => ({ ...s, words: s.words.filter((w) => w.s >= a - 0.01 && w.s < b) }))
    .filter((s) => (s.words.length ? true : s.s >= a - 0.01 && s.s < b))
    .map((s) => s.words.length
      ? { ...s, text: s.words.map((w) => w.w).join(' '), words: s.words.map((w) => ({ ...w, s: sh(w.s), e: sh(w.e) })), s: sh(s.words[0].s), e: sh(s.words[s.words.length - 1].e) }
      : { ...s, s: sh(s.s), e: sh(Math.min(s.e, b)) });
  const fx = (p.fx ?? []).filter((f) => f.start >= a && f.start < b).map((f) => ({ ...f, start: sh(f.start) }));
  const stress = p.subtitleStyle.stress
    ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).filter(([k]) => Number(k) / 1000 >= a && Number(k) / 1000 < b).map(([k, v]) => [String(Math.round((Number(k) / 1000 - a) * 1000)), v]))
    : undefined;
  const lang = p.lang === 'en' ? 'en' : 'fr';
  const shots = shotsBetween(p.shots, a, b);
  return {
    ...p,
    name: `${p.name.replace(/\s*\((partie|part) \d\/2\)$/i, '')} (${lang === 'en' ? 'part' : 'partie'} ${n}/2)`,
    shots, subtitles, fx,
    // the script of this part only (its sentences, as spoken)
    script: subtitles.length ? subtitles.map((s) => s.text).join(' ') : p.script,
    scriptCues: undefined,
    audio: audioBetween(p.audio, a, b, `p${n}`),
    emphasis: p.emphasis?.filter((v) => v >= a && v < b).map(sh),
    subtitleStyle: stress ? { ...p.subtitleStyle, stress } : p.subtitleStyle,
    // part 1 ends on suspense, not on its own first picture
    loopEnd: n === 1 ? false : p.loopEnd,
    part: { n, of: 2 },
    storyboard: undefined,
  };
}

/** how long part 2 shows the last picture of part 1 before its own voice starts */
export const RECALL = 0.8;

/**
 * Part 2 opens on the last picture of part 1 (no words on screen): whoever saw part 1 knows at once it goes
 * on, and the voice comes in 0.8 s later. Everything else moves by that much.
 */
function withRecall(part2: Project, last: Shot | undefined): Project {
  if (!last?.pageId) return part2;
  const R = RECALL, sh = (v: number) => +(v + R).toFixed(3);
  const plan = last.cutout;
  const recall: Shot = {
    ...last, id: `${last.id}_rappel`, duration: R, transition: 'cut', transitionDur: 0, sfx: 'none', shake: 0,
    caption: { ...last.caption, text: '' }, nameTag: undefined, match: undefined, auto: undefined,
    // a stack shown whole and still, as it was at the end of part 1
    ...(plan ? { cutout: { ...plan, from: plan.kind === 'pile' ? Math.min(plan.rows.length - 1, plan.upto ?? plan.rows.length - 1) : 0, beats: undefined, slam: undefined } } : {}),
    why: 'rappel : la dernière image de la partie 1, avant la suite',
  };
  return {
    ...part2,
    shots: [recall, ...part2.shots],
    audio: part2.audio.map((c) => ({ ...c, start: sh(c.start) })),
    subtitles: part2.subtitles.map((s) => ({ ...s, s: sh(s.s), e: sh(s.e), words: s.words.map((w) => ({ ...w, s: sh(w.s), e: sh(w.e) })) })),
    fx: (part2.fx ?? []).map((f) => ({ ...f, start: sh(f.start) })),
    emphasis: part2.emphasis?.map(sh),
    subtitleStyle: part2.subtitleStyle.stress ? { ...part2.subtitleStyle, stress: Object.fromEntries(Object.entries(part2.subtitleStyle.stress).map(([k, v]) => [String(Number(k) + Math.round(R * 1000)), v])) } : part2.subtitleStyle,
  };
}

/** the two parts of a long video cut at t (part 2 opens on the last picture of part 1 unless recall is off) */
export function splitInTwo(whole: Project, t: number, o: { recall?: boolean } = {}): [Project, Project] {
  // the end that joined the beginning of the whole video joins none of the two parts
  const p = withoutLoopBack(whole);
  const dur = videoDuration(p);
  const one = between(p, 0, t, 1), two = between(p, t, dur + 1, 2);
  if (o.recall === false) return [one, two];
  const last = [...one.shots].reverse().find((s) => s.pageId);
  return [one, withRecall(two, last)];
}

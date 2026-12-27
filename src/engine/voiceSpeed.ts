/**
 * The voice faster or slower at the same pitch, and the whole edit with it: words, subtitles,
 * shots, overlays, effects and music keep their place on the voice. The speed is always
 * computed from the ORIGINAL take (never a copy of a copy), and ×1 gives that take back.
 */
import type { AudioClip, Project, Shot, Word } from '../types';
import { MAX_SPEED, MIN_SPEED } from './stretch';

const r = (v: number) => +v.toFixed(4);

/** the speed of the voice now (1 = as recorded) */
export const voiceSpeedOf = (p: Project) => p.audio.find((a) => a.kind === 'voice')?.speed ?? 1;

/** a speed Forge accepts, rounded to 1 % */
export const clampSpeed = (k: number) => Math.round(Math.min(MAX_SPEED, Math.max(MIN_SPEED, k)) * 100) / 100;

/** the takes to compute: the original of every voice clip */
export const voiceSources = (p: Project) => [...new Set(p.audio.filter((a) => a.kind === 'voice').map((a) => a.spedFrom ?? a.mediaId))];

/** what a shot does at a given instant of itself, at the new speed */
function stageAt(s: Shot, t: (v: number) => number): Partial<Shot> {
  const st = s.stage; if (!st || (!st.moment && !st.mix && !st.bars)) return {};
  const pause = (q?: { at: number; d: number }) => (q ? { pause: { at: t(q.at), d: t(q.d) } } : {}), m = st.moment;
  // the blow of the first picture, and the word on which a great moment opens; also in what is kept to give the shot back
  const mix = (x: NonNullable<typeof st.mix>) => ({ ...x, ...(x.hit !== undefined ? { hit: t(x.hit) } : {}), ...(x.opensAt !== undefined ? { opensAt: t(x.opensAt) } : {}), ...pause(x.pause) }), cue = m?.alive;
  return { stage: { ...st,
    ...(m ? { moment: { ...m, ...(m.at !== undefined ? { at: t(m.at) } : {}), ...(m.ink !== undefined ? { ink: t(m.ink) } : {}), ...(m.ramp !== undefined ? { ramp: t(m.ramp) } : {}), ...(m.spots ? { spots: m.spots.map((q) => ({ ...q, at: t(q.at) })) } : {}), ...pause(m.pause),
      ...(m.was?.cam?.mix ? { was: { ...m.was, cam: { ...m.was.cam, mix: mix(m.was.cam.mix) } } } : {}),
      ...(cue ? { alive: { ...cue, ...(cue.eyes !== undefined ? { eyes: t(cue.eyes) } : {}), ...(cue.punch !== undefined ? { punch: t(cue.punch) } : {}), ...(cue.light !== undefined ? { light: t(cue.light) } : {}) } } : {}) } } : {}),
    ...(st.mix ? { mix: mix(st.mix) } : {}),
    ...(st.bars ? { bars: { ...st.bars, ...(st.bars.at !== undefined ? { at: t(st.bars.at) } : {}) } } : {}) } };
}
/**
 * The project with its voice at speed `k`; `made` gives, for each original take, its copy at
 * that speed (nothing needed for ×1). Every time of the edit is divided by the same ratio.
 */
export function withVoiceSpeed(p: Project, k: number, made: Map<string, string>): Project {
  const q = k / voiceSpeedOf(p);
  if (p.aroll || !p.audio.some((a) => a.kind === 'voice') || Math.abs(q - 1) < 1e-6) return p;
  const t = (v: number) => r(v / q);
  const word = <W extends { s: number; e: number }>(w: W): W => ({ ...w, s: t(w.s), e: t(w.e) });
  const audio = p.audio.map((a): AudioClip => {
    if (a.kind !== 'voice') {
      // music and sounds play at their own speed: only where they start and how long they last change
      const duration = a.kind === 'music' || p.overlays?.some((o) => o.soundClip === a.id) ? Math.min(t(a.duration), Math.max(0.05, a.sourceDuration - a.offset)) : a.duration;
      return { ...a, start: t(a.start), duration };
    }
    const from = a.spedFrom ?? a.mediaId, repaired = a.spedFrom ? a.spedRepaired : a.repairedFrom;
    const mediaId = k === 1 ? from : made.get(from);
    if (!mediaId) throw new Error('Une prise de voix manque : la vitesse n’a pas été changée.');
    const { speed: _s, spedFrom: _f, spedRepaired: _r, repairedFrom: _p, ...rest } = a;
    return {
      ...rest, mediaId, start: t(a.start), offset: t(a.offset), duration: t(a.duration), sourceDuration: t(a.sourceDuration),
      ...(a.words ? { words: a.words.map((w: Word) => word(w)) } : {}),
      ...(k === 1 ? (repaired ? { repairedFrom: repaired } : {}) : { speed: k, spedFrom: from, ...(repaired ? { spedRepaired: repaired } : {}) }),
    };
  });
  return {
    ...p, audio,
    shots: p.shots.map((s) => {
      const duration = t(s.duration);
      return { ...s, ...stageAt(s, t), duration, transitionDur: Math.min(s.transitionDur, r(duration * 0.45)), ...(s.start != null ? { start: t(s.start) } : {}), ...(s.auto ? { auto: { ...s.auto, duration: t(s.auto.duration) } } : {}) };
    }),
    subtitles: p.subtitles.map((l) => ({ ...word(l), words: l.words.map(word) })),
    fx: p.fx.map((f) => ({ ...f, start: t(f.start), duration: t(f.duration) })),
    ...(p.overlays ? { overlays: p.overlays.map((o) => ({ ...o, start: t(o.start), duration: o.source.kind === 'video' ? Math.min(t(o.duration), Math.max(0.05, o.source.sourceDuration - o.source.offset)) : t(o.duration) })) } : {}),
    ...(p.emphasis ? { emphasis: p.emphasis.map(t) } : {}),
    ...(p.musicCurve ? { musicCurve: p.musicCurve.map(([x, g]): [number, number] => [t(x), g]) } : {}),
    ...(p.subtitleStyle.stress ? { subtitleStyle: { ...p.subtitleStyle, stress: Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([ms, v]) => [String(Math.round(Number(ms) / q)), v])) } } : {}),
    ...(p.storyboard ? { storyboard: { ...p.storyboard, rows: p.storyboard.rows.map(word) } } : {}),
    ...(p.direction?.sequences ? { direction: { ...p.direction, sequences: p.direction.sequences.map((s) => ({ ...s, start: t(s.start) })) } } : {}),
  };
}

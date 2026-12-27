/**
 * A VOICE FOR EACH CHARACTER — when the voice reads a balloon, it may take the voice of the one who speaks: a giant, a
 * machine, a ghost, someone younger. It is always the speaker's own voice (the masked one when it is masked), with another
 * height and another throat, on the words of the balloon only; the story around them is untouched. Off until it is asked for.
 * Pure: the sound is made from samples, the same each time.
 */
import type { Project, Shot } from '../types';
import { reshape } from './disguise';
import { sameHero } from './heroes';
import { faint } from './loudness';
import { narration, narrationWords } from './narration';
import { spoken } from './readAlong';
import { layoutShots } from './timeline';
import { filter, rbj } from './voicepro';

export type CastVoice = 'geant' | 'monstre' | 'machine' | 'radio' | 'esprit' | 'claire' | 'posee';
export const CAST_VOICES: Record<CastVoice, { label: string; desc: string; pitch: number; timbre: number }> = {
  posee: { label: 'Un peu plus grave', desc: 'la tienne, plus posée', pitch: -1.6, timbre: 0.93 },
  claire: { label: 'Un peu plus claire', desc: 'plus haute et plus jeune', pitch: 2.4, timbre: 1.08 },
  geant: { label: 'Géant', desc: 'très grave et large', pitch: -3.4, timbre: 0.84 },
  monstre: { label: 'Monstre', desc: 'deux voix graves à la fois', pitch: -4.6, timbre: 0.8 },
  machine: { label: 'Armure ou robot', desc: 'comme dans un casque de métal', pitch: -0.8, timbre: 0.97 },
  radio: { label: 'Radio', desc: 'dans un petit haut-parleur', pitch: 0, timbre: 1 },
  esprit: { label: 'Esprit', desc: 'dédoublée, qui flotte', pitch: 0.4, timbre: 1.03 },
};
export const CAST_VOICE_IDS = Object.keys(CAST_VOICES) as CastVoice[];
/** what is said of a character in the research or in his name, and the voice that goes with it */
const SAYS: [CastVoice, RegExp][] = [
  ['machine', /(?<!\p{L})(robot|andro[iï]de?|armure|armored?|armou?r|machine|cyborg|iron|m[ée]tal\p{L}*|ordinateur|computer|intelligence artificielle)(?!\p{L})/iu],
  ['monstre', /(?<!\p{L})(d[ée]mon\p{L}*|monstr\p{L}*|cr[ée]ature|dragon|symbiote|vampire|loup-garou|monster|demon\p{L}*|beast|b[êe]te)(?!\p{L})/iu],
  ['geant', /(?<!\p{L})(dieu|titan|g[ée]ant|colosse|entit[ée] cosmique|god|giant|celestial|c[ée]leste|d[ée]vor\p{L}*)(?!\p{L})/iu],
  ['esprit', /(?<!\p{L})(fant[ôo]me|esprit|spectre|t[ée]l[ée]pathe|ghost|spirit|telepath)(?!\p{L})/iu],
  ['claire', /(?<!\p{L})(femme|fille|reine|princesse|sorci[èe]re|enfant|gar[çc]on|adolescente?|jeune|woman|girl|queen|princess|witch|child|boy|kid|teen\p{L}*|young)(?!\p{L})/iu],
];

export interface CastLine { shot: string; /** seconds of the video */ s: number; e: number; who: string | null; voice: CastVoice | null }
/** who speaks in the balloon of this shot, when only one is known to be in it */
export const speakerOf = (s: Shot): string | null => (s.chars?.length === 1 ? s.chars[0] : null);
const r3 = (v: number) => +v.toFixed(3);

/** the balloons the voice reads, whose they are, and the voice each of them takes */
export function castLines(p: Project): CastLine[] {
  if (!p.shots.some((s) => s.match?.heard)) return [];
  const { sentences } = narration(p), words = narrationWords(p), chosen = p.castVoices?.by ?? {}, own = new Map<string, CastVoice>(), out: CastLine[] = [];
  const voiceOf = (who: string): CastVoice | null => {
    const k = Object.keys(chosen).find((n) => sameHero(n, who)); if (k) return chosen[k];
    const had = own.get(who); if (had) return had;
    const card = p.research?.characters.find((c) => [c.name, ...(c.aliases ?? [])].some((n) => sameHero(n, who))), v = SAYS.find(([, re]) => re.test(`${who} ${card?.role ?? ''}`))?.[0] ?? (['posee', 'claire'] as const)[[...own.values()].filter((q) => q === 'posee' || q === 'claire').length % 2];
    own.set(who, v); return v;
  };
  for (const t of layoutShots(p)) {
    const h = t.shot.match?.heard; if (!h || h.pageId !== t.shot.pageId) continue;
    const near = sentences.filter((q) => q.s < t.end && q.e > t.start - 0.5), se = near.find((q) => q.text === t.shot.match!.sentence), l = spoken(se?.words ?? near.flatMap((q) => q.words), h.said); if (!l.length) continue;
    const i = words.findIndex((w) => w.s >= l[0].s - 0.001), z = l[l.length - 1], before = i > 0 ? words[i - 1].e : 0, after = words.find((w) => w.s >= z.e - 0.001 && w.s > z.s)?.s ?? z.e + 1;
    // the change of voice falls in the silence around the words, never on one of them
    const s = r3(Math.max(before + (l[0].s - before) * 0.4, l[0].s - 0.09)), e = r3(Math.min(z.e + (after - z.e) * 0.6, z.e + 0.14));
    if (out.some((q) => q.s < e && q.e > s) || e - s < 0.35) continue;
    const who = speakerOf(t.shot); out.push({ shot: t.shot.id, s, e, who, voice: h.voice !== undefined ? h.voice : who ? voiceOf(who) : null });
  }
  return out;
}
/** the passages to say in another voice; none while it is off */
export const voicesAt = (p: Project): { s: number; e: number; voice: CastVoice }[] => (p.castVoices?.on ? castLines(p).flatMap((l) => (l.voice ? [{ s: l.s, e: l.e, voice: l.voice }] : [])) : []);
/** the voice of a balloon: for all of a character's when he is known, for this one otherwise */
export function withCastVoice(p: Project, id: string, voice: CastVoice | null): Project {
  const s = p.shots.find((q) => q.id === id); if (!s?.match?.heard) return p;
  const who = speakerOf(s), by = p.castVoices?.by ?? {}, free = (q: Shot): Shot => { if (q.match?.heard?.voice === undefined) return q; const { voice: _v, ...h } = q.match.heard; return { ...q, match: { ...q.match, heard: h } }; };
  if (who) return { ...p, castVoices: { on: true, by: { ...Object.fromEntries(Object.entries(by).filter(([n]) => !sameHero(n, who))), [who]: voice } }, shots: p.shots.map((q) => (speakerOf(q) && sameHero(speakerOf(q)!, who) ? free(q) : q)) };
  return { ...p, castVoices: { on: true, by }, shots: p.shots.map((q) => (q.id === id ? { ...q, match: { ...q.match!, heard: { ...q.match!.heard!, voice } } } : q)) };
}

/* ------------------------------------------------------------ the sound */

const rms = (x: Float32Array) => { let e = 0; for (const v of x) e += v * v; return Math.sqrt(e / Math.max(1, x.length)); };
/** seconds still heard after the last word */
export const TAIL: Partial<Record<CastVoice, number>> = { esprit: 0.7, machine: 0.12 };
/** a passage in the voice of a character. The first `n` samples are the passage, what follows is what it leaves behind it */
export function castSound(ch: Float32Array[], sr: number, kind: CastVoice): Float32Array[] {
  const { pitch, timbre } = CAST_VOICES[kind], n = ch[0].length, tail = Math.round((TAIL[kind] ?? 0) * sr), long = (x: Float32Array) => { const y = new Float32Array(n + tail); y.set(x); return y; };
  const base = pitch || timbre !== 1 ? reshape(ch, sr, { pitch, timbre }) : ch.map((c) => c.slice());
  const second = kind === 'monstre' ? reshape(ch, sr, { pitch: pitch - 5, timbre: 0.74 }) : kind === 'esprit' ? reshape(ch, sr, { pitch: -0.5, timbre: 0.98 }) : null;
  return base.map((b, q) => {
    let x: Float32Array = long(b);
    if (kind === 'monstre') { const low = filter(long(second![q]), rbj('lp', 1400, sr)), late = Math.round(0.011 * sr); for (let i = x.length - 1; i >= 0; i--) x[i] = Math.tanh((x[i] * 0.8 + 0.62 * (low[i - late] ?? 0)) * 1.5) / 1.5; }
    if (kind === 'geant') { x = filter(filter(x, rbj('lshelf', 170, sr, 0.7, 4)), rbj('peak', 3000, sr, 0.8, 3)); }
    if (kind === 'machine') {
      // the walls of a helmet, a few centimetres away: three short returns that ring together, and a thin plate over them
      const dry = x, back = x.slice(); for (const [ms, g] of [[1.31, 0.52], [2.17, 0.46], [3.73, 0.4]] as const) { const d = Math.round((ms / 1000) * sr); let y = 0; const line = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { y = faint(dry[i] + g * (line[i - d] ?? 0)); line[i] = y; } for (let i = 0; i < x.length; i++) back[i] += (line[i] - dry[i]) * 0.55; }
      x = filter(filter(back, rbj('hp', 160, sr)), rbj('peak', 2100, sr, 1.4, 4)); for (let i = 0; i < x.length; i++) x[i] = 0.75 * x[i] + 0.25 * Math.tanh(x[i] * 4) / 4;
    }
    if (kind === 'radio') { x = filter(filter(x, rbj('hp', 420, sr, 0.8)), rbj('peak', 1700, sr, 1, 5)); const k = 0.1 / Math.max(1e-5, rms(x)); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k * 5) / (k * 5); x = filter(filter(x, rbj('lp', 3300, sr)), rbj('hp', 420, sr, 0.8)); }
    if (kind === 'esprit') {
      const two = long(second![q]), d = Math.round(0.019 * sr); for (let i = x.length - 1; i >= 0; i--) x[i] = 0.72 * x[i] + 0.5 * (two[i - d] ?? 0);
      const wet = new Float32Array(x.length), hp = filter(x, rbj('hp', 300, sr)); for (const [ms, g] of [[61, 0.3], [97, 0.26], [151, 0.22], [223, 0.17], [317, 0.13], [441, 0.09], [593, 0.05]] as const) { const at = Math.round((ms * (q ? 1.07 : 1) * sr) / 1000); for (let i = at; i < wet.length; i++) wet[i] += g * hp[i - at]; }
      const soft = filter(wet, rbj('lp', 3800, sr)); for (let i = 0; i < x.length; i++) x[i] += soft[i];
    }
    // as loud as the words were
    const g = rms(ch[q]) / Math.max(1e-6, rms(x.subarray(0, n))); let top = 0; for (let i = 0; i < x.length; i++) { x[i] *= g; top = Math.max(top, Math.abs(x[i])); }
    if (top > 0.97) for (let i = 0; i < x.length; i++) x[i] *= 0.97 / top;
    // comes in and goes out in the silence, so that no edge is heard
    const f = Math.min(Math.round(0.02 * sr), n >> 2); for (let i = 0; i < f; i++) { x[i] *= i / f; if (!tail) x[n - 1 - i] *= i / f; else x[x.length - 1 - i] *= i / f; }
    return x;
  });
}

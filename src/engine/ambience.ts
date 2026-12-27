/**
 * PLACE SOUNDS (« Ambiances de lieu ») — the wind on a mountain, the murmur of a crowd, rain, the low rumble of
 * space: a quiet bed under the voice while it speaks of that place. Chosen from the words of the voice, never
 * laid where nothing calls for it, lowered while someone speaks. Synthesised here (no file, no download), always
 * the same for a kind. Pure apart from the audio buffers.
 */
import type { Project } from '../types';
import { narration } from './narration';
import { hashSeed, rng } from './rng';
import { layoutShots, videoDuration } from './timeline';

export type PlaceId = 'vent' | 'foule' | 'pluie' | 'ville' | 'mer' | 'espace' | 'feu' | 'nature' | 'grotte';
interface Place { label: string; says: RegExp; not?: RegExp; gain: number }
export const PLACES: Record<PlaceId, Place> = {
  pluie: { label: 'pluie', says: / (pluie|pleut|orage\w*|tempete\w*|rain\w*|storm\w*|thunderstorm) /, not: / (pluie|rain) (de|d|of) /, gain: 0.8 },
  feu: { label: 'feu', says: / (flammes?|incendie\w*|brul\w*|brasier|en feu|flames?|burn\w*|on fire) /, gain: 0.8 },
  foule: { label: 'foule', says: / (foule\w*|peuple|public|spectateurs|manifest\w*|population|habitants|marche|stade|crowds?|audience|citizens|stadium) /, not: / (marche (sur|vers|dans|droit|seul\w*|a)|marche bien|ca marche) /, gain: 0.75 },
  mer: { label: 'mer', says: / (mers?|oceans?|vagues?|plages?|navires?|bateaux?|ile|atlantide|sea|ocean|waves?|beach|ships?|island) /, gain: 0.8 },
  espace: { label: 'espace', says: / (espace|galaxies?|univers|cosmos|multivers|planetes?|etoiles?|vaisseau\w*|orbite|vide|space|galaxy|galaxies|universe|multiverse|planets?|stars?|starship|spaceship) /, gain: 1 },
  vent: { label: 'vent', says: / (vent|montagnes?|desert\w*|neige|falaise\w*|ruines?|toits?|sommet|plaines?|wind|mountains?|snow|cliff|ruins|rooftops?) /, not: / (coup de vent) /, gain: 0.85 },
  nature: { label: 'nature', says: / (forets?|jungle|bois|campagne|village|forest|woods|countryside) /, gain: 0.7 },
  grotte: { label: 'souterrain', says: / (grottes?|cavernes?|souterrain\w*|tunnel\w*|prison|cachot\w*|laboratoire|bunker|caves?|dungeon|underground|laboratory) /, gain: 0.9 },
  ville: { label: 'ville', says: / (ville|rues?|new york|quartier\w*|immeubles?|gratte ciel|metro|city|streets?|downtown|buildings?) /, gain: 0.7 },
};
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];
const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’'-]/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
export const placeOf = (text: string): PlaceId | null => { const t = plain(text); return PLACE_IDS.find((k) => PLACES[k].says.test(t) && !PLACES[k].not?.test(t)) ?? null; };

export interface Bed { place: PlaceId; start: number; end: number; /** from there on it is only a background: the place was not named again */ soft?: number }
/** how long a place is still heard after the sentence that names it, when the story is not in it; and the longest a place lasts without being named again */
const HOLD = 5, STAY = 45;
/** somebody is there: « dans la grotte », « sur le toit », not « une planète apparaît » */
const INTO = / (dans|sur|sous|a|au|aux|vers|devant|derriere|pres|jusqu|au milieu|au coeur|au fond|in|inside|into|on|onto|at|under|beneath|through|across)( (de|du|des|d|l|la|le|les|un|une|ce|cet|cette|ces|son|sa|ses|leur|leurs|the|a|an|this|that|his|her|their|its|of))* ([a-z0-9]+ )?$/;
/** the story leaves: another moment, another place */
const LEAVES = / (plus tard|le lendemain|la veille|pendant ce temps|au meme moment|ailleurs|quitt\w*|s enfui\w*|s echapp\w*|sort|sortent|repart\w*|rentr\w* (chez|a)|de retour|il y a \w+ ans|des annees|une semaine|autrefois|later|the next (day|morning|week|year)|meanwhile|elsewhere|leaves?|left|escap\w+|back (home|at|in|to)|years (ago|before|later)|long ago) /;
/** the story is in this place, it does not only speak of it */
export function staysIn(text: string, place: PlaceId): boolean { const t = plain(text), re = new RegExp(PLACES[place].says.source, 'g'); for (let m = re.exec(t); m; m = re.exec(t)) { if (INTO.test(t.slice(0, m.index + 1))) return true; re.lastIndex = m.index + 1; } return false; }
/** the places of the story, in time: at least four seconds each, never two at once */
export function bedsOf(p: Project): Bed[] {
  if (!p.ambience?.on || !layoutShots(p).length && !p.aroll) return [];
  const S = narration(p).sentences, end = videoDuration(p), out: Bed[] = [];
  S.forEach((s, i) => {
    const place = placeOf(s.text), last = out[out.length - 1];
    // the story went on without naming a place: it is still there, until it says it leaves
    if (!place) { if (last && last.end > s.s && (LEAVES.test(plain(s.text)) || /\?["”»)]?$/.test(s.text) && i >= S.length - 2)) { last.end = s.s; if (last.soft !== undefined && last.soft > last.end - 5) delete last.soft; } return; }
    const next = S[i + 1]?.s ?? end, here = staysIn(s.text, place), short = Math.min(end, next + HOLD), till = here ? Math.min(end, next + STAY) : short;
    if (last && last.place === place && s.s - last.end < 6) { last.end = Math.max(till, last.end); if (last.end - short > 5) last.soft = short; else delete last.soft; return; }
    if (last && last.end > s.s) { last.end = s.s; if (last.soft !== undefined && last.soft > last.end - 5) delete last.soft; }
    out.push({ place, start: Math.max(0, s.s - 0.4), end: till, ...(till - short > 5 ? { soft: short } : {}) });
  });
  return out.filter((b) => b.end - b.start >= 3).map((b) => ({ ...b, start: +b.start.toFixed(3), end: +b.end.toFixed(3), ...(b.soft !== undefined ? { soft: +b.soft.toFixed(3) } : {}) }));
}

const SECONDS = 9, FADE = 1.2;
type F = Float32Array;
const lp = (x: F, sr: number, f: number | ((i: number) => number)): F => { const y = new Float32Array(x.length); let v = 0; for (let i = 0; i < x.length; i++) { const c = typeof f === 'number' ? f : f(i); v += (1 - Math.exp((-2 * Math.PI * c) / sr)) * (x[i] - v); y[i] = v; } return y; };
const hp = (x: F, sr: number, f: number): F => { const l = lp(x, sr, f); return x.map((v, i) => v - l[i]); };
const bp = (x: F, sr: number, f: (i: number) => number, q: number): F => {
  const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const w = (2 * Math.PI * f(i)) / sr, al = Math.sin(w) / (2 * q), v = (al * x[i] - al * x2 + 2 * Math.cos(w) * y1 - (1 - al) * y2) / (1 + al); x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; }
  return y;
};
/** one side of a place, as samples: what the tests listen to */
export function placeSound(place: PlaceId, side: 0 | 1, sr: number): F {
  const n = Math.round(sr * (SECONDS + FADE)), r = rng(hashSeed(place) + side * 101), out = new Float32Array(n);
  const noise = () => Float32Array.from({ length: n }, () => r() * 2 - 1);
  /** slow and never regular: three sines that do not fall together */
  const sway = (rate: number) => { const a = r() * 6.28, b = r() * 6.28, c = r() * 6.28; return (i: number) => { const t = (i / sr) * rate * 6.28; return 0.5 + 0.5 * (0.5 * Math.sin(t + a) + 0.3 * Math.sin(t * 1.73 + b) + 0.2 * Math.sin(t * 2.91 + c)); }; };
  const add = (x: F, g: number | ((i: number) => number)) => { for (let i = 0; i < n; i++) out[i] += x[i] * (typeof g === 'number' ? g : g(i)); };
  /** short events thrown at random: drops, crackles */
  const specks = (rate: number, ms: number, freq: [number, number], g: number) => { for (let k = 0, m = Math.round(rate * (SECONDS + FADE)); k < m; k++) { const at = Math.floor(r() * n), f = freq[0] + r() * (freq[1] - freq[0]), d = (ms / 1000) * (0.5 + r()) * sr, a = g * r() ** 3; for (let i = 0; i < d * 5 && at + i < n; i++) out[at + i] += a * Math.exp(-i / d) * Math.sin((6.28 * f * i) / sr); } };
  if (place === 'vent') { const s = sway(0.11), s2 = sway(0.19); add(bp(noise(), sr, (i) => 260 + 520 * s(i), 1.3), (i) => 0.5 + 1.3 * s(i)); add(bp(noise(), sr, (i) => 700 + 700 * s2(i), 5), (i) => 0.7 * s2(i) ** 2); }
  else if (place === 'pluie') { add(hp(lp(noise(), sr, 7000), sr, 900), 0.34); add(lp(noise(), sr, 500), 0.3); specks(90, 2, [1800, 5200], 0.35); }
  else if (place === 'feu') { const s = sway(0.6); add(lp(noise(), sr, 420), (i) => 0.9 + 0.8 * s(i)); add(hp(noise(), sr, 3000), 0.03); specks(16, 1.2, [1200, 4500], 1.3); }
  else if (place === 'mer') { const s = sway(0.13); add(lp(noise(), sr, (i) => 350 + 1900 * s(i) ** 2), (i) => 0.3 + 1.2 * s(i) ** 2); add(lp(noise(), sr, 160), 0.8); }
  else if (place === 'espace') { const s = sway(0.07); add(lp(lp(noise(), sr, 110), sr, 150), (i) => 5 * (0.6 + 0.4 * s(i))); for (const f of [41.2, 61.9, 82.6]) { const d = f * (side ? 1.004 : 0.996); for (let i = 0; i < n; i++) out[i] += 0.12 * Math.sin((6.28 * d * i) / sr) * (0.5 + 0.5 * s(i)); } }
  else if (place === 'grotte') { add(lp(lp(noise(), sr, 170), sr, 260), 3.4); add(bp(noise(), sr, () => 210, 8), 0.5); specks(0.7, 26, [900, 1700], 0.55); }
  else if (place === 'nature') { const s = sway(0.16); add(hp(lp(noise(), sr, 3200), sr, 600), (i) => 0.12 + 0.2 * s(i)); for (let k = 0; k < 9; k++) { const at = Math.floor(r() * n * 0.9), f = 2300 + r() * 1800, m = 2 + Math.floor(r() * 4); for (let j = 0; j < m; j++) for (let i = 0, L = Math.round(0.07 * sr), o = at + Math.round(j * 0.12 * sr); i < L && o + i < n; i++) out[o + i] += 0.05 * Math.sin((Math.PI * i) / L) * Math.sin((6.28 * (f + 500 * Math.sin((i / L) * 3)) * i) / sr); } }
  else if (place === 'ville') { const s = sway(0.09); add(lp(lp(noise(), sr, 200), sr, 320), 2.4); add(bp(noise(), sr, (i) => 420 + 380 * s(i), 0.9), (i) => 0.12 + 0.35 * s(i) ** 2); }
  else for (let v = 0; v < 16; v++) {
    // a crowd: many voices at once, each its pitch, its syllables and its vowels, none of them understood
    const f0 = 95 + r() * 130, x = new Float32Array(n), ph0 = r(), rate = 2.6 + r() * 1.8, ph = r() * 6.28, on = sway(0.35), v1 = 380 + r() * 300, v2 = 1000 + r() * 800; let ph1 = ph0;
    for (let i = 0; i < n; i++) { ph1 += (f0 * (1 + 0.09 * Math.sin((i / sr) * 2.1 + ph))) / sr; const u = ph1 % 1; x[i] = (1 - 2 * u) * 0.6 + (r() * 2 - 1) * 0.12; }
    const env = (i: number) => Math.max(0, Math.sin((i / sr) * rate * 6.28 + ph + 1.6 * Math.sin((i / sr) * 1.3 + v))) * (on(i) > 0.42 ? 1 : 0.15), wob = sway(1.7);
    add(bp(x, sr, (i) => v1 + 170 * wob(i), 4), (i) => 0.5 * env(i)); add(bp(x, sr, (i) => v2 + 300 * wob(i), 6), (i) => 0.22 * env(i));
  }
  // the end melts into the beginning: it can turn for ever without a click
  const len = Math.round(sr * SECONDS), f = n - len, loop = out.slice(0, len);
  for (let i = 0; i < f; i++) { const a = (i / f) * (Math.PI / 2); loop[i] = out[i] * Math.sin(a) + out[len + i] * Math.cos(a); }
  // every place at the same level, whatever it is made of
  let e = 0, peak = 0; for (const x of loop) { e += x * x; peak = Math.max(peak, Math.abs(x)); }
  const g = Math.min(0.1 / Math.sqrt(e / len || 1), 0.8 / (peak || 1)); for (let i = 0; i < len; i++) loop[i] *= g;
  return loop;
}
const cache = new Map<string, AudioBuffer>();
function bufferOf(ctx: BaseAudioContext, place: PlaceId): AudioBuffer {
  const k = place + ctx.sampleRate, had = cache.get(k);
  if (had) return had;
  const a = placeSound(place, 0, ctx.sampleRate), b = ctx.createBuffer(2, a.length, ctx.sampleRate);
  b.getChannelData(0).set(a); b.getChannelData(1).set(placeSound(place, 1, ctx.sampleRate));
  cache.set(k, b);
  return b;
}

/** quiet: about 24 dB under the voice, less than the music */
const LEVEL = 0.4;
export function scheduleBeds(ctx: BaseAudioContext, dest: AudioNode, p: Project, t0: number, T0: number, until = Infinity) {
  const nodes: AudioBufferSourceNode[] = [], vol = p.ambience?.volume ?? 1;
  for (const b of bedsOf(p)) {
    const end = Math.min(b.end, until);
    if (end <= t0 || b.start >= until) continue;
    const src = ctx.createBufferSource(), g = ctx.createGain(), full = LEVEL * vol * PLACES[b.place].gain, f = Math.min(1.1, (b.end - b.start) / 3), low = b.soft ?? Infinity, at = (t: number) => full * Math.max(0, Math.min(1, (t - b.start) / f, (b.end - t) / f)) * (1 - 0.4 * Math.min(1, Math.max(0, (t - low) / 3)));
    src.buffer = bufferOf(ctx, b.place); src.loop = true;
    const from = Math.max(b.start, t0);
    // the value too: between two samples the source can begin before its first instruction, at full volume (one click)
    g.gain.value = at(from); g.gain.setValueAtTime(at(from), T0 + from - t0);
    for (const t of [b.start + f, ...(b.soft !== undefined ? [b.soft, b.soft + 3] : []), b.end - f, b.end]) if (t > from) g.gain.linearRampToValueAtTime(at(t), T0 + t - t0);
    src.connect(g); g.connect(dest);
    src.start(T0 + from - t0, (from - Math.round(b.start * ctx.sampleRate) / ctx.sampleRate + SECONDS) % SECONDS); src.stop(T0 + end - t0);
    nodes.push(src);
  }
  return nodes;
}

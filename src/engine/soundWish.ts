/**
 * THE SOUND OF A PANEL — what could be heard in it, from what is said over it, what is written in it and what was seen
 * in it (engine/seePanels), as a request for the PC app's sound model (desktop/music.cjs, MOSS-SoundEffect v2), which
 * understands English. A fixed list, no AI: what it does not find is left to the user's own words. Pure.
 */
import type { Project, Shot } from '../types';
import { layoutShots } from './timeline';

interface Noise { /** shown to the user */ name: string; when: RegExp; text: string; /** seconds asked for, a hit is short and a place lasts */ seconds: number; hit?: true }
export const NOISES: Noise[] = [
  { name: 'Explosion', when: /\b(explos\w*|explod\w*|bombe\w*|bomb|detona\w*|boom|kaboom|blam|krakoom)\b/, text: 'A huge explosion with a deep low boom, debris falling and a long rumbling tail.', seconds: 5, hit: true },
  { name: 'Coups de feu', when: /\b(coups? de feu|tir(e|s|ent|er)?|fusil\w*|pistolet\w*|mitraill\w*|gun\w*|rifle|shoot\w*|bang|blam|ratata\w*)\b/, text: 'Several loud gunshots fired one after the other outdoors, with a short echo.', seconds: 3, hit: true },
  { name: 'Coup porté', when: /\b(frapp\w*|cogne\w*|coups? de poing|poing|punch\w*|hits?|thwap|whap|thud|pow|bam)\b/, text: 'A heavy punch landing on a body, a dry and powerful impact.', seconds: 1.5, hit: true },
  { name: 'Lames', when: /\b(epees?|lames?|sabre\w*|griffes?|sword\w*|blades?|slash|shing|snikt)\b/, text: 'A metal blade drawn quickly, then slicing through the air with a sharp ringing.', seconds: 2, hit: true },
  { name: 'Verre brisé', when: /\b(vitre\w*|verre|bris(e|es|er|ent)|glass|shatter\w*|crash)\b/, text: 'A large window shattering, pieces of glass falling on the ground.', seconds: 3, hit: true },
  { name: 'Tonnerre', when: /\b(tonnerre|foudre|eclairs?|orage\w*|thunder|lightning|storm)\b/, text: 'A loud thunderclap close by, then thunder rolling far away under the rain.', seconds: 6, hit: true },
  { name: 'Éboulement', when: /\b(effondr\w*|ecroul\w*|s ecrase\w*|collaps\w*|tremblement|earthquake|rumble\w*|rrumm\w*|rumm\w*)\b/, text: 'The ground shaking with a deep rumble, rocks and concrete collapsing.', seconds: 5, hit: true },
  { name: 'Rugissement', when: /\b(rug\w*|monstre\w*|bete|creature\w*|dragon\w*|roar\w*|beast|monster|grrr?\w*)\b/, text: 'The roar of an enormous creature, deep and threatening, echoing in the distance.', seconds: 3.5, hit: true },
  { name: 'Moteurs', when: /\b(vaisseau\w*|fusee\w*|avions?|moteur\w*|spaceship|rocket|engine|plane|jet)\b/, text: 'A huge spaceship passing slowly overhead with deep, powerful engines.', seconds: 5 },
  { name: 'Voitures', when: /\b(voitures?|camion\w*|car|cars|truck|traffic)\b/, text: 'A car engine revving, then the car driving away fast on a street.', seconds: 4 },
  { name: 'Feu', when: /\b(feu|flammes?|incendie\w*|brul\w*|fire|flames?|burn\w*)\b/, text: 'A large fire crackling and roaring, wood snapping in the flames.', seconds: 6 },
  { name: 'Pluie', when: /\b(pluie|pleut|averse|rain\w*)\b/, text: 'Heavy rain falling in a city street at night.', seconds: 6 },
  { name: 'Mer', when: /\b(mer|ocean|vagues?|sea|waves?|ship|bateau\w*)\b/, text: 'Big ocean waves breaking on rocks, with wind.', seconds: 6 },
  { name: 'Vent', when: /\b(vent|desert|montagne\w*|neige|falaise|wind|snow|cold)\b/, text: 'A cold wind blowing in a wide empty landscape.', seconds: 6 },
  { name: 'Jungle', when: /\b(jungle|foret\w*|arbres?|forest|trees|savane)\b/, text: 'A jungle at dusk: insects, far away birds and leaves moving.', seconds: 6 },
  { name: 'Foule', when: /\b(foule|public|crie\w*|cris|peuple|armee\w*|crowd|army|cheer\w*|scream\w*)\b/, text: 'A large angry crowd shouting outdoors.', seconds: 5 },
  { name: 'Énergie', when: /\b(energie|pouvoirs?|portail\w*|magie|cosmique|dimension\w*|energy|power|portal|magic|zap|zzz\w*)\b/, text: 'A burst of electric energy: humming, crackling and swelling before it is released.', seconds: 4, hit: true },
  { name: 'Pas', when: /\b(marche\w*|couloir\w*|approch\w*|entre dans|pas lourds|footsteps?|walk\w*|corridor)\b/, text: 'Slow footsteps on a stone floor in a large empty hall.', seconds: 4 },
  { name: 'Machines', when: /\b(laboratoire\w*|labo|machine\w*|ordinateur\w*|robot\w*|armure\w*|lab|computer|armor)\b/, text: 'A high-tech laboratory: soft computer beeps, machines humming, a hydraulic door.', seconds: 5 },
  { name: 'Cœur qui bat', when: /\b(coeur|peur|terreur|angoisse|heart\w*|fear|afraid)\b/, text: 'A slow, heavy heartbeat, close and muffled.', seconds: 4 },
];
const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ')} `;

export interface NoiseWish { shot: string; name: string; text: string; seconds: number; hit: boolean }
/** what a shot could be heard as, what is seen and drawn before what is only said; null when nothing is known */
export function noiseFor(p: Project, s: Shot, said = saidOver(p).get(s.id) ?? ''): NoiseWish | null {
  const seen = plain(`${s.desc ?? ''} ${s.text ?? ''}`), voice = plain(said);
  const best = NOISES.map((n, i) => ({ n, score: (n.when.test(seen) ? 2 : 0) + (n.when.test(voice) ? 1.5 : 0) + (n.hit && s.sfx === 'impact' ? 0.4 : 0) - i * 0.001 })).filter((x) => x.score > 0.5).sort((a, b) => b.score - a.score)[0];
  return best ? { shot: s.id, name: best.n.name, text: best.n.text, seconds: Math.max(0.8, Math.min(best.n.seconds, s.duration + (best.n.hit ? 1 : 0.4))), hit: !!best.n.hit } : null;
}
/** the words of the user himself: a known noise when they name one, their own text otherwise */
export function noiseFromWords(s: Shot, words: string): NoiseWish | null {
  const t = words.trim(); if (!t) return null;
  const n = NOISES.find((x) => x.when.test(plain(t)) || plain(x.name) === plain(t));
  // a precise description is kept whole; one or two words get the full one of the list
  return n && t.split(/\s+/).length <= 3 ? { shot: s.id, name: n.name, text: n.text, seconds: Math.min(n.seconds, s.duration + 1), hit: !!n.hit } : { shot: s.id, name: t.slice(0, 40), text: t.slice(0, 380), seconds: Math.min(6, Math.max(1, s.duration + 0.4)), hit: false };
}
/** what is said while each shot is on screen */
export function saidOver(p: Project): Map<string, string> {
  const out = new Map<string, string>(); let k = 0;
  for (const t of layoutShots(p)) { while (k < p.subtitles.length && p.subtitles[k].e <= t.start + 0.05) k++; const l: string[] = []; for (let j = k; j < p.subtitles.length && p.subtitles[j].s < t.end - 0.05; j++) l.push(p.subtitles[j].words?.length ? p.subtitles[j].words.filter((w) => w.s >= t.start - 0.1 && w.s < t.end - 0.05).map((w) => w.w).join(' ') : p.subtitles[j].text); out.set(t.shot.id, l.join(' ')); }
  return out;
}
/** the few shots where a sound made on purpose is worth its time: hits and strong moments first, far enough apart */
export function noisyShots(p: Project, most = 8): NoiseWish[] {
  const said = saidOver(p), timed = layoutShots(p), has = (a: number, b: number) => p.audio.some((c) => c.kind === 'sfx' && c.start < b && c.start + c.duration > a), kept: { w: NoiseWish; t: number }[] = [], used = new Map<string, number>();
  const all = timed.filter((t) => t.shot.pageId && !has(t.start, t.end)).flatMap((t) => { const w = noiseFor(p, t.shot, said.get(t.shot.id)); return w ? [{ w, t: t.start, score: (t.shot.sfx === 'impact' ? 1.5 : 0) + (t.shot.stage?.moment?.kind ? 1 : 0) + (w.hit ? 0.5 : 0) }] : []; }).sort((a, b) => b.score - a.score || a.t - b.t);
  for (const c of all) { if (kept.length >= most) break; if ((used.get(c.w.name) ?? 0) < 2 && kept.every((q) => Math.abs(q.t - c.t) > 6)) { kept.push(c); used.set(c.w.name, (used.get(c.w.name) ?? 0) + 1); } }
  return kept.sort((a, b) => a.t - b.t).map((q) => q.w);
}

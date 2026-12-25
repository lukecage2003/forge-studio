import type { Project } from '../types';
import { hashSeed, rng } from './rng';

/**
 * The recorded sounds of the automatic sound design (public/sfx, all CC0) and which one an event gets.
 * One video keeps a small set of its own, so it has a character and does not sound like the previous one;
 * the same sound is never heard twice in a row; a word said at that moment (thunder, war, a fall) wins.
 * No event is added here: only its sound is chosen. No canvas, no audio: plain data.
 */
export type SfxKind = 'whoosh' | 'impact' | 'swish' | 'punch' | 'boom' | 'stamp' | 'card' | 'riser' | 'drop' | 'page' | 'glass';
/** a file of public/sfx (without .mp3) and where its strongest moment is, in seconds */
export interface Sound { id: string; at: number }

const s = (id: string, at: number): Sound => ({ id, at });
/** the first of each kind is Forge's first pack: what is played when the others are not there */
export const SOUNDS: Record<SfxKind, Sound[]> = {
  whoosh: [s('whoosh', 0.18), s('whoosh-fast-soft', 0.099), s('whoosh-fast-medium', 0.096), s('whoosh-medium-soft', 0.229), s('whoosh-medium-medium', 0.209), s('whoosh-slow-soft', 0.452)],
  swish: [s('swish', 0.05), s('swish-soft', 0.085), s('swish-medium', 0.076), s('foley-paper-slide', 0.2), s('foley-fabric-slide', 0.2)],
  impact: [s('impact', 0), s('impact-deep-firm', 0.01), s('impact-deep-hard', 0.01), s('impact-deep-soft', 0.01), s('impact-heavy-firm', 0.011), s('impact-heavy-hard', 0.01), s('boom-hit-medium', 0.035)],
  punch: [s('punch', 0), s('impact-medium-firm', 0.012), s('impact-medium-hard', 0.01), s('impact-medium-soft', 0.013), s('impact-heavy-soft', 0.018)],
  boom: [s('boom', 0), s('boom-hit-soft', 0.031), s('boom-hit-strong', 0.04), s('boom-drop-soft', 0.019), s('bass-sub-drop-medium', 0.021)],
  stamp: [s('impact-heavy-firm', 0.011), s('props-book-close', 0.05)],
  card: [s('foley-card-touch', 0.01), s('foley-paper-touch', 0.022)],
  // the strong moments (engine/moments): it rises, everything stops, it falls very low; a page turns; something breaks
  riser: [s('riser-2s-soft', 1.99), s('reverse-whoosh-medium-soft', 0.68)],
  drop: [s('bass-sub-drop-medium', 0.021), s('boom-drop-soft', 0.019)],
  page: [s('props-page-turn', 0.12), s('foley-paper-slide', 0.2)],
  glass: [s('foley-glass-touch', 0.011)],
};
/** where the event's strongest moment is after its time (a whoosh is announced 0.18 s before the cut) */
export const LEAD: Record<SfxKind, number> = { whoosh: 0.18, swish: 0.05, impact: 0, punch: 0, boom: 0, stamp: 0, card: 0, riser: 0, drop: 0, page: 0, glass: 0 };

/** what the voice says at that moment, for the heavy sounds only */
const SAID: [RegExp, Sound][] = [
  [/\b(orages?|tonnerre|foudre|foudroie\w*|thunder|lightning)\b/, s('cinematic-thunder-big', 0.011)],
  [/\b(prisons?|cachots?|cellules?|enferm\w+|emprisonn\w+|locked|prison)\b/, s('cinematic-slam-big', 0.011)],
  [/\b(epees?|boucliers?|armures?|acier|lames?|swords?|shields?|armou?r)\b/, s('cinematic-metal-big', 0.03)],
  [/\b(guerres?|armees?|batailles?|combats?|envahi\w*|wars?|army|battles?)\b/, s('cinematic-drum-big', 0.011)],
  [/\b(explos\w+|detrui\w+|destruction|pulveris\w+|destroy\w*|explod\w+)\b/, s('boom-hit-strong', 0.04)],
  [/\b(tombent?|chutes?|effondr\w+|s.ecroul\w+|gouffre|abime|collaps\w+)\b/, s('bass-sub-drop-medium', 0.021)],
];
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** the heavy sound a sentence calls for, or null */
export const saidSound = (text: string): Sound | null => SAID.find(([re]) => re.test(plain(text)))?.[1] ?? null;

/** the words heard from 0.4 s before a moment to 1.6 s after it */
function heard(p: Project, t: number): string {
  const out: string[] = [];
  for (const a of p.audio) if (a.kind === 'voice') for (const w of a.words ?? []) {
    if (w.s < a.offset - 0.01 || w.e > a.offset + a.duration + 0.01) continue;
    const at = a.start + w.s - a.offset;
    if (at > t - 0.4 && at < t + 1.6) out.push(w.w);
  }
  return out.join(' ');
}

const shuffled = <T,>(x: T[], r: () => number): T[] => { const a = [...x]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** the sounds this video keeps for a kind: three at most, always the same for the same project */
export const paletteOf = (p: Pick<Project, 'id'>, kind: SfxKind): Sound[] => shuffled(SOUNDS[kind], rng(hashSeed(`${p.id}·${kind}`))).slice(0, 3);

/** give each event (in time order) its sound; heavy ones listen to the voice first */
export function dress<E extends { t: number; kind: SfxKind; sound?: Sound }>(p: Project, ev: E[]): (E & { sound: Sound })[] {
  const pal: Partial<Record<SfxKind, Sound[]>> = {}, n: Partial<Record<SfxKind, number>> = {};
  let last = '', meant = '';
  return ev.map((e) => {
    if (e.sound) { last = e.sound.id; return { ...e, sound: e.sound }; }
    const said = e.kind === 'impact' || e.kind === 'boom' ? saidSound(heard(p, e.t)) : null;
    let sound = said && said.id !== last && said.id !== meant ? said : null;
    if (sound) meant = sound.id;
    else {
      const list = (pal[e.kind] ??= paletteOf(p, e.kind));
      let i = n[e.kind] ?? 0;
      if (list.length > 1 && list[i % list.length].id === last) i++;
      sound = list[i % list.length]; n[e.kind] = i + 1;
    }
    last = sound.id;
    return { ...e, sound };
  });
}

/** a word drawn in the panel → the sound it writes: these come from the drawing, so they are heard whatever the budget */
const DRAWN: [RegExp, Sound][] = [
  [/\b(K+R+A+)?K*A*-?(BOO+M|DOO+M|THOO+M|CHOO+M|BRO+M)\b|\bBLA+M\b/, s('boom-hit-strong', 0.04)],
  [/\bR+U+M+B+L+E+\b|\bBROU+M+\b/, s('cinematic-thunder-big', 0.011)],
  [/\b(CL[IA]+CK+|CLIK+|CLI+C|TCHIK+)\b/, s('mechanical-shutter-heavy', 0.01)],
  [/\b(K+LA+NG|C+LA+NG|SNI+KT|SHI+NG)\b/, s('cinematic-metal-big', 0.03)],
  [/\b(BA+M|PO+W|WHA+M|THU+D|SMA+SH|T?WHA+C?K|KRU+NCH|K?C?RA+C?K|C?K?RA+SH|BLA+ST|SPLA+T|BA+NG)\b/, s('impact-heavy-firm', 0.011)],
  [/\b(F?[WV]+H?O+S+H+|SWO+S+H+|F+S+H+T*|S+H+T+)\b/, s('whoosh-medium-medium', 0.209)],
  [/\b(ZA+P|BZ+T+|TH?WI+P|TH?WO+P|FWI+P)\b/, s('whoosh-fast-medium', 0.096)],
];
/** what a word drawn in the panel sounds like, or null */
export const drawnSound = (text: string): { word: string; sound: Sound } | null => {
  const t = text.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  for (const [re, sound] of DRAWN) { const m = t.match(re); if (m) return { word: m[0], sound }; }
  return null;
};

/** sounds to lay by hand on the « Bruitages » track (menu Bruitage) */
export const HAND: { label: string; sound: Sound }[] = [
  { label: 'Page qui tourne', sound: s('props-page-turn', 0) },
  { label: 'Montée de tension (2 s)', sound: s('riser-2s-soft', 1.99) },
  { label: 'Souffle aspiré', sound: s('reverse-whoosh-medium-soft', 0.68) },
  { label: 'Tonnerre', sound: s('cinematic-thunder-big', 0.011) },
  { label: 'Tambour de guerre', sound: s('cinematic-drum-big', 0.011) },
  { label: 'Choc de métal', sound: s('cinematic-metal-big', 0.03) },
  { label: 'Porte qui claque', sound: s('cinematic-slam-big', 0.011) },
  { label: 'Grave qui tombe', sound: s('bass-sub-drop-medium', 0.021) },
  { label: 'Appareil photo', sound: s('mechanical-shutter-heavy', 0.01) },
  { label: 'Machine à écrire', sound: s('keyboard-typing-quick-medium', 0) },
  { label: 'Verre', sound: s('foley-glass-touch', 0.011) },
];

/** every sound the automatic design may play, and every file of the pack */
export const AUTO_FILES = [...new Set([...Object.values(SOUNDS).flat(), ...SAID.map((x) => x[1]), ...DRAWN.map((x) => x[1])].map((x) => x.id))];
export const SFX_FILES = [...new Set([...AUTO_FILES, ...HAND.map((x) => x.sound.id)])];

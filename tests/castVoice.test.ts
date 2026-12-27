import { describe, expect, it } from 'vitest';
import { bedsOf, staysIn } from '../src/engine/ambience';
import { CAST_VOICE_IDS, castLines, castSound, TAIL, voicesAt, withCastVoice } from '../src/engine/castVoice';
import { pitchTrack } from '../src/engine/disguise';
import { flatParts, flatText, tuneOf, tuneParts } from '../src/engine/melody';
import { sfxEvents } from '../src/engine/sfx';
import { actionAt, panOf, sideOf } from '../src/engine/side';
import { layoutShots } from '../src/engine/timeline';
import { validateProject } from '../src/engine/validate';
import type { Project } from '../src/types';
import { edit, say } from './stagedEdit';

const spoken = (text: string): Project => { const p = edit(), words = say(text), T = words[words.length - 1].e + 0.8; return { ...p, ambience: { on: true }, audio: [{ ...p.audio[0], duration: T, sourceDuration: T, words }] }; };
const filler = Array.from({ length: 6 }, (_, i) => `Ils avancent sans dire un mot, numéro ${['un', 'deux', 'trois', 'quatre', 'cinq', 'six'][i]}.`).join(' ');

describe('l’ambiance reste tant que l’histoire reste au même endroit', () => {
  it('dans la grotte, on l’entend jusqu’à ce qu’ils en sortent', () => {
    const p = spoken(`Ils entrent dans la grotte. ${filler} Puis ils quittent les lieux en courant. ${filler}`), b = bedsOf(p), out = p.audio[0].words!.find((w) => w.w === 'Puis')!.s;
    expect(b.length).toBe(1); expect(b[0].place).toBe('grotte'); expect(b[0].end).toBeCloseTo(out, 1); expect(b[0].soft).toBeGreaterThan(b[0].start);
  });
  it('un lieu seulement cité passe vite, un autre lieu prend sa place', () => {
    const a = bedsOf(spoken(`La grotte est célèbre. ${filler}`)); expect(a[0].end - a[0].start).toBeLessThan(12);
    const b = bedsOf(spoken(`Ils entrent dans la grotte. ${filler} Ils montent sur le toit. ${filler}`)); expect(b.map((q) => q.place)).toEqual(['grotte', 'vent']); expect(b[0].end).toBeLessThanOrEqual(b[1].start + 0.41); for (const q of b) if (q.soft !== undefined) expect(q.soft).toBeLessThanOrEqual(q.end - 5);
  });
  it('y être, ou seulement en parler', () => { expect(staysIn('Il marche dans les rues de la ville', 'ville')).toBe(true); expect(staysIn('Au fond de la grotte, un bruit', 'grotte')).toBe(true); expect(staysIn('La ville a peur', 'ville')).toBe(false); expect(staysIn('They wait in the dark tunnel', 'grotte')).toBe(true); });
});

const quoteEdit = (chars?: string[]): Project => {
  const p = edit(), s = p.shots[5], words = p.audio[0].words!, at = layoutShots(p)[5], l = words.filter((w) => w.s >= at.start - 0.01 && w.s < at.end - 0.05), said = l.slice(3, 9).map((w) => w.w).join(' ');
  return { ...p, shots: p.shots.map((q) => (q.id === s.id ? { ...q, chars, match: { ...q.match!, quote: true, heard: { pageId: q.pageId!, said, words: l.slice(3, 9).map((w, i) => ({ t: w.w, x: q.rect.x + 20 + i * 40, y: q.rect.y + 20, w: 36, h: 20 })) } } } : q)) };
};
/** a voice without a mouth: a pulse, its harmonics, a note that moves or not */
function hum(sec: number, sr: number, f: (t: number) => number): Float32Array { const x = new Float32Array(Math.round(sec * sr)); let ph = 0; for (let i = 0; i < x.length; i++) { const t = i / sr; ph += (2 * Math.PI * f(t)) / sr; let v = 0; for (let h = 1; h <= 12; h++) v += Math.sin(ph * h) / h; x[i] = v * 0.12 * (0.65 + 0.35 * Math.sin(t * 2 * Math.PI * 3.1)); } return x; }
const middle = (x: Float32Array, sr: number) => { const f = [...pitchTrack(x, sr)].filter((v) => v > 0).sort((a, b) => a - b); return f[f.length >> 1]; };

describe('chaque personnage a sa voix', () => {
  it('éteint tant qu’on ne le demande pas ; allumé, seulement sur les mots de la bulle', () => {
    const p = quoteEdit(['Colosse']); expect(voicesAt(p)).toEqual([]);
    const x: Project = { ...p, castVoices: { on: true, by: {} } }, v = voicesAt(x), words = x.audio[0].words!; expect(v.length).toBe(1);
    const inside = words.filter((w) => w.s >= v[0].s && w.e <= v[0].e); expect(inside.length).toBe(6); for (const w of words) expect(w.e <= v[0].s || w.s >= v[0].e || inside.includes(w)).toBe(true);
  });
  it('le rôle décide, le choix à la main l’emporte, et un inconnu garde ta voix', () => {
    const role = (r: string): Project => ({ ...quoteEdit(['Atlas']), castVoices: { on: true, by: {} }, research: { title: '', summary: '', facts: [], characters: [{ name: 'Atlas', role: r }] } });
    expect(castLines(role('un robot venu du futur'))[0].voice).toBe('machine'); expect(castLines(role('dieu du tonnerre'))[0].voice).toBe('geant'); expect(castLines(role('jeune reine'))[0].voice).toBe('claire'); expect(castLines(role('journaliste'))[0].voice).toBe('posee');
    const x = withCastVoice(role('un robot'), 's5', 'esprit'); expect(castLines(x)[0].voice).toBe('esprit'); expect(castLines(withCastVoice(x, 's5', null))[0].voice).toBeNull();
    const who = { ...quoteEdit(), castVoices: { on: true, by: {} } }; expect(voicesAt(who)).toEqual([]); expect(voicesAt(withCastVoice(who, 's5', 'radio')).map((q) => q.voice)).toEqual(['radio']); expect(validateProject(withCastVoice(who, 's5', 'radio')).project.castVoices?.on).toBe(true);
  });
  it('toutes les voix : même longueur, même force, la bonne hauteur, sans saturation ni bord brusque', () => {
    const sr = 24000, x = hum(1.6, sr, (t) => 120 + 14 * Math.sin(t * 4)), level = (y: Float32Array) => Math.sqrt(y.reduce((n, v) => n + v * v, 0) / y.length), base = middle(x, sr);
    for (const k of CAST_VOICE_IDS) {
      const [y] = castSound([x], sr, k), body = y.subarray(0, x.length); expect(y.length).toBe(x.length + Math.round((TAIL[k] ?? 0) * sr)); expect(Math.abs(20 * Math.log10(level(body) / level(x)))).toBeLessThan(1); expect(Math.max(...y.map(Math.abs))).toBeLessThan(0.98); expect(y.every(Number.isFinite)).toBe(true);
      expect(Math.abs(y[0])).toBeLessThan(0.002); expect(Math.abs(y[y.length - 1])).toBeLessThan(0.002);
      const st = 12 * Math.log2(middle(body, sr) / base); if (k === 'geant') expect(st).toBeCloseTo(-3.4, 0); if (k === 'claire') expect(st).toBeCloseTo(2.4, 0);
    }
    expect(castSound([x], sr, 'esprit')).toEqual(castSound([x], sr, 'esprit'));
  });
});

describe('le bruit vient d’où il est dessiné', () => {
  const p = edit(), s = { ...p.shots[0], sfx: 'impact' as const, path: undefined, rect: { x: 0, y: 0, w: 1000, h: 800 } }, at = (x: number): Project => ({ ...p, shots: [{ ...s, focus: { x, y: 400 } }, ...p.shots.slice(1)] });
  it('à gauche, à droite, et rien ne change au milieu', () => {
    const pan = (x: number) => sfxEvents(at(x)).find((e) => e.t < 0.05 && e.kind === 'impact')?.pan; expect(pan(150)![0]).toBeLessThan(-0.4); expect(pan(850)![0]).toBeGreaterThan(0.4); expect(pan(510)).toBeUndefined();
    expect(Math.abs(panOf(1)[0])).toBeLessThanOrEqual(0.75); expect(Math.abs(panOf(1)[1])).toBeLessThan(Math.abs(panOf(1)[0]));
  });
  it('la caméra compte : ce qu’elle suit passe au milieu', () => {
    const q = { ...s, focus: { x: 800, y: 400 }, duration: 2, path: [{ t: 0, cx: 500, cy: 400, vw: 1000 }, { t: 1, cx: 800, cy: 400, vw: 1000 }] }; expect(sideOf(p, q, 0)).toBeCloseTo(0.6, 1); expect(sideOf(p, q, 2)).toBeNull();
  });
  it('le poing touché à la main l’emporte, et un plan sans repère ne dit rien', () => {
    expect(actionAt(p, { ...s, focus: { x: 1, y: 1 }, stage: { treat: 'case', moment: { kind: 'vit', alive: { punch: 0.5, punchAt: { x: 700, y: 300 } } } } as never })).toEqual({ x: 700, y: 300 }); expect(actionAt({ ...p, pages: [] }, { ...s, focus: undefined })).toBeNull();
  });
});

describe('une voix sur une seule note', () => {
  const sr = 8000, live = (t: number) => 120 * 2 ** ((4 * Math.sin(t * 1.9) + 2 * Math.sin(t * 5.3)) / 12), tune = (f: (t: number) => number, sec = 50) => { const q = tuneParts(hum(sec, sr, f), sr); return tuneOf(q.f0, q.db); };
  it('repérée là où elle est, et seulement là', () => {
    const l = flatParts(tune((t) => (t > 20 && t < 38 ? 120 * 2 ** ((0.6 * Math.sin(t * 2)) / 12) : live(t)))); expect(l.length).toBe(1); expect(l[0].s).toBeGreaterThan(18); expect(l[0].e).toBeLessThan(40); expect(l[0].e - l[0].s).toBeGreaterThanOrEqual(12);
    expect(flatText(l[0], say('un mot '.repeat(80).trim()))).toMatch(/même note pendant \d+ s à partir de « /);
  });
  it('une voix vivante n’a pas d’alerte', () => { expect(flatParts(tune(live))).toEqual([]); expect(flatParts({ range: [], swing: [] })).toEqual([]); });
});

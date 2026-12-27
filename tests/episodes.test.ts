import { describe, expect, it } from 'vitest';
import { coverTitle } from '../src/engine/coverTitle';
import { titlePlace } from '../src/engine/coverShot';
import { otherCuts, partAt, withPart } from '../src/engine/cuts';
import { hasNames, withNames, withoutNames } from '../src/engine/heroNames';
import { openingsFor, withOpening, withoutOpening } from '../src/engine/identity';
import { narrationWords } from '../src/engine/narration';
import { hasRecap, recapRanges, withoutRecap, withRecapOf } from '../src/engine/recap';
import { alike, printOf, renewed, repeats, type PastPanels } from '../src/engine/seenPanels';
import { withStagedFinish } from '../src/engine/staging';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { validateProject } from '../src/engine/validate';
import type { Project, Rect } from '../src/types';
import { edit } from './stagedEdit';

const plain = withStagedFinish({ ...edit(), moments: 0 }, 'cases');

/** a cover: a sky, a planet, and a word in block letters, straight or on a curve */
function cover(letters: number, curve = 0, noise = 0): { px: Uint8ClampedArray; w: number; h: number; at: Rect[] } {
  const w = 900, h = 700, px = new Uint8ClampedArray(w * h * 4), at: Rect[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, q = Math.hypot(x - 640, y - 520) < 130, n = noise ? ((x * 7 + y * 13) % noise) - noise / 2 : 0; px.set(q ? [180, 90, 60, 255] : [30 + y / 14 + n, 34 + n, 70 + y / 20 + n, 255], i); }
  for (let k = 0; k < letters; k++) {
    const lw = 52, lh = 86, x0 = 90 + k * 70, y0 = Math.round(80 + curve * ((k - (letters - 1) / 2) / letters) ** 2); at.push({ x: x0, y: y0, w: lw, h: lh });
    // an « H », an « O » or a « T »
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) { const t = 15, on = k % 3 === 0 ? x < t || x >= lw - t || Math.abs(y - lh / 2) < t / 2 : k % 3 === 1 ? x < t || x >= lw - t || y < t || y >= lh - t : y < t || Math.abs(x - lw / 2) < t / 2; if (on) px.set([244, 200, 40, 255], ((y + y0) * w + x + x0) * 4); }
  }
  return { px, w, h, at };
}
describe('le titre de la couverture', () => {
  it('toutes les lettres, droites ou en arc, et rien d’autre', () => {
    for (const curve of [0, 260]) {
      const c = cover(9, curve, 6), r = coverTitle(c.px, c.w, c.h)!; expect(r?.letters).toBe(9);
      for (const b of c.at) { expect(r.mask[(b.y + 4) * c.w + b.x + 4]).toBe(255); expect(r.mask[(b.y + b.h + 8) * c.w + b.x + 4]).toBe(0); }
      expect(r.mask[520 * c.w + 640]).toBe(0);
    }
  });
  it('pas de lettres : rien n’est découpé', () => { const c = cover(0, 0, 8); expect(coverTitle(c.px, c.w, c.h)).toBeNull(); const d = cover(2); expect(coverTitle(d.px, d.w, d.h)).toBeNull(); });
  it('aussi grand que possible, dans l’image, sans cacher un visage', () => {
    const view = { x: 0, y: 0, w: 1080, h: 1920 }, box = { x: 200, y: 100, w: 500, h: 120 }, ink = [0.1, 0.3, 0.5, 0.7, 0.9].map((x) => ({ x, y: 0.5 }));
    const a = titlePlace(box, ink, view, [], 3); expect(a.s).toBeGreaterThan(1.8); expect(a.cx - (box.w * a.s) / 2).toBeGreaterThanOrEqual(0); expect(a.cx + (box.w * a.s) / 2).toBeLessThanOrEqual(1080);
    const face = { x: 60, y: 190, w: 200, h: 220 }, b = titlePlace(box, ink, view, [face], 3); expect(b.s).toBeLessThan(a.s);
    expect(titlePlace(box, ink, view, [], 1.4).s).toBeLessThanOrEqual(1.4);
  });
  it('une ouverture qui rend le montage tel qu’il était', () => {
    const p: Project = { ...plain, pages: [{ ...plain.pages[0], id: 'couv', kind: 'cover', skip: true }, ...plain.pages] }; expect(openingsFor(plain)).not.toContain('couverture'); expect(openingsFor(p)).toContain('couverture');
    const x = withOpening(p, 'couverture'), first = layoutShots(x)[0].shot; expect(first.pageId).toBe('couv'); expect(first.stage?.cover).toBe(true); expect(videoDuration(x)).toBeCloseTo(videoDuration(p), 2); expect(validateProject(x).project.opening).toBe('couverture');
    const b = withoutOpening(x), a = withoutOpening(p); expect(b.shots.map((s) => [s.id, s.pageId])).toEqual(a.shots.map((s) => [s.id, s.pageId])); expect(b.shots.some((s) => s.stage?.cover)).toBe(false);
  });
});

describe('« Précédemment »', () => {
  const next: Project = { ...withStagedFinish({ ...edit(), moments: 0 }, 'cases'), id: 'ep2', name: 'Deux' }, prev: Project = { ...plain, id: 'ep1', name: 'Un' };
  it('des phrases entières, dans l’ordre, dix secondes au plus', () => {
    const r = recapRanges(prev), words = narrationWords(prev); expect(r.length).toBeGreaterThan(1); expect(r.reduce((t, q) => t + q.e - q.s, 0)).toBeLessThanOrEqual(10.6);
    r.slice(1).forEach((q, i) => expect(q.s).toBeGreaterThanOrEqual(r[i].e - 0.2));
    for (const q of r) for (const w of words) expect(w.e <= q.s + 0.02 || w.s >= q.e - 0.02 || (w.s >= q.s - 0.02 && w.e <= q.e + 0.02)).toBe(true);
  });
  it('posé devant l’épisode, puis enlevé : l’épisode est exactement le même', () => {
    const x = withRecapOf(next, prev)!; expect(hasRecap(x)).toBe(true); const d = x.recap!.d; expect(d).toBeGreaterThan(3); expect(videoDuration(x)).toBeCloseTo(videoDuration(next) + d, 1);
    expect(narrationWords(x).filter((w) => w.s >= d).map((w) => w.w)).toEqual(narrationWords(next).map((w) => w.w)); expect(narrationWords(x).find((w) => w.s >= d)!.s).toBeCloseTo(narrationWords(next)[0].s + d, 2);
    expect(new Set(x.shots.map((s) => s.id)).size).toBe(x.shots.length); expect(validateProject(x).project.shots.length).toBe(x.shots.length);
    const y = withoutRecap(x); expect(hasRecap(y)).toBe(false); expect(videoDuration(y)).toBeCloseTo(videoDuration(next), 2); expect(y.pages.map((g) => g.id)).toEqual(next.pages.map((g) => g.id)); expect(y.audio.map((a) => [a.id, +a.start.toFixed(2), +a.duration.toFixed(2)])).toEqual(next.audio.map((a) => [a.id, +a.start.toFixed(2), +a.duration.toFixed(2)]));
    expect(y.subtitles.length).toBe(next.subtitles.length); expect(withRecapOf(x, prev)!.shots.length).toBe(x.shots.length);
  });
  it('une voix masquée le reste, et rien sans voix', () => {
    expect(withRecapOf(next, { ...prev, mix: { voiceClean: true, target: -14, disguise: 'grave' } })!.mix?.disguise).toBe('grave'); expect(withRecapOf(next, { ...prev, audio: [], subtitles: [] })).toBeNull();
  });
});

describe('les noms des héros', () => {
  const p: Project = { ...plain, research: { title: '', summary: '', facts: [], characters: [{ name: 'Gardiens' }] } };
  it('une fois chacun, à la première apparition, et la commande les enlève', () => {
    const { project: x, names } = withNames(p); expect(names.length).toBeGreaterThan(0); expect(names).toEqual([...new Set(names)]); expect(hasNames(x)).toBe(true); expect(x.shots.filter((s) => s.nameTag).length).toBe(names.length); expect(withoutNames(x).shots).toEqual(p.shots);
  });
  it('un nom écrit à la main n’est jamais touché', () => { const h: Project = { ...p, shots: p.shots.map((s, i) => (i ? s : { ...s, nameTag: 'À moi' })) }; expect(withoutNames(withNames(h).project).shots[0].nameTag).toBe('À moi'); });
  it('personne de connu : aucun nom', () => expect(withNames({ ...plain, cast: undefined, research: undefined }).names).toEqual([]));
});

describe('deux montages du même passage', () => {
  it('seul ce passage change', () => {
    const { parts, i } = partAt(plain, videoDuration(plain) / 2), l = otherCuts(plain, parts[i]); expect(l.length).toBeGreaterThan(1); expect(partAt(plain, 0).i).toBe(0);
    for (const o of l) {
      const x = withPart(plain, o.make(), parts, i); expect(videoDuration(x)).toBeCloseTo(videoDuration(plain), 1); expect(x.audio).toEqual(plain.audio); expect(x.staging).toBe('cases');
      const out = (q: Project) => layoutShots(q).filter((t) => t.end <= parts[i].s - 0.3 || t.start >= parts[i].e + 0.3).map((t) => [t.shot.pageId, Math.round(t.shot.rect.x), t.shot.stage?.mix?.screen]); expect(out(x)).toEqual(out(plain));
    }
  });
});

describe('les cases déjà montrées', () => {
  const grey = (seed: number) => Float32Array.from({ length: 72 }, (_, i) => (Math.sin(i * (1.3 + seed) + seed * 5) + 1) * 120), print = (id: string, r: Rect) => `${[...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, Math.round(r.x + r.y * 7) + 1).toString(16).padStart(8, '0').repeat(2)}:20`;
  it('la même image se reconnaît sur un autre scan, une autre non, une case vide jamais', () => {
    const a = printOf(grey(1), 1.5)!, b = printOf(grey(1).map((v) => v * 0.9 + 9), 1.52)!; expect(alike(a, b)).toBe(true); expect(alike(a, printOf(grey(2.2), 1.5)!)).toBe(false); expect(alike(a, printOf(grey(1), 0.7)!)).toBe(false); expect(printOf(new Float32Array(72).fill(90), 1)).toBeNull();
  });
  const s = plain.shots.find((q) => q.pageId)!, spare = { pageId: s.pageId!, rect: { x: 900, y: 900, w: 77, h: 88 } }, p: Project = { ...plain, shots: plain.shots.map((q) => (q.id === s.id ? { ...q, match: { sentence: 'x', conf: 0.8, alts: [], source: 'local' as const, altPanels: [spare] } } : q)) };
  const past = (h: string[]): PastPanels[] => [{ p: 'vieux', name: 'Ancienne', at: '', h }], rest = Array.from({ length: 12 }, (_, i) => print('z' + i, { x: i, y: 0, w: 1, h: 1 }));
  it('une autre case prend sa place, et l’ancienne reste proposée', () => {
    const l = repeats(p, print, past([print(s.pageId!, s.rect), ...rest])); expect(l[0]?.instead).toEqual(spare); const x = renewed(p, l), n = x.shots.find((q) => q.id === s.id)!; expect(n.rect).toEqual(spare.rect); expect(n.match!.altPanels![0].rect).toEqual(s.rect);
  });
  it('la même histoire remontée n’est pas une répétition', () => expect(repeats(p, print, past(p.shots.filter((q) => q.pageId).map((q) => print(q.pageId!, q.rect))))).toEqual([]));
});

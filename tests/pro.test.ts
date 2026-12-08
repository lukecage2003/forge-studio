import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { PRO_ALL, cutPoints, withEyeTrace, withContinuity, chapterCards, coverPicks, firstSecondIssues, moodOf, musicCurve, onomatopoeias, untouched, withFramingVariety, withProFinish } from '../src/engine/pro';
import { compact } from '../src/ai/orchestrator';
import type { Motion, Project } from '../src/types';

const page = (id: string, kind = 'story') => ({ id, mediaId: id, name: id, width: 1000, height: 1500, kind }) as never;
const auto = (motion: Motion = 'zoom-in') => ({ duration: 2, layout: 'full' as const, motion, style: 'x' });
function proj(over: Partial<Project> = {}): Project {
  const p = newProject();
  const shots = [
    newShot(p, { id: 'a', pageId: 'p1', rect: { x: 0, y: 0, w: 300, h: 200 }, duration: 2, motion: 'zoom-in', transition: 'cut', auto: auto() }),
    newShot(p, { id: 'b', pageId: 'p1', rect: { x: 0, y: 300, w: 600, h: 500 }, duration: 2, motion: 'zoom-in', text: 'KRAKOOM! BOOM!', chars: ['Hulk'], auto: auto() }),
    newShot(p, { id: 'c', pageId: 'p2', rect: { x: 0, y: 0, w: 1000, h: 1500 }, duration: 2, motion: 'zoom-in', chars: ['Hulk', 'Thor'], auto: auto() }),
    newShot(p, { id: 'd', pageId: 'p1', rect: { x: 0, y: 900, w: 300, h: 200 }, duration: 2, motion: 'zoom-in', balloons: [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }, { x: 0, y: 0, w: 1, h: 1 }] }),
  ];
  return { ...p, format: '9:16', pages: [page('p1'), page('p2', 'splash')], shots, ...over };
}

describe('finition pro', () => {
  it('onomatopée : la case secoue, zoome, prend un impact, et dit pourquoi', () => {
    const p = proj();
    expect(onomatopoeias(p).map((h) => [h.shotId, h.word])).toEqual([['b', 'BOOM']]);
    const b = withProFinish(p).shots.find((s) => s.id === 'b')!;
    expect(b.shake).toBeGreaterThanOrEqual(0.6);
    expect(b.sfx).toBe('impact');
    expect(b.why).toContain('BOOM');
  });
  it('un plan modifié à la main n’est jamais touché', () => {
    const p = proj();
    const hand = { ...p, shots: p.shots.map((s) => (s.id === 'b' ? { ...s, motion: 'static' as const } : s)) };
    expect(untouched(hand.shots[1])).toBe(false);
    expect(withProFinish(hand).shots[1]).toBe(hand.shots[1]);
  });
  it('humeur : action ou émotion d’après les mots', () => {
    expect(moodOf('Hulk frappe Thor et tout explose')).toBe('action');
    expect(moodOf('Il meurt seul, en silence')).toBe('emotion');
    expect(moodOf('Il habite New York')).toBeNull();
  });
  it('variété : pas trois fois le même mouvement d’affilée', () => {
    const v = withFramingVariety(proj());
    expect(v.shots[2].motion).not.toBe('zoom-in');
    expect(v.shots[2].auto?.motion).toBe(v.shots[2].motion);
  });
  it('chapitres et musique suivent les séquences du directeur', () => {
    const base = proj();
    const p = { ...base, shots: base.shots.map((x) => ({ ...x, duration: 6, auto: { ...x.auto ?? { layout: 'full' as const, motion: x.motion, style: 'x' }, duration: 6 } })), direction: { profile: 'x', sequences: [
      { type: 'introduction', treatment: '', label: 'Intro', from: 0, to: 0, start: 0 },
      { type: 'explication', treatment: '', label: 'Le contexte', from: 1, to: 1, start: 2 },
      { type: 'comparaison', treatment: '', label: 'Face', from: 2, to: 2, start: 3 },
      { type: 'revelation', treatment: '', label: 'La révélation', from: 3, to: 3, start: 4 },
    ] } };
    // on the real cuts (6 s, 18 s), the one 6 s after the previous dropped (chapters at least 8 s apart)
    const ch = chapterCards(p);
    expect(ch.map((f) => f.text)).toEqual(['2. COMMENT ÇA MARCHE', '3. LA RÉVÉLATION']);
    expect(ch.map((f) => [f.start, f.anchor])).toEqual([[6, 'b'], [18, 'd']]);
    const c = musicCurve(p);
    expect(c.find(([t]) => t === 4)?.[1]).toBeGreaterThan(c.find(([t]) => t === 2)![1]);
    const all = { ...PRO_ALL, chapters: true, hook: true, coldOpen: false };
    const f = withProFinish(p, all);
    expect(f.loopEnd).toBe(true);
    expect(withProFinish(f, all).fx.filter((x) => x.kind === 'chapter')).toHaveLength(2); // re-run: no duplicate
    // by default (the channel's choice): no chapter card, no opening title
    expect(withProFinish(p).fx.filter((x) => x.kind === 'chapter' || x.kind === 'hook')).toHaveLength(0);
  });
  it('couverture TikTok : la pleine page avec deux personnages d’abord, deux cases différentes', () => {
    expect(coverPicks(proj()).map((s) => s.id)).toEqual(['c', 'b']);
  });
  it('première seconde : transition au départ et image fixe signalées, avec correction', () => {
    const p = proj();
    const bad = { ...p, shots: p.shots.map((s, i) => (i === 0 ? { ...s, transition: 'fade' as const, motion: 'static' as const } : s)) };
    const iss = firstSecondIssues(bad);
    expect(iss.length).toBe(2);
    const fixed = iss.reduce((x, i) => i.fix!.apply(x), bad);
    expect(firstSecondIssues(fixed)).toHaveLength(0);
  });
  it('requêtes IA plus courtes : espaces et lignes vides en trop retirés', () => {
    expect(compact('a  b \n\n\n\nc   ')).toBe('a b\n\nc');
  });
});
describe('cases larges en vertical', () => {
  it('une case en bandeau est filmée en panoramique sur environ la moitié de sa largeur', () => {
    const p = proj();
    const wide = { ...p, shots: [{ ...p.shots[0], rect: { x: 0, y: 0, w: 2000, h: 450 } }] };
    const s = withProFinish(wide).shots[0];
    expect(s.path).toHaveLength(2);
    expect(s.path![0].vw).toBeGreaterThanOrEqual(1000);
    expect(s.path![0].cx).toBeLessThan(s.path![1].cx);
    expect(withProFinish({ ...wide, format: '16:9' }).shots[0].path).toBeUndefined();
  });
});
describe('continuité de caméra', () => {
  it('cases qui se suivent sur la page : glissé de l’une à l’autre, léger mouvement vers la suivante, jamais de zoom en pompe', () => {
    const p = proj();
    // a, b, d on page p1 are not adjacent (c is on p2): make a, b consecutive on p1 then c on p2
    const c = withContinuity(p);
    const [a, b, cc] = c.shots;
    expect(b.transition).toBe('glide');
    expect(['pan-down', 'pan-up', 'pan-left', 'pan-right']).toContain(a.motion);
    expect(a.intensity).toBeLessThanOrEqual(0.2);
    expect(b.why).toContain('glisse');
    // a new page: the page turns sideways
    expect(cc.transition).toBe('slide');
    expect(cc.tp?.dir).toBe(1);
  });
  it('un plan réglé à la main garde son mouvement', () => {
    const p = proj();
    const hand = { ...p, shots: p.shots.map((s) => (s.id === 'b' ? { ...s, motion: 'zoom-out' as const } : s)) };
    expect(withContinuity(hand).shots[1].motion).toBe('zoom-out');
  });
});
describe('montage façon chaînes qui marchent', () => {
  it('rythme : un plan long devient la case puis des gros plans dedans, durée totale gardée', () => {
    const p = proj();
    const long = { ...p, shots: p.shots.map((s) => ({ ...s, duration: 6, auto: { ...(s.auto ?? { layout: 'full' as const, motion: s.motion, style: 'x' }), duration: 6, motion: s.motion } })) };
    const f = withProFinish(long, { ...PRO_ALL, coldOpen: false });
    const a = f.shots.filter((s) => /^a(_cu\d*)?$/.test(s.id));
    expect(a.length).toBeGreaterThanOrEqual(2); // the panel, then close-ups inside it (no neighbours on this page)
    expect(a.reduce((t, x) => t + x.duration, 0)).toBeCloseTo(6, 3);
    for (const x of a.slice(1)) { expect(x.transition).toBe('cut'); expect(x.rect.w).toBeLessThan(a[0].rect.w); }
  });
  it('immersion : cases dans leur page, fond de l’utilisateur gardé, sous-titres plus gros et plus hauts ; titre d’accroche', () => {
    const f = withProFinish({ ...proj(), name: 'Who killed the Comedian' }, { ...PRO_ALL, hook: true });
    expect(f.background).toBe(proj().background); // the user's own background, never forced black
    expect(f.shots.filter((s) => s.pageId && s.auto).every((s) => s.shared)).toBe(true); // a shot set by hand (no auto) keeps its own framing
    expect(f.subtitleStyle.size).toBeGreaterThanOrEqual(1.3);
    expect(f.fx.find((x) => x.kind === 'hook')?.text).toBe('WHO KILLED THE COMEDIAN');
  });
});

describe('finitions des moments forts', () => {
  it('coupure sur la respiration la plus proche de la coupe régulière', () => {
    const words = [{ s: 0, e: 1.0 }, { s: 1.3, e: 2.0 }, { s: 2.05, e: 3.0 }, { s: 3.4, e: 4.0 }];
    expect(cutPoints(0, 4.4, 2, words)).toEqual([2]); // no breath near: the end of a word, never mid-word
    expect(cutPoints(0, 2.4, 2, words)).toEqual([1.15]); // a breath near the middle
    expect(cutPoints(0, 6, 3, [])).toEqual([2, 4]);
  });
});
describe('montage plus fin', () => {
  it('la musique retient son souffle juste avant une révélation', () => {
    const p = { ...proj(), direction: { profile: 'x', sequences: [{ type: 'introduction', treatment: '', label: '', from: 0, to: 0, start: 0 }, { type: 'revelation', treatment: '', label: '', from: 1, to: 1, start: 4 }] } };
    const c = musicCurve(p);
    expect(c.some(([t, g]) => t > 3.3 && t < 4 && g <= 0.15)).toBe(true);
    expect(c[c.length - 1][1]).toBeGreaterThan(1);
  });
  it('accélération : coupes de plus en plus courtes (0,5 / 0,3 / 0,2)', () => {
    const c = cutPoints(0, 10, 3, [], [0.5, 0.3, 0.2]);
    expect(c).toEqual([5, 8]);
  });
  it('raccord de regard : le point d’intérêt de la case suivante arrive où était l’œil', () => {
    const p = proj();
    const q = { ...p, shots: [{ ...p.shots[0], focus: { x: 0.85, y: 0.5 } }, { ...p.shots[1], transition: 'cut' as const, focus: { x: 0.15, y: 0.5 } }] };
    const b = withEyeTrace(q).shots[1];
    expect(b.path).toHaveLength(2);
    expect(b.path![0].cx).toBeLessThan(b.rect.x + b.rect.w / 2); // the camera starts left of centre: the focus sits on the right, where the eye was
  });
});

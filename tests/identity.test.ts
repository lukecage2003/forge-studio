import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withoutLoopBack } from '../src/engine/loop';
import { accentFrom, closest, comicHues, fingerprint, hueGap, hueOf, likeness, openingsFor, OPENING_IDS, questionOf, TOO_CLOSE, vivid, withBreaths, withOpening, withoutOpening } from '../src/engine/identity';
import { musicClips, pickTrack, usefulPart, type Track } from '../src/engine/library';
import { STAGING_IDS, withoutStaging, withStagedFinish } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import { makeDifferent, noteVideo, openingFor, pastVideos, tooClose, withIdentity } from '../src/lib/identity';
import { angleFor, noteAngle } from '../src/lib/stagingChoice';
import type { Project } from '../src/types';
import { edit } from './stagedEdit';

const staged = (p: Partial<Project> = {}) => withStagedFinish({ ...edit(), ...p }, 'cinema');
const len = (p: Project) => layoutShots(p).at(-1)!.end;
/** when the last word of the voice ends */
const said = (p: Project) => Math.max(...p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.e <= a.offset + a.duration + 0.01).map((w) => a.start + w.e - a.offset)));
const sig = (p: Project) => JSON.stringify(p.shots);
const track = (id: string, o: Partial<Track> = {}): Track => ({ id, name: id, mediaId: 'm_' + id, duration: 60, lufs: -14, bpm: 120, energy: 0.2, dynamics: 5, mood: 'epique', tags: [], added: '', ...o });
const withTrack = (p: Project, id = 'x'): Project => ({ ...p, audio: [...p.audio, ...musicClips(track(id), len(p))] });

let box: Map<string, string>; const before = globalThis.localStorage;
beforeEach(() => { box = new Map(); Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) } }); });
afterEach(() => { Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: before }); });

describe('ouverture', () => {
  it('chaque ouverture change la première seconde, jamais la durée ni la suite ; la retirer rend le montage exact', () => {
    const p = staged(), can = openingsFor(p);
    expect(can).toEqual(expect.arrayContaining(['direct', 'question', 'detail']));
    for (const id of can) {
      const x = withOpening(p, id);
      expect(x.opening).toBe(id); expect(len(x)).toBeCloseTo(len(p), 2);
      expect(x.shots.slice(-5)).toEqual(p.shots.slice(-5));
      expect(sig(withoutOpening(x))).toBe(sig(p));
      for (const s of x.shots) for (const k of s.path ?? []) { const pg = p.pages.find((q) => q.id === s.pageId)!; expect(k.cx - k.vw / 2).toBeGreaterThanOrEqual(-0.5); expect(k.cx + k.vw / 2).toBeLessThanOrEqual(pg.width + 0.5); }
      for (const o of OPENING_IDS) expect(sig(withoutOpening(withOpening(x, o)))).toBe(sig(p));
    }
  });
  it('première image trop courte pour être partagée : l’ouverture prend sa place, puis la rend intacte', () => {
    const q = staged(), cut = q.shots[0].duration - 0.9;
    const p: Project = { ...q, shots: q.shots.map((s, i) => (i === 0 ? { ...s, duration: 0.9 } : i === 1 ? { ...s, duration: s.duration + cut } : s)) };
    expect(openingsFor(p)).toContain('detail');
    const x = withOpening(p, 'detail');
    expect(x.shots).toHaveLength(p.shots.length); expect(len(x)).toBeCloseTo(len(p), 2); expect(x.shots[0].path).not.toEqual(p.shots[0].path);
    expect(sig(withoutOpening(x))).toBe(sig(p)); expect(sig(withoutOpening(withOpening(x, 'direct')))).toBe(sig(p));
  });
  it('la question est celle que pose la voix ; sans question, pas cette ouverture', () => {
    const p = staged(); expect(questionOf(p)).toBe('Entre la ville et ton ami, tu sauves qui ?');
    const asks = (t: string) => questionOf({ ...p, audio: [{ ...p.audio[0], words: t.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.25 })) }] });
    expect(asks('Et toi, entre ton monde et un autre, tu choisis lequel ?')).toBe('Entre ton monde et un autre, tu choisis lequel ?');
    expect(asks('Alors, tu choisis lequel ?')).toBeNull();
    const q = staged({ audio: edit().audio.map((a) => ({ ...a, words: a.words!.map((w) => ({ ...w, w: w.w.replace('?', '.') })) })) });
    expect(openingsFor(q)).not.toContain('question'); expect(withOpening(q, 'question').opening).toBe('direct');
  });
  it('changer de mise en scène garde l’ouverture, une seule fois ; le classique la retire', () => {
    const x = withOpening(staged(), 'detail'), kept: string[] = [];
    for (const id of STAGING_IDS) {
      const y = withoutLoopBack(withStagedFinish(x, id)), can = openingsFor(y).includes('detail'); // a very short first shot leaves no room for it
      expect(y.opening).toBe(can ? 'detail' : 'direct'); expect(y.shots.filter((s) => s.id.endsWith('_opn'))).toHaveLength(can ? 1 : 0);
      // a silence opened before a blow moves the voice with the pictures (engine/moments)
      expect(len(y) - said(y)).toBeCloseTo(len(x) - said(x), 1); if (can) kept.push(id);
    }
    expect(kept.length).toBeGreaterThan(0);
    expect(withoutStaging(x).shots.some((s) => s.id.endsWith('_opn'))).toBe(false);
  });
});

describe('les premiers mots sont ceux d’un personnage', () => {
  it('la vidéo s’ouvre sur sa case ; une ouverture choisie à la main reste', () => {
    const p = staged(), said: Project = { ...p, shots: p.shots.map((s, i) => (i ? s : { ...s, match: { ...s.match!, quote: true as const } })) };
    expect(openingFor(p)).not.toBe('direct'); expect(openingFor(said)).toBe('direct'); expect(openingFor(said, ['direct'])).not.toBe('direct');
    const x = withIdentity(said); expect([x.opening, x.autoOpening]).toEqual(['direct', 'direct']); expect(x.shots[0].id).toBe(said.shots[0].id);
    // the one Forge had chosen for an earlier edit gives way, not the user's
    expect(withIdentity({ ...said, opening: 'fin', autoOpening: 'fin' }).opening).toBe('direct'); expect(withIdentity({ ...said, opening: 'fin', autoOpening: 'direct' }).opening).toBe('fin');
    expect(withIdentity({ ...p, opening: 'fin' }).opening).toBe('fin');
  });
});

describe('couleur du comics', () => {
  const px = (list: [number, number, number, number][]) => { const a: number[] = []; for (const [n, r, g, b] of list) for (let i = 0; i < n; i++) a.push(r, g, b, 255); return a; };
  it('la couleur vive la plus présente, lisible ; rien pour un manga en noir et blanc', () => {
    const h = comicHues([px([[500, 240, 240, 235], [300, 20, 20, 25], [120, 30, 90, 200], [60, 210, 40, 30], [300, 225, 165, 120]])]);
    expect(hueGap(h[0], 219)).toBeLessThan(16); expect(h.some((q) => hueGap(q, 3) < 16)).toBe(true);
    expect(comicHues([px([[500, 250, 250, 250], [400, 20, 20, 20], [100, 128, 126, 124]])])).toEqual([]);
    expect(accentFrom([])).toBeNull();
    for (let q = 0; q < 360; q += 15) expect(hueGap(hueOf(vivid(q)), q)).toBeLessThan(4);
  });
  it('pas la couleur des deux dernières vidéos quand le comics en a une autre', () => {
    expect(hueGap(hueOf(accentFrom([210, 10])!), 210)).toBeLessThan(4);
    expect(hueGap(hueOf(accentFrom([210, 10], [205])!), 10)).toBeLessThan(4);
  });
});

describe('musique', () => {
  const sr = 8000;
  it('le silence du début et la fin éteinte sont laissés de côté, les boucles repartent du vrai début', () => {
    const x = new Float32Array(sr * 40).map((_, i) => (i < 4 * sr || i > 34 * sr ? 0 : 0.3) * Math.sin(i * 0.3));
    const u = usefulPart(x, sr); expect(u.from).toBeGreaterThan(3.5); expect(u.from).toBeLessThan(4.1); expect(u.to).toBeGreaterThan(33.9); expect(u.to).toBeLessThan(34.8);
    const c = musicClips(track('t', { duration: 40, ...u }), 70);
    expect(c.length).toBeGreaterThan(1); for (const q of c) { expect(q.offset).toBe(u.from); expect(q.offset + q.duration).toBeLessThanOrEqual(u.to + 0.01); }
    expect(c.at(-1)!.start + c.at(-1)!.duration).toBeCloseTo(70, 1);
    expect(musicClips(track('old'), 30)[0].offset).toBe(0);
  });
  it('exactement huit secondes de musique après un silence : le silence est quand même laissé de côté', () => {
    const sr = 48000, x = new Float32Array(sr * 10);
    for (let i = sr * 2; i < x.length; i++) x[i] = 0.4 * Math.sin(i * 0.03);
    expect(usefulPart(x, sr).from).toBeCloseTo(1.95, 2);
    // under eight seconds, the whole file is kept
    expect(usefulPart(x.slice(0, sr * 9), sr).from).toBe(0);
  });
  it('jamais la musique des dernières vidéos tant qu’il y en a une autre', () => {
    const all = [track('a'), track('b'), track('c', { mood: 'calme' })];
    expect(pickTrack(all, 'power', 50, 'epique')!.id).toBe('a');
    expect(pickTrack(all, 'power', 50, 'epique', ['m_a'])!.id).toBe('b');
    expect(pickTrack(all, 'power', 50, 'epique', ['m_b', 'm_a'])!.id).toBe('c');
    expect(pickTrack([all[0]], 'power', 50, 'epique', ['m_a'])!.id).toBe('a');
  });
  it('que des morceaux du même genre : le plus proche de l’ambiance du récit', () => {
    const all = [track('vif', { mood: 'energique', energy: 0.9, bpm: 128, dynamics: 5 }), track('large', { mood: 'energique', energy: 0.6, bpm: 94, dynamics: 9 }), track('sombre', { mood: 'energique', energy: 0.4, bpm: 84, dynamics: 2.5 })];
    const pick = (m: 'energique' | 'epique' | 'tension') => pickTrack(all, 'power', 50, m)!.id;
    expect([pick('energique'), pick('epique'), pick('tension')]).toEqual(['vif', 'large', 'sombre']);
  });
  it('la musique se tait avant les temps forts, puis revient ; rien sans musique', () => {
    const p = staged(); expect(withBreaths(p)).toBe(p);
    const x = withBreaths(withTrack(p)), hits = layoutShots(x).filter((t) => t.shot.sfx === 'impact' && t.start > 5).map((t) => t.start);
    const g = (t: number) => { const k = x.musicCurve!; const i = k.findIndex((q) => q[0] > t); if (i < 0) return k.at(-1)![1]; if (!i) return k[0][1]; const [a, b] = [k[i - 1], k[i]]; return a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]); };
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((t) => g(t - 0.3) < 0.1 && g(t + 0.2) > 0.5)).toBe(true);
    x.musicCurve!.slice(1).forEach((k, i) => expect(k[0]).toBeGreaterThanOrEqual(x.musicCurve![i][0]));
  });
});

describe('trop semblable', () => {
  it('la même recette est signalée, une autre non', () => {
    const a = withOpening(staged({ angle: 'voyage' }), 'detail'), b = { ...withOpening(staged({ angle: 'intime' }), 'question'), accent: '#2A7BFF' };
    expect(likeness(fingerprint(a, ''), fingerprint({ ...a, id: 'z' }, '')).score).toBeGreaterThan(0.85);
    const c = likeness(fingerprint(withTrack(a, 'x'), ''), fingerprint(withTrack({ ...b, id: 'z', subtitleStyle: { ...b.subtitleStyle, anim: 'words' } }, 'y'), ''));
    expect(c.score).toBeLessThan(TOO_CLOSE); expect(c.same).not.toContain('opening');
    expect(closest(fingerprint(a, ''), [fingerprint(a, '')])).toBeNull();
  });
  it('douze vidéos de suite sur le même récit : aucune n’est trop semblable à la précédente', () => {
    const scores: number[] = [];
    for (let i = 0; i < 12; i++) {
      const p = withIdentity(staged({ id: 'v' + i, name: 'vidéo ' + i, angle: angleFor({ ...edit(), id: 'v' + i }) }));
      const n = closest(fingerprint(p, ''), pastVideos()); if (n) scores.push(n.score);
      expect(p.opening).toBeDefined(); expect(pastVideos()[0]?.opening).not.toBe(p.opening);
      noteAngle(p); noteVideo(p); noteVideo(p);
    }
    expect(pastVideos()).toHaveLength(12);
    expect(Math.max(...scores)).toBeLessThan(TOO_CLOSE);
  });
  it('« Rendre différent » change ce qui est pareil et garde la voix et la durée', async () => {
    const old = { ...withOpening(staged({ angle: 'voyage' }), 'detail'), id: 'old', name: 'avant' }; noteVideo(old);
    const p = withOpening(staged({ angle: 'voyage' }), 'detail'), n = tooClose(p)!;
    expect(n.like.name).toBe('avant');
    const x = await makeDifferent(p);
    expect(x.opening).not.toBe('detail'); expect(x.angle).not.toBe('voyage'); expect(x.audio).toEqual(p.audio); expect(len(x)).toBeCloseTo(len(p), 1);
    expect(tooClose(x)).toBeNull();
    expect(openingFor(x, ['detail'])).not.toBe('detail');
  });
});

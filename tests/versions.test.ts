import { describe, expect, it } from 'vitest';
import { adviseTakes, canTake, handSet, makeTake, mixTakes, partsOf, TAKE_IDS, type TakeId } from '../src/engine/cuts';
import { epicMoments } from '../src/engine/epic';
import { subjectOf } from '../src/engine/subject';
import { bedsOf, PLACE_IDS, placeOf, placeSound } from '../src/engine/ambience';
import { noiseBlock, volumeFrame } from '../src/engine/volume';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { captionPlaces } from '../src/engine/render';
import { validateProject } from '../src/engine/validate';
import { withStagedFinish } from '../src/engine/staging';
import { withSubject } from '../src/lib/stagingChoice';
import { noteTakes, takesTaste } from '../src/lib/takes';
import { edit, say } from './stagedEdit';
import type { Project } from '../src/types';

const spoken = (text: string): Project => { const p = edit(), words = say(text), T = words[words.length - 1].e + 0.8; return { ...p, audio: [{ ...p.audio[0], duration: T, sourceDuration: T, words }] }; };
const three = (p: Project) => Object.fromEntries(TAKE_IDS.map((t) => [t, makeTake(p, t)])) as Record<TakeId, Project>;

describe('trois versions du même récit', () => {
  const p = withStagedFinish(edit(), 'cinema'), parts = partsOf(p), T = three(p);
  it('les passages couvrent toute la vidéo et ne commencent qu’à un début de phrase', () => {
    expect(canTake(p)).toBe(true);
    expect(parts.length).toBeGreaterThan(2);
    expect(parts[0].s).toBe(0); expect(parts.at(-1)!.e).toBeCloseTo(videoDuration(p), 2);
    parts.slice(1).forEach((q, i) => expect(q.s).toBe(parts[i].e));
  });
  it('trois montages vraiment différents, de la même durée', () => {
    const n = TAKE_IDS.map((t) => T[t].shots.length);
    expect(n[1]).toBeGreaterThan(n[0]);
    for (const t of TAKE_IDS) expect(videoDuration(T[t])).toBeCloseTo(videoDuration(p), 1);
    expect(new Set(TAKE_IDS.map((t) => T[t].shots.map((s) => s.stage?.treat).join())).size).toBe(3);
  });
  it('mélanger garde la durée, des plans uniques, et chaque passage vient de la version choisie', () => {
    for (const pick of [parts.map((_, i) => TAKE_IDS[i % 3]), parts.map((_, i) => TAKE_IDS[(i + 1) % 3]), adviseTakes(p)]) {
      const x = mixTakes(T, parts, pick), ts = layoutShots(x);
      expect(videoDuration(x)).toBeCloseTo(videoDuration(p), 2);
      expect(new Set(x.shots.map((s) => s.id)).size).toBe(x.shots.length);
      expect(new Set((x.fx ?? []).map((f) => f.id)).size).toBe(x.fx.length);
      expect(new Set((x.overlays ?? []).map((o) => o.id)).size).toBe((x.overlays ?? []).length);
      expect(x.shots.every((s) => s.duration > 0.1)).toBe(true);
      expect(validateProject(x).project.shots.length).toBe(x.shots.length);
      parts.forEach((q, i) => {
        const mid = (q.s + q.e) / 2, at = (y: Project) => layoutShots(y).find((t) => mid >= t.start && mid < t.end)!.shot;
        expect(at(x).stage?.treat).toBe(at(T[pick[i]]).stage?.treat);
      });
      expect(ts[0].start).toBe(0);
      expect(x.audio).toEqual(T[pick[0]].audio);
    }
  });
  it('un montage mélangé se compare et se mélange encore', () => {
    const x = mixTakes(T, parts, parts.map((_, i) => TAKE_IDS[i % 3])), again = partsOf(x), y = mixTakes(three(x), again, again.map((_, i) => TAKE_IDS[(i + 2) % 3]));
    expect(again).toHaveLength(parts.length);
    expect(videoDuration(y)).toBeCloseTo(videoDuration(p), 1);
  });
  it('Forge conseille plus d’une version, et penche vers ce qui a été gardé avant', () => {
    const free = adviseTakes(p);
    expect(new Set(free).size).toBeGreaterThan(1);
    const n = (l: TakeId[]) => l.filter((t) => t === 'calme').length;
    expect(n(adviseTakes(p, { calme: 1, nerveuse: -0.5, spectaculaire: -0.5 }))).toBeGreaterThan(n(free));
  });
  it('les goûts : rien appris d’un conseil accepté tel quel, une vidéo compte une fois', () => {
    const m = new Map<string, string>();
    globalThis.localStorage = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } as unknown as Storage;
    noteTakes('a', ['calme'], ['calme']); expect(takesTaste()).toEqual({});
    noteTakes('a', ['calme', 'calme'], ['nerveuse', 'calme']); noteTakes('a', ['calme', 'calme'], ['nerveuse', 'calme']);
    const t = takesTaste(); expect(t.calme!).toBeGreaterThan(0); expect(t.nerveuse!).toBeLessThan(0);
    expect(takesTaste('a')).toEqual({});
  });
});

describe('le sujet de la vidéo', () => {
  const says: [string, string][] = [
    ['recit', 'Soudain il attaque la ville. Puis il découvre son ennemi. Alors tout explose. Elle meurt dans ses bras.'],
    ['explication', 'Le multivers est un concept simple. Concrètement chaque choix crée un monde. Par exemple tu tournes à gauche. Autrement dit il existe un autre toi. Cela signifie que tout arrive.'],
    ['theorie', 'Et si tout était faux ? Selon moi il ment depuis le début. La preuve est dans cette case. Un autre indice le confirme. Cette théorie explique la fin.'],
    ['portrait', 'Elle est née sur une île. Son père la rejette. Orpheline à dix ans, elle devient voleuse. Ses pouvoirs apparaissent tard.'],
  ];
  it.each(says)('%s reconnu', (id, text) => { expect(subjectOf(spoken(text))).toBe(id); });
  it('l’histoire d’exemple est un récit ; le choix à la main gagne', () => {
    expect(subjectOf(edit())).toBe('recit'); expect(subjectOf({ ...edit(), subject: 'theorie' })).toBe('theorie');
  });
  it('un concept expliqué est monté plus posément que la même voix en récit', () => {
    const a = withStagedFinish(edit(), 'cinema'), b = withSubject(a, 'explication');
    expect(b.shots.length).toBeLessThan(a.shots.length);
    const hits = (x: Project) => x.shots.filter((s) => s.sfx === 'impact').length;
    expect(hits(b)).toBeLessThanOrEqual(hits(a));
    expect(b.fx.filter((f) => f.id.startsWith('epic_')).length).toBeLessThanOrEqual(1);
    expect(videoDuration(b)).toBeCloseTo(videoDuration(a), 1);
  });
});

describe('grands effets', () => {
  it('sur le mot qui les appelle, trois au plus, espacés ; aucun sans mot fort', () => {
    const p = withStagedFinish(edit(), 'cinema'), fx = p.fx.filter((f) => f.id.startsWith('epic_')), words = p.audio[0].words!;
    expect(fx.length).toBeGreaterThan(0);
    for (const f of fx) expect(words.some((w) => Math.abs(w.s - f.start) < 0.01 && /explos|détrui|percut/.test(w.w))).toBe(true);
    const long = withStagedFinish(spoken(Array.from({ length: 30 }, () => 'La tour explose et la foule regarde en silence.').join(' ')), 'cinema'), many = epicMoments(long);
    expect(many.length).toBeLessThanOrEqual(3);
    many.slice(1).forEach((m, i) => expect(m.start - many[i].start).toBeGreaterThanOrEqual(12));
    expect(epicMoments(spoken('Elle marche. Il parle doucement.'))).toEqual([]);
    expect(withStagedFinish(edit(), 'pose').fx.some((f) => f.id.startsWith('epic_'))).toBe(false);
  });
  it('sans carte graphique ni page : pas d’erreur, le dessin plat prend le relais', () => {
    expect(volumeFrame(1080, 1920, { kind: 'blast', x: 0.5, y: 0.5, size: 0.7, t: 0.5, dur: 2, seed: 3, color: '#ff7a1e' }, 'all')).toBeNull();
    const n = noiseBlock(16); expect(n).toHaveLength(16 ** 3 * 2); expect(noiseBlock(16)).toEqual(n);
  });
});

describe('ambiances de lieu', () => {
  it('le lieu vient de la phrase, pas d’une tournure', () => {
    expect(placeOf('La foule hurle son nom.')).toBe('foule'); expect(placeOf('Au sommet de la montagne, il attend.')).toBe('vent');
    expect(placeOf('Une pluie de coups s’abat.')).toBeNull(); expect(placeOf('Il marche vers elle.')).toBeNull(); expect(placeOf('Elle ment.')).toBeNull();
  });
  it('jamais deux à la fois, jamais dans une vidéo qui n’en demande pas', () => {
    const p = { ...edit(), ambience: { on: true } }, b = bedsOf(p);
    expect(b.length).toBeGreaterThan(0);
    b.slice(1).forEach((x, i) => expect(x.start).toBeGreaterThanOrEqual(b[i].end - 0.5));
    expect(bedsOf(edit())).toEqual([]);
    expect(b.at(-1)!.end).toBeLessThanOrEqual(videoDuration(p));
  });
  it.each(PLACE_IDS)('« %s » : niveau régulier, sans saturation, boucle sans clic, toujours le même', (id) => {
    const sr = 12000, x = placeSound(id, 0, sr);
    expect(placeSound(id, 0, sr)).toEqual(x);
    let e = 0, pk = 0, step = 0; for (let i = 0; i < x.length; i++) { e += x[i] ** 2; pk = Math.max(pk, Math.abs(x[i])); if (i) step = Math.max(step, Math.abs(x[i] - x[i - 1])); }
    const rms = Math.sqrt(e / x.length);
    expect(rms).toBeGreaterThan(0.02); expect(rms).toBeLessThan(0.101); expect(pk).toBeLessThanOrEqual(0.801);
    expect(Math.abs(x[0] - x[x.length - 1])).toBeLessThanOrEqual(step);
  });
});

describe('réglé à la main, et le titre d’ouverture', () => {
  const p = withStagedFinish(edit(), 'cinema');
  it('un montage réglé plan par plan n’est pas proposé en trois versions identiques', () => {
    const byHand = { ...p, shots: p.shots.map((s) => ({ ...s, auto: undefined, stage: undefined })) };
    expect(canTake(byHand)).toBe(false);
    expect(partsOf(p).some((q) => handSet(p, q))).toBe(false);
    const q = partsOf(p)[0], half = { ...p, shots: layoutShots(p).map((t) => (t.start < q.e - 0.05 ? { ...t.shot, auto: undefined } : t.shot)) };
    expect(canTake(half)).toBe(true); expect(handSet(half, partsOf(half)[0])).toBe(true);
  });
  it('les sous-titres ne passent pas sur le titre d’ouverture', () => {
    const subtitles = [{ s: 0.2, e: 1.8, text: 'que tout commence', words: [{ w: 'que', s: 0.2, e: 0.6 }, { w: 'tout', s: 0.7, e: 1.1 }, { w: 'commence', s: 1.2, e: 1.8 }] }];
    const x = { ...p, subtitles, subtitleStyle: { ...p.subtitleStyle, mode: 'vivant' as const, y: 0.3, fixed: undefined } };
    const hook = { id: 'opn_question', kind: 'hook' as const, start: 0, duration: 2.5, text: 'Tu choisis lequel ?' };
    const y = (q: Project) => captionPlaces(q).at(1)!.y;
    expect(Math.abs(y({ ...x, fx: [hook] }) - 0.3)).toBeGreaterThan(0.08);
  });
});

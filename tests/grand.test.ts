import { describe, expect, it } from 'vitest';
import { looksSimple, ruled } from '../src/engine/alternate';
import { evalPath } from '../src/engine/camerapath';
import { blastAt, brightest, grandAsked, grandGap, grandsFor, GRAND_FR, isGrand, joltAt, lightOf, litUp, sober, withoutGrands, type GrandAct } from '../src/engine/grand';
import { fillGrand, GRAND_SOUND, type GrandSound } from '../src/engine/grandSound';
import { narration } from '../src/engine/narration';
import { sfxEvents } from '../src/engine/sfx';
import { phraseStarts, stagePlan } from '../src/engine/soundStage';
import { withFormat, withGrandAt, withGrands, withMomentAt, withStagedFinish } from '../src/engine/staging';
import { layoutShots, videoDuration } from '../src/engine/timeline';
import { withVoiceSpeed } from '../src/engine/voiceSpeed';
import type { Project, Shot } from '../src/types';
import { edit } from './stagedEdit';

const faces = (p: Project): Project => ({ ...p, pages: p.pages.map((g) => ({ ...g, faces: g.panels!.map((r) => { const h = Math.min(r.h * 0.3, 320), w = h * 0.8; return { x: r.x + r.w * 0.55 - w / 2, y: r.y + r.h * 0.2, w, h, score: 1 }; }) })) as Project['pages'] });
const made = withStagedFinish({ ...faces(edit()), id: 'grand', effects: 'simple' }, 'cases'), plain = withoutGrands(made);
/** what a shot holds, whatever the order its fields were written in; a field left empty is no field */
const as = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).filter(([, y]) => y !== undefined).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const bigs = (p: Project) => layoutShots(p).filter((t) => isGrand(t.shot));
const say = (p: Project, i: number, text: string): Project => {
  const t = layoutShots(p)[i], a = p.audio.find((x) => x.kind === 'voice')!, kept = a.words!.filter((w) => a.start + w.e - a.offset < t.start || a.start + w.s - a.offset > t.end), list = text.split(' '), step = (t.end - t.start - 0.4) / list.length;
  const words = [...kept, ...list.map((w, k) => ({ w, s: a.offset + t.start - a.start + 0.1 + k * step, e: a.offset + t.start - a.start + 0.05 + (k + 1) * step }))].sort((x, y) => x.s - y.s);
  return { ...p, audio: p.audio.map((x) => (x === a ? { ...a, words } : x)) };
};

describe('les grands moments : rares, et là où l’histoire les demande', () => {
  it('peu nombreux, bien séparés, chacun dit pourquoi', () => {
    const l = bigs(made), total = videoDuration(made); expect(l.length).toBeGreaterThan(0); expect(l.length).toBeLessThanOrEqual(grandsFor(total));
    for (let i = 1; i < l.length; i++) expect(l[i].start - l[i - 1].start).toBeGreaterThanOrEqual(grandGap(total));
    for (const t of l) { expect(t.shot.why).toMatch(/grand moment/); expect(t.shot.stage!.moment!.at!).toBeLessThanOrEqual(t.shot.duration - 0.79); expect(t.shot.stage!.full).toBe(true); }
    expect(looksSimple(made)).toBe(true);
    expect([grandsFor(8), grandsFor(20), grandsFor(60), grandsFor(180), grandsFor(600)]).toEqual([1, 2, 4, 8, 14]);
  });
  it('refait, il donne la même chose ; retiré, le montage est exactement celui d’avant', () => {
    expect(as(withGrands(made).shots)).toBe(as(made.shots)); expect(plain.shots.some(isGrand)).toBe(false); expect(as(withGrands(plain).shots)).toBe(as(made.shots));
    expect(as(withoutGrands(withGrands(plain)).shots)).toBe(as(plain.shots)); expect(as(withGrands({ ...made, grands: false }).shots)).toBe(as(plain.shots));
  });
  it('un montage fait avant eux garde ce qu’il a', () => { const old = { ...plain, grands: undefined }; expect(withGrands(old).shots.some(isGrand)).toBe(false); });
  it.each([['et soudain toute la planète explose sous leurs yeux', 'explose'], ['il frappe de toutes ses forces le géant', 'coup'], ['et là devant nous il arrive enfin en personne', 'arrive']] as [string, GrandAct][])('« %s » : %s, sur le mot', (text, act) => {
    const word = /explose|frappe|arrive/.exec(text)![0]; let hit = 0;
    for (let i = 2; i < plain.shots.length - 1 && !hit; i++) { if (plain.shots[i].duration < 2.2) continue; const p = say(plain, i, text), t = layoutShots(p)[i], q = grandAsked(p, t.start, t.shot, narration(p).sentences.flatMap((s) => s.words)); if (q.act !== act) continue; const w = narration(p).sentences.flatMap((s) => s.words).find((x) => x.w === word && x.s >= t.start - 0.05)!; expect(q.at).toBeCloseTo(w.s - t.start, 2); hit = 1; }
    expect(hit).toBe(1);
  });
});

describe('à la main', () => {
  const i = plain.shots.findIndex((s, k) => k > 1 && s.duration >= 2 && withGrandAt(plain, s.id)), id = plain.shots[i]?.id;
  it('posé, changé, enlevé : rien d’autre ne bouge, et Forge n’en remet pas là', () => {
    expect(i).toBeGreaterThan(1); const x = withMomentAt(made, id, 'grand')!, s = x.shots.find((q) => q.id === id)!; expect(s.stage!.moment).toMatchObject({ kind: 'grand', own: true });
    const y = withGrandAt(x, id, { act: 'coup', at: 0.7, lightAt: { x: 10, y: 20 } })!, m = y.shots.find((q) => q.id === id)!.stage!.moment!; expect(m).toMatchObject({ act: 'coup', at: 0.7, own: true, lightAt: { x: 10, y: 20 } }); expect(withGrandAt(y, id, { lightAt: null })!.shots.find((q) => q.id === id)!.stage!.moment!.lightAt).toBeUndefined();
    // a new choice of Forge leaves it alone
    expect(as(withGrands(y).shots.find((q) => q.id === id))).toBe(as(y.shots.find((q) => q.id === id)));
    const gone = withMomentAt(y, id, null)!, back = gone.shots.find((q) => q.id === id)!; expect(back.path).toEqual(plain.shots[i].path); expect(back.stage?.mix).toEqual(plain.shots[i].stage?.mix); expect(isGrand(withGrands(gone).shots.find((q) => q.id === id)!)).toBe(false);
  });
  it('dans l’autre format, il reste au même mot et la caméra est refaite', () => {
    const x = withGrandAt(plain, id, { act: 'coup', at: 0.8 })!, wide = withFormat({ ...x, grands: true }, '16:9'), s = wide.shots.find((q) => q.id === id)!; expect(s.stage!.moment).toMatchObject({ act: 'coup', at: 0.8, own: true });
    const home = withFormat(wide, '9:16').shots.find((q) => q.id === id)!; expect(home.stage!.moment).toMatchObject({ act: 'coup', at: 0.8, own: true });
  });
  it('la voix accélérée : tout reste sur le mot, et le plan rendu aussi', () => {
    const src = made.audio.find((a) => a.kind === 'voice')!.mediaId, fast = withVoiceSpeed(made, 1.25, new Map([[src, 'vite']])); expect(bigs(fast)).toHaveLength(bigs(made).length);
    bigs(made).forEach((t, k) => { const a = t.shot.stage!, b = bigs(fast)[k].shot.stage!; expect(b.moment!.at).toBeCloseTo(a.moment!.at! / 1.25, 2); if (a.mix!.opensAt !== undefined) expect(b.mix!.opensAt).toBeCloseTo(a.mix!.opensAt / 1.25, 2); });
  });
  it('la caméra va à la vitesse de l’action, sans sortir du dessin', () => {
    for (const act of Object.keys(GRAND_FR) as GrandAct[]) { const s = withGrandAt(plain, id, { act, at: 0.7 })!.shots.find((q) => q.id === id)!, g = plain.pages.find((q) => q.id === s.pageId)!; expect(ruled(s) || !!s.stage!.mix!.own).toBe(true); for (let k = 0.7 / s.duration + 0.2; k <= 1; k += 0.05) { const v = evalPath(s.path!, k), h = v.vw / (9 / 16); expect(v.cx - v.vw / 2).toBeGreaterThan(-2); expect(v.cx + v.vw / 2).toBeLessThan(g.width + 2); expect(v.cy - h / 2).toBeGreaterThan(-2); expect(v.cy + h / 2).toBeLessThan(g.height + 2); } }
  });
  it('après un final, le plan suivant du même dessin repart de là où il finit, puis retrouve sa caméra', () => {
    const a = plain.shots[i], b: Shot = { ...a, id: 'suite', transition: 'cut', transitionDur: 0 }, large = withGrandAt(plain, id, { act: 'coup', at: 0.6 })!.shots.find((q) => q.id === id)!, next: Shot = { ...b, path: large.path, stage: { ...b.stage!, full: true, mix: { ...large.stage!.mix!, own: undefined, screen: 'stays', cam: large.stage!.mix!.cam } } };
    const p = { ...plain, shots: [...plain.shots.slice(0, i + 1), next, ...plain.shots.slice(i + 1)] }, x = withGrandAt(p, id, { act: 'final', at: 0.8 })!, f = x.shots.find((q) => q.id === 'suite')!; expect(evalPath(f.path!, 0).vw).toBeCloseTo(evalPath(x.shots[i].path!, 1).vw, 0);
    expect(withMomentAt(x, id, null)!.shots.find((q) => q.id === 'suite')!.path).toEqual(next.path);
  });
});

describe('ce qu’on voit', () => {
  it('tout part sur le mot : avant, la lumière monte ; après, elle retombe', () => {
    for (const act of Object.keys(GRAND_FR) as GrandAct[]) { const a = blastAt(act, -0.6), b = blastAt(act, -0.05), c = blastAt(act, 0), d = blastAt(act, 0.3), e = blastAt(act, 2); expect(a.glow).toBeLessThan(b.glow); expect(b.glow).toBeLessThan(c.glow); expect(c.glow).toBeGreaterThan(d.glow); expect(e.glow).toBeLessThan(d.glow); expect([a.flash, b.flash, a.shards, b.shards]).toEqual([0, 0, 0, 0]); expect(d.flash).toBeLessThan(0.05); expect(e.shake).toBeLessThan(0.02); }
    expect(joltAt(0, 1, 0.3)).toEqual([0, 0, 0]); for (let t = 0; t < 1; t += 0.03) for (const v of joltAt(1, t, 0.3)) expect(Math.abs(v)).toBeLessThan(0.03);
  });
  it('la lumière ne vient jamais d’une bulle', () => {
    const n = 32, words = [{ x: 0.1, y: 0.12, w: 0.4, h: 0.2 }], inside = (x: number, y: number) => x > 0.1 && x < 0.5 && y > 0.12 && y < 0.32, make = (lamp: boolean) => { const d = new Float32Array(n * n * 4); for (let i = 0; i < n * n; i++) { const x = ((i % n) + 0.5) / n, y = (Math.floor(i / n) + 0.5) / n; d.fill(inside(x, y) ? 255 : lamp && Math.hypot(x - 0.8, y - 0.5) < 0.08 ? 200 : 30, i * 4, i * 4 + 3); } return d; };
    const dark = brightest(make(false), n, words), lamp = brightest(make(true), n, words); expect(inside(brightest(make(false), n).x, brightest(make(false), n).y)).toBe(true); expect(inside(dark.x, dark.y)).toBe(false); expect(dark.x).toBeGreaterThan(0.6); expect(Math.hypot(lamp.x - 0.8, lamp.y - 0.5)).toBeLessThan(0.1);
  });
  it('la lumière est au cœur du feu, pas dans le ciel pâle au-dessus', () => {
    const n = 32, d = new Float32Array(n * n * 4); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const heart = Math.hypot(x - 16, y - 13) < 3; d.fill(heart ? 252 : y < 7 ? 215 : 70, (y * n + x) * 4, (y * n + x) * 4 + 3); }
    const q = brightest(d, n); expect(Math.abs(q.x - 0.5)).toBeLessThan(0.08); expect(Math.abs(q.y - 0.42)).toBeLessThan(0.09); expect(lightOf('explose', undefined, null, { x: 0.99, y: 0 }, [0.2, 0.1, 0.8, 0.9]).x).toBeLessThan(0.8); expect(lightOf('coup', undefined, { x: 0.4, y: 0.5 }, q, [0, 0, 1, 1])).toEqual({ x: 0.4, y: 0.5 });
  });
});

describe('le dessin seul : ni éclat de lumière ni bruit tant qu’on ne les demande pas', () => {
  it('un récit simple n’a ni bruitage ni ambiance ; refait, il garde ce que l’utilisateur a choisi depuis', () => {
    expect(made.autoSfx!.on).toBe(false); expect(made.ambience).toEqual({ on: false }); expect(sfxEvents(made)).toEqual([]);
    const asked = withStagedFinish({ ...made, autoSfx: { ...made.autoSfx!, on: true }, ambience: { on: true } }, 'cases'); expect(asked.autoSfx!.on).toBe(true); expect(asked.ambience).toEqual({ on: true });
    const rich = withStagedFinish({ ...faces(edit()), id: 'grand', effects: 'riches' }, 'cases'); expect(rich.autoSfx!.on).toBe(true); expect(rich.ambience).toEqual({ on: true });
  });
  it('rien n’est posé sur le dessin, sauf si la lumière est demandée', () => {
    expect(litUp(made)).toBe(false); expect(litUp({ ...made, grandLight: true })).toBe(true); expect(litUp({ ...made, effects: 'riches' })).toBe(true);
    for (const act of Object.keys(GRAND_FR) as GrandAct[]) for (const u of [-0.5, 0, 0.1, 0.6, 2]) { const b = blastAt(act, u), q = sober(b); expect([q.flash, q.glow, q.rays, q.dark, q.sil, q.rings, q.ring, q.shards, q.embers]).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0]); expect(q.near).toBe(b.near); expect(q.wind).toBe(b.wind); }
    for (const t of bigs(made)) expect(t.shot.why).not.toMatch(/lumière|éclate/);
  });
  it('la case se voit presque entière : jamais un seul personnage pris dans une grande image', () => {
    for (const t of layoutShots(made)) { const s = t.shot, r = s.rect; if (!s.path || !s.stage?.plain || !s.stage.mix?.screen || s.stage.mix.screen === 'first' || s.stage.mix.screen === 'stays') continue; const w = Math.min(r.w, r.h * 0.5625); expect((w * w) / 0.5625 / (r.w * r.h)).toBeGreaterThan(0.3); }
  });
});

describe('ce qu’on entend', () => {
  const heard: Project = { ...made, autoSfx: { on: true, volume: 0.45, perMin: 3 } };
  it('la musique se tait juste avant, le coup est sur le mot, rien ne monte avant une phrase', () => {
    const plan = stagePlan(heard), starts = phraseStarts(heard); for (const t of bigs(heard)) {
      const at = t.start + t.shot.stage!.moment!.at!; expect(plan.dips.some(([a, b]) => a < at - 0.2 && Math.abs(b - at) < 0.01) || at < 0.3).toBe(true); expect(plan.events.some((e) => ['eclat', 'choc', 'lueur'].includes(e.kind) && Math.abs(e.t - at) < 0.01)).toBe(true); expect(sfxEvents(heard).some((e) => Math.abs(e.t - at) < 0.02 && (e.kind === 'impact' || e.kind === 'boom'))).toBe(true);
    }
    for (const e of plan.events.filter((q) => q.kind === 'charge')) expect(starts.some((s) => s > e.t + 0.15 && s < e.t + 1.14)).toBe(false);
  });
  it.each(Object.keys(GRAND_SOUND) as GrandSound[])('« %s » : jamais saturé, fini sans claquement, et un téléphone le joue', (k) => {
    const sr = 24000, n = Math.round(GRAND_SOUND[k] * sr), l = new Float32Array(n), r = new Float32Array(n), l2 = new Float32Array(n); fillGrand(k, l, r, sr); fillGrand(k, l2, new Float32Array(n), sr); expect(l2).toEqual(l);
    let top = 0, all = 0, high = 0, y = 0; const a = Math.exp((-2 * Math.PI * 150) / sr); for (let i = 0; i < n; i++) { top = Math.max(top, Math.abs(l[i]), Math.abs(r[i])); y = l[i] + (y - l[i]) * a; all += l[i] ** 2; high += (l[i] - y) ** 2; } expect(top).toBeLessThan(0.95); expect(top).toBeGreaterThan(0.4); expect(Math.abs(l[n - 1])).toBeLessThan(0.003); expect(high / all).toBeGreaterThan(0.25);
  });
});

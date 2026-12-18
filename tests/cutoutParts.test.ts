import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { RECALL, splitInTwo, splitPoint } from '../src/engine/parts';
import { applyTwinLooks, makeTwin, picturesBySentence } from '../src/engine/twin';
import type { CutoutPlan, Project, Shot } from '../src/types';

/* the rows the renderer draws at local time `local` of shot i (same rules as drawCutout in engine/render) */
function rowsAt(p: Project, i: number, local: number): number[] {
  const shot = p.shots[i], plan = shot.cutout!, prev = p.shots[i - 1];
  const first = !(prev && prev.pageId === shot.pageId && prev.cutout && JSON.stringify(prev.cutout.rows) === JSON.stringify(plan.rows));
  const beats = plan.beats?.length ? plan.beats : null;
  const up = plan.kind === 'pile' ? (plan.upto ?? Infinity) : 0;
  const prevUp = first ? (plan.from ?? (beats || plan.slam ? -1 : Infinity)) : (prev!.cutout!.upto ?? Infinity);
  const arrive = (r: number) => (r > prevUp && beats ? beats[Math.max(0, Math.min(beats.length - 1, r - prevUp - 1))] * shot.duration : 0);
  const out: number[] = [];
  for (let r = 0; r < plan.rows.length; r++) if (r <= up && !(r > prevUp && local < arrive(r))) out.push(r);
  return out;
}
/* rows on screen at time t of a project (null: no cut-out shot there) */
function rowsOf(p: Project, t: number): number[] | null {
  let s0 = 0;
  for (let i = 0; i < p.shots.length; i++) {
    const d = p.shots[i].duration;
    if (t < s0 + d) return p.shots[i].cutout ? rowsAt(p, i, t - s0) : null;
    s0 += d;
  }
  return null;
}

const row = (k: number) => [[0.05, k * 0.2, 0.9, 0.18]];
const STACK: number[][][] = [0, 1, 2, 3, 4].map(row);

/* 2 minutes, 24 sentences of 5 s; shots 10–12 show one stack of 5 rows arriving with the voice */
function stackEdit(): Project {
  const p = newProject();
  p.name = 'Galactus'; p.lang = 'en';
  const S = (i: number) => (i === 11 ? 'What could stop a god?' : i === 12 ? 'But five heroes had a plan.' : `Sentence number ${i} tells the story.`);
  p.script = Array.from({ length: 24 }, (_, i) => S(i)).join(' ');
  p.subtitles = Array.from({ length: 24 }, (_, i) => {
    const ws = S(i).split(' '), s0 = i * 5;
    return { s: s0, e: s0 + ws.length * 0.6, text: S(i), words: ws.map((w, k) => ({ w, s: s0 + k * 0.6, e: s0 + (k + 1) * 0.6 - 0.05 })) };
  });
  p.pages = [{ id: 'pg', name: 'p1', kind: 'story' } as never];
  p.shots = Array.from({ length: 24 }, (_, i) => newShot(p, { pageId: 'pg', duration: 5, rect: { x: (i % 4) * 0.25, y: Math.floor(i / 4) * 0.16, w: 0.24, h: 0.15 } }));
  const a: CutoutPlan = { kind: 'pile', rows: STACK, upto: 1, beats: [0, 0.5], slam: true, focus: 1 };
  const b: CutoutPlan = { kind: 'pile', rows: STACK, upto: 4, beats: [0.1, 0.5, 0.9], focus: 3 };
  p.shots[10] = { ...p.shots[10], cutout: a };
  p.shots[11] = { ...p.shots[11], cutout: b };
  p.shots[12] = { ...p.shots[12], cutout: b };   // the same plan held over the next sentence
  p.audio = [{ id: 'v', kind: 'voice', name: 'voix', mediaId: 'mv', start: 0, offset: 0, duration: 120, sourceDuration: 120, volume: 1, fadeIn: 0.01, fadeOut: 0.02 }];
  return p;
}

describe('Deux parties avec des cases découpées', () => {
  it('chaque rangée arrive au même moment de la voix que dans la vidéo entière', () => {
    const p = stackEdit(), sp = splitPoint(p)!;
    expect(sp.t).toBeGreaterThan(55); expect(sp.t).toBeLessThan(60);   // inside the stack shot
    const [one, two] = splitInTwo(p, sp.t);
    for (let t = 50.013; t < 65; t += 0.05) {
      const want = rowsOf(p, t);
      // a row that would land in the last 0.15 s of part 1 waits for part 2
      if (t < sp.t) { if (t < sp.t - 0.2) expect(rowsOf(one, t), `partie 1 à ${t.toFixed(2)} s`).toEqual(want); }
      else expect(rowsOf(two, t - sp.t + RECALL), `partie 2 à ${t.toFixed(2)} s`).toEqual(want);
    }
  });
  it('partie 2 : les cases déjà montrées sont là dès l’ouverture, seule la suivante arrive (pas de nouveau choc sur les anciennes)', () => {
    const p = stackEdit(), sp = splitPoint(p)!;
    const [one, two] = splitInTwo(p, sp.t);
    // part 2 opens on the last picture of part 1 (the stack as it was), then goes on
    expect(two.shots[0].why).toContain('rappel');
    expect(rowsOf(two, 0.1)).toEqual([0, 1, 2, 3]);
    const cut = two.shots[1].cutout!;
    expect(cut.from).toBe(3);
    expect(cut.upto).toBe(4);
    expect(cut.beats).toHaveLength(1);
    expect(rowsOf(two, RECALL)).toEqual([0, 1, 2, 3]);
    // part 1 stops before the row still to come
    const last = one.shots[one.shots.length - 1].cutout!;
    expect(last.upto).toBe(3);
    expect(last.beats!.length).toBe(2);
    // the plan held on the next shot follows (the slow push and the stack go on without a jump)
    expect(two.shots[2].cutout).toEqual(cut);
    // nothing changed in the project given
    expect(p.shots[11].cutout!.upto).toBe(4);
    expect(p.shots[11].cutout!.from).toBeUndefined();
  });
  it('coupe entre deux plans d’une même pile : la partie 2 ne refait pas arriver les premières rangées', () => {
    const p = stackEdit();
    const [, two] = splitInTwo(p, 55, { recall: false });   // exactly at the start of shot 11 (rows 0–1 already shown by shot 10)
    expect(rowsOf(two, 0)).toEqual([0, 1]);
    expect(rowsOf(two, 0.6)).toEqual([0, 1, 2]);
  });
  it('ouverture « slam » coupée au milieu : les cases restantes gardent leur choc, les autres sont déjà posées', () => {
    const p = stackEdit();
    const [one, two] = splitInTwo(p, 52, { recall: false });   // inside shot 10: row 0 at 50 s, row 1 at 52.5 s
    expect(one.shots[one.shots.length - 1].cutout!.upto).toBe(0);
    const c = two.shots[0].cutout!;
    expect(c.from).toBe(0);
    expect(c.slam).toBe(true);
    expect(rowsOf(two, 0)).toEqual([0]);
    expect(rowsOf(two, 0.55)).toEqual([0, 1]);
  });
});

describe('Version FR/EN avec des cases découpées', () => {
  it('chaque phrase garde ses plans découpés, dans l’ordre, avec la même pile', () => {
    const p = stackEdit();
    const picks = picturesBySentence(p);
    expect(picks[10]!.cuts!.map((c) => c.cutout.upto)).toEqual([1]);
    expect(picks[11]!.cuts!.map((c) => c.cutout.upto)).toEqual([4]);
    const fr = makeTwin(p, Array.from({ length: 24 }, (_, i) => `La phrase numéro ${i} raconte l’histoire.`).join(' '), 'fr');
    expect(fr.twin!.picks[10]!.cuts).toHaveLength(1);
    // the copy's auto edit: two shots for sentence 10, one for 11 (other language, other timing)
    const sents = Array.from({ length: 24 }, (_, i) => ({ text: `La phrase numéro ${i} raconte l’histoire.` }));
    const mk = (i: number, d: number): Shot => ({ ...newShot(fr, { pageId: 'pg', duration: d, rect: p.shots[i].rect }), match: { sentence: sents[i].text, conf: 0.9, alts: [], source: 'local' } });
    const shots = applyTwinLooks([mk(9, 4), mk(10, 3), mk(10, 3), mk(11, 6)], sents, fr.twin!.picks);
    expect(shots[0].cutout).toBeUndefined();
    expect(shots[1].cutout!.upto).toBe(1);
    expect(shots[2].cutout!.upto).toBe(1);         // more shots than plans: the last is held
    expect(shots[3].cutout!.upto).toBe(4);
    expect(shots[3].transition).toBe('cut');        // same stack: the camera goes on, no transition
    expect(shots[1].why).toContain('comme dans l’original');
  });
  it('sans cases découpées dans l’original : le montage de la copie ne change pas', () => {
    const p = stackEdit();
    p.shots = p.shots.map((s) => ({ ...s, cutout: undefined }));
    const picks = picturesBySentence(p);
    const shots = [newShot(p, { pageId: 'pg', duration: 4 })];
    expect(applyTwinLooks(shots, [{ text: 'x' }], picks)).toBe(shots);
  });
});

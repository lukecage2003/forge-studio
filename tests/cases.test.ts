import { describe, expect, it } from 'vitest';
import { CASE_FR, caseCamera, caseLift, caseMove, caseMusic, caseWidth, HITS, isWide, plainLift, PUSH_EVERY, shapeOf, wayTo, type CaseMove, type CaseSay } from '../src/engine/cases';
import { fullView } from '../src/engine/render';
import { drawnSound, SFX_FILES } from '../src/engine/sfxPack';
import { sfxEvents } from '../src/engine/sfx';
import { cutOut, withFormat, withoutStaging, withStagedFinish, withStaging } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import { stagingChoice } from '../src/lib/stagingChoice';
import { upgrade } from '../src/lib/schema';
import { edit } from './stagedEdit';

const A = 9 / 16, wide = { x: 40, y: 40, w: 1420, h: 400 }, tall = { x: 40, y: 40, w: 460, h: 1700 }, look = { aspect: A, tight: 491, d: 3 };
const cue = (says: CaseSay[] = [], x: object = {}) => ({ says: new Set(says), words: 8, d: 2.5, wide: true, tall: false, ...x });

describe('case par case : la caméra', () => {
  it('une case large va d’un bord à l’autre et se voit en grande partie, sans dépasser la netteté', () => {
    const vw = caseWidth(wide, A, 491), s = (wide.h * A) / vw;
    expect(s).toBeGreaterThan(0.3); expect(s).toBeLessThan(0.45); expect(vw / wide.w).toBeGreaterThan(0.35); expect(vw).toBeGreaterThanOrEqual(491); expect(isWide(wide, A, 491)).toBe(true);
    // a small panel is never enlarged past what the scan gives
    expect(caseWidth({ x: 0, y: 0, w: 200, h: 200 }, A, 491)).toBeGreaterThanOrEqual(200);
    // a tall panel is shown whole, the words under it: there is nothing to travel
    expect(shapeOf(tall, A, 491)).toEqual({ wide: false, tall: false }); const up = (tall.h * A) / caseWidth(tall, A, 491); // (this one is a thin strip: larger, its foot under the words)
    expect(up).toBeGreaterThan(0.8); expect(up).toBeLessThanOrEqual(0.84);
  });
  it('chaque geste fait ce qu’il dit, dans la case, jamais plus près que la limite', () => {
    const go = (m: CaseMove) => caseCamera(wide, m, { x: 0.15, y: 0.5 }, { x: 0.85, y: 0.5 }, look);
    const [a, b] = go('avance'), [c, d] = go('recule'), [e, f] = go('glisse'), [g, h] = go('tenu');
    expect(b.vw).toBeLessThan(a.vw); expect(d.vw).toBeGreaterThan(c.vw); expect(f.cx - e.cx).toBeGreaterThan(300); expect(Math.abs(g.cx - h.cx)).toBeLessThan(20);
    for (const m of Object.keys(CASE_FR) as CaseMove[]) for (const k of go(m)) {
      expect(k.vw).toBeGreaterThanOrEqual(490); expect(k.cx - k.vw / 2).toBeGreaterThanOrEqual(wide.x - 1); expect(k.cx + k.vw / 2).toBeLessThanOrEqual(wide.x + wide.w + 1);
      // room under the panel for the words, none lost at its top
      const vh = k.vw / A, bottom = 0.5 + (wide.y + wide.h - k.cy) / vh, top = 0.5 + (wide.y - k.cy) / vh;
      expect(top).toBeGreaterThan(0); expect(bottom).toBeLessThan(0.86);
    }
  });
  it('au repos, aucune bulle n’est coupée par le bord et le visage est entier', () => {
    const bubble = { x: 700, y: 60, w: 260, h: 120 }, face = { x: 1000, y: 150, w: 160, h: 200 };
    const [, k] = caseCamera(wide, 'avance', { x: 0.5, y: 0.5 }, { x: 0.6, y: 0.5 }, { ...look, letters: [bubble], faces: [face] });
    const x0 = k.cx - k.vw / 2, x1 = k.cx + k.vw / 2, whole = (q: typeof face) => q.x >= x0 - 1 && q.x + q.w <= x1 + 1, out = (q: typeof face) => q.x + q.w <= x0 + 9 || q.x >= x1 - 9;
    expect(whole(bubble) || out(bubble)).toBe(true); expect(whole(face)).toBe(true);
  });
  it('la hauteur à l’écran ne saute jamais pendant un zoom', () => {
    for (let s = 0.2; s < 1; s += 0.01) { expect(Math.abs(plainLift(s + 0.01) - plainLift(s))).toBeLessThan(0.012); expect(caseLift(s)).toBeGreaterThanOrEqual(0); }
    expect(plainLift(0.4)).toBeCloseTo(0.065, 5); expect(plainLift(0.9)).toBe(0);
  });
});

describe('case par case : le choix du geste', () => {
  it('la phrase décide : un lieu recule, un regard approche, une phrase dure tient, une case longue se parcourt', () => {
    expect(caseMove(cue(['place'], { wide: false }), [])).toBe('recule'); expect(caseMove(cue(['look'], { wide: false }), [])).toBe('avance');
    expect(caseMove(cue(['shock'], { wide: false, words: 4 }), [])).toBe('tenu'); expect(caseMove(cue(), [])).toBe('glisse');
  });
  it('le parti pris de la vidéo fait pencher le choix, la phrase garde le dernier mot', () => {
    const plain = { wide: false }; expect(caseMove(cue([], plain), [])).toBe('avance'); expect(caseMove(cue([], { ...plain, lean: { recule: 0.6 } }), [])).toBe('recule');
    expect(caseMove(cue(['look'], { ...plain, lean: { recule: 0.6 } }), [])).toBe('avance');
  });
  it('jamais trois fois le même de suite, un plan éclair ne se parcourt pas, toujours le même choix', () => {
    const run = () => { const out: CaseMove[] = []; for (let i = 0; i < 60; i++) out.push(caseMove(cue(i % 7 ? [] : ['look'], { wide: i % 3 !== 0 }), out)); return out; };
    const x = run(); expect(x.some((m, i) => i > 1 && m === x[i - 1] && m === x[i - 2])).toBe(false); expect(new Set(x).size).toBeGreaterThanOrEqual(3); expect(run()).toEqual(x);
    expect(caseMove(cue([], { d: 0.7 }), [])).not.toBe('glisse');
  });
});

describe('case par case : la musique et les sons', () => {
  it('la musique se tait juste avant le temps fort et revient dessus ; sur une mort elle attend la fin', () => {
    const c = caseMusic([{ t: 30, end: 32, death: false }, { t: 60, end: 62.5, death: true }]), at = (t: number) => { let v = 1; for (const [k, g] of c) if (k <= t) v = g; return v; };
    expect([at(28), at(29.6), at(30.2), at(61), at(63)]).toEqual([1, 0.06, 1, 0.06, 1]);
    c.slice(1).forEach((k, i) => expect(k[0]).toBeGreaterThan(c[i][0])); expect(caseMusic([])).toEqual([]);
  });
  it('un bruit dessiné donne son son ; un mot de tous les jours, non', () => {
    for (const w of ['KRAK!', 'BOOM', 'WHOOSH', 'CLIC']) { const s = drawnSound(w); expect(s, w).not.toBeNull(); expect(SFX_FILES).toContain(s!.sound.id); }
    for (const w of ['bonjour', 'la porte', '']) expect(drawnSound(w)).toBeNull();
  });
  it('le son du dessin s’entend à son moment, hors du compte des sons, et jamais juste avant un mot', () => {
    const p = edit(), id = drawnSound('BOOM')!.sound.id, k = { ...p, autoSfx: { on: true, volume: 0.45, perMin: 1 }, shots: p.shots.map((s, i) => (i === 2 ? { ...s, sound: { id, at: 0.04, t: 0.3 } } : s)) };
    const e = sfxEvents(k).filter((x) => x.drawn); expect(e).toHaveLength(1); expect(e[0].sound!.id).toBe(id);
    const t = layoutShots(k)[2].start; expect(e[0].t).toBeGreaterThanOrEqual(t); expect(e[0].t).toBeLessThan(t + 1.2);
    expect(sfxEvents({ ...k, autoSfx: { ...k.autoSfx, pack: 'synth' as const } }).some((x) => x.drawn)).toBe(false);
  });
});

describe('case par case : le montage entier', () => {
  const x = withStagedFinish({ ...edit(), moments: 0 }, 'cases');
  it('une case découpée par idée, rien par-dessus : ni secousse, ni flash, ni page entière', () => {
    expect(x.staging).toBe('cases'); expect(x.shots.length).toBeGreaterThan(edit().shots.length);
    for (const s of x.shots) { expect(s.stage?.plain).toBe(true); expect(s.framing).toBe('fit'); expect(s.shake).toBe(0); expect(['cut', 'glide', 'slide']).toContain(s.transition); expect(s.path!.length).toBeGreaterThan(1); expect(s.cutout).toBeUndefined(); expect(s.relief).toBeUndefined(); }
    expect((x.overlays ?? []).filter((o) => o.auto)).toEqual([]); expect((x.fx ?? []).filter((f) => /^(punch|duo|spot|epic|chap)_|^hook_auto$/.test(f.id))).toEqual([]);
  });
  it('les cases sont grandes à l’écran', () => {
    const share = x.shots.map((s) => { const v = fullView(x, s, 0.6, A); return (Math.min(s.rect.h, v.vw / A) * A) / v.vw; });
    expect(share.reduce((n, v) => n + v, 0) / share.length).toBeGreaterThan(0.5); expect(Math.min(...share)).toBeGreaterThan(0.3);
  });
  it('peu de temps forts, espacés, et la musique se tait avant chacun', () => {
    const hits = layoutShots(x).filter((t) => t.shot.sfx === 'impact').map((t) => t.start);
    expect(hits.length).toBeGreaterThan(0); expect(hits.length).toBeLessThanOrEqual(HITS.max); expect(hits[0]).toBeGreaterThanOrEqual(HITS.from);
    hits.slice(1).forEach((t, i) => expect(t - hits[i]).toBeGreaterThan(HITS.apart - 0.2));
    for (const t of hits) expect(x.musicCurve!.some(([k, g]) => g < 0.1 && k < t && k > t - 1)).toBe(true);
  });
  it('la bulle dite au début reste entière jusqu’au bout, même loin du visage', () => {
    const p = edit(), r = p.shots[0].rect, said = { x: 200, y: 90, w: 170, h: 80 };
    p.pages[0] = { ...p.pages[0], letters: [said], faces: [{ x: 960, y: 60, w: 150, h: 200, n: 1, s: 0.8 }] };
    p.shots[0] = { ...p.shots[0], match: { ...p.shots[0].match!, quote: true } };
    const s = withStaging(p, 'cases').shots[0], end = s.path!.at(-1)!;
    expect(s.rect.x).toBeLessThanOrEqual(said.x); expect(end.vw).toBeLessThan(r.w);
    expect(end.cx - end.vw / 2).toBeLessThanOrEqual(said.x); expect(end.cx + end.vw / 2).toBeGreaterThanOrEqual(1110);
  });
  it('une phrase longue reste dans sa case : jamais la case d’à côté, que personne n’a demandée', () => {
    const p = edit(), asked = p.shots.map((s) => [s.pageId, s.rect.x, s.rect.y].join());
    for (const s of withStaging(p, 'cases').shots) expect(asked).toContain([s.pageId, s.rect.x, s.rect.y].join());
  });
  it('un plan changé à la main ne bouge pas ; refaire ne change rien ; revenir au classique enlève tout', () => {
    const p = edit(); p.shots[2] = { ...p.shots[2], motion: 'pan-left' };
    expect(withStaging(p, 'cases').shots.find((s) => s.id === 's2')).toBe(p.shots[2]);
    const sig = (q: typeof x) => q.shots.map((s) => [s.pageId, s.stage?.treat, s.duration, s.transition, s.path?.[1].vw].join()).join('|');
    expect(sig(withStagedFinish(x, 'cases'))).toBe(sig(x)); expect(sig(withStagedFinish(withStagedFinish(x, 'cinema'), 'cases'))).toBe(sig(x));
    // whatever the project, the other styles give the asked panels back: never the next one of the page
    for (let i = 0; i < 40; i++) { const a = withStagedFinish({ ...edit(), id: `p${i}` }, 'cases'), at = (q: typeof x) => q.shots.map((s) => [s.id, s.stage?.mix?.kind, s.rect.x, s.rect.y].join()).join('|'); expect(at(withStagedFinish(withStagedFinish(a, 'cinema'), 'cases'))).toBe(at(a)); }
    // the plain opening is remembered too
    expect(withStagedFinish({ ...x, opening: 'direct' }, 'cases').opening).toBe('direct');
    const back = withoutStaging(x); expect(back.shots.some((s) => s.stage || s.path || s.sound)).toBe(false);
  });
  it('c’est la mise en scène proposée d’office ; un projet qui l’utilise se rouvre tel quel', () => {
    expect(stagingChoice()).toBe('cases'); const m = upgrade(JSON.parse(JSON.stringify(x))).project; expect(m.staging).toBe('cases'); expect(m.shots[0].path).toEqual(x.shots[0].path);
  });
});

describe('d’une case à la suivante', () => {
  const at = (x: number, y: number, w = 400, h = 500) => ({ x, y, w, h });
  it('la case arrive du côté où elle est dessinée sur la page', () => {
    expect(wayTo(at(0, 0), at(450, 20))).toEqual([1, 0]);
    expect(wayTo(at(450, 0), at(0, 40))).toEqual([-1, 0]);
    expect(wayTo(at(0, 0), at(0, 550))).toEqual([0, 1]);
    expect(wayTo(at(0, 550), at(450, 0))).toEqual([0, -1]);
    // a small panel beside a tall one is beside it, wherever its middle is
    expect(wayTo(at(0, 0, 400, 1500), at(450, 1100, 400, 380))).toEqual([1, 0]);
  });
  it('les poussées restent rares, jamais sur un temps fort, et disent d’où elles viennent', () => {
    const x = withStaging({ ...edit(), effects: 'riches' }, 'cases'), t = layoutShots(x).filter((q) => q.shot.transition === 'slide');
    expect(t.length).toBeGreaterThan(0);
    t.forEach((q, i) => {
      expect(q.shot.stage!.way!.map(Math.abs).sort()).toEqual([0, 1]); expect(q.shot.sfx).not.toBe('impact');
      if (i) expect(q.start - t[i - 1].start).toBeGreaterThanOrEqual(PUSH_EVERY - 1e-6);
    });
    // one move a second at most, plain cuts and glides around them
    expect(t.length / x.shots.length).toBeLessThan(0.6);
  });
  it('un webtoon défile : la case suivante monte d’en dessous, jamais de côté, et une case haute se lit de haut en bas', () => {
    const e = edit(), x = withStaging({ ...e, pages: e.pages.map((g) => ({ ...g, strip: true as const })) }, 'cases'), order = (id: string | null) => x.pages.findIndex((g) => g.id === id), l = x.shots;
    let n = 0;
    l.forEach((s, i) => {
      const a = l[i - 1]; if (!a || !s.pageId || !a.pageId || (s.stage?.mix && !s.stage.mix.screen) || (a.stage?.mix && !a.stage.mix.screen) || s.sfx === 'impact' || s.duration < 0.7 || (a.pageId === s.pageId && Math.abs(a.rect.y - s.rect.y) + Math.abs(a.rect.x - s.rect.x) < 2)) return;
      n++; expect(s.transition).toBe('slide'); expect(s.stage!.way).toEqual([0, order(s.pageId) < order(a.pageId) || (s.pageId === a.pageId && s.rect.y < a.rect.y) ? -1 : 1]); expect(s.transitionDur).toBeLessThanOrEqual(0.6);
    });
    expect(n).toBeGreaterThan(2);
  });
});

describe('le même montage en vertical et en 16:9', () => {
  const p = withStaging(edit(), 'cases'), wide = withFormat({ ...p, subtitleStyle: { ...p.subtitleStyle, y: 0.72 } }, '16:9');
  it('ne change que le cadrage : ni la durée, ni l’ordre, ni les sons', () => {
    const rest = (x: typeof p) => x.shots.map(({ path: _p, stage: _s, ...s }) => s), all = withStaging({ ...edit(), effects: 'riches' }, 'cases');
    expect(rest(withFormat(all, '16:9'))).toEqual(rest(all));
    // a story: other panels fill a wide screen, on the same cuts
    const told = (x: typeof p) => x.shots.map((s) => [s.id, s.pageId, s.rect, s.duration, s.match]);
    expect(wide.format).toBe('16:9'); expect(told(wide)).toEqual(told(p)); expect(wide.subtitleStyle.y).toBe(0.86);
    expect(withFormat(p, p.format)).toBe(p); expect(cutOut(p)).toBe(true); expect(cutOut(withStaging(edit(), 'cinema'))).toBe(false);
  });
  it('une grande case tient debout dans une vidéo large', () => {
    const r = { x: 0, y: 0, w: 900, h: 1400 }, A = 16 / 9;
    expect(r.h / (caseWidth(r, A, 600) / A)).toBeCloseTo(1 / 0.74, 3); expect(r.w / caseWidth(r, A, 600)).toBeLessThan(0.55);
    // a wide panel still fills the width, a vertical video is framed as before
    expect(caseWidth({ ...r, w: 1400, h: 500 }, A, 600)).toBeLessThanOrEqual(1400 * 1.04); expect((r.h * 9) / 16 / caseWidth(r, 9 / 16, 400)).toBeCloseTo(0.64, 2);
  });
  it('revient au premier cadrage, même corrigé à la main', () => {
    const all = withStaging({ ...edit(), effects: 'riches' }, 'cases'), own = { ...all, shots: all.shots.map((s, i) => (i === 1 ? { ...s, path: [{ ...s.path![0], vw: 777 }, s.path![1]] } : s)) }, back = withFormat(withFormat(own, '16:9'), '9:16');
    expect(back.shots.map((s) => s.path)).toEqual(own.shots.map((s) => s.path));
    // a panel changed meanwhile is framed anew, never with the old frame
    const moved = withFormat(own, '16:9'), r = { ...moved.shots[1].rect, y: moved.shots[1].rect.y + 300 }, again = withFormat({ ...moved, shots: moved.shots.map((s, i) => (i === 1 ? { ...s, rect: r } : s)) }, '9:16');
    expect(again.shots[1].path![0].vw).not.toBe(777);
  });
});

describe('la précision du cadre', () => {
  it('ce que dit la phrase ne sort jamais du cadre, même pour sauver une bulle', () => {
    // a wide balloon that only holds whole at the other end of the panel
    const letters = [{ x: 60, y: 60, w: 480, h: 200 }, { x: 1180, y: 60, w: 200, h: 120 }], k = caseCamera(wide, 'glisse', { x: 0.1, y: 0.5 }, { x: 0.62, y: 0.5 }, { ...look, letters }).at(-1)!, want = wide.x + 0.62 * wide.w;
    expect(want).toBeGreaterThan(k.cx - k.vw / 2); expect(want).toBeLessThan(k.cx + k.vw / 2);
  });
  it('la caméra ne part jamais d’un mur de bulles : elle part plus près de ce qu’elle va montrer', () => {
    const face = { x: 420, y: 120, w: 220, h: 260 }, letters = [{ x: 900, y: 50, w: 260, h: 340 }, { x: 1170, y: 50, w: 280, h: 340 }];
    const from = { x: 0.95, y: 0.5 }, to = { x: 0.35, y: 0.5 }, o = { ...look, faces: [face] }, free = caseCamera(wide, 'glisse', from, to, o)[0], walled = caseCamera(wide, 'glisse', from, to, { ...o, letters })[0];
    const under = (k: { cx: number; vw: number }) => letters.reduce((n, q) => n + Math.max(0, Math.min(q.x + q.w, k.cx + k.vw / 2) - Math.max(q.x, k.cx - k.vw / 2)), 0) / k.vw;
    expect(walled.cx).toBeLessThan(free.cx); expect(under(walled)).toBeLessThan(under(free));
  });
  it('une case haute est montrée entière, la place des mots libre dessous', () => {
    for (const r of [{ x: 0, y: 0, w: 310, h: 500 }, { x: 0, y: 0, w: 900, h: 1400 }]) for (const m of Object.keys(CASE_FR) as CaseMove[]) {
      const k = caseCamera(r, m, { x: 0.5, y: 0.2 }, { x: 0.5, y: 0.4 }, { aspect: A, tight: 200, d: 2.5 }).at(-1)!, vh = k.vw / A, up = plainLift(r.h / vh); // what the renderer lifts by itself
      expect(r.w / k.vw).toBeGreaterThan(0.6); expect(r.h / vh).toBeLessThan(0.65); expect(0.5 + (r.y - k.cy) / vh - up).toBeGreaterThan(-0.001); expect(0.5 + (r.y + r.h - k.cy) / vh - up).toBeLessThan(0.7);
    }
  });
});

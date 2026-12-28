import { describe, expect, it } from 'vitest';
import { hitIn } from '../src/engine/fight';
import { heroesSaid } from '../src/engine/heroes';
import { arrivesAt, COUNT, countAt, dominoHits, DOMINO_TIME, splitTime, type MixKind } from '../src/engine/mix';
import { calm, stopOf, spotsIn, TIDE, tideAt, tideStart, withMoment, withTouch } from '../src/engine/moments';
import { quietAt, wordShown } from '../src/engine/momentsSettle';
import { placeTiles } from '../src/engine/mosaic';
import { narration } from '../src/engine/narration';
import { closePauses, openPause, pauseOf, removeSilence } from '../src/engine/pauses';
import { sfxEvents } from '../src/engine/sfx';
import { crossing, INK_TIME, stagePlan, themeOf } from '../src/engine/soundStage';
import { darkLeft, glassOver, pulseAt, torchAt } from '../src/engine/spectacle';
import { withFight, withMomentAt, withMoments, withPauses, withStagedFinish, withStyle } from '../src/engine/staging';
import { layoutShots } from '../src/engine/timeline';
import { withVoiceSpeed } from '../src/engine/voiceSpeed';
import type { Project, Shot, Word } from '../src/types';
import { edit } from './stagedEdit';

const faces = (p: Project): Project => ({ ...p, pages: p.pages.map((g) => ({ ...g, faces: g.panels!.map((r) => { const h = Math.min(r.h * 0.6, 420), w = h * 0.8; return { x: r.x + r.w * 0.6 - w / 2, y: r.y + r.h * 0.15, w, h, score: 1 }; }) })) as Project['pages'] });
// with its sounds: a story told simply has none until they are asked for
const base: Project = { ...withStagedFinish({ ...faces(edit()), id: 'essai', moments: 0 }, 'cases'), autoSfx: { on: true, volume: 0.45 } };
/** the same without the styles: every panel is alone */
const bare: Project = { ...base, shots: base.shots.map((s) => { if (!s.stage?.mix) return s; const { mix: _m, ...stage } = s.stage; return { ...s, stage }; }) };
/** other words over one shot, at a natural pace */
const say = (p: Project, i: number, text: string): Project => {
  const t = layoutShots(p)[i], a = p.audio.find((x) => x.kind === 'voice')!, kept = a.words!.filter((w) => a.start + w.e - a.offset < t.start || a.start + w.s - a.offset > t.end), list = text.split(' '), step = (t.end - t.start - 0.4) / list.length;
  const words = [...kept, ...list.map((w, k) => ({ w, s: a.offset + t.start - a.start + 0.1 + k * step, e: a.offset + t.start - a.start + 0.05 + (k + 1) * step }))].sort((x, y) => x.s - y.s);
  return { ...p, audio: p.audio.map((x) => (x === a ? { ...a, words } : x)) };
};
const cast = (p: Project): Project => ({ ...p, research: { characters: [{ name: 'Atlas' }, { name: 'Nova' }] } }) as unknown as Project;
const at = (p: Project, id: string) => layoutShots(p).find((t) => t.shot.id === id)!;
/** the last shot whose voice stops inside it */
const heardWhole = (p: Project) => { const w = narration(p).sentences.flatMap((s) => s.words).filter((x) => /[.!?]$/.test(x.w)); return layoutShots(p).filter((t) => t.start > 3 && t.shot.stage?.plain && !t.shot.stage.mix && w.some((x) => x.e > t.start + 0.5 && x.e < t.end - 0.02)).map((t) => t.shot.id); };

describe('l’histoire choisit l’effet', () => {
  it.each([
    ['cette nuit il avance dans le noir complet', 'torche'], ['son cœur bat de plus en plus vite', 'coeur'], ['la réalité se déchire devant eux', 'dechire'], ['tout se voit dans son œil noir', 'oeil'], ['l’espoir est en vie et la lumière revient', 'couleur'], ['le monde entier disparaît sous leurs yeux', 'maree'], ['et là devant nous arrive enfin Atlas en personne', 'ombre'],
  ])('« %s » : %s', (text, want) => {
    let found = false;
    for (let i = 2; i < bare.shots.length && !found; i++) {
      const last = bare.shots.length - 1, p = cast(say(i < last ? say({ ...bare, moments: 2 }, last, 'et voilà pour ce soir') : { ...bare, moments: 2 }, i, text)), long = { ...p, shots: p.shots.map((s, k) => (k === i ? { ...s, path: s.path?.map((q) => ({ ...q, cx: s.path![0].cx, cy: s.path![0].cy })) } : s)) }, s = withMoments(long).shots[i];
      found = s.stage?.moment?.kind === want || s.transition === want; if (found) expect(s.why).toBeTruthy();
    }
    expect(found).toBe(true);
  });
  it('à la main : refusé quand la case ne s’y prête pas, rendu tel quel quand on l’enlève', () => {
    const blind = { ...bare, pages: bare.pages.map((g) => ({ ...g, faces: [] })) }, id = bare.shots.find((s, i) => i > 2 && s.duration >= 1.5 && bare.shots[i - 1].rect.h < 1000 && s.rect.h < 1000)!.id;
    expect(withMoment(blind, id, 'oeil')).toBeNull(); expect(withMoment(blind, id, 'visage')).toBeNull(); expect(withMoment(bare, id, 'saga')).toBeNull();
    for (const k of ['oeil', 'visage', 'dechire', 'couleur', 'coeur'] as const) { const x = withMoment(bare, id, k); expect(x, k).not.toBeNull(); const s = x!.shots.find((q) => q.id === id)!; expect(calm(s).transition).toBe(bare.shots.find((q) => q.id === id)!.transition); }
    // a book stands on a panel, not on a strip of sky
    const wide = { ...bare, shots: bare.shots.map((s) => (s.id === id ? { ...s, rect: { ...s.rect, h: s.rect.w / 2.6 } } : s)) }; expect(withMoment(wide, id, 'popup')).toBeNull();
  });
  it('la lampe finit toujours sur le héros, avant la fin de la case', () => {
    for (const d of [2.2, 3, 6]) { const s = { ...base.shots[3], duration: d }, l = spotsIn(base.pages.find((g) => g.id === s.pageId), s, d), hero = base.pages.find((g) => g.id === s.pageId)!.faces!.find((f) => f.x > s.rect.x && f.y > s.rect.y && f.y < s.rect.y + s.rect.h && f.x < s.rect.x + s.rect.w)!; expect(l.at(-1)!.x).toBeCloseTo(hero.x + hero.w / 2, -1); expect(l.at(-1)!.at).toBeLessThan(d - 0.8); const end = torchAt(l, d, 1080); expect(Math.hypot(end.x - l.at(-1)!.x, end.y - l.at(-1)!.y)).toBeLessThan(end.r); }
  });
  it('le cœur bat deux fois par battement, puis se repose', () => { const v = Array.from({ length: 92 }, (_, i) => pulseAt(i / 100).s), top = v.filter((x, i) => i && i < 91 && x > v[i - 1] && x >= v[i + 1] && x > 1.004 * Math.min(...v)); expect(top.length).toBe(2); expect(pulseAt(0.8).s).toBeCloseTo(Math.min(...v), 2); });
});

describe('les pauses de la voix', () => {
  const ids = heardWhole(base), id = ids[0], pointed: Project = { ...base, shots: base.shots.map((s) => (s.id === id ? { ...s, point: [{ pageId: s.pageId!, rect: { x: s.rect.x + 40, y: s.rect.y + 40, w: 120, h: 90 }, form: 'cercle' }] } : s)) as Shot[] };
  const x = withMomentAt(pointed, id, 'loupe')!, s = x.shots.find((q) => q.id === id)!, q = pauseOf(s)!;
  it('« tu l’as vu ? » : deux secondes de silence, aucun mot coupé, tout le reste est décalé d’autant', () => {
    expect(q.d).toBeGreaterThanOrEqual(2); expect(at(x, id).end - at(x, id).start).toBeCloseTo(at(pointed, id).end - at(pointed, id).start + q.d, 2);
    // time to look at what the glass shows, too
    expect(s.duration - q.at).toBeGreaterThan(3.2);
    const hole = at(x, id).start + q.at, words = narration(x).sentences.flatMap((l) => l.words); expect(words).toHaveLength(narration(pointed).sentences.flatMap((l) => l.words).length);
    for (const w of words) expect(w.e <= hole + 0.02 || w.s >= hole + q.d - 0.02, w.w).toBe(true);
    for (const w of words) expect(w.e - w.s).toBeGreaterThan(0.2);
    const { from, found } = stopOf(s.stage!.moment!, s.duration); expect(from).toBeCloseTo(q.at, 2); expect(found).toBeGreaterThan(from + 1.5); expect(found).toBeLessThan(s.duration - 1);
  });
  it('enlevée, tout revient à sa place : voix, plans, sous-titres', () => {
    const back = withMomentAt(x, id, null)!; expect(back.shots.map((k) => k.duration)).toEqual(pointed.shots.map((k) => k.duration));
    expect(back.audio.map((a) => [a.start, a.offset, a.duration])).toEqual(pointed.audio.map((a) => [a.start, a.offset, a.duration])); expect(back.subtitles.flatMap((l) => l.words.map((w) => w.s))).toEqual(pointed.subtitles.flatMap((l) => l.words.map((w) => w.s)));
  });
  it('la remettre ne l’ajoute pas deux fois, et un silence rempli depuis reste', () => {
    expect(withPauses(x)).toEqual(x); expect(withMomentAt(x, id, 'loupe')!.shots.map((k) => k.duration)).toEqual(x.shots.map((k) => k.duration));
    const hole = at(x, id).start + q.at, full = { ...x, audio: [...x.audio, { ...x.audio[0], id: 'autre', start: hole + 0.5, offset: 0, duration: 0.6 }] }; expect(removeSilence(full, hole, q.d)).toBe(full);
  });
  it('la musique qui allait jusqu’au bout y va encore, si son fichier est assez long', () => {
    const end = +layoutShots(pointed).at(-1)!.end.toFixed(3), music = { ...pointed.audio[0], id: 'm', kind: 'music' as const, words: undefined, duration: end, offset: 0 };
    const p = { ...pointed, audio: [pointed.audio[0], { ...music, sourceDuration: end + 60 }], musicCurve: [[0, 0.5], [+(end - 1).toFixed(3), 1]] as [number, number][] }, o = openPause(withMoment(p, id, 'loupe') ?? p, id, 1, 2);
    expect(o.audio.find((a) => a.id === 'm')!.duration).toBeCloseTo(end + 2, 2); expect(o.musicCurve!.at(-1)![0]).toBeCloseTo(end + 1, 2);
    const c = closePauses(o, () => true); expect(c.audio.find((a) => a.id === 'm')!.duration).toBeCloseTo(end, 2); expect(c.musicCurve).toEqual(p.musicCurve);
    expect(openPause({ ...p, audio: [p.audio[0], { ...music, sourceDuration: end }] }, id, 1, 2).audio.find((a) => a.id === 'm')!.duration).toBeCloseTo(end, 2);
  });
  it('le vrai son décide : au plus calme, jamais dans un mot, et rien si la voix ne s’arrête pas', () => {
    const talk = (gap: [number, number] | null) => (t: number) => (gap && t >= gap[0] && t < gap[1] ? -70 : -22);
    expect(quietAt(talk([5.1, 5.25]), 5, 3, 8)).toBeGreaterThan(5.1); expect(quietAt(talk([5.1, 5.25]), 5, 3, 8)).toBeLessThan(5.25);
    expect(quietAt(talk(null), 5, 3, 8)).toBeNull(); expect(quietAt(() => -90, 5, 3, 8)).toBeUndefined(); expect(quietAt(talk([5.4, 5.6]), 5, 3, 8)).toBeNull();
  });
  it('à une autre vitesse de voix, la pause et la loupe suivent', () => {
    const f = withVoiceSpeed(x, 1.25, new Map(x.audio.map((a) => [a.mediaId, a.mediaId + 'v']))), t = f.shots.find((k) => k.id === id)!; expect(t.duration).toBeCloseTo(s.duration / 1.25, 2); expect(pauseOf(t)!.at).toBeCloseTo(q.at / 1.25, 2); expect(pauseOf(t)!.d).toBeCloseTo(q.d / 1.25, 2);
  });
});

describe('rien de trop long, rien de coupé', () => {
  it('la lampe torche : un plan court s’éclaire à la fin, un long dès que tout a été trouvé', () => {
    const lit = (d: number) => { const spots = [{ x: 0, y: 0, r: 9, at: 0.3 }, { x: 50, y: 0, r: 9, at: Math.max(0.8, d * 0.52) }]; let t = 0; while (darkLeft(spots, t, d - t) > 0.62) t += 0.01; return t; };
    expect(lit(2.4)).toBeCloseTo(2.4 - 0.62, 1); expect(lit(6)).toBeLessThan(4.3); expect(lit(9)).toBeLessThan(5.9);
  });
  it('un mot géant se lit en entier, ou il n’est pas choisi', () => {
    expect(wordShown(500, 900, { x: 0, w: 1000 })).toBe(true); expect(wordShown(700, 900, { x: 0, w: 1000 })).toBe(false); expect(wordShown(300, 900, { x: 0, w: 1000 })).toBe(false);
  });
  it('« la cité des morts », un tombeau : la voix y résonne', () => {
    const heard = (text: string) => bare.shots.some((_, i) => i > 2 && withMoments(say({ ...bare, moments: 1 }, i, text)).shots[i].stage?.moment?.place === 'grotte');
    expect(heard('deux gardiens marchent au fond de la cité des morts')).toBe(true); expect(heard('il entre seul dans le tombeau des rois')).toBe(true); expect(heard('il rentre chez lui par la grande route')).toBe(false);
  });
});

describe('un effet s’entend, même sur une case muette', () => {
  it('« Case par case » laisse ses cases sans bruit ; l’ombre, la couleur, la loupe, le thème et les coups gardent le leur', () => {
    const p = { ...bare, autoSfx: { on: true, volume: 0.5 }, shots: bare.shots.map((s) => ({ ...s, sfx: 'none' as const })) } as Project, i = p.shots.findIndex((s, k) => k > 1 && !!s.pageId && s.duration > 1.6), id = p.shots[i].id, near = (x: Project) => sfxEvents(x).filter((e) => e.t >= at(x, id).start - 0.01 && e.t <= at(x, id).end);
    expect(near(p)).toEqual([]);
    for (const k of ['ombre', 'couleur'] as const) { const x = withMoment(p, id, k)!; expect(near(x).length, k).toBeGreaterThan(0); expect(calm(x.shots[i]).sfx).toBe('none'); }
    // silenced by hand afterwards, it stays silent, whatever is added around
    const off = withMoment(p, id, 'ombre')!, mute = { ...off, shots: off.shots.map((s) => (s.id === id ? { ...s, sfx: 'none' as const } : s)) }; expect(near(withTouch(mute, id, { edge: 'doux' }))).toEqual([]);
    expect(stagePlan(withTouch(p, id, { theme: 'Atlas' })).events.map((e) => e.kind)).toEqual(['theme']);
    expect(near({ ...p, shots: p.shots.map((s) => (s.id === id ? { ...s, stage: { ...s.stage!, bars: { names: ['Atlas', 'Nova'], left: [1, 0.7], right: [1, 1], at: 0.5 } } } : s)) }).map((e) => e.kind)).toEqual(['punch']);
  });
});

describe('la loupe', () => {
  it('montre tout le détail, petit ou grand, toujours agrandi et entier dans l’image', () => {
    for (const r of [8, 40, 120, 220]) for (const [W, H] of [[1080, 1920], [1920, 1080]]) {
      const view = { cx: 400, cy: 600, vw: W > H ? 1400 : 700 }, g = glassOver({ x: 640, y: 900, r }, view, W, H), k = W / view.vw;
      expect(g.m).toBeGreaterThanOrEqual(k * 1.1); expect(g.x - g.R).toBeGreaterThan(0); expect(g.x + g.R).toBeLessThan(W); expect(g.y - g.R).toBeGreaterThan(0); expect(g.y + g.R).toBeLessThan(H);
      if (r <= 120) expect(g.R / g.m).toBeGreaterThanOrEqual(r * 0.99);
    }
  });
});

describe('qui est nommé', () => {
  it('deux noms dits d’un souffle sont un seul héros ; une virgule les sépare', () => {
    const w = (t: string): Word[] => t.split(' ').map((v, i) => ({ w: v, s: i, e: i + 0.9 })), p = { ...base, research: undefined, script: 'On suit le Loup Blanc, puis Nova et Atlas.' } as unknown as Project, names = (t: string) => heroesSaid(p, w(t)).map((h) => h.name);
    expect(names('le Loup Blanc arrive, et Nova recule')).toEqual(['Loup Blanc', 'Nova']); expect(names('Nova, Atlas et Loup Blanc')).toEqual(['Nova', 'Atlas', 'Loup Blanc']); expect(names('l’Atlas de Nova')).toEqual(['Atlas', 'Nova']);
  });
});

describe('les barres de vie', () => {
  const w = (t: string): Word[] => t.split(' ').map((v, i) => ({ w: v, s: i * 0.3, e: i * 0.3 + 0.25 })), names: [string, string] = ['Atlas', 'Nova'], hit = (t: string) => hitIn(w(t), heroesSaid(cast(base), w(t)), names);
  it('la phrase dit qui prend le coup ; quand elle ne le dit pas, rien n’est inventé', () => {
    expect(hit('Atlas frappe Nova de toutes ses forces')).toBe(1); expect(hit('Nova cogne Atlas')).toBe(0); expect(hit('Atlas est frappé par Nova')).toBe(0); expect(hit('Nova encaisse le coup')).toBe(1); expect(hit('Atlas s’effondre')).toBe(0); expect(hit('Nova frappe encore')).toBe(0); expect(hit('Nova s’effondre, Atlas gagne')).toBe(1); expect(hit('Atlas est furieux et frappe Nova')).toBe(1); expect(hit('Atlas frappe Nova qui encaisse')).toBe(1); expect(hit('Nova reçoit un coup terrible')).toBe(1);
    expect(hit('les coups pleuvent')).toBeNull(); expect(hit('Atlas et Nova se regardent')).toBeNull();
  });
  it('un combat raconté : elles descendent, jamais ne remontent, et finissent avec lui', () => {
    let p = cast({ ...base, moments: 2 }); const from = 2; ['Atlas frappe Nova en plein visage', 'Nova riposte et cogne Atlas', 'Atlas projette Nova contre le mur', 'Nova s’effondre, Atlas gagne le combat'].forEach((t, i) => { p = say(p, from + i, t); });
    const x = withFight(p, p.shots[from + 1].id, true)!; expect(x).not.toBeNull();
    const b = x.shots.map((s) => s.stage?.bars).filter((q) => !!q); expect(b.length).toBeGreaterThanOrEqual(3); expect(b[0]!.first).toBe(true); expect(b.at(-1)!.last).toBe(true); expect([...b[0]!.names].sort()).toEqual(['Atlas', 'Nova']);
    b.forEach((q, i) => { for (const side of ['left', 'right'] as const) { expect(q![side][1]).toBeLessThanOrEqual(q![side][0]); if (i) expect(q![side][0]).toBe(b[i - 1]![side][1]); } });
    const nova = b[0]!.names[0] === 'Nova' ? 'left' : 'right'; expect(b.at(-1)![nova][1]).toBe(0);
    const off = withFight(x, x.shots[from + 1].id, false)!; expect(off.shots.some((s) => s.stage?.bars)).toBe(false);
    expect(withFight(base, base.shots[3].id, true)).toBeNull();
  });
});

describe('les nouveaux tableaux', () => {
  const p0 = faces(edit()), p = { ...p0, pages: [{ ...p0.pages[3], id: 'couv', kind: 'cover' as const }, ...p0.pages], shots: p0.shots.map((s) => ({ ...s, stage: { plain: true, treat: 'case' }, transition: 'cut', transitionDur: 0 })) } as unknown as Project;
  const wear = (k: MixKind, ok: (s: Shot) => boolean = () => true) => { for (const s of [...p.shots].reverse()) { const x = withStyle(p, s.id, k), y = x?.shots.find((q) => q.id === s.id); if (y && ok(y)) return y; } return null; };
  it('les dominos tombent un par un avant la fin de l’entrée', () => { const h = dominoHits(5); h.slice(1).forEach((v, i) => expect(v).toBeGreaterThan(h[i])); expect(h[4]).toBeLessThan(DOMINO_TIME); });
  it('le couloir arrive avant que la case ne finisse ; l’écran coupé laisse le temps de voir les deux', () => {
    const c = wear('couloir'); if (c) expect(arrivesAt(c)).toBeLessThan(c.duration - 0.4);
    for (const d of [2, 3, 5]) { const q = splitTime(d); expect(q.hold).toBeGreaterThan(0.8); expect(q.hold + q.go).toBeLessThan(d); }
  });
  it('« qui gagne ? » : trois secondes de compte à rebours après la question', () => {
    const v = wear('vote', (s) => !!pauseOf(s)); expect(v).not.toBeNull(); const q = pauseOf(v!)!, start = -countAt(v!, 0); expect(q.d).toBeGreaterThan(2.7); expect(start).toBeGreaterThan(0.2); expect(start + COUNT).toBeLessThanOrEqual(v!.duration + 0.02); expect(start).toBeGreaterThanOrEqual(q.at - 0.02);
  });
  it('la mosaïque : jamais deux fois la même case côte à côte, celle du plan une seule fois', () => {
    const goal = Array.from({ length: 96 }, (_, i): [number, number, number] => [(i * 37) % 255, (i * 91) % 255, 80]), have = Array.from({ length: 12 }, (_, i): [number, number, number] => [i * 20, 255 - i * 20, 90]), { cell, own } = placeTiles(goal, have, 8);
    expect(cell.filter((c) => c === 0)).toHaveLength(1); expect(cell[own]).toBe(0); expect(new Set(cell).size).toBe(12);
    cell.forEach((c, i) => { if (i % 8 < 7) expect(cell[i + 1]).not.toBe(c); });
  });
});

describe('le son qui joue', () => {
  const id = base.shots.find((s, i) => i > 1 && s.stage?.plain && !s.stage.mix && s.duration > 2)!.id;
  it('le cœur seul : tout le reste se tait le temps de la case, et le dernier battement finit avant', () => {
    const x = withMoment(base, id, 'coeur')!, t = at(x, id), plan = stagePlan(x); expect(plan.mute).toEqual([[expect.closeTo(t.start, 2), expect.closeTo(t.end, 2)]]);
    const beats = plan.events.filter((e) => e.kind === 'heart'); expect(beats.length).toBeGreaterThanOrEqual(2); expect(beats.at(-1)!.t + 0.4).toBeLessThan(t.end + 0.01); expect(stagePlan(base)).toEqual({ mute: [], dips: [], places: [], events: [] });
  });
  it('la voix dans la grotte ou la radio, seulement pendant la case', () => { const x = withTouch(base, id, { place: 'radio' }), t = at(x, id); expect(stagePlan(x).places).toEqual([{ a: expect.closeTo(t.start, 2), b: expect.closeTo(t.end, 2), kind: 'radio' }]); });
  it('un héros, un thème : toujours le même, dans le ton de la musique', () => {
    expect(themeOf('Atlas', 9)).toEqual(themeOf(' atlas', 9)); const a = themeOf('Atlas', 9), b = themeOf('Nova', 9); expect(a).not.toEqual(b);
    for (const [n, key] of [['Atlas', 9], ['Nova', 2], ['Orion', 5]] as const) for (const q of themeOf(n, key).notes) { const midi = Math.round(69 + 12 * Math.log2(q.f / 440)), deg = (((midi - key) % 12) + 12) % 12; expect([0, 5, 7, 10]).toContain(deg); expect(q.f).toBeGreaterThan(100); expect(q.f).toBeLessThan(1400); }
  });
  it('un coup passe d’une oreille à l’autre, et les dominos s’entendent un par un', () => {
    const c = crossing('s3'); expect(c[0]).toBe(-c[1]); const x = withMoment(base, id, 'eclats')!, ev = sfxEvents(x).filter((e) => Math.abs(e.t - at(x, id).start) < 0.1); expect(ev.some((e) => e.pan && Math.sign(e.pan[0]) !== Math.sign(e.pan[1]))).toBe(true);
    const p0 = faces(edit()), p = { ...p0, shots: p0.shots.map((s) => ({ ...s, stage: { plain: true, treat: 'case' } })) } as unknown as Project;
    for (const s of [...p.shots].reverse()) { const d = withStyle(p, s.id, 'dominos'); if (!d) continue; const t = at(d, s.id), n = t.shot.stage!.mix!.with!.length, hits = dominoHits(n).map((h) => t.start + h), heard = sfxEvents(d).filter((e) => e.each && e.t > t.start && e.t < t.start + DOMINO_TIME); expect(heard.map((e) => +e.t.toFixed(2))).toEqual(hits.map((h) => +h.toFixed(2))); return; }
    throw new Error('aucune case pour les dominos');
  });
});

describe('l’encre noire qui monte', () => {
  const id = bare.shots.find((s, i) => i > 2 && i < bare.shots.length - 1 && s.duration >= 2)!.id, x = withMoment(bare, id, 'maree')!, timed = layoutShots(x), i = timed.findIndex((t) => t.shot.id === id), t = timed[i], from = t.start + t.shot.stage!.moment!.at!;
  it('rien avant, tout à la fin, jamais en arrière ; puis elle redescend sur la case d’après', () => {
    expect(tideAt(timed, i, from - 0.01)).toBeNull(); expect(tideAt(timed, i, t.end - 0.01)!.k).toBeGreaterThanOrEqual(0.999);
    let last = 0; for (let at = from; at < t.end; at += 0.05) { const k = tideAt(timed, i, at)?.k ?? 0; expect(k).toBeGreaterThanOrEqual(last - 1e-9); expect(k).toBeLessThanOrEqual(1 + 1e-9); last = k; }
    const a = tideAt(timed, i + 1, t.end + 0.01)!; expect(a.down).toBe(true); expect(a.k).toBeGreaterThan(0.95); expect(tideAt(timed, i + 1, t.end + TIDE.out + 0.02)).toBeNull(); expect(tideAt(timed, i + 2, timed[i + 2]?.start ?? 0)).toBeNull();
  });
  it('elle part sur le mot, mais garde toujours le temps de tout couvrir', () => {
    expect(tideStart(5, 12.9, 10)).toBeCloseTo(2.9, 3); expect(tideStart(5, 14.8, 10)).toBeCloseTo(5 - TIDE.least, 3); expect(tideStart(5, 10.1, 10)).toBeCloseTo(5 - TIDE.most, 3); expect(tideStart(1.2)).toBeGreaterThan(0);
  });
  it('à la main : refusée dans une case trop courte, tout revient quand on l’enlève', () => {
    expect(withMoment({ ...bare, shots: bare.shots.map((s) => (s.id === id ? { ...s, duration: 0.9 } : s)) }, id, 'maree')).toBeNull();
    const off = withMoment(x, id, null)!.shots[i]; expect(off.stage!.moment?.kind).toBeUndefined(); expect(off.sfx).toBe(bare.shots[i].sfx); expect(off.transition).toBe(bare.shots[i].transition);
  });
  it('elle s’entend monter, et le coup sourd tombe quand elle a tout pris', () => {
    const e = stagePlan(x).events.find((q) => q.kind === 'ink')!; expect(e.t + INK_TIME).toBeCloseTo(t.end, 1);
    expect(sfxEvents(x).some((q) => q.kind === 'boom' && Math.abs(q.t - t.end) < 0.12)).toBe(true);
  });
});

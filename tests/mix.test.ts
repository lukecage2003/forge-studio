import { describe, expect, it } from 'vitest';
import { FORMATS, type Format, type Project, type Shot } from '../src/types';
import { layoutShots } from '../src/engine/timeline';
import { captionPlaces } from '../src/engine/render';
import { withFormat, withMomentAt, withMoments, withoutStaging, withStagedFinish, withStyle, withStyles } from '../src/engine/staging';
import { alone, boardAt, boardFloor, isBoard, landsAt, MIX_AGAIN, MIX_FR, MIX_GAP, piecesOf, wallCards, wallZoom, type MixKind } from '../src/engine/mix';
import { sfxEvents } from '../src/engine/sfx';
import { say } from './stagedEdit';

/** a page of four strips with a face in each, a page with two tall panels, a splash */
const strips = [0, 1, 2, 3].map((i) => ({ x: 40, y: 40 + i * 540, w: 1420, h: 510 })), talls = [{ x: 40, y: 40, w: 690, h: 1080 }, { x: 770, y: 40, w: 690, h: 1080 }, { x: 40, y: 1160, w: 690, h: 1060 }, { x: 770, y: 1160, w: 690, h: 1060 }], splash = [{ x: 0, y: 0, w: 1500, h: 2260 }];
const face = (r: { x: number; y: number; w: number; h: number }) => { const h = Math.min(r.h * 0.6, 420), w = h * 0.8; return { x: r.x + r.w * 0.6 - w / 2, y: r.y + r.h * 0.15, w, h, score: 1 }; };
const LINES: [string, number][] = [
  ['Tout commence dans une ville calme au bord de la mer.', 0], ['Un gardien marche seul dans la rue.', 1], ['Il demande à la reine si elle ment.', 2], ['Elle répond qu’elle dit la vérité.', 3], ['Il garde le silence un long moment.', 0],
  ['Il pleure et son regard se perd.', 1], ['La porte se referme derrière le héros.', 2], ['Le roi arrive', 0], ['puis la reine', 1], ['puis le fou', 2], ['et la garde.', 3], ['La ville entière brûle sous la planète immense.', 0], ['Un gardien ramasse son épée brisée.', 3],
  ['Le lendemain la rue est vide et froide.', 0], ['Le héros revient chercher une dernière trace.', 1], ['Il ouvre la porte du vieux temple.', 2], ['La fin est là devant lui.', 3],
];
function edit(format: Format = '9:16'): Project {
  const pages = [strips, talls, strips, splash].map((panels, i) => ({ id: 'pg' + i, name: 'p' + i, mediaId: 'm' + i, width: 1500, height: 2260, kind: 'story', panels, faces: panels.map(face), letters: panels.map((r) => ({ x: r.x + 30, y: r.y + 20, w: 200, h: 90 })) }));
  const words = say(LINES.map((l) => l[0]).join(' ')), T = words[words.length - 1].e + 0.6; let n = 0;
  const starts = LINES.map(([s]) => { const at = words[n].s; n += s.split(' ').length; return at; });
  const shots = LINES.map(([sentence, k], i) => {
    const pg = pages[sentence.startsWith('La ville entière') ? 3 : sentence.startsWith('Le roi') || sentence.startsWith('puis') || sentence.startsWith('et la') ? 0 : i % 3], r = pg.panels[Math.min(k, pg.panels.length - 1)], duration = +((starts[i + 1] ?? T) - (i ? starts[i] : 0)).toFixed(3);
    return { id: 's' + i, pageId: pg.id, rect: r, duration, layout: 'full', framing: 'fit', motion: 'auto', transition: i % 2 ? 'glide' : 'slide', transitionDur: 0.4, shake: 0, sfx: 'none', caption: { text: '' }, stage: { treat: 'case', plain: true, aim: r }, path: [0, 1].map((t) => ({ t, cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw: Math.max(r.w, r.h * 0.5) })), match: { sentence, conf: 0.8, alts: [], source: 'local' } };
  });
  return { id: 'essai', name: 'essai', format, pages, shots, fx: [], overlays: [], alone: true, staging: 'cases', effects: 'riches', background: 'color', bgColor: '#0b0b0d', autoSfx: { on: true, volume: 0.5 }, look: {}, subtitleStyle: { y: 0.72, mode: 'vivant', preset: 'tiktok', anim: 'pop' },
    audio: [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'mv', start: 0, offset: 0, duration: T, sourceDuration: T, volume: 1, fadeIn: 0, fadeOut: 0, words }], subtitles: [{ s: 0, e: T, text: LINES.map((l) => l[0]).join(' '), words }] } as unknown as Project;
}
const kinds = (p: Project) => layoutShots(p).filter((t) => t.shot.stage?.mix).map((t) => ({ kind: t.shot.stage!.mix!.kind, i: t.shot.stage!.mix!.i ?? 0, start: t.start, end: t.end, said: t.shot.match!.sentence }));
/** a style on the first shot that takes it */
const wear = (p: Project, kind: MixKind): { p: Project; shot: Shot } => { for (const s of p.shots.slice(8).concat(p.shots)) { const x = withStyle(p, s.id, kind); if (x) return { p: x, shot: x.shots.find((q) => q.id === s.id)! }; } throw new Error(kind); };

describe('mélange des styles : le choix', () => {
  const p = withStyles(edit()), l = kinds(p);
  it('la phrase décide : question et réponse ensemble, arrivées en rafale empilées, changement de jour sur le mur', () => {
    const duo = l.filter((x) => x.kind === 'duo'); expect(duo.map((x) => x.said)).toEqual([LINES[2][0], LINES[3][0]]);
    expect(l.filter((x) => x.kind === 'pile').map((x) => x.i)).toEqual([0, 1, 2, 3]);
    expect(l.find((x) => x.kind === 'mur')!.said).toBe(LINES[13][0]); expect(new Set(l.map((x) => x.kind)).size).toBeGreaterThanOrEqual(4);
  });
  it('« pendant ce temps » : l’écran se coupe en deux, même à côté d’une question et de sa réponse', () => {
    const e = edit(), t = 'Pendant ce temps il demande à la reine.', at = e.shots[2], words = e.audio[0].words!.map((w) => ({ ...w })), s0 = layoutShots(e)[2], in0 = words.map((w, i) => [w, i] as const).filter(([w]) => w.s >= s0.start - 0.05 && w.s < s0.end - 0.05).map(([, i]) => i);
    t.split(' ').forEach((v, k) => { if (in0[k] !== undefined) words[in0[k]].w = v; }); const x = withStyles({ ...e, audio: [{ ...e.audio[0], words }], subtitles: [{ ...e.subtitles[0], words }] });
    expect(x.shots.find((s) => s.id === at.id)!.stage?.mix?.kind).toBe('diagonale');
  });
  it('la case seule reste la règle : jamais deux styles collés, le même revient tard, rien sur l’ouverture', () => {
    const runs = l.filter((x) => !x.i); expect(runs[0].start).toBeGreaterThan(2);
    const ends = runs.map((r) => l.filter((x) => x.kind === r.kind && x.start >= r.start).reduce((e, x) => (x.start - e < 0.01 ? x.end : e), r.end));
    runs.slice(1).forEach((r, i) => expect(r.start - ends[i]).toBeGreaterThanOrEqual(MIX_GAP - 1e-6));
    runs.forEach((r, i) => runs.slice(i + 1).forEach((q) => { if (q.kind === r.kind) expect(q.start - ends[i]).toBeGreaterThanOrEqual(MIX_AGAIN - 1e-6); }));
    expect(l.reduce((s, x) => s + x.end - x.start, 0) / layoutShots(p).at(-1)!.end).toBeLessThanOrEqual(0.5);
  });
  it('mêmes coupes, mêmes temps, mêmes cases ; toujours le même choix ; refait, il n’empile rien', () => {
    const cut = (x: Project) => x.shots.map((s) => [s.id, s.duration, s.pageId, s.rect]); expect(cut(p)).toEqual(cut(edit()));
    expect(withStyles(edit())).toEqual(p); expect(withStyles(p)).toEqual(p);
  });
  it('un effet posé à la main n’est jamais remplacé par un style', () => {
    // these two would be shown side by side: a question, then its answer
    for (const k of ['dechire', 'coeur'] as const) {
      const x = withMomentAt(edit(), 's3', k)!, was = x.shots[3], q = withMoments(withStyles(x)).shots[3];
      expect(q.stage!.mix, k).toBeUndefined(); expect(q.transition).toBe(was.transition); expect(q.stage!.moment!.kind).toBe(was.stage!.moment!.kind); expect(q.stage!.moment!.own).toBe(true);
    }
  });
  it('on revient à la case seule, exactement comme avant', () => {
    expect({ ...p, shots: p.shots.map(alone) }.shots.filter((_, i) => p.shots[i].stage!.mix)).toEqual(edit().shots.filter((_, i) => p.shots[i].stage!.mix));
    expect(withoutStaging(p).shots.every((s) => !s.stage)).toBe(true);
  });
  it('« Case par case » mélange de lui-même', () => {
    const x = withStagedFinish({ ...edit(), staging: undefined, shots: edit().shots.map((s) => ({ ...s, stage: undefined, path: undefined, auto: { duration: s.duration, layout: 'full' as const, motion: s.motion, transition: s.transition } })) } as unknown as Project, 'cases');
    expect(x.shots.some((s) => s.stage?.mix)).toBe(true); expect(x.shots.filter((s) => s.stage?.mix).length).toBeLessThan(x.shots.length * 0.6);
  });
});

describe('mélange des styles : à la main', () => {
  it('chaque style se pose sur une case qui s’y prête, et se retire', () => {
    const e = edit(), whole = { ...e, pages: [...e.pages, { ...e.pages[3], id: 'couv', kind: 'cover' as const }] };
    for (const k of Object.keys(MIX_FR) as MixKind[]) { const { p, shot } = wear(whole, k); expect(shot.stage!.mix).toMatchObject({ kind: k, own: true }); const back = withStyle(p, shot.id, null)!; expect(back.shots.some((s) => s.stage?.mix)).toBe(false); expect(back.shots.map((s) => s.duration)).toEqual(whole.shots.map((s) => s.duration)); }
  });
  it('un choix fait à la main n’est pas défait par le mélange automatique', () => {
    const { p, shot } = wear(edit(), 'regard'); expect(withStyles(p).shots.find((s) => s.id === shot.id)!.stage!.mix).toEqual(shot.stage!.mix);
  });
  it('une case qui ne s’y prête pas garde son plan', () => {
    const p = edit(), bare = { ...p, pages: p.pages.map((g) => ({ ...g, faces: [] })) };
    expect(withStyle(bare, 's5', 'regard')).toBeNull(); expect(withStyle(p, 's1', 'mur')).toBeNull(); expect(withStyle(p, p.shots.at(-1)!.id, 'duo')).toBeNull();
  });
  it('une case changée à la main change dans tout le tableau', () => {
    const { p, shot } = wear(edit(), 'duo'), n = p.shots.indexOf(shot), moved = { ...p, shots: p.shots.map((s, i) => (i === n + 1 ? { ...s, pageId: 'pg3', rect: splash[0] } : s)) };
    expect(piecesOf(moved, moved.shots[n])[1]).toMatchObject({ pageId: 'pg3', rect: splash[0] });
  });
});

describe('mélange des styles : l’image', () => {
  for (const format of ['9:16', '16:9'] as const) {
    const { w: W, h: H } = FORMATS[format], steps = [0, 0.1, 0.25, 0.5, 0.75, 1];
    it(`${format} : chaque morceau reste dans sa case, net, dans l’image une fois posé, au-dessus des mots`, () => {
      for (const k of ['duo', 'pile', 'regard', 'detail'] as const) {
        const { p, shot } = wear(edit(format), k); expect(isBoard(shot)).toBe(true);
        for (const at of steps) for (const c of boardAt(p, shot, at * shot.duration, W, H)) {
          expect(c.view.x).toBeGreaterThanOrEqual(c.piece.rect.x - 1); expect(c.view.x + c.view.w).toBeLessThanOrEqual(c.piece.rect.x + c.piece.rect.w + 1); expect(c.view.y).toBeGreaterThanOrEqual(c.piece.rect.y - 1); expect(c.view.y + c.view.h).toBeLessThanOrEqual(c.piece.rect.y + c.piece.rect.h + 1);
          // never stretched, never enlarged beyond what stays sharp
          expect(c.box.w / c.box.h / (c.view.w / c.view.h)).toBeCloseTo(1, 2); expect(c.box.w / c.view.w).toBeLessThan(3.5);
        }
        const end = boardAt(p, shot, shot.duration, W, H);
        if (k !== 'regard') for (const { box: b } of end) { expect(b.x).toBeGreaterThan(0); expect(b.x + b.w).toBeLessThan(W); expect(b.y).toBeGreaterThan(H * 0.04); }
        expect(boardFloor(p, shot, W, H)).toBeLessThan(H * (format === '9:16' ? 0.66 : 0.76));
      }
    });
    it(`${format} : les mots se tiennent sous les cases`, () => {
      const p = withStyles(edit(format)), U = Math.min(W, H), places = captionPlaces(p);
      for (const t of layoutShots(p)) if (isBoard(t.shot)) { const mid = (t.start + t.end) / 2, spot = places.at(mid)!; if (spot.s >= t.start - 0.06 && spot.e <= t.end) expect(spot.y * H).toBeGreaterThan(boardFloor(p, t.shot, W, H) + U * 0.02); }
    });
  }
  it('un mot qui déborde d’un rien sur la case suivante est placé d’après la sienne', () => {
    // the last word of a shot, said alone, ends just after the cut; the next panel is tall and filled by a figure
    let seen = 0; const e = edit(), t = layoutShots(e);
    t.forEach(({ end }, i) => {
      const next = e.shots[i + 1]; if (i < 2 || next?.pageId !== 'pg1' || e.shots[i].pageId === 'pg1') return;
      const words = e.audio[0].words!.map((w) => ({ ...w })), last = words.findLast((w) => w.s < end - 0.05)!; words.forEach((w) => { if (w !== last && w.s < end && w.e > end - 0.75) { w.e = end - 0.75; w.s = Math.min(w.s, w.e - 0.05); w.w = 'mot.'; } if (w.s >= end - 0.05 && w.s < end + 0.06) w.s = end + 0.06; }); last.s = end - 0.35; last.e = end + 0.05;
      const with_ = (bodies: object[]) => ({ ...e, id: `deborde${i}${bodies.length}`, audio: [{ ...e.audio[0], words }], subtitles: [{ ...e.subtitles[0], words }], pages: e.pages.map((g) => (g.id === 'pg1' ? { ...g, faces: [], bodies } : g)) }) as unknown as Project;
      expect(captionPlaces(with_([{ ...next.rect, y: next.rect.y + next.rect.h * 0.2, h: next.rect.h * 0.8, score: 1 }])).at(last.s + 0.1)!.y).toBeCloseTo(captionPlaces(with_([])).at(last.s + 0.1)!.y, 3); seen++;
    });
    expect(seen).toBeGreaterThan(1);
  });
  it('d’une case à l’autre du tableau, rien ne saute : seule la lumière change', () => {
    for (const k of ['duo', 'pile'] as const) {
      const { p, shot } = wear(edit(), k), n = p.shots.indexOf(shot), next = p.shots[n + 1], a = boardAt(p, shot, shot.duration, 1080, 1920), b = boardAt(p, next, 0, 1080, 1920);
      for (const c of a) { const same = b.find((x) => x.piece.pageId === c.piece.pageId && x.piece.rect.x === c.piece.rect.x && x.piece.rect.y === c.piece.rect.y)!; expect(Math.abs(same.box.x - c.box.x) + Math.abs(same.box.y - c.box.y)).toBeLessThan(0.5); expect(same.dim).toBeCloseTo(c.dim, 5); expect(same.view.w).toBeCloseTo(c.view.w, 3); }
    }
  });
  it('le mur finit exactement sur la case, sans revenir en arrière ; les cases racontées sont autour, jamais dessus', () => {
    const { p, shot } = wear(edit(), 'mur'); let last = 0;
    for (let t = 0; t <= shot.duration; t += 0.05) { const z = wallZoom(shot, t); expect(z).toBeGreaterThanOrEqual(last); last = z; } expect(last).toBe(1);
    const cards = wallCards(p, shot, 1080, 1920); expect(cards.length).toBeGreaterThanOrEqual(6);
    for (const { box: b } of cards) expect(b.x > 1080 * 0.9 || b.x + b.w < 1080 * 0.1 || b.y > 1920 * 0.9 || b.y + b.h < 1920 * 0.1).toBe(true);
  });
  it('un grand dessin plein écran couvre tout, et se recadre pour l’autre format', () => {
    const { p, shot } = wear(edit(), 'plein'); for (const k of shot.path!) { const vh = k.vw / (9 / 16); expect(k.cx - k.vw / 2).toBeGreaterThanOrEqual(shot.rect.x - 1); expect(k.cx + k.vw / 2).toBeLessThanOrEqual(shot.rect.x + shot.rect.w + 1); expect(k.cy - vh / 2).toBeGreaterThanOrEqual(shot.rect.y - 1); expect(k.cy + vh / 2).toBeLessThanOrEqual(shot.rect.y + shot.rect.h + 1); }
    const wide = withFormat(p, '16:9'), s = wide.shots.find((q) => q.id === shot.id)!; expect(s.path).not.toEqual(shot.path); expect(withFormat(wide, '9:16').shots.find((q) => q.id === shot.id)!.path).toEqual(shot.path);
  });
  it('une carte posée fait un petit bruit de papier, une case seule n’en fait pas', () => {
    const { p, shot } = wear(edit(), 'detail'), t = layoutShots(p).find((x) => x.shot.id === shot.id)!; expect(landsAt(shot)).toBeGreaterThan(0);
    expect(sfxEvents(p).filter((e) => e.t > t.start && e.t < t.end && e.kind === 'card')).toHaveLength(1); expect(sfxEvents(edit()).some((e) => e.kind === 'card')).toBe(false);
    // it never takes the place of a strong sound
    const strong = (x: Project) => sfxEvents({ ...x, autoSfx: { on: true, volume: 0.5, perMin: 1 }, shots: x.shots.map((s, i) => (i === x.shots.length - 2 ? { ...s, sfx: 'impact' as const } : s)) }).some((e) => e.kind === 'impact'); expect(strong(p)).toBe(true);
  });
});

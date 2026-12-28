import { describe, expect, it } from 'vitest';
import { clearPart, OPENING, screenCamera, simplyTold, SOFT, unruled } from '../src/engine/alternate';
import { evalPath } from '../src/engine/camerapath';
import { cardAt } from '../src/engine/render';
import { openingsFor, withOpening, withoutOpening } from '../src/engine/identity';
import { clearOfWords, openedOn, startsLarge, withFormat, withLargerPages, withMoments, withStyle, withStyles } from '../src/engine/staging';
import { trimmed } from '../src/engine/alone';
import { withIdentity } from '../src/lib/identity';
import { sfxEvents } from '../src/engine/sfx';
import { layoutShots } from '../src/engine/timeline';
import type { Project, Rect, Shot } from '../src/types';
import { say } from './stagedEdit';

/** a page of wide strips, one of tall panels, one great drawing */
const A = 9 / 16, strips = [0, 1, 2, 3].map((i) => ({ x: 40, y: 40 + i * 540, w: 1420, h: 510 })), talls = [{ x: 40, y: 40, w: 690, h: 1080 }, { x: 770, y: 40, w: 690, h: 1080 }, { x: 40, y: 1160, w: 690, h: 1060 }, { x: 770, y: 1160, w: 690, h: 1060 }], splash = [{ x: 0, y: 0, w: 1500, h: 2260 }];
const face = (r: Rect) => ({ x: r.x + r.w * 0.55, y: r.y + r.h * 0.18, w: r.h * 0.2, h: r.h * 0.24, s: 1, n: 1 });
const LINES: [string, number, number][] = [
  ['La ville est calme ce matin.', 0, 0], ['Un gardien marche dans la rue.', 1, 0], ['Il regarde la grande porte.', 1, 1], ['La porte est ouverte depuis hier.', 0, 1], ['Il entre sans faire de bruit.', 1, 2], ['Le couloir est long et noir.', 1, 3],
  ['Au fond, une lumière brille.', 2, 0], ['Il avance encore un peu.', 1, 2], ['Il avance vers la lumière.', 1, 2], ['Une statue le regarde.', 0, 3], ['Le sol tremble sous ses pieds.', 1, 0], ['Tout le palais s’écroule.', 2, 0], ['Il court vers la sortie.', 1, 1], ['Le jour se lève enfin.', 0, 0],
];
function edit(more: Partial<Project> = {}): Project {
  const pages = [strips, talls, splash].map((panels, i) => ({ id: 'pg' + i, name: 'p' + i, mediaId: 'm' + i, width: 1500, height: 2260, kind: 'story', panels, faces: panels.map(face), letters: [] })), words = say(LINES.map((l) => l[0]).join(' ')), T = words[words.length - 1].e + 0.6; let n = 0;
  const starts = LINES.map(([s]) => { const at = words[n].s; n += s.split(' ').length; return at; });
  const shots = LINES.map(([sentence, pg, k], i) => {
    const r = pages[pg].panels[k], vw = Math.max(r.w, r.h * A), key = { cx: r.x + r.w / 2, cy: r.y + r.h / 2, ease: 'smooth' };
    return { id: 's' + i, pageId: 'pg' + pg, rect: r, duration: +((starts[i + 1] ?? T) - (i ? starts[i] : 0)).toFixed(3), layout: 'full', framing: 'fit', motion: 'auto', transition: i % 2 ? 'glide' : 'slide', transitionDur: 0.4, shake: 0, sfx: i === 11 ? 'impact' : 'none', caption: { text: '' }, stage: { treat: 'push', plain: true, aim: r }, path: [{ t: 0, vw, ...key }, { t: 1, vw: vw * 0.95, ...key }], match: { sentence } };
  });
  return { id: 'essai', name: 'essai', format: '9:16', pages, shots, fx: [], overlays: [], staging: 'cases', background: 'chaine', autoSfx: { on: true, volume: 0.5 }, look: {}, subtitleStyle: { y: 0.72, mode: 'vivant', preset: 'tiktok' }, audio: [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'mv', start: 0, offset: 0, duration: T, sourceDuration: T, volume: 1, fadeIn: 0, fadeOut: 0, words }], subtitles: [{ s: 0, e: T, text: '', words }], ...more } as unknown as Project;
}
const large = (s: Shot) => !!s.stage?.mix?.screen;

/** once open, frame by frame: only the panel, sharp enough */
function fills(p: Project, W: number, H: number) {
  for (const t of layoutShots(p).filter((q) => large(q.shot))) for (let k = OPENING + 0.02; k < t.shot.duration; k += 1 / 30) {
    const { view: v, card: c } = cardAt(p, t.shot, k / t.shot.duration, W, H), r = t.shot.rect;
    expect(c.w / v.w).toBeGreaterThan(0.995); expect(c.h / v.h).toBeGreaterThan(0.995); expect(v.w).toBeGreaterThanOrEqual((W / 2.2) * SOFT - 1);
    expect(v.x).toBeGreaterThanOrEqual(r.x - 0.5); expect(v.y).toBeGreaterThanOrEqual(r.y - 0.5); expect(v.x + v.w).toBeLessThanOrEqual(r.x + r.w + 0.5); expect(v.y + v.h).toBeLessThanOrEqual(r.y + r.h + 0.5);
  }
}

describe('un récit raconté simplement : encadré, plein écran, encadré', () => {
  const p = withMoments(withStyles(edit())), l = p.shots.map(large);
  it('les deux façons alternent, sans jamais rester longtemps sur la même quand le dessin le permet', () => {
    expect(l.filter(Boolean).length).toBeGreaterThanOrEqual(5); expect(l.filter((x) => !x).length).toBeGreaterThanOrEqual(5);
    let run = 1, most = 1; for (let i = 1; i < l.length; i++) { run = l[i] === l[i - 1] ? run + 1 : 1; most = Math.max(most, run); } expect(most).toBeLessThanOrEqual(3);
  });
  it('rien d’autre : ni combat, ni vote, ni moment à effet ; le coup est en plein écran', () => {
    for (const s of p.shots) { expect(s.stage?.moment).toBeUndefined(); expect(s.stage?.bars).toBeUndefined(); expect(s.stage?.mix?.kind ?? 'plein').toBe('plein'); }
    expect(l[11]).toBe(true); expect(p.shots[11].stage!.mix!.was.sfx).toBe('impact');
  });
  it('chaque choix dit pourquoi, et refaire le montage donne le même', () => {
    for (const s of p.shots.filter(large)) expect(s.why).toMatch(/plein écran/);
    const again = withMoments(withStyles(p)); expect(again.shots).toEqual(p.shots);
  });
  it('à l’image, la case remplit vraiment l’écran, sans jamais montrer autre chose qu’elle', () => fills(p, 1080, 1920));
  it('pages agrandies : des cases trop petites remplissent maintenant l’écran ; rien à gagner, rien ne bouge', () => {
    // panels of the shape of a wide screen, a little too small to fill it
    const e = edit(), less = (r: Rect): Rect => (r.w === 1420 ? { ...r, ...(r.y === 40 ? { w: 900, h: 480 } : { w: 700, h: 380 }) } : r), q = withMoments(withStyles({ ...e, pages: e.pages.map((g) => ({ ...g, panels: g.panels!.map(less) })), shots: e.shots.map((x) => ({ ...x, rect: less(x.rect) })) }));
    const v = clearOfWords(q), w = withFormat(v, '16:9'), k = w.shots.filter(large).length; expect(withLargerPages(w)).toBeNull();
    const x = withLargerPages({ ...w, pages: w.pages.map((g) => ({ ...g, fine: g.mediaId + '2' })) })!; expect(x.more).toBeGreaterThan(0); expect(x.project.shots.filter(large).length).toBe(k + x.more);
    expect(x.project.shots.map((s) => [s.id, s.duration, s.rect])).toEqual(w.shots.map((s) => [s.id, s.duration, s.rect])); expect(withLargerPages(x.project)).toBeNull();
    expect(withLargerPages({ ...w, effects: 'riches', pages: w.pages.map((g) => ({ ...g, fine: 'f' })) })).toBeNull();
  });
  it('en 16:9 aussi : les cases qui remplissent un écran large ne sont pas les mêmes, et revenir au vertical rend le même montage', () => {
    const v = clearOfWords(p), w = withFormat(v, '16:9'), k = w.shots.map(large); expect(k).not.toEqual(l); expect(k.filter(Boolean).length).toBeGreaterThanOrEqual(3); fills(w, 1920, 1080);
    const back = withFormat(w, '9:16'); expect(back.shots.map((s) => [s.path, s.stage!.mix, s.transition])).toEqual(v.shots.map((s) => [s.path, s.stage!.mix, s.transition]));
  });
  it('une case déjà à l’écran s’ouvre depuis là où elle est', () => {
    const n = p.shots.findIndex((s) => s.stage?.mix?.screen === 'opens'), a = p.shots[n - 1], b = p.shots[n];
    expect(n).toBeGreaterThan(0); expect(b.rect).toEqual(a.rect); const x = evalPath(a.path!, 1), y = evalPath(b.path!, 0); expect(Math.abs(x.cx - y.cx) + Math.abs(x.vw - y.vw)).toBeLessThan(2); expect(b.path![1].t * b.duration).toBeCloseTo(OPENING, 1);
  });
  it('les effets restent là pour qui les demande, et ce qui est choisi à la main ne bouge pas', () => {
    expect(simplyTold(edit())).toBe(true); expect(simplyTold(edit({ effects: 'riches' }))).toBe(false); expect(simplyTold(edit({ moments: 2 }))).toBe(false); expect(simplyTold(edit({ subject: 'theorie' }))).toBe(false); expect(simplyTold(edit({ subject: 'theorie', effects: 'simple' }))).toBe(true);
    expect(withStyles(edit({ effects: 'riches' })).shots.some(large)).toBe(false);
    const mine = withStyle(edit(), 's11', 'plein')!, x = withStyles(mine); expect(x.shots[11].stage!.mix).toEqual(mine.shots[11].stage!.mix); expect(x.shots[11].path).toEqual(mine.shots[11].path);
  });
  it('une caméra corrigée à la main reste, même quand Forge refait l’alternance', () => {
    const i = l.indexOf(true), mine = { ...p, shots: p.shots.map((s, k) => (k === i ? { ...s, path: [{ ...s.path![0], vw: s.path![0].vw - 9 }, s.path![1]] } : s)) }, x = withStyles(mine);
    expect(x.shots[i].path).toEqual(mine.shots[i].path); expect(large(x.shots[i])).toBe(true); const w = withFormat(mine, '16:9'); fills(w, 1920, 1080); const b = withFormat(w, '9:16').shots[i]; expect([b.path, b.stage!.mix, b.transition]).toEqual([mine.shots[i].path, mine.shots[i].stage!.mix, 'cut']);
  });
  it('revenir aux effets donne le même montage que si on ne les avait jamais quittés', () => {
    const src = edit(), rich = (p: Project) => withStyles({ ...p, effects: 'riches' }).shots.map(({ path, transition, transitionDur, shake, sfx, stage }) => ({ path, transition, transitionDur, shake, sfx, stage }));
    expect(rich(withStyles(src))).toEqual(rich(src));
  });
});
describe('les mots ne se lisent jamais sur une bulle ou un visage', () => {
  // the whole foot of the page is written over: no place is left there, and none above, where the face is
  const p0 = edit(), pages = p0.pages.map((g) => (g.id === 'pg2' ? { ...g, faces: [{ x: 350, y: 60, w: 800, h: 900, s: 1, n: 1 }], letters: [{ x: 150, y: 960, w: 1200, h: 1240 }] } : g)) as Project['pages'], src = withMoments(withStyles({ ...p0, pages })), p = clearOfWords(src);
  it('la caméra se pose, ou la case reste encadrée ; les autres ne changent pas de façon au hasard', () => {
    expect(src.shots.filter((s) => s.pageId === 'pg2').every(large)).toBe(true);
    for (const s of p.shots.filter((q) => q.pageId === 'pg2')) expect(!large(s) || s.stage!.mix!.calm).toBe(true);
    expect(p.shots.filter(large).length).toBeGreaterThanOrEqual(5); expect(clearOfWords(src)).toEqual(p);
  });
  it('rien à corriger : le montage est rendu tel quel', () => { const x = edit({ effects: 'riches' }); expect(clearOfWords(x)).toBe(x); });
});
describe('la caméra d’une case en plein écran', () => {
  const look = { aspect: A, tight: 400, d: 3 };
  it('refuse une bande trop fine (floue) et une case dont on ne verrait qu’un coin', () => {
    expect(screenCamera({ x: 0, y: 0, w: 1400, h: 400 }, { x: 0.5, y: 0.5 }, look)).toBeNull();
    expect(screenCamera({ x: 0, y: 0, w: 2600, h: 760 }, { x: 0.5, y: 0.5 }, look)).toBeNull();
  });
  it('refuse de couper des deux côtés le texte d’une bulle', () => {
    const r = { x: 0, y: 0, w: 800, h: 1250 }, at = { x: 0.5, y: 0.4 }, wide = { x: 0, y: 950, w: 790, h: 280 };
    expect(screenCamera(r, at, look)).not.toBeNull(); expect(screenCamera(r, at, { ...look, letters: [{ ...wide, x: 60, w: 560 }] })).not.toBeNull();
    expect(screenCamera(r, at, { ...look, letters: [wide] })).toBeNull();
  });
  it('traverse une case large vers ce qui compte, et laisse de l’air au-dessus des têtes', () => {
    const r = { x: 0, y: 0, w: 1400, h: 1400 }, f = { x: 1000, y: 200, w: 120, h: 150 }, k = screenCamera(r, { x: 0.76, y: 0.25 }, { ...look, faces: [f] })!, a = k[0], b = k[k.length - 1];
    expect(b.cx).toBeGreaterThan(a.cx + 100); expect(b.cy - b.vw / A / 2).toBeLessThanOrEqual(f.y - f.h * 0.4); expect(b.cx - b.vw / 2).toBeLessThan(f.x); expect(b.cx + b.vw / 2).toBeGreaterThan(f.x + f.w);
  });
  it('une case en biais ou coupée par une autre : seulement ce qui est à elle', () => {
    const r = { x: 200, y: 0, w: 1200, h: 1800 }, shape = [{ x: 200, y: 0 }, { x: 1400, y: 0 }, { x: 1400, y: 1620 }, { x: 610, y: 1800 }], q = clearPart(r, A, shape);
    expect(q.x).toBeGreaterThanOrEqual(200 + ((q.y + q.h) / 1800) * 400 - 40); expect(Math.min(q.w, q.h * A)).toBeGreaterThan(700);
    const over = { x: 870, y: 620, w: 480, h: 530 }, s = clearPart({ x: 0, y: 860, w: 1430, h: 950 }, A, undefined, [over, { x: 0, y: 860, w: 1430, h: 950 }]);
    expect(s.x + s.w <= over.x || s.y >= over.y + over.h).toBe(true); expect(Math.min(s.w, s.h * A)).toBeGreaterThan(450);
  });
});

describe('un récit s’ouvre sur un splash', () => {
  // the great page of the issue is only shown later
  const e = edit(), p = clearOfWords(withMoments(withStyles({ ...e, shots: e.shots.map((s, i) => (i ? s : { ...s, transition: 'cut' as const, transitionDur: 0 })) }))), x = openedOn(p, 'splash'), f = x.shots[0], len = (q: Project) => q.shots.reduce((n, s) => n + s.duration, 0);
  it('la première image est la grande planche, déjà plein écran, avec un coup ; la durée et la voix ne bougent pas', () => {
    expect(openingsFor(p)).toContain('splash'); expect(x.opening).toBe('splash'); expect(f.pageId).toBe('pg2'); expect(f.sfx).toBe('impact'); expect(len(x)).toBeCloseTo(len(p), 2);
    for (const [W, H, q] of [[1080, 1920, x], [1920, 1080, withFormat(x, '16:9')]] as const) for (const k of [0, 0.03, 0.2, 0.6, 1]) {
      const { view: v, card: c } = cardAt(q, q.shots[0], k, W, H), r = q.shots[0].rect;
      expect(c.w / v.w).toBeGreaterThan(0.995); expect(c.h / v.h).toBeGreaterThan(0.995); expect(v.x).toBeGreaterThanOrEqual(r.x - 0.5); expect(v.y + v.h).toBeLessThanOrEqual(r.y + r.h + 0.5);
    }
  });
  it('le coup tombe dans un silence de la voix, fort ; sans silence, dès la première image, plus bas', () => {
    const w = p.audio[0].words!, quiet: Project = { ...p, audio: [{ ...p.audio[0], words: w.map((q, i) => (i === 1 ? { ...q, e: w[2].s - 0.4 } : q)) }] }, q = openedOn(quiet, 'splash'), h = q.shots[0].stage!.mix!.hit!, e = sfxEvents(q)[0], f0 = sfxEvents(x)[0];
    expect(h).toBeCloseTo(w[2].s - 0.37, 2); expect(e.t).toBeCloseTo(h, 3); expect(e.kind).toBe('impact'); expect(f.stage!.mix!.hit).toBeUndefined(); expect(f0.t).toBe(0); expect(e.gain).toBeGreaterThan(f0.gain * 2);
    // the camera is thrown on it, not before
    const d = q.shots[0].duration, at = (t: number) => evalPath(q.shots[0].path!, t / d).vw; expect(at(h - 0.02) / at(0)).toBeGreaterThan(0.98); expect(at(h + 0.2) / at(0)).toBeLessThan(0.95);
    const back = withFormat(withFormat(q, '16:9'), '9:16').shots[0]; expect(back.path).toEqual(q.shots[0].path); expect(back.stage!.mix!.hit).toBe(h);
  });
  it('elle laisse la place entre deux mots, et la suite repart encadrée', () => {
    const at = f.duration, w = x.audio[0].words!; expect(at).toBeGreaterThanOrEqual(0.6); expect(w.some((q) => q.s < at - 0.09 && q.e > at + 0.09 && at < q.s + 0.05)).toBe(false);
    expect(x.shots[1].id).toBe(p.shots[0].id); expect(large(x.shots[1])).toBe(false);
  });
  it('la retirer rend le montage exact, refaire le montage la garde', () => {
    expect(openedOn(x, 'direct').shots).toEqual(p.shots); expect(withStyles(x).shots).toEqual(x.shots); expect(withoutOpening(withOpening(p, 'splash')).shots).toEqual(p.shots);
  });
  it('sans grande planche, pas de splash : jamais une petite case étirée', () => {
    const small = { ...p, pages: p.pages.map((g) => (g.id === 'pg2' ? { ...g, kind: 'cover' as const } : g)) }; expect(openingsFor(small)).not.toContain('splash');
  });
});

describe('un Short s’ouvre en grand, sur ce que disent ses premiers mots', () => {
  const e = edit(), len = (q: Project) => q.shots.reduce((n, s) => n + s.duration, 0);
  const made = (page: string, k: number, more: Partial<Project> = {}): Project => { const g = e.pages.find((q) => q.id === page)!, r = g.panels![k]; const q = clearOfWords(withMoments(withStyles({ ...e, ...more, shots: e.shots.map((s, i) => (i ? s : { ...s, pageId: page, rect: r, transition: 'cut' as const, transitionDur: 0 })) }))); return { ...q, shots: q.shots.map((s, i) => (i ? s : unruled(s, true))) }; };
  const start = (q: Project) => cardAt(q, q.shots[0], 0, 1080, 1920);
  it('la case dite remplit l’écran dès la première image, seule, sans le papier ni les cases d’à côté', () => {
    const p = made('pg1', 1), x = startsLarge(p), f = x.shots[0], r = e.pages[1].panels![1]; expect(f.id).toBe(p.shots[0].id); expect(f.pageId).toBe('pg1'); expect(len(x)).toBeCloseTo(len(p), 2); expect(large(f)).toBe(true); expect(f.why).toContain('Short');
    for (const k of [0, 0.4, 1]) { const { view: v, card: c } = cardAt(x, f, k, 1080, 1920); expect(c.w / v.w).toBeGreaterThan(0.995); expect(v.x).toBeGreaterThanOrEqual(r.x - 0.5); expect(v.x + v.w).toBeLessThanOrEqual(r.x + r.w + 0.5); expect(v.y).toBeGreaterThanOrEqual(r.y - 0.5); expect(v.y + v.h).toBeLessThanOrEqual(r.y + r.h + 0.5); }
    expect(startsLarge(x).shots).toEqual(x.shots);
  });
  it('trop petite dans le scan, elle n’est pas étirée : sa page entière, puis la caméra fonce dessus', () => {
    const p = made('pg0', 1), x = startsLarge(p); expect(x.opening).toBe('page'); expect(start(x).view.h).toBeGreaterThan(2000); expect(len(x)).toBeCloseTo(len(p), 2);
  });
  it('un autre style de montage n’est pas touché', () => { const p = made('pg1', 1, { staging: 'cinema' }); expect(startsLarge(p).shots).toEqual(p.shots); });
});

describe('un récit dont un personnage dit les premiers mots', () => {
  // the first panel of a page of four strips, a balloon beside the one who speaks
  const e = edit(), r0 = e.pages[0].panels![1], balloon = { x: r0.x + 180, y: r0.y + 120, w: 260, h: 110 };
  const base: Project = { ...e, pages: e.pages.map((g, i) => (i ? g : { ...g, letters: [balloon] })), shots: e.shots.map((s, i) => (i ? s : { ...s, rect: r0, stage: { ...s.stage!, aim: r0 }, transition: 'cut', transitionDur: 0, match: { ...s.match!, quote: true as const } })) };
  const p = clearOfWords(withMoments(withStyles(base))), x = openedOn(p, 'page'), f = x.shots[0];
  it('s’ouvre sur la page où c’est dit, entière et plein écran, puis plonge sur celui qui parle et sa bulle', () => {
    expect(openingsFor(p)).toContain('page'); expect(f.pageId).toBe('pg0'); expect(f.sfx).toBe('impact'); expect(f.relief).toBeNull();
    const at = (k: number) => cardAt(x, f, k, 1080, 1920), a = at(0), b = at(1), who = e.pages[0].faces![1];
    expect(a.card.w / a.view.w).toBeGreaterThan(0.995); expect(a.view.h).toBeGreaterThan(2000); expect(b.view.w).toBeLessThan(a.view.w * 0.75);
    for (const q of [balloon, who]) { expect(b.view.x).toBeLessThanOrEqual(q.x); expect(b.view.x + b.view.w).toBeGreaterThanOrEqual(q.x + q.w); expect(b.view.y).toBeLessThanOrEqual(q.y); expect(b.view.y + b.view.h).toBeGreaterThanOrEqual(q.y + q.h); }
    for (const k of [0, 0.3, 0.5, 1]) { const v = at(k).view; expect(v.x).toBeGreaterThanOrEqual(f.rect.x - 0.5); expect(v.y).toBeGreaterThanOrEqual(f.rect.y - 0.5); expect(v.y + v.h).toBeLessThanOrEqual(f.rect.y + f.rect.h + 0.5); }
  });
  it('la retirer rend le montage exact, et changer de format aller-retour aussi', () => {
    expect(openedOn(x, 'direct').shots).toEqual(p.shots); expect(withFormat(withFormat(x, '16:9'), '9:16').shots[0].path).toEqual(f.path);
    const w = withFormat(x, '16:9'); for (const k of [0, 0.5, 1]) { const { view: v, card: c } = cardAt(w, w.shots[0], k, 1920, 1080); expect(c.w / v.w).toBeGreaterThan(0.995); expect(c.h / v.h).toBeGreaterThan(0.995); }
  });
  it('Forge la choisit tout seul pour un récit ; une ouverture choisie à la main reste', () => {
    const y = withIdentity(p); expect([y.opening, y.autoOpening]).toEqual(['page', 'page']); expect(y.shots[0].stage!.mix!.to).toEqual(r0);
    const hand = withIdentity({ ...p, opening: 'direct', autoOpening: 'page' }); expect(hand.opening).toBe('direct'); expect(hand.shots[0].stage?.mix?.to).toBeUndefined();
  });
  it('une case encadrée est coupée juste à l’intérieur de son trait : aucun filet de papier au bord', () => {
    const y = { ...x, background: 'chaine' as const }, i = y.shots.findIndex((s, k) => k > 0 && s.stage?.plain && !s.shape && !s.stage.mix), s = y.shots[i], r = s.rect, t = trimmed(y, s), e = t.x - r.x;
    expect(i).toBeGreaterThan(0); expect(e).toBeGreaterThan(2); expect(e).toBeLessThanOrEqual(Math.min(r.w, r.h) * 0.03 + 1e-6); expect(t.w).toBeCloseTo(r.w - e * 2, 5); expect(t.h).toBeCloseTo(r.h - e * 2, 5);
    for (const k of [0, 0.5, 1]) { const c = cardAt(y, s, k, 1080, 1920).card; expect(c.y).toBeGreaterThanOrEqual(t.y - 1e-6); expect(c.y + c.h).toBeLessThanOrEqual(t.y + t.h + 1e-6); }
    // on another ground, or cut along its own slanted sides, it is as it was
    expect(trimmed({ ...y, background: 'paper' }, s)).toEqual(r); expect(trimmed(y, { ...s, shape: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }] })).toEqual(r);
  });
});

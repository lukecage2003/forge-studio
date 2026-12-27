/**
 * Visual regression scene: synthetic comic pages (no copyrighted art) and a
 * project that exercises every transition, camera move and look option.
 * Loaded in the browser by run.cjs through the Vite dev server.
 */
import type { Mix } from '../../src/engine/mix';
import { WALL } from '../../src/engine/viz/wall';
import { importImage } from '../../src/engine/media';
import { wordsOf } from '../../src/engine/readAlong';
import { createRenderer, loadFonts } from '../../src/engine/render';
import { newProject, newShot } from '../../src/store';
import { layoutShots } from '../../src/engine/timeline';
import type { Pointed, Project, Rect, Shot, Transition, Motion } from '../../src/types';

function page(seed: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 800; c.height = 1200;
  const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 1200);
  const hues = [12, 48, 200, 280, 140, 330];
  const boxes = [[30, 30, 740, 360], [30, 420, 360, 360], [410, 420, 360, 360], [30, 810, 740, 360]];
  boxes.forEach(([bx, by, bw, bh], i) => {
    const h = hues[(i + seed) % hues.length];
    const g = x.createLinearGradient(bx, by, bx + bw, by + bh);
    g.addColorStop(0, `hsl(${h} 70% 55%)`); g.addColorStop(1, `hsl(${(h + 40) % 360} 60% 25%)`);
    x.fillStyle = g; x.fillRect(bx, by, bw, bh);
    x.fillStyle = 'rgba(255,255,255,.85)';
    for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(bx + ((k * 97 + seed * 31) % bw), by + ((k * 61 + seed * 17) % bh), 14 + k * 6, 0, Math.PI * 2); x.fill(); }
    x.strokeStyle = '#111'; x.lineWidth = 8; x.strokeRect(bx, by, bw, bh);
    x.fillStyle = '#111'; x.font = 'bold 54px sans-serif'; x.fillText(`P${seed}·${i + 1}`, bx + 24, by + 70);
  });
  return c;
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));

export async function buildScene(extra: Partial<Project['look']> = {}, transitions?: Transition[]): Promise<Project> {
  await loadFonts();
  const p = newProject();
  p.format = '16:9';
  p.look = { ...p.look, parallax: false, balloonPop: false, handheld: 0.3, ...extra };
  for (let i = 0; i < 3; i++) {
    const { id } = await importImage(await toBlob(page(i)));
    p.pages.push({ id: 'pg' + i, name: 'page' + i, mediaId: id, width: 800, height: 1200 } as Project['pages'][number]);
  }
  const rects = [{ x: 30, y: 30, w: 740, h: 360 }, { x: 30, y: 420, w: 360, h: 360 }, { x: 410, y: 420, w: 360, h: 360 }, { x: 30, y: 810, w: 740, h: 360 }];
  const tr: Transition[] = transitions ?? ['cut', 'glide', 'fade', 'slide', 'zoom', 'whip', 'flash', 'slash', 'iris', 'glitch', 'dip', 'blur', 'burn'];
  const motions: Motion[] = ['auto', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'static'];
  const shots: Shot[] = [];
  tr.forEach((t, i) => {
    const s = newShot(p, {
      id: 's' + i, pageId: 'pg' + (i % 3), rect: rects[i % 4], duration: 2, transition: t, transitionDur: 0.6,
      motion: motions[i % motions.length], shake: i % 5 === 3 ? 0.7 : 0,
      layout: i === 4 ? 'page' : 'full',
    });
    s.caption.text = i % 2 ? `Plan ${i} — ${t}` : '';
    shots.push(s);
  });
  p.shots = shots;
  return p;
}

/** frames sampled mid-transition and mid-shot, as PNG data URLs */
export async function renderScene(p: Project, W = 640, H = 360): Promise<Record<string, string>> {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const rd = createRenderer(W, H);
  const out: Record<string, string> = {};
  for (const ts of layoutShots(p)) {
    const s = ts.shot;
    for (const [tag, t] of [['trans', ts.start + Math.min(s.transitionDur, s.duration) * 0.45], ['mid', ts.start + s.duration * 0.7]] as const) {
      rd.draw(ctx, p, t);
      out[`${s.id}-${s.transition}-${tag}`] = c.toDataURL('image/png');
    }
  }
  return out;
}

/** the GPU transitions (gl-transitions), sampled at 30 % and 60 % */
export async function renderGl(): Promise<Record<string, string>> {
  const ids: Transition[] = ['cut', 'crosszoom', 'warp', 'defocus', 'halftone', 'inkbleed', 'warpspeed', 'gravitylens', 'glitchdisplace', 'wipe'];
  const p = await buildScene({}, ids);
  p.shots = p.shots.map((s) => ({ ...s, transitionDur: 0.8, motion: 'static', shake: 0 }));
  const W = 640, H = 360;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const rd = createRenderer(W, H);
  const out: Record<string, string> = {};
  for (const ts of layoutShots(p).slice(1)) {
    for (const f of [0.3, 0.6]) {
      rd.draw(ctx, p, ts.start + ts.shot.transitionDur * f);
      out[`gl-${ts.shot.transition}-${Math.round(f * 100)}`] = c.toDataURL('image/png');
    }
  }
  return out;
}

/** manim-style chart and 3D scenes; first in 2D (no three.js yet: the fallback), then in 3D */
export async function renderScenes(): Promise<Record<string, string>> {
  const S3 = await import('../../src/engine/scene3d');
  const p = await buildScene({}, ['cut']);
  const rects = [{ x: 30, y: 30, w: 740, h: 360 }, { x: 30, y: 420, w: 360, h: 360 }, { x: 410, y: 420, w: 360, h: 360 }, { x: 30, y: 810, w: 740, h: 360 }];
  const items = rects.map((r, i) => ({ id: 'it' + i, label: ['Batman', 'Flash', 'Superman', 'Galactus'][i], sub: ['10', '1 000', '100 000', '1000000000'][i], pageId: 'pg' + (i % 3), rect: r }));
  const kinds = ['scale', 'orbit', 'cosmos', 'tiers'] as const;
  const W = 640, H = 360;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const out: Record<string, string> = {};
  const shoot = (tag: string) => {
    for (const k of kinds) {
      const proj = { ...p, shots: [{ ...p.shots[0], id: 'd', pageId: null, duration: 8, transition: 'cut' as const, transitionDur: 0, diagram: { kind: k, title: 'Échelle', items, links: [] } }] };
      const rd = createRenderer(W, H);
      for (const f of [0.15, 0.5, 0.9]) { rd.draw(ctx, proj, 8 * f); out[`${tag}-${k}-${Math.round(f * 100)}`] = c.toDataURL('image/png'); }
    }
  };
  // map, quote and a network without images (monograms)
  {
    const extra = [
      ['map', { kind: 'map', title: 'Le Wakanda', links: [], map: { pageId: 'pg0', rect: { x: 0, y: 0, w: 800, h: 1200 } }, items: [{ id: 'm1', label: 'Birnin Zana', sub: 'Capitale', x: 0.3, y: 0.25 }, { id: 'm2', label: 'Mont Bashenga', x: 0.7, y: 0.55 }, { id: 'm3', label: 'Frontière', sub: 'Ouest', x: 0.4, y: 0.85 }] }],
      ['quote', { kind: 'quote', title: '', links: [], items: [{ id: 'q', label: 'Je suis le dieu du tonnerre et je ne plierai pas', sub: 'Thor #80', pageId: 'pg1', rect: rects[1] }] }],
      ['network-noimg', { kind: 'network', title: 'Relations', items: [{ id: 'a', label: 'Thor' }, { id: 'b', label: 'Odin' }, { id: 'c', label: 'Loki' }, { id: 'd', label: 'Jane Foster' }], links: [{ a: 0, b: 1, label: 'fils', kind: 'famille', status: 'source' }, { a: 0, b: 2, label: 'rival', kind: 'ennemi', status: 'interpretation' }, { a: 0, b: 3, kind: 'allie', status: 'hypothese' }] }],
    ] as const;
    for (const [name, dg] of extra) {
      const proj = { ...p, shots: [{ ...p.shots[0], id: 'x', pageId: null, duration: 10, transition: 'cut' as const, transitionDur: 0, diagram: dg as never }] };
      const rd = createRenderer(W, H);
      for (const f of [0.1, 0.45, 0.95]) { rd.draw(ctx, proj, 10 * f); out[`d2-${name}-${Math.round(f * 100)}`] = c.toDataURL('image/png'); }
    }
  }
  if (!S3.has3D()) shoot('fallback2d');
  await S3.ensure3D();
  shoot('scene');
  // portrait (TikTok / Shorts)
  c.width = 360; c.height = 640;
  const p0 = p;
  for (const k of ['orbit', 'cosmos', 'tiers'] as const) {
    const proj = { ...p0, format: '9:16' as const, shots: [{ ...p0.shots[0], id: 'v', pageId: null, duration: 8, transition: 'cut' as const, transitionDur: 0, diagram: { kind: k, title: 'Échelle', items, links: [] } }] };
    const rd = createRenderer(360, 640);
    for (const f of [0.2, 0.9]) { rd.draw(ctx, proj, 8 * f); out[`portrait-${k}-${Math.round(f * 100)}`] = c.toDataURL('image/png'); }
  }
  return out;
}

/** motion-design transitions (smear, impact frames, ink frame), sampled across their length */
export async function renderMotion(): Promise<Record<string, string>> {
  const ids: Transition[] = ['cut', 'smear', 'impact', 'inkframe'];
  const p = await buildScene({}, ids);
  p.shots = p.shots.map((s) => ({ ...s, transitionDur: 0.7, motion: 'static', shake: 0 }));
  const W = 640, H = 360;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d')!;
  const rd = createRenderer(W, H);
  const out: Record<string, string> = {};
  for (const ts of layoutShots(p).slice(1)) {
    for (const f of [0.2, 0.4, 0.65, 0.9]) {
      rd.draw(ctx, p, ts.start + ts.shot.transitionDur * f);
      out[`mo-${ts.shot.transition}-${Math.round(f * 100)}`] = c.toDataURL('image/png');
    }
  }
  return out;
}

/** the sharpening pass, forced on (CI has software WebGL, where Forge skips it) */
export async function renderSharpen(): Promise<Record<string, string>> {
  const G = await import('../../src/engine/gl');
  const p = await buildScene({ sharpen: 0.8, handheld: 0 }, ['cut']);
  p.shots = p.shots.map((s) => ({ ...s, rect: { x: 60, y: 60, w: 200, h: 120 }, motion: 'static', shake: 0 }));
  const W = 640, H = 360;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const out: Record<string, string> = {};
  G.forceGlPasses(true);
  try { createRenderer(W, H).draw(c.getContext('2d')!, p, 1); out['sharpen-forced'] = c.toDataURL('image/png'); }
  finally { G.forceGlPasses(false); }
  return out;
}

/** justified grid layout, vertical frame: two wide panels, then three mixed ones */
export async function renderGrid(): Promise<Record<string, string>> {
  const p = await buildScene({ handheld: 0 }, ['cut']);
  p.format = '9:16';
  const wide = { x: 30, y: 30, w: 740, h: 360 }, sq = { x: 30, y: 420, w: 360, h: 360 }, low = { x: 30, y: 810, w: 740, h: 360 };
  const W = 360, H = 640;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const out: Record<string, string> = {};
  const cases: [string, typeof wide, { pageId: string; rect: typeof wide }[]][] = [
    ['grid-2wide', wide, [{ pageId: 'pg1', rect: low }]],
    ['grid-3mixed', sq, [{ pageId: 'pg1', rect: wide }, { pageId: 'pg2', rect: sq }]],
  ];
  for (const [tag, rect, group] of cases) {
    const proj = { ...p, shots: [{ ...p.shots[0], layout: 'grid' as const, rect, group, motion: 'static' as const, shake: 0, caption: { ...p.shots[0].caption, text: '' } }] };
    createRenderer(W, H).draw(c.getContext('2d')!, proj, 1.5);
    out[tag] = c.toDataURL('image/png');
  }
  return out;
}

/** every composition in every visual system, and the cinema effects over a page */
export async function renderViz(): Promise<Record<string, string>> {
  const [{ COMPOSITIONS }, { ensureViz }, { CINE }] = await Promise.all([import('../../src/engine/viz/scenes'), import('../../src/engine/viz'), import('../../src/engine/cine')]);
  const p = await buildScene({ handheld: 0 }, ['cut']); p.format = '9:16';
  const W = 270, H = 480, c = document.createElement('canvas'); c.width = W; c.height = H;
  const out: Record<string, string> = {}, x = c.getContext('2d')!, styles = ['cinema', 'documentaire', 'science', 'editorial'] as const;
  const labels = ['Paris', 'Le Caire', 'New York', 'Tokyo'], subs = ['1963', '1984', '2001', '2013'];
  let n = 0;
  for (const [kind, comps] of Object.entries(COMPOSITIONS)) for (const comp of comps!) {
    if (comp.id === WALL) continue; // drawn below in its four styles
    const visual = styles[n++ % styles.length]; // the four systems in turn: every composition once, every system seven times or more
    const diagram = { kind, title: 'Essai', visual, comp: comp.id, reveal: 'cascade', pageId: kind === 'map' ? 'pg1' : undefined, links: kind === 'network' ? [{ a: 0, b: 1, kind: 'allie' }, { a: 0, b: 2, kind: 'ennemi' }] : [],
      items: labels.slice(0, kind === 'versus' || comp.id === 'collision' ? 2 : 4).map((label, i) => ({ id: 'i' + i, label, sub: subs[i], value: 20 + i * 25, pageId: kind === 'versus' || kind === 'network' ? 'pg1' : undefined, rect: { x: 30, y: 30, w: 740, h: 360 }, x: 0.2 + i * 0.2, y: 0.3 + i * 0.15 })) };
    const proj = { ...p, fx: [], shots: [{ ...p.shots[0], pageId: null, duration: 5, diagram }] } as unknown as typeof p;
    await ensureViz(proj.shots);
    createRenderer(W, H).draw(x, proj, 3.5);
    out[`viz-${kind}-${comp.id}`] = c.toDataURL('image/png');
  }
  // the investigation wall: on a card with its stamp, and the whole of it
  for (const visual of styles) for (const at of [3.1, 9.6]) {
    const diagram = { kind: 'network', title: 'Essai', visual, comp: WALL, reveal: 'cascade', links: [{ a: 0, b: 1, label: 'allié' }, { a: 1, b: 2 }, { a: 1, b: 3, kind: 'ennemi' }],
      items: labels.map((label, i) => ({ id: 'i' + i, label, stamp: i === 1 ? 'Perdu' : undefined, pageId: i === 3 ? undefined : 'pg1', rect: i % 2 ? { x: 30, y: 30, w: 360, h: 420 } : { x: 30, y: 30, w: 740, h: 360 } })) };
    const proj = { ...p, fx: [], shots: [{ ...p.shots[0], pageId: null, duration: 10, diagram }] } as unknown as typeof p;
    await ensureViz(proj.shots);
    createRenderer(W, H).draw(x, proj, at);
    out[`viz-mur-${visual}-${at > 5 ? 'tout' : 'case'}`] = c.toDataURL('image/png');
  }
  // the filmed worlds (engine/planet), which the rotation above gives to other styles
  for (const [comp, kind] of [['globe', 'world'], ['systeme', 'stars'], ['collision', 'collision']] as const) {
    const real = (Object.entries(COMPOSITIONS).find(([, l]) => l!.some((q) => q.id === comp))?.[0] ?? kind) as string;
    const diagram = { kind: real, title: '', visual: 'cinema', comp, reveal: 'cascade', links: [], items: labels.slice(0, comp === 'collision' ? 2 : 4).map((label, i) => ({ id: 'i' + i, label, sub: subs[i], lat: [48.9, 30, 40.7, 35.7][i], lon: [2.3, 31.2, -74, 139.7][i] })) };
    const proj = { ...p, fx: [], shots: [{ ...p.shots[0], pageId: null, duration: 5, diagram }] } as unknown as typeof p;
    await ensureViz(proj.shots);
    createRenderer(W, H).draw(x, proj, comp === 'collision' ? 4.2 : 3.5);
    out[`monde-${comp}`] = c.toDataURL('image/png');
  }
  // the channel's ground (engine/ground): a wide panel, a tall one, and the slide where it stays still
  for (const ground of ['noms', 'planche', 'rayons'] as const) for (const [name, at] of [['large', 1], ['glisse', 2.2], ['pousse', 2.2], ['haute', 3.5], ['fort', 3.5]] as const) {
    const cut = (r: Rect, vw: number) => ({ ...p.shots[0], pageId: 'pg0', rect: r, framing: 'fit' as const, shake: 0, stage: { treat: 'case', plain: true, aim: r }, path: [{ t: 0, cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw }, { t: 1, cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw }] });
    const proj = { ...p, fx: [], background: 'chaine', brand: { name: 'moncompte', ground, tint: '#FFD400' },
      shots: [{ ...cut({ x: 30, y: 30, w: 740, h: 360 }, 700), id: 'a', transition: 'cut' }, { ...cut({ x: 30, y: 420, w: 360, h: 750 }, 400), id: 'b', transition: 'slide', transitionDur: 0.5 }] } as unknown as typeof p;
    // the panel pushes from its side of the page and the wall follows; a strong moment takes the whole width
    if (name === 'pousse') proj.shots[1].stage!.way = [1, 0];
    if (name === 'fort') proj.shots[1].stage!.full = true;
    createRenderer(W, H).draw(x, proj, at);
    out[`decor-${ground}-${name}`] = c.toDataURL('image/png');
  }
  // « Case par case » with other styles (engine/mix), on the wall of names and on the plain ground
  const R4: Rect[] = [{ x: 30, y: 30, w: 740, h: 360 }, { x: 30, y: 420, w: 360, h: 360 }, { x: 410, y: 420, w: 360, h: 360 }, { x: 30, y: 810, w: 740, h: 360 }];
  const faced = p.pages.map((g) => ({ ...g, faces: [{ x: 420, y: 90, w: 190, h: 240, score: 1 }, { x: 120, y: 500, w: 170, h: 220, score: 1 }, { x: 500, y: 500, w: 170, h: 220, score: 1 }] }));
  const put = (r: Rect, page: string, id: string, mix?: Partial<Mix>, duration = 2) => ({ ...p.shots[0], id, duration, pageId: page, rect: r, framing: 'fit' as const, shake: 0, transition: 'cut' as const, stage: { treat: 'case', plain: true, aim: r, ...(mix ? { mix: { was: {}, ...mix } } : {}) }, path: [0, 1].map((t) => ({ t, cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw: r.w * 1.05 })) });
  const other = (r: Rect, pageId: string) => ({ pageId, rect: r }), seen = [0, 1, 2].flatMap((g) => R4.slice(0, 3).map((r) => other(r, 'pg' + g))).slice(1);
  const boards: [string, Partial<Mix>, Rect, number][] = [
    ['duo-arrive', { kind: 'duo', i: 0, with: [other(R4[2], 'pg1')] }, R4[1], 0.3], ['duo-repond', { kind: 'duo', i: 1, with: [other(R4[1], 'pg1')] }, R4[2], 1.4],
    ['pile-bandes', { kind: 'pile', i: 2, with: [other(R4[0], 'pg1'), other(R4[3], 'pg1')] }, R4[0], 0.18], ['pile-tas', { kind: 'pile', i: 2, with: [other(R4[1], 'pg1'), other(R4[0], 'pg2')] }, R4[2], 1],
    ['regard', { kind: 'regard' }, R4[0], 1], ['detail-sort', { kind: 'detail' }, R4[0], 0.62], ['detail', { kind: 'detail' }, R4[0], 1.8], ['mur', { kind: 'mur', i: 0, with: seen }, R4[1], 0.1], ['mur-plonge', { kind: 'mur', i: 0, with: seen }, R4[1], 0.6],
  ];
  for (const format of ['9:16', '16:9'] as const) for (const [name, mix, r, at] of boards) {
    const f = format === '9:16' ? [540, 960] : [960, 540], k = document.createElement('canvas'); k.width = f[0]; k.height = f[1];
    const proj = { ...p, format, pages: faced, fx: [], ...(name.startsWith('pile') ? {} : { background: 'chaine', brand: { name: 'moncompte', ground: 'noms', tint: '#FFD400' } }), shots: [put(r, 'pg0', 'a', mix)] } as unknown as typeof p;
    createRenderer(f[0], f[1]).draw(k.getContext('2d')!, proj, at);
    out[`style-${name}-${format === '9:16' ? 'haut' : 'large'}`] = k.toDataURL('image/png');
  }
  // a cited balloon read with the voice (engine/readAlong): on white paper, on a black caption, on a yellow one
  {
    const pg = page(4), g = pg.getContext('2d')!, said: [string, string, string, number][] = [['bulle', '#ffffff', '#111111', 300], ['noire', '#111111', '#ffffff', 520], ['jaune', '#ffe860', '#111111', 940]], heard: Record<string, { rect: Rect; words: ReturnType<typeof wordsOf>; light: string }> = {};
    g.font = 'bold 30px sans-serif'; g.textBaseline = 'top';
    for (const [name, paper, ink, y] of said) {
      g.fillStyle = paper; g.fillRect(90, y - 16, 330, 100); g.fillStyle = ink;
      const words = ['LA NUIT TOMBE', 'SUR LA VILLE'].flatMap((text, i) => { g.fillText(text, 110, y + i * 36); return wordsOf({ text, conf: 1, x: 110, y: y - 3 + i * 36, w: g.measureText(text).width, h: 34 }); });
      heard[name] = { rect: name === 'noire' ? R4[1] : name === 'jaune' ? R4[3] : R4[0], words, light: name === 'jaune' ? paper : '#ffffff' };
    }
    const { id } = await importImage(await toBlob(pg)), pages = [{ ...p.pages[0], id: 'pgl', mediaId: id }];
    for (const [name, h] of Object.entries(heard)) for (const at of [0.9, 2]) {
      const k = document.createElement('canvas'); k.width = 540; k.height = 960;
      const text = h.words.map((w) => w.t).join(' ').toLowerCase(), shot = { ...put(h.rect, 'pgl', 'a', undefined, 3), match: { sentence: text, conf: 1, alts: [], source: 'local', heard: { pageId: 'pgl', said: text, words: h.words, light: h.light } } };
      const audio = [{ id: 'v', kind: 'voice', mediaId: 'none', name: 'v', start: 0, offset: 0, duration: 3, gain: 1, words: text.split(' ').map((w, i) => ({ w, s: 0.2 + i * 0.3, e: 0.45 + i * 0.3 })) }];
      createRenderer(540, 960).draw(k.getContext('2d')!, { ...p, format: '9:16', pages, fx: [], subtitles: [], audio, shots: [shot] } as unknown as typeof p, at);
      out[`lecture-${name}-${at < 1 ? 'pendant' : 'lue'}`] = k.toDataURL('image/png');
    }
  }
  // a circle, an arrow and a line drawn by hand on a detail (engine/pointing): being drawn, then finished, on light, dark and coloured panels
  {
    const pg = page(4), g = pg.getContext('2d')!, spots: [string, string, Pointed['form'], Rect][] = [['cercle-clair', '#ffffff', 'cercle', { x: R4[0].x + 60, y: R4[0].y + 60, w: 90, h: 80 }], ['fleche-sombre', '#14141c', 'fleche', { x: R4[1].x + 160, y: R4[1].y + 50, w: 60, h: 150 }], ['trait-jaune', '#ffe860', 'trait', { x: R4[3].x + 70, y: R4[3].y + 90, w: 180, h: 34 }]];
    for (const [i, [, paper, , b]] of spots.entries()) { const r = R4[[0, 1, 3][i]]; g.fillStyle = paper; g.fillRect(r.x, r.y, r.w, r.h); g.fillStyle = '#b3323a'; g.fillRect(b.x, b.y, b.w, b.h); }
    const { id } = await importImage(await toBlob(pg)), pages = [{ ...p.pages[0], id: 'pgm', mediaId: id }];
    for (const [i, [name, , form, rect]] of spots.entries()) for (const at of [0.55, 1.6]) {
      const k = document.createElement('canvas'); k.width = 540; k.height = 960;
      const shot = { ...put(R4[[0, 1, 3][i]], 'pgm', 'a', undefined, 3), point: [{ pageId: 'pgm', rect, form, own: true, at: 0.3 }] };
      createRenderer(540, 960).draw(k.getContext('2d')!, { ...p, format: '9:16', pages, fx: [], shots: [shot] } as unknown as typeof p, at);
      out[`main-${name}-${at < 1 ? 'pendant' : 'fini'}`] = k.toDataURL('image/png');
    }
  }
  for (const e of CINE) {
    const proj = { ...p, shots: [{ ...p.shots[0], motion: 'static' as const, shake: 0 }], fx: [{ id: 'c', kind: 'cine', effect: e.id, start: 0, duration: 2, x: 0.5, y: 0.45, size: 1 }] } as unknown as typeof p;
    createRenderer(W, H).draw(x, proj, 0.7);
    out['cine-' + e.id] = c.toDataURL('image/png');
  }
  return out;
}

/** the channel's blue: an explained scene in each system, a title on paper, and the light touches of a panel (weather, edges) */
export async function renderBlue(): Promise<Record<string, string>> {
  const [{ BLUE }, { withTouch }, { ensureViz }] = await Promise.all([import('../../src/engine/shades'), import('../../src/engine/moments'), import('../../src/engine/viz')]);
  const p = await buildScene({ handheld: 0 }, ['cut']); p.format = '9:16'; p.accent = BLUE.accent; p.background = 'chaine';
  p.brand = { shades: true, ink: BLUE.accent, bg: BLUE.bg, tint: BLUE.accent, name: 'moncompte', ground: 'noms' };
  const W = 270, H = 480, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!, out: Record<string, string> = {}, shoot = (name: string, q: Project, t: number) => { createRenderer(W, H).draw(x, q, t); out['bleu-' + name] = c.toDataURL('image/png'); };
  const names = ['Paris', 'Le Caire', 'New York', 'Tokyo'];
  for (const [visual, kind, comp] of [['cinema', 'timeline', 'fil'], ['documentaire', 'ranking', 'podium'], ['science', 'process', 'etapes'], ['editorial', 'scale', 'barres'], ['documentaire', 'network', WALL]]) {
    const diagram = { kind, title: 'Essai', visual, comp, reveal: 'cascade', links: kind === 'network' ? [{ a: 0, b: 1, kind: 'ennemi' }, { a: 1, b: 2 }] : [], items: names.map((label, i) => ({ id: 'i' + i, label, sub: String(1963 + i * 20), value: 20 + i * 25 })) };
    const q = { ...p, shots: [{ ...p.shots[0], pageId: null, duration: 5, diagram }] } as unknown as Project;
    await ensureViz(q.shots); shoot(`${visual}-${kind}`, q, 3.5);
  }
  shoot('titre', { ...p, shots: [{ ...p.shots[0], pageId: null, duration: 4, caption: { ...p.shots[0].caption, text: 'La porte du nord' } }] }, 1.6);
  const one: Project = { ...p, shots: [{ ...p.shots[0], duration: 6, stage: { ...p.shots[0].stage, plain: true } }] };
  for (const [k, v] of [['air', 'pluie'], ['air', 'neige'], ['air', 'braises'], ['edge', 'casse'], ['edge', 'tremble'], ['edge', 'doux']]) shoot(v, withTouch(one, one.shots[0].id, { [k]: v }), 2.2);
  return out;
}

/** the strong pictures: one panel that lives, a panel that gives way to the next, several panels together (engine/spectacle, stage3d, mix, mosaic) */
export async function renderSpectacle(): Promise<Record<string, string>> {
  const [{ BLUE }, { withTouch }, { withGrandAt, withMomentAt, withStyle }, { ensure3D }, { alternate }] = await Promise.all([import('../../src/engine/shades'), import('../../src/engine/moments'), import('../../src/engine/staging'), import('../../src/engine/scene3d'), import('../../src/engine/alternate')]);
  await ensure3D();
  const s0 = await buildScene({ handheld: 0 }, ['cut']), R: Rect[] = [{ x: 30, y: 30, w: 740, h: 360 }, { x: 30, y: 420, w: 360, h: 360 }, { x: 410, y: 420, w: 360, h: 360 }, { x: 30, y: 810, w: 740, h: 360 }], out: Record<string, string> = {};
  const faces = [{ x: 420, y: 90, w: 190, h: 240, score: 1 }, { x: 120, y: 500, w: 170, h: 220, score: 1 }, { x: 500, y: 500, w: 170, h: 220, score: 1 }, { x: 300, y: 860, w: 190, h: 240, score: 1 }], story = s0.pages.slice(0, 3);
  const base = { ...s0, fx: [], subtitles: [], audio: [], accent: BLUE.accent, background: 'chaine', staging: 'cases', brand: { shades: true, ink: BLUE.accent, bg: BLUE.bg, tint: BLUE.accent, name: 'moncompte', ground: 'noms' },
    pages: [{ ...story[0], id: 'couv', kind: 'cover', source: 'Essai #1' }, ...story.map((g, i) => ({ ...g, faces, panels: R, source: `Essai #${i + 1}` }))],
    shots: Array.from({ length: 13 }, (_, i) => { const r = R[(i * 3) % 4]; return { ...s0.shots[0], id: 'n' + i, pageId: story[Math.floor(i / 2) % 3].id, rect: r, duration: 4, layout: 'full', framing: 'fit', motion: 'static', shake: 0, transition: 'cut', transitionDur: 0, sfx: 'none', chars: ['Atlas'], stage: { treat: 'case', plain: true, aim: r }, point: [{ pageId: story[Math.floor(i / 2) % 3].id, rect: { x: r.x + r.w * 0.6, y: r.y + r.h * 0.6, w: 50, h: 40 }, form: 'cercle', own: true }], path: [0, 1].map((t) => ({ t, cx: r.x + r.w / 2, cy: r.y + r.h / 2, vw: r.w * 1.05 })) }; }) } as unknown as Project;
  const at = (p: Project, i: number, t: number) => layoutShots(p)[i].start + t;
  for (const format of ['9:16', '16:9'] as const) {
    const [W, H] = format === '9:16' ? [270, 480] : [480, 270], p = { ...base, format }, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d')!;
    const shoot = (name: string, q: Project | null, i: number, t: number) => { if (!q) throw new Error(`${name} : refusé`); createRenderer(W, H).draw(x, q, at(q, i, t)); out[`fort-${name}-${format === '9:16' ? 'haut' : 'large'}`] = c.toDataURL('image/png'); };
    const m = (k: Parameters<typeof withMomentAt>[2], i = 6) => withMomentAt(p, p.shots[i].id, k), y = (k: Parameters<typeof withStyle>[2], i = 9) => withStyle(p, p.shots[i].id, k);
    shoot('torche', m('torche'), 6, 1.4); shoot('couleur', m('couleur'), 6, 0.75); shoot('coeur', m('coeur'), 6, 0.06); shoot('question', m('loupe'), 6, 4.9); shoot('loupe', m('loupe'), 6, 6.9); shoot('saga', m('saga'), 6, 1.1);
    shoot('encre-monte', m('maree'), 6, 3); shoot('encre-avale', m('maree'), 6, 3.6); shoot('encre-descend', m('maree'), 7, 0.28);
    shoot('oeil', m('oeil', 5), 5, 0.7); shoot('dechire', m('dechire'), 6, 0.4); shoot('visage', m('visage', 5), 5, 0.4);
    shoot('dominos', y('dominos'), 9, 0.85); shoot('couloir', y('couloir'), 9, 1.1); shoot('diagonale', y('diagonale'), 9, 1); shoot('vote', y('vote'), 9, 4.6); shoot('mosaique', y('mosaique', 12), 12, 1.6); shoot('mosaique-fin', y('mosaique', 12), 12, 3.8);
    shoot('sol', withTouch(p, 'n6', { air: 'pluie', wet: true }), 6, 2.2);
    shoot('barres', { ...p, shots: p.shots.map((s, i) => (i === 6 ? { ...s, stage: { ...s.stage!, bars: { names: ['Atlas', 'Nova'] as [string, string], left: [0.8, 0.8] as [number, number], right: [0.7, 0.4] as [number, number], at: 0.5 } } } : s)) }, 6, 0.8);
    // a story told simply: a panel in its frame, the same one that opens to the whole screen, then a drawing the camera crosses
    const tall = { x: 20, y: 20, w: 760, h: 1160 }, q = { ...p, effects: 'simple', pages: p.pages.map((g) => ({ ...g, panels: [] })), shots: p.shots.slice(0, 4).map((s, i) => ({ ...s, pageId: p.shots[0].pageId, point: undefined, duration: 2.5, rect: i === 2 ? R[0] : tall, path: [0, 1].map((t) => ({ t, cx: 400, cy: i === 2 ? 210 : 600, vw: Math.max(i === 2 ? 740 : 760, (i === 2 ? 360 : 1160) * (W / H)), ease: 'smooth' })) })) } as unknown as Project;
    const simple = { ...q, shots: alternate(q, layoutShots(q), { aspect: W / H, tight: () => Math.min((format === '9:16' ? 1080 : 1920) / 2.2, 800), says: () => new Set(), said: () => '' }, new Set(['n0', 'n2'])) };
    if (simple.shots.map((s) => s.stage?.mix?.screen ?? '-').join() !== '-,opens,-,large') throw new Error('alternance : ' + simple.shots.map((s) => s.stage?.mix?.screen ?? '-').join());
    shoot('simple-encadre', simple, 0, 1.5); shoot('simple-ouvre', simple, 1, 0.2); shoot('simple-plein', simple, 1, 1.6); shoot('simple-traverse', simple, 3, 2.2);
    // the great moment: the light rises in the frame, then the panel is on the whole screen and one thing happens
    const big = (act: 'explose' | 'coup' | 'arrive' | 'final') => withGrandAt(q, 'n0', { act, at: 1 });
    shoot('grand-avant', big('explose'), 0, 0.85); shoot('grand-explose', big('explose'), 0, 1.35); shoot('grand-coup', big('coup'), 0, 1.12); shoot('grand-arrive', big('arrive'), 0, 1.5); shoot('grand-final', big('final'), 0, 2.2);
  }
  return out;
}

/** what binds the videos together: the title that comes off the cover, an earlier panel that comes back, the end that joins the beginning (engine/coverShot, recall, loop) */
export async function renderEpisodes(): Promise<Record<string, string>> {
  const [{ drawCover }, { RECALL_TIME }] = await Promise.all([import('../../src/engine/coverShot'), import('../../src/engine/recall')]);
  const out: Record<string, string> = {}, sheet = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const W = 270, H = 480, box = { x: 24, y: 40, w: 222, h: 64 }, word = (x: CanvasRenderingContext2D, ink: string) => { x.fillStyle = ink; for (let i = 0; i < 6; i++) { x.fillRect(i * 38, 0, 10, 64); x.fillRect(i * 38 + 20, 0, 10, 64); if (i % 2) x.fillRect(i * 38, 26, 30, 10); else { x.fillRect(i * 38, 0, 30, 10); x.fillRect(i * 38, 54, 30, 10); } } };
  const sky = (x: CanvasRenderingContext2D, dy = 0) => { const g = x.createLinearGradient(0, -dy, 0, H - dy); g.addColorStop(0, '#22345f'); g.addColorStop(1, '#7c3b2b'); x.fillStyle = g; x.fillRect(0, -dy, W, H); x.fillStyle = '#d9a06f'; x.beginPath(); x.ellipse(135, 250 - dy, 52, 68, 0, 0, 7); x.fill(); };
  const title = sheet(222, 64), side = sheet(222, 64), bare = sheet(222, 64), b = bare.getContext('2d')!; word(title.getContext('2d')!, '#f2c62e'); word(side.getContext('2d')!, '#4a3a10'); b.translate(-box.x, 0); sky(b, box.y);
  const parts = { title, side, bare, box, ink: Array.from({ length: 6 }, (_, i) => ({ x: (i + 0.4) / 6, y: 0.5 })), faces: [{ x: 90, y: 185, w: 90, h: 130 }] };
  for (const [name, t, left] of [['debut', 0.12, 2], ['devant', 1.1, 1], ['passe', 1.9, 0.1]] as const) { const c = sheet(W, H), x = c.getContext('2d')!; sky(x); x.save(); x.translate(box.x, box.y); word(x, '#f2c62e'); x.restore(); drawCover(x, parts, { x: 0, y: 0, w: W, h: H }, 3, t, left); out['couverture-' + name] = c.toDataURL('image/png'); }
  const s0 = await buildScene({ handheld: 0 }, ['cut']), R: Rect[] = [{ x: 30, y: 30, w: 740, h: 360 }, { x: 30, y: 420, w: 360, h: 360 }, { x: 410, y: 420, w: 360, h: 360 }, { x: 30, y: 810, w: 740, h: 360 }], story = s0.pages.slice(0, 3);
  const p = { ...s0, format: '9:16', fx: [], subtitles: [], audio: [], staging: 'cases', effects: 'simple', loopEnd: true, shots: R.map((rect, i) => ({ ...s0.shots[0], id: 'e' + i, pageId: story[i % 3].id, rect, duration: 3, layout: 'full', framing: 'fit', motion: 'static', shake: 0, transition: 'cut', transitionDur: 0, sfx: 'none',
    stage: { treat: 'case', plain: true, aim: rect, ...(i === 2 ? { moment: { kind: 'souvenir', at: 0.4, memory: 'e0', own: true } } : {}) }, ...(i === 3 ? { back: 0 } : {}) })) } as unknown as Project;
  const c = sheet(W, H), x = c.getContext('2d')!, r = createRenderer(W, H), shoot = (name: string, t: number) => { r.draw(x, p, t); out[name] = c.toDataURL('image/png'); };
  shoot('souvenir-vient', 6.4 + 0.12); shoot('souvenir-la', 6.4 + RECALL_TIME / 2); shoot('boucle-part', 12 - 0.75); shoot('boucle-fin', 12 - 0.001); shoot('boucle-debut', 0);
  /* what is said to the viewers: a comment answered, the spoiler sign, two languages, the slides of the carousel (engine/notices, twoLangs, carousel) */
  const text = ['Il y a dix ans cinq gardiens se sont réunis en secret.', 'Leur refuge est un pays caché au bout de la carte.', 'Et toi, tu sauves qui ?'], words: { w: string; s: number; e: number }[] = []; let at = 0.2;
  for (const l of text) { for (const w of l.split(' ')) { words.push({ w, s: +at.toFixed(2), e: +(at + 0.28).toFixed(2) }); at += 0.32; } at += 0.35; }
  let k = 0; const lines = text.map((l, i) => { const mine = words.slice(k, (k += l.split(' ').length)); return { id: 'l' + i, s: mine[0].s, e: mine.at(-1)!.e, text: l, words: mine }; });
  const told = { ...p, loopEnd: undefined, shots: p.shots.map((s) => ({ ...s, back: undefined, stage: { ...s.stage!, moment: undefined } })), subtitles: lines, audio: [{ id: 'v', kind: 'voice', mediaId: 'none', name: 'v', start: 0, offset: 0, duration: 12, sourceDuration: 12, volume: 1, fadeIn: 0, fadeOut: 0, words }] } as unknown as Project;
  const say = (name: string, q: Project, t: number) => { createRenderer(W, H).draw(x, q, t); out[name] = c.toDataURL('image/png'); };
  say('reponse-commentaire', { ...told, reply: { text: 'Et si le héros avait refusé ?', who: '@un_abonne' } }, 1.2);
  say('spoiler', { ...told, spoiler: { from: 'e2' } }, 6.7);
  say('deux-langues', { ...told, twoLangs: { lang: 'en', lines: [{ of: text[0], text: 'Ten years ago, five guardians met in secret.' }, { of: text[1], text: 'Their refuge is a hidden country at the edge of the map.' }, { of: text[2], text: 'And you, who do you save?' }] } }, 5);
  const [{ carouselOf }, { drawSlide }] = await Promise.all([import('../../src/engine/carousel'), import('../../src/lib/carousel')]), slides = carouselOf(told, 4);
  for (const [name, s] of [['debut', slides[0]], ['histoire', slides[1]], ['fin', slides.at(-1)!]] as const) { const d = sheet(W, H); drawSlide(d.getContext('2d', { willReadFrequently: true })!, told, s, W, H); out['carrousel-' + name] = d.toDataURL('image/png'); }
  return out;
}

/** a panel that comes alive, on a drawing made here and outlines given (no model): hair, golden eyes, light with a shadow, out of the dark, into the light (engine/alive) */
export async function renderAlive(): Promise<Record<string, string>> {
  const [{ aliveAt }, { assembleAlive, N }, { paintAlive }] = await Promise.all([import('../../src/engine/alive'), import('../../src/engine/alivePrep'), import('../../src/engine/gl/alive')]);
  const W = 480, H = 360, out: Record<string, string> = {}, sheet = (w = W, h = H) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  type Pen = (x: CanvasRenderingContext2D) => void;
  const hair: Pen = (x) => { x.beginPath(); x.moveTo(250, 40); x.bezierCurveTo(190, 20, 130, 60, 60, 70); x.bezierCurveTo(100, 90, 60, 120, 20, 150); x.bezierCurveTo(80, 150, 70, 190, 40, 220); x.bezierCurveTo(120, 220, 170, 190, 190, 130); x.bezierCurveTo(210, 100, 260, 90, 290, 120); x.bezierCurveTo(330, 90, 300, 40, 250, 40); x.fill(); };
  const skin: Pen = (x) => { x.beginPath(); x.ellipse(240, 150, 58, 78, 0, 0, 7); x.fill(); x.fillRect(215, 210, 50, 50); }, coat: Pen = (x) => { x.beginPath(); x.moveTo(60, 360); x.quadraticCurveTo(120, 240, 215, 250); x.lineTo(265, 250); x.quadraticCurveTo(360, 240, 420, 360); x.fill(); };
  const room: Pen = (x) => { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#16233a'); g.addColorStop(1, '#3d1f2a'); x.fillStyle = g; x.fillRect(0, 0, W, H); x.fillStyle = '#fff3cf'; x.fillRect(400, 30, 60, 90); x.strokeStyle = '#0a0a0f'; x.lineWidth = 3; for (let i = 0; i < 9; i++) x.strokeRect(20 + i * 52, 250 - i * 8, 40, 90); };
  const art = sheet(), a = art.getContext('2d', { willReadFrequently: true })!; room(a);
  a.fillStyle = '#7c2d22'; coat(a); a.fillStyle = '#d99a76'; skin(a);
  const look: Pen = (a) => { a.fillStyle = '#0d0d10'; a.fillRect(196, 128, 32, 4); a.fillRect(252, 128, 32, 4); for (const x of [212, 268]) { a.fillStyle = '#f4f2ea'; a.beginPath(); a.ellipse(x, 142, 13, 7, 0, 0, 7); a.fill(); a.fillStyle = '#16161c'; a.beginPath(); a.arc(x, 142, 4, 0, 7); a.fill(); } }; look(a);
  a.fillStyle = '#c98f3c'; hair(a); a.strokeStyle = '#3a240f'; a.lineWidth = 2; for (let i = 0; i < 7; i++) { a.beginPath(); a.moveTo(240 - i * 6, 52 + i * 9); a.bezierCurveTo(190, 60 + i * 14, 120, 70 + i * 18, 50 + i * 6, 90 + i * 18); a.stroke(); }
  const mask = (...l: Pen[]): Float32Array => { const c = sheet(N, N), x = c.getContext('2d', { willReadFrequently: true })!; x.scale(N / W, N / H); x.fillStyle = '#fff'; l.forEach((f) => f(x)); const d = x.getImageData(0, 0, N, N).data; return Float32Array.from({ length: N * N }, (_, i) => d[i * 4 + 3] / 255); };
  const back = sheet(); room(back.getContext('2d')!); const bare = sheet(), b = bare.getContext('2d')!; room(b); b.fillStyle = '#7c2d22'; coat(b); b.fillStyle = '#d99a76'; skin(b); look(b);
  const face = { x: 0.38, y: 0.2, w: 0.24, h: 0.43 }, eye = (x: number) => ({ x: (x - 14) / W, y: 134 / H, w: 28 / W, h: 16 / H });
  const A = assembleAlive({ art, face, eyes: [eye(212), eye(268)], letters: [], depth: null }, { figure: mask(hair, skin, coat), hair: mask(hair), cloth: null, back, bare });
  const other = sheet(64, 64), o = other.getContext('2d', { willReadFrequently: true })!; o.fillStyle = '#000'; o.fillRect(0, 0, 64, 64); o.fillStyle = '#f00'; o.beginPath(); o.arc(32, 18, 10, 0, 7); o.fill(); o.fillRect(16, 30, 32, 34); const who = o.getImageData(0, 0, 64, 64);
  for (const [name, t, cue] of [['calme', 1, {}], ['cheveux', 2.3, {}], ['yeux', 2, { eyes: 1 }], ['lumiere', 2.6, { light: 0.6 }], ['noir', 0.35, { from: 'dark' }], ['eclat', 3.85, { light: 0.6, out: true }]] as const) {
    const c = paintAlive(A, aliveAt(A, t, 4, cue, 'light' in cue ? who : null), W, H); if (!c) throw new Error('WebGL 2 absent : la case vivante ne se dessine pas');
    const copy = sheet(); copy.getContext('2d')!.drawImage(c, 0, 0); out['vivante-' + name] = copy.toDataURL('image/png');
  }
  /* what else moves in the drawing: a fire, a bolt, the lids, the mouth, a fist, a lamp */
  const more = sheet(), q = more.getContext('2d', { willReadFrequently: true })!; q.drawImage(art, 0, 0); q.fillStyle = '#5d1f16'; q.fillRect(222, 192, 38, 5);
  const fire: Pen = (x) => { x.beginPath(); x.moveTo(300, 350); x.quadraticCurveTo(290, 270, 330, 220); x.quadraticCurveTo(345, 260, 360, 200); x.quadraticCurveTo(400, 270, 390, 350); x.fill(); }, bolt: Pen = (x) => { x.beginPath(); x.moveTo(330, 10); x.lineTo(300, 70); x.lineTo(330, 74); x.lineTo(306, 130); x.lineTo(352, 60); x.lineTo(324, 56); x.lineTo(350, 10); x.fill(); };
  for (const [x, keep] of [[q, true], [back.getContext('2d')!, false]] as const) { x.fillStyle = '#ffae22'; fire(x); x.fillStyle = '#eaf6ff'; bolt(x); if (keep) { x.fillStyle = '#c4835f'; x.beginPath(); x.arc(110, 300, 34, 0, 7); x.fill(); x.strokeStyle = '#2a120a'; x.lineWidth = 3; x.stroke(); } }
  const M = assembleAlive({ art: more, face, eyes: [eye(212), eye(268)], letters: [], depth: null }, { figure: mask(hair, skin, coat), hair: mask(hair), cloth: null, back, bare: null }, { flow: 'feu', spark: true, others: [], mouth: { x: 220 / W, y: 186 / H, w: 42 / W, h: 18 / H }, fist: { x: 110 / W, y: 300 / H, r: 0.12 }, fly: null });
  for (const [name, t, cue, lids] of [['feu', 1.4, {}, 0], ['paupieres', 1, {}, 1], ['bouche', 1, { talk: 1 }, 0], ['coup', 1.3, { punch: 1.1 }, 0], ['alarme', 0.7, { lamp: 'alerte' }, 0], ['neon', 1.6, { lamp: 'neon' }, 0]] as const) {
    // the brow of this drawing would keep its eyes open: here they are asked to close
    M.more!.lids = [!!lids, !!lids];
    const c = paintAlive(M, { ...aliveAt(M, t, 4, cue, null), blink: lids }, W, H)!, copy = sheet(); copy.getContext('2d')!.drawImage(c, 0, 0); out['vivante-' + name] = copy.toDataURL('image/png');
  }
  /* the great moment of a living panel: the light behind the figure, the pieces of the scenery in front (engine/grand) */
  const [{ paintGrand }, { blastAt, joltAt }] = await Promise.all([import('../../src/engine/gl/alive'), import('../../src/engine/grand')]);
  for (const [name, act, t] of [['explose', 'explose', 0.45], ['arrive', 'arrive', 0.5]] as const) {
    const blast = blastAt(act, t), c = paintGrand({ alive: { A, L: { ...aliveAt(A, 1 + t, 4, {}, null), rays: 0, dust: 0 } }, w: W, h: H, sun: { x: 0.72, y: 0.3 }, warm: A.warm, blast, jolt: joltAt(blast.shake, 1 + t, 0.4), seed: 0.4 }, W, H, [0, 0, 1, 1])!, copy = sheet();
    copy.getContext('2d')!.drawImage(c, 0, 0); out['vivante-grand-' + name] = copy.toDataURL('image/png');
  }
  /* a page whose panels wake one after the other */
  const { drawWake, wakings } = await import('../../src/engine/wake'), sheetOf = sheet(360, 480), z = sheetOf.getContext('2d')!, rows = [0, 1, 2].map((i) => ({ x: 12, y: 12 + i * 156, w: 336, h: 144 }));
  z.fillStyle = '#fff'; z.fillRect(0, 0, 360, 480); rows.forEach((r) => z.drawImage(more, 0, 60, W, W * (144 / 336), r.x, r.y, r.w, r.h));
  drawWake(z, wakings(rows, (t) => ({ cx: 180, cy: 84 + 156 * t, vw: 360, vh: 200 }), 2), 0.95); out['page-reveil'] = sheetOf.toDataURL('image/png');
  return out;
}

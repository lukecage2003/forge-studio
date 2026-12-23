/**
 * DIRECTOR LANGUAGE — an intention written in plain French becomes staging, with no AI and no network: the same
 * text on the same edit always gives the same result. One line (or sentence) is one moment. It says where, with
 * words of the voice between quotes (« une planète géante »), and what, with words the lexicon knows (révéler,
 * lentement, la musique monte, silence, profondeur, titre « … »). What is not understood is given back, never
 * guessed. The text is kept in the project (`project.scene`): it can be read again, changed and played again.
 */
import type { FxItem, Page, Project, Rect, Shot, Word } from '../types';
import { FORMATS } from '../types';
import { evalPath, keepInside, type CamKey, type View } from './camerapath';
import type { CineId } from './cine';
import { narrationWords } from './narration';
import { faceFocus } from './pageFaces';
import { panelOf } from './relief';
import { layoutShots } from './timeline';
import { STAGE_UPSCALE } from './render';

export const SCENE_VERSION = 1;
export type Camera = 'reveal' | 'push' | 'pull' | 'travel' | 'rise' | 'hold' | 'face';
export type MusicCue = 'silence' | 'up' | 'down' | 'drop';
export interface Moment {
  /** words of the voice where it starts; absent: the same place as the line before */
  at?: string;
  camera?: Camera; pace?: 'slow' | 'fast'; relief?: boolean; blur?: boolean;
  music?: MusicCue[]; title?: string; fx?: CineId[]; hit?: boolean; cut?: boolean; calm?: boolean;
}
export interface Scene { v: number; moments: Moment[]; /** pieces of the text nothing was understood in */ unread: string[] }

const flat = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9 ]+/g, ' ').trim().replace(/\s+/g, ' ')} `;
const words = (t: string) => flat(t).trim().split(' ').filter(Boolean);

type Rule = [RegExp, (m: Moment) => void];
const music = (m: Moment, c: MusicCue) => { if (!m.music?.includes(c)) m.music = [...(m.music ?? []), c]; };
const fx = (m: Moment, c: CineId) => { if (!m.fx?.includes(c)) m.fx = [...(m.fx ?? []), c]; };
/** the whole vocabulary; the first camera word of a line wins, the others add up */
const RULES: Rule[] = [
  [/ (visage|regard|yeux) /, (m) => { m.camera ??= 'face'; }],
  [/ (revel\w*|devoil\w*|decouvr\w*) /, (m) => { m.camera ??= 'reveal'; }],
  [/ (immens\w*|gigantesque|colossal\w*|grandeur|de bas en haut|leve\w* les yeux) /, (m) => { m.camera = m.camera === 'reveal' || !m.camera ? 'rise' : m.camera; }],
  [/ (avanc\w*|approch\w*|rapproch\w*|pousse\w*|zoom\w* avant|serr\w* sur|plonge\w*) /, (m) => { m.camera ??= 'push'; }],
  [/ (recul\w*|eloign\w*|s ecart\w*|zoom\w* arriere|elargi\w*) /, (m) => { m.camera ??= 'pull'; }],
  [/ (gliss\w*|travelling|voyag\w*|travers\w*|panoramique|parcour\w*|longe\w*) /, (m) => { m.camera ??= 'travel'; }],
  [/ (plan fixe|immobile|ne bouge (pas|plus)|fig\w+|tien\w* le plan) /, (m) => { m.camera ??= 'hold'; }],
  [/ (lent\w*|progressi\w*|doucement|peu a peu|pose|calmement) /, (m) => { m.pace = 'slow'; }],
  [/ (vite|rapide\w*|brusque\w*|soudain\w*|sec|seche) /, (m) => { m.pace = 'fast'; }],
  [/ (profondeur|relief|parallaxe|2 5d|se detach\w*) /, (m) => { m.relief = true; }],
  [/ (flou|mise au point|fond doux) /, (m) => { m.relief = true; m.blur = true; }],
  [/ (silence|se tait|la musique (s arrete|se coupe|s eteint)|retient son souffle|suspen\w*) /, (m) => music(m, 'silence')],
  [/ (musique (\w+ ){0,2}(monte\w*|grimpe\w*|grandit|enfle)|montee|crescendo) /, (m) => music(m, 'up')],
  [/ (musique (\w+ ){0,2}(baisse|descend|recule|s efface|discrete)) /, (m) => music(m, 'down')],
  [/ (musique (\w+ ){0,2}(explose|eclate|repart|revient|tombe|demarre)|drop) /, (m) => { music(m, 'silence'); music(m, 'drop'); }],
  [/ (impact|choc|frappe\w*|coup sourd) /, (m) => { m.hit = true; }],
  [/ (onde de choc) /, (m) => fx(m, 'shock')],
  [/ (eclairs?|foudre) /, (m) => fx(m, 'bolt')],
  [/ (braises?|etincelles?) /, (m) => fx(m, 'sparks')],
  [/ (brume|brouillard|fumee) /, (m) => fx(m, 'mist')],
  [/ (poussieres?( d etoiles)?|particules) /, (m) => fx(m, 'stardust')],
  [/ (rayons?|faisceaux?|lumiere divine) /, (m) => fx(m, 'rays')],
  [/ (debris|fragments?|eclats) /, (m) => fx(m, 'debris')],
  [/ (halo|lueur|irradi\w*) /, (m) => fx(m, 'glow')],
  [/ (faille|se fend) /, (m) => fx(m, 'rift')],
  [/ (coupe franche|coupe seche|cut) /, (m) => { m.cut = true; }],
  [/ (sans effet|aucun effet|epure|sobre\w*) /, (m) => { m.calm = true; }],
];
const NOT = / (pas de|sans|aucune?|jamais de) $/;

/** reads the text; pure, French */
export function parseScene(text: string): Scene {
  const moments: Moment[] = [], unread: string[] = [];
  const lines = text.split(/\n+|(?<=[.;!])\s+(?=[A-ZÉÈÀÊ«"“@])/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  for (const line of lines) {
    const m: Moment = {}, quotes: { q: string; before: string }[] = [];
    const bare = line.replace(/[«"“]\s*([^«»"“”]+?)\s*[»"”]/g, (_all, q: string, i: number) => { quotes.push({ q, before: flat(line.slice(0, i)) }); return ' '; });
    for (const { q, before } of quotes) if (/ (titres?|texte|ecrire|ecris|affiche\w*) (\w+ ){0,2}$/.test(before)) m.title = q; else m.at ??= q;
    const f = flat(bare);
    let n = 0;
    for (const [re, set] of RULES) { const hit = re.exec(f); if (!hit || NOT.test(f.slice(0, hit.index + 1))) continue; set(m); n++; }
    if (n || m.title) moments.push(m);
    else if (m.at) { moments.push(m); unread.push(line); } else unread.push(line);
  }
  return { v: SCENE_VERSION, moments, unread };
}

/** when the quoted words are said; the best run of words in order, at least two words in three */
export function whenSaid(voice: Word[], said: string, after = 0): number | null {
  const q = words(said); if (!q.length) return null;
  const w = voice.map((x) => ({ t: x.s, w: words(x.w).join('') })).filter((x) => x.w);
  const like = (y: string, x: string) => y === x || (y.endsWith(x) && y.length - x.length <= 2) || (x.length > 4 && y.startsWith(x.slice(0, -1)));
  let best: { t: number; n: number } | null = null;
  for (let i = 0; i < w.length; i++) {
    // it starts on one of the words themselves, never on the one said before them
    if (!like(w[i].w, q[0]) && !(q[1] && like(w[i].w, q[1]))) continue;
    let k = i, n = 0;
    for (const x of q) { const j = w.slice(k, k + 3).findIndex((y) => like(y.w, x)); if (j >= 0) { n++; k += j + 1; } }
    // the first one said after the moment before it, else the first of all
    if (n > (best?.n ?? 0) || (best && n === best.n && best.t < after && w[i].t >= after)) best = { t: w[i].t, n };
  }
  return best && best.n >= Math.max(1, q.length * 0.66) ? best.t : null;
}

const FR: Record<Camera, string> = { reveal: 'révélation : du détail à la case', push: 'la caméra avance', pull: 'la caméra recule', travel: 'la caméra glisse', rise: 'la caméra monte et découvre la hauteur', hold: 'plan presque fixe', face: 'serré sur le visage' };
const CUE_FR: Record<MusicCue, string> = { silence: 'silence juste avant', up: 'la musique monte', down: 'la musique s’efface', drop: 'la musique repart d’un coup' };
/** one moment in the user's words, to check what was understood */
export function explain(m: Moment): string {
  return [m.camera && FR[m.camera], m.pace && (m.pace === 'slow' ? 'lentement' : 'vite'), m.relief && 'personnage en relief', m.blur && 'fond doux', ...(m.music ?? []).map((c) => CUE_FR[c]), m.title && `titre « ${m.title} »`,
    ...(m.fx ?? []).map((e) => ({ shock: 'onde de choc', bolt: 'éclair', sparks: 'braises', mist: 'brume', stardust: 'poussière d’étoiles', rays: 'rayons', debris: 'débris', glow: 'halo', rift: 'faille', flare: 'éclat' } as Record<string, string>)[e] ?? e), m.hit && 'impact', m.cut && 'coupe franche', m.calm && 'aucun effet'].filter(Boolean).join(', ');
}

/** the panel a shot shows the most of over its length, for a camera that goes through the page; else what it frames */
function shownBy(s: Shot, pg: Page, aspect: number): Rect {
  if (!s.path?.length) return s.rect;
  const a = evalPath(s.path, 0), b = evalPath(s.path, 1), x0 = Math.min(a.cx - a.vw / 2, b.cx - b.vw / 2), x1 = Math.max(a.cx + a.vw / 2, b.cx + b.vw / 2), y0 = Math.min(a.cy - a.vw / aspect / 2, b.cy - b.vw / aspect / 2), y1 = Math.max(a.cy + a.vw / aspect / 2, b.cy + b.vw / aspect / 2);
  const x = Math.max(0, x0), y = Math.max(0, y0), all = { x, y, w: Math.min(pg.width, x1) - x, h: Math.min(pg.height, y1) - y };
  const on = (r: Rect, v: View) => { const w = Math.min(r.x + r.w, v.cx + v.vw / 2) - Math.max(r.x, v.cx - v.vw / 2), h = Math.min(r.y + r.h, v.cy + v.vw / aspect / 2) - Math.max(r.y, v.cy - v.vw / aspect / 2); return w > 0 && h > 0 ? (w * h) / (v.vw * (v.vw / aspect)) : 0; };
  const best = (pg.panels ?? []).map((r) => ({ r, n: on(r, a) + on(r, b) * 1.5 })).sort((p, q) => q.n - p.n)[0];
  return best && best.n >= 0.6 ? best.r : all;
}

/** the camera asked for, on this page: every view inside it and never enlarged beyond what stays sharp */
export function cameraFor(cam: Camera, s: Shot, pg: Page, aspect: number, outW: number, pace?: 'slow' | 'fast'): CamKey[] | null {
  const r = panelOf(s, pg, aspect) ?? (s.stage ? s.stage.aim : shownBy(s, pg, aspect));
  const tight = Math.min(outW / STAGE_UPSCALE, pg.width, pg.height * aspect), wide = Math.min(pg.width, pg.height * aspect), fit = (vw: number) => Math.max(tight, Math.min(wide, vw));
  const f = faceFocus(r, pg.faces), at = f ? { x: r.x + f.x * r.w, y: r.y + f.y * r.h } : s.focus ? { x: r.x + s.focus.x * r.w, y: r.y + s.focus.y * r.h } : { x: r.x + r.w / 2, y: r.y + r.h * 0.42 };
  const hold = (c: number, a: number, size: number, v: number) => (size <= v ? a + size / 2 : Math.min(a + size - v / 2, Math.max(a + v / 2, c)));
  const view = (vw0: number, x: number, y: number): View => { const vw = fit(vw0), vh = vw / aspect; return { vw, cx: hold(x, r.x, r.w, vw), cy: hold(y, r.y, r.h, vh) }; };
  const full = Math.min(r.w, r.h * aspect), whole = Math.max(r.w, Math.min(r.h * aspect, r.w * 1.25)), give = pace === 'slow' ? 0.75 : pace === 'fast' ? 1.3 : 1;
  const close = view(full * 0.55, at.x, at.y), panel = view(full, at.x, at.y), open = view(Math.min(whole, full * 1.9), r.x + r.w / 2, r.y + r.h / 2), toward = (a: View, b: View, k: number): View => ({ cx: a.cx + (b.cx - a.cx) * k, cy: a.cy + (b.cy - a.cy) * k, vw: a.vw + (b.vw - a.vw) * k });
  const line = r.w / r.h > aspect ? [view(full, r.x, at.y), view(full, r.x + r.w, at.y)] : [view(full, at.x, r.y + r.h), view(full, at.x, r.y)];
  const [A, B] = cam === 'reveal' ? [close, open] : cam === 'push' ? [open, toward(open, close, Math.min(1, 0.7 * give))] : cam === 'pull' ? [panel, open] : cam === 'face' ? [toward(close, panel, 0.35), close]
    : cam === 'hold' ? [panel, toward(panel, close, 0.12)] : cam === 'rise' ? [view(full * 0.7, at.x, r.y + r.h), view(full, at.x, r.y)] : [line[0], toward(line[0], line[1], Math.min(1, give))];
  const same = Math.abs(A.cx - B.cx) + Math.abs(A.cy - B.cy) + Math.abs(A.vw - B.vw) < outW * 0.01;
  const end = same ? { ...B, vw: Math.max(tight, B.vw * 0.94) } : B, ease = pace === 'fast' ? 'out' as const : 'smooth' as const;
  return keepInside([{ t: 0, ...A, ease }, { t: 1, ...end, ease }], { x: 0, y: 0, w: pg.width, h: pg.height }, aspect);
}

export interface Played { project: Project; done: { t: number; what: string }[]; missed: string[] }
const r3 = (v: number) => +v.toFixed(3);

/** the scene played on the edit: only the shots and the sounds it names change, the panels and the voice stay */
export function playScene(p0: Project, sc: Scene): Played {
  const f = FORMATS[p0.format], aspect = f.w / f.h, voice = narrationWords(p0), pages = new Map(p0.pages.map((x) => [x.id, x]));
  const timed = layoutShots(p0), shots = p0.shots.map((s) => s), done: Played['done'] = [], missed: string[] = [];
  let fxs: FxItem[] = (p0.fx ?? []).filter((x) => !x.id.startsWith('scn_')), curve = [...(p0.musicCurve ?? [])];
  const level = (t: number) => { let v = curve.length ? curve[0][1] : 1; for (const [kt, kv] of curve) if (kt <= t) v = kv; return v; };
  const put = (from: number, to: number, keys: [number, number][]) => { if (!curve.length) curve = [[0, 1]]; curve = [...curve.filter(([t]) => t < from || t > to), ...keys.map(([t, v]) => [r3(Math.max(0, t)), v] as [number, number])].sort((a, b) => a[0] - b[0]); };
  let t = 0;
  sc.moments.forEach((m, mi) => {
    if (m.at) { const x = whenSaid(voice, m.at, t); if (x == null) { missed.push(`« ${m.at} » n’est pas dit dans la voix.`); return; } t = x; }
    const ts = timed.find((q) => t < q.end - 0.12) ?? timed[timed.length - 1]; if (!ts) return;
    const i = p0.shots.indexOf(ts.shot); let s: Shot = { ...shots[i] };
    const ok: Moment = { ...m }; const pg = s.pageId ? pages.get(s.pageId) : undefined, at = Math.abs(ts.start - t) < 0.5 ? ts.start : t;
    if (m.camera) {
      const path = pg && !s.diagram && !s.cutout && s.layout === 'full' ? cameraFor(m.camera, s, pg, aspect, f.w, m.pace) : null;
      if (path) {
        s = { ...s, path, shared: true, linear: false, relief: s.relief && !m.relief ? { ...s.relief, blur: undefined } : s.relief };
        if (!s.stage) { const aim = panelOf({ ...s, path }, pg!, aspect) ?? shownBy(p0.shots[i], pg!, aspect); s = { ...s, stage: { treat: 'push', aim }, rect: { x: 0, y: 0, w: pg!.width, h: pg!.height } }; }
      } else { ok.camera = ok.pace = undefined; missed.push(`${FR[m.camera]} à ${at.toFixed(1)} s : ce plan n’est pas une case de page.`); }
    }
    if ((m.relief || m.blur) && pg && s.path?.length) { const r = s.relief?.rect ?? panelOf(s, pg, aspect); if (r) s = { ...s, relief: { k: 1.2, ...s.relief, rect: r, ...(m.blur ? { blur: 0.8 } : {}) } }; else { ok.relief = ok.blur = undefined; missed.push(`Relief à ${at.toFixed(1)} s : aucune case n’occupe assez l’image.`); } }
    if (m.hit || m.music?.includes('drop')) s = { ...s, sfx: 'impact' };
    if (m.cut) s = { ...s, transition: 'cut', transitionDur: 0 };
    shots[i] = s;
    if (m.calm) fxs = fxs.filter((x) => x.kind !== 'cine' || x.start >= ts.end || x.start + x.duration <= ts.start);
    for (const e of m.fx ?? []) fxs.push({ id: `scn_${mi}_${e}`, kind: 'cine', effect: e, start: r3(at), duration: r3(Math.min(e === 'shock' || e === 'debris' ? 0.9 : e === 'bolt' ? 0.6 : 3, ts.end - at)), x: 0.5, y: 0.42, size: 0.9 });
    if (m.title) fxs.push({ id: `scn_${mi}_titre`, kind: 'hook', text: m.title, start: r3(at), duration: r3(Math.min(2.2, Math.max(1, ts.end - at))) });
    for (const c of m.music ?? []) {
      if (c === 'silence' && at > 1) put(at - 0.85, at + 0.1, [[at - 0.85, level(at - 0.85)], [at - 0.7, 0.06], [at - 0.02, 0.06], [at + 0.1, m.music!.includes('drop') ? Math.max(1, level(at + 0.1)) : level(at + 0.1)]]);
      if (c === 'up') put(at, at + 4, [[at, level(at)], [at + 4, Math.min(1.5, Math.max(1, level(at)) * 1.3)]]);
      if (c === 'down') put(at, at + 1.5, [[at, level(at)], [at + 1.5, level(at) * 0.5]]);
    }
    const what = explain(ok); if (what) done.push({ t: at, what });
  });
  return { project: { ...p0, shots, fx: fxs, ...(curve.length ? { musicCurve: curve } : {}) }, done, missed };
}

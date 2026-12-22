import type { Layout, Motion, Project, Shot } from '../types';

/**
 * YOUR TASTE, LEARNED FROM FINISHED VIDEOS — at each export, what became of every automatic decision is
 * noted (kept or changed: layout and camera move, with what the panel looks like). A random forest
 * (ml-random-forest, MIT) learns which choice you make for which kind of panel. It is used only when it has
 * proved itself: tested on videos it has not seen, it must guess your final choices better than the auto
 * edit did. Otherwise nothing changes. Everything stays in this browser.
 */
export interface Choice { p: string; x: number[]; layout: Layout; layout0: Layout; motion: Motion; motion0: Motion }
export const LAYOUTS: Layout[] = ['full', 'split', 'pip', 'grid', 'page'];
const KEY = 'forge.choices', MAX = 3000;

/** what is known of a shot before choosing: shape and size of the panel, balloons, group, place in the video */
export function featuresOf(p: Project, s: Shot, index: number, count: number): number[] {
  const pg = p.pages.find((x) => x.id === s.pageId), W = pg?.width || s.rect.w, H = pg?.height || s.rect.h;
  return [
    Math.log(s.rect.w / Math.max(1, s.rect.h)), Math.sqrt((s.rect.w * s.rect.h) / (W * H)), s.rect.w / W, s.rect.h / H,
    s.balloons?.length ?? 0, s.group?.length ?? 0, count > 1 ? index / (count - 1) : 0, p.format === '9:16' ? 0 : p.format === '1:1' ? 1 : 2, p.aroll ? 1 : 0,
  ].map((v) => +v.toFixed(3));
}

export function choicesOf(p: Project): Choice[] {
  return p.shots.flatMap((s, i) => {
    const a = s.auto;
    return a && s.pageId && !s.diagram ? [{ p: p.id, x: featuresOf(p, s, i, p.shots.length), layout: s.layout, layout0: a.layout, motion: s.motion, motion0: a.motion }] : [];
  });
}

export const choices = (): Choice[] => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
/** a finished video replaces what was noted for the same project */
export function noteChoices(p: Project) {
  const add = choicesOf(p);
  if (!add.length) return;
  try { localStorage.setItem(KEY, JSON.stringify([...choices().filter((c) => c.p !== p.id), ...add].slice(-MAX))); } catch { /* storage blocked */ }
  ready = null;
}
export function forgetChoices() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } ready = null; learned = null; }

type Forest = { predict(x: number[][]): number[]; predictionValues(x: number[][]): { to2DArray(): number[][] } };
/** the forest and what it proved: right guesses on unseen videos, next to the auto edit's own */
export interface Head { classes: string[]; right: number; auto: number; use: boolean; guess(x: number[]): { value: string; share: number } }
export interface Taste { n: number; changed: number; layout: Head | null; motion: Head | null }

const MIN = 40, MIN_CHANGED = 8, MARGIN = 0.05;

async function grow(x: number[][], y: number[]): Promise<Forest> {
  const { RandomForestClassifier } = await import('ml-random-forest');
  const f = new RandomForestClassifier({ seed: 7, maxFeatures: 0.8, replacement: false, nEstimators: 40, useSampleBagging: true, noOOB: true, treeOptions: { maxDepth: 8, minNumSamples: 3 } });
  f.train(x, y);
  return f as unknown as Forest;
}

async function head(rows: Choice[], kind: 'layout' | 'motion'): Promise<Head | null> {
  const val = (c: Choice) => c[kind] as string, val0 = (c: Choice) => (kind === 'layout' ? c.layout0 : c.motion0) as string;
  const classes = [...new Set(rows.map(val))].sort();
  if (rows.length < MIN || rows.filter((c) => val(c) !== val0(c)).length < MIN_CHANGED || classes.length < 2) return null;
  const vote = (f: Forest, x: number[]) => {
    const v = f.predictionValues([x]).to2DArray()[0], n = new Map<number, number>();
    v.forEach((k) => n.set(k, (n.get(k) ?? 0) + 1));
    const [k, c] = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
    return { value: classes[k], share: c / v.length };
  };
  // tested on whole videos left out (in five parts when there are fewer than three videos)
  const ids = [...new Set(rows.map((c) => c.p))];
  const part = ids.length >= 3 ? (c: Choice) => ids.indexOf(c.p) % 5 : (_: Choice, i: number) => i % 5;
  let right = 0, auto = 0;
  for (let k = 0; k < 5; k++) {
    const test = rows.filter((c, i) => part(c, i) === k), train = rows.filter((c, i) => part(c, i) !== k);
    if (!test.length) continue;
    if (new Set(train.map(val)).size < 2) return null;
    const f = await grow(train.map((c) => c.x), train.map((c) => classes.indexOf(val(c))));
    // judged as it will be used: an unsure forest leaves the auto edit's choice
    for (const c of test) { const g = vote(f, c.x); if ((g.share >= SURE ? g.value : val0(c)) === val(c)) right++; if (val0(c) === val(c)) auto++; }
  }
  const f = await grow(rows.map((c) => c.x), rows.map((c) => classes.indexOf(val(c))));
  return { classes, right: right / rows.length, auto: auto / rows.length, use: (right - auto) / rows.length >= MARGIN, guess: (x) => vote(f, x) };
}

/** share of the trees that must agree */
export const SURE = 0.6;

export async function learnTaste(rows: Choice[]): Promise<Taste> {
  return { n: rows.length, changed: rows.filter((c) => c.layout !== c.layout0 || c.motion !== c.motion0).length, layout: await head(rows, 'layout'), motion: await head(rows, 'motion') };
}

let ready: Promise<Taste> | null = null, learned: Taste | null = null;
/** to call before an auto edit: the forest of this browser */
export const tasteReady = (): Promise<Taste> => (ready ??= learnTaste(choices()).then((t) => (learned = t)));

/** the automatic choices the user would change, changed ahead. A shot already touched, a camera path or a special layout stays */
export function withTaste(p: Project, t: Taste | null = learned): { project: Project; count: number } {
  if (!t?.layout?.use && !t?.motion?.use) return { project: p, count: 0 };
  let count = 0;
  const shots = p.shots.map((s, i) => {
    const a = s.auto;
    if (!a || !s.pageId || s.diagram || s.path?.length || s.group?.length || s.zone || a.layout !== s.layout || a.motion !== s.motion) return s;
    const x = featuresOf(p, s, i, p.shots.length);
    const l = t.layout?.use ? t.layout.guess(x) : null, m = t.motion?.use ? t.motion.guess(x) : null;
    const layout = l && l.share >= SURE && l.value !== 'grid' && (p.aroll || (l.value !== 'split' && l.value !== 'pip')) ? (l.value as Layout) : s.layout;
    const motion = m && m.share >= SURE ? (m.value as Motion) : s.motion;
    if (layout === s.layout && motion === s.motion) return s;
    count++;
    return { ...s, layout, motion, auto: { ...a, layout, motion } };
  });
  return { project: count ? { ...p, shots } : p, count };
}

/** what to tell in the settings */
export function tasteText(t: Taste): string {
  if (t.n < MIN || t.changed < MIN_CHANGED) return `${t.n} plan${t.n > 1 ? 's' : ''} noté${t.n > 1 ? 's' : ''}, dont ${t.changed} que tu as changé${t.changed > 1 ? 's' : ''}. Il en faut ${MIN} dont ${MIN_CHANGED} changés pour commencer à apprendre.`;
  const pc = (v: number) => `${Math.round(v * 100)} %`;
  const say = (h: Head | null, name: string) => (!h ? null : `${name} : ${pc(h.right)} de bons choix sur des vidéos jamais vues, contre ${pc(h.auto)} sans lui — ${h.use ? 'utilisé' : 'pas assez mieux, pas utilisé'}`);
  return [say(t.layout, 'Mise en page'), say(t.motion, 'Mouvement')].filter(Boolean).join('. ') + '.';
}

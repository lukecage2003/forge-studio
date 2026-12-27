import type { Pointed, Project, Rect, Shot } from '../types';
import { FINDER, TR } from './aiLibs';
import { overlap, plain } from './corrections';
import type { Show } from './directed';
import { heavy, onRelease } from './jobs';
import { watchWorker } from './modelWait';
import { narration } from './narration';
import { formOf, pointsIn, textFor } from './pointing';
import { subjectOf } from './subject';
import { layoutShots } from './timeline';

/**
 * WHERE A NAMED THING IS IN A PANEL — « a spear », « a symbol », « glowing eyes »: Grounding DINO (tiny, Apache-2.0,
 * 204 MB, in the browser, on the processor), a detector that takes the name of what it must find. It always frames
 * something, even when the thing is not there: CLIP then says whether what was framed looks like it more than like
 * anything else a panel holds. On the panels of a real issue: 12 things that are not
 * there, none drawn; 3 of 5 that are there, drawn at the right place. Nothing sure: nothing is drawn.
 */
export const SURE = 0.4;
/** it holds about 2 GB while it works */
export const canFind = (memoryGb?: number | null) => (memoryGb ?? 8) >= 8;

const code = `
${TR('pipeline, RawImage')}
let pipe = null;
self.onmessage = async (ev) => {
  const { id, blob, thing } = ev.data;
  try {
    pipe ??= (async () => { await engine(false); return pipeline('zero-shot-object-detection', '${FINDER.repo}', { revision: '${FINDER.rev}', device: 'wasm', dtype: 'q8', progress_callback: (p) => { if (p.status === 'progress') self.postMessage({ id, type: 'load', p: (p.progress || 0) / 100 }); } }); })();
    const find = await pipe.catch((e) => { pipe = null; throw e; });
    const img = (await RawImage.fromBlob(blob)).rgb();
    const out = await find(img, [thing + '.'], { threshold: 0.2 });
    self.postMessage({ id, type: 'done', out: out.map((o) => ({ s: o.score, x: o.box.xmin / img.width, y: o.box.ymin / img.height, w: (o.box.xmax - o.box.xmin) / img.width, h: (o.box.ymax - o.box.ymin) / img.height })) });
  } catch (e) { self.postMessage({ id, type: 'error', message: String(e && e.message || e) }); }
};`;
let worker: Worker | null = null, seq = 0;
onRelease('things', () => { worker?.terminate(); worker = null; });
export type Seen = Rect & { s: number };
function ask(blob: Blob, thing: string, onLoad?: (p: number) => void): Promise<Seen[]> {
  return heavy('things', () => new Promise<Seen[]>((res, rej) => {
    worker ??= new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })), { type: 'module' });
    const id = ++seq, w = worker, end = () => { watch.done(); w.removeEventListener('message', h); };
    const watch = watchWorker(w, (e) => { w.removeEventListener('message', h); w.terminate(); if (worker === w) worker = null; rej(e); });
    const h = (ev: MessageEvent) => {
      const d = ev.data; if (d.id !== id) return;
      if (d.type === 'load') { onLoad?.(d.p); return; }
      end(); if (d.type === 'error') rej(new Error(d.message)); else res(d.out);
    };
    w.addEventListener('message', h); w.postMessage({ id, blob, thing });
  }));
}

/** every place where the thing could be, the surest first (shares of the picture): the caller sorts them (engine/alive) */
export const boxesOf = (blob: Blob, thing: string, onLoad?: (p: number) => void): Promise<Seen[]> => ask(blob, thing, onLoad).then((l) => l.sort((a, b) => b.s - a.s));

/** too large or too vague to be framed: the detector must be much surer */
const VAGUE = new Set('planet moon sun star cloud mountain volcano forest river lake island beach snow city ruins base building castle smoke light glow shadow silhouette reflection fire flames explosion crowd wall trace footprint mark stain'.split(' '));
/** what may be as large as someone: anything else framed around a whole character is a mistake */
const LIKE_A_BODY = new Set('man woman child boy girl baby soldier guard policeman monster creature dragon demon angel ghost zombie robot costume uniform coat dress armor cape shadow silhouette statue skeleton chest'.split(' '));
/** what is known of the panel already: its lettering, its characters (shares of the panel) */
export interface Known { text?: Rect[]; bodies?: Rect[] }
const inside = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** the box of the thing among those found (shares of the panel), or null; `hint`: about where it is, when someone looked */
export function pickThing(found: Seen[], thing = '', known: Known = {}, hint?: Rect | null): Rect | null {
  const cut = (b: Seen): Seen => { const x = Math.max(0, b.x), y = Math.max(0, b.y); return { s: b.s, x, y, w: Math.min(1, b.x + b.w) - x, h: Math.min(1, b.y + b.h) - y }; }, box = (b: Rect): Rect => ({ x: b.x, y: b.y, w: b.w, h: b.h });
  const l = found.map(cut).filter((b) => b.w > 0.01 && b.h > 0.01 && b.w * b.h < 0.7).sort((a, b) => b.s - a.s);
  // someone saw it there: the finder only makes the box exact
  if (hint) { const c = (q: Rect) => q.x + q.w / 2 > hint.x && q.x + q.w / 2 < hint.x + hint.w && q.y + q.h / 2 > hint.y && q.y + q.h / 2 < hint.y + hint.h, b = l.find((q) => overlap(q, hint) > 0.25 || (q.s >= 0.3 && c(q) && q.w * q.h > hint.w * hint.h * 0.12)); return b ? box(b) : hint; }
  // « a red ring » is a ring
  const b = l[0], area = b && b.w * b.h, kind = thing.split(' ').pop()!;
  if (!b || b.s < (VAGUE.has(kind) ? 0.6 : SURE) || area > 0.5) return null;
  // a speech balloon, or a whole character, taken for the thing
  if ((known.text ?? []).reduce((n, t) => n + inside(t, b), 0) > area * 0.12) return null;
  if (!LIKE_A_BODY.has(kind) && (known.bodies ?? []).some((q) => overlap(q, b) > 0.55)) return null;
  // two of them, far apart and as sure: which one is meant is not known
  if (l.slice(1).some((q) => q.s > b.s * 0.93 && inside(q, b) === 0 && b.s < 0.6)) return null;
  return box(b);
}
/** what a panel is full of: the thing must look more like itself than like any of these */
const ELSE = ['a person', 'a face', 'a man standing', 'a woman', 'a hand', 'an animal', 'a tree', 'rocks', 'a speech bubble', 'a building', 'a weapon', 'the sky', 'a vehicle', 'clothes', 'fire', 'a machine', 'an empty wall', 'text'];
const drawnAs = (t: string) => `a comic book drawing of ${t}`, named = (t: string) => (/s$|hair|blood|armor|smoke|snow/.test(t) ? t : `a ${t}`);
/** what holds a thing or is another name for it is no rival: a person has the hair, a sword is a weapon */
const KIN: [string[], Set<string>][] = [
  [['a person', 'a face', 'a man standing', 'a woman', 'a hand'], 'hand finger fist arm shoulder leg foot knee head face eye eyes mouth smile teeth tongue nose ear hair beard mustache neck back torso chest belly scar tattoo wound blood tear mask helmet hood crown hat glasses cape armor costume uniform coat jacket dress shirt pants belt glove gauntlet boot shoe necklace medallion pendant ring bracelet watch badge man woman child boy girl baby soldier guard policeman'],
  [['clothes'], 'cape armor costume uniform coat jacket dress shirt pants belt glove boot shoe hood hat'],
  [['a weapon'], 'weapon sword blade knife dagger axe hammer spear arrow bow shield gun rifle cannon bomb grenade missile whip staff scepter scythe'],
  [['an animal'], 'creature monster dragon spider snake wolf dog cat horse lion tiger bear bird raven eagle bat shark'],
  [['a vehicle', 'a machine'], 'car motorcycle truck airplane helicopter spaceship ship boat rocket train robot drone machine'],
  [['a building'], 'building house castle church tower monument obelisk door window'], [['a tree'], 'tree branch leaf forest'], [['fire'], 'fire flames torch explosion'], [['text'], 'letter sign newspaper poster scroll'],
].map(([a, b]) => [a as string[], new Set((b as string).split(' '))]);
export const rivals = (thing: string): string[] => { const kind = thing.split(' ').pop()!; return ELSE.filter((e) => e !== `a ${kind}` && !KIN.some(([names, of]) => of.has(kind) && names.includes(e))); };
/** the second opinion on several frames at once: one load of the model for all */
async function confirmed(p: Project, list: { pageId: string; rect: Rect; thing: string }[]): Promise<boolean[]> {
  if (!list.length) return [];
  const { getImage } = await import('./media'), { dot, embedImages, embedTexts } = await import('./clip'), names = [...new Set(list.map((q) => q.thing))];
  const pictures = await Promise.all(list.map(async ({ pageId, rect: r }) => {
    const a = getImage(p.pages.find((g) => g.id === pageId)?.mediaId ?? ''), c = document.createElement('canvas'), x = c.getContext('2d')!, m = Math.max(r.w, r.h) * 1.15; c.width = c.height = 224;
    x.fillStyle = '#777'; x.fillRect(0, 0, 224, 224); if (a) x.drawImage(a.img, r.x + r.w / 2 - m / 2, r.y + r.h / 2 - m / 2, m, m, 0, 0, 224, 224);
    return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'));
  }));
  const words = await embedTexts([...names.map(named), ...ELSE].map(drawnAs)), seen = await embedImages(pictures);
  return list.map((q, i) => dot(seen[i], words[names.indexOf(q.thing)]) >= Math.max(...rivals(q.thing).map((e) => dot(seen[i], words[names.length + ELSE.indexOf(e)]))));
}
async function thingIn(p: Project, pageId: string, panel: Rect, thing: string, hint: Rect | null, onLoad?: (k: number) => void): Promise<Rect | null> {
  const pg = p.pages.find((g) => g.id === pageId), { ensureMedia, getImage } = await import('./media');
  if (!pg) return null;
  await ensureMedia(pg.mediaId, 'image').catch(() => undefined);
  const a = getImage(pg.mediaId); if (!a) return null;
  const { cachedAnalysis, pageSignature } = await import('../lib/analysisCache'), r = { x: Math.max(0, panel.x), y: Math.max(0, panel.y), w: Math.min(panel.w, a.width - Math.max(0, panel.x)), h: Math.min(panel.h, a.height - Math.max(0, panel.y)) };
  const found = await cachedAnalysis('thing', pageSignature(a.img, a.width, a.height), `${thing}|${[r.x, r.y, r.w, r.h].map(Math.round).join()}`, async () => {
    const k = Math.min(1, 1333 / Math.max(r.w, r.h)), c = document.createElement('canvas'); c.width = Math.max(8, Math.round(r.w * k)); c.height = Math.max(8, Math.round(r.h * k));
    c.getContext('2d')!.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
    return ask(await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.92)), thing, onLoad);
  });
  const share = (q: Rect): Rect => ({ x: (q.x - r.x) / r.w, y: (q.y - r.y) / r.h, w: q.w / r.w, h: q.h / r.h }), text = hint ? [] : (await linesOf(p, pageId)).map((q) => share(q));
  const b = pickThing(found, thing, { text, bodies: pg.bodies?.map(share) }, hint && share(hint));
  return b && { x: Math.round(r.x + b.x * r.w), y: Math.round(r.y + b.y * r.h), w: Math.round(b.w * r.w), h: Math.round(b.h * r.h) };
}

/** what the user's Claude shows: its own frame, made exact by the finder where it can */
export async function settleShow(p: Project, pageId: string, panel: Rect, show: Show): Promise<Pointed | null> {
  const able = canFind((navigator as Navigator & { deviceMemory?: number }).deviceMemory), rect = (show.thing && able ? await thingIn(p, pageId, panel, show.thing, show.box ?? null).catch(() => null) : null) ?? show.box ?? null;
  return rect &&  { pageId, rect, form: show.form ?? formOf(rect, panel, 0), own: true, at: 0.4, ...(show.words ? { said: show.words } : {}) };
}

export interface Wanted { ids: string[]; pageId: string; panel: Rect; at: number; said: string; thing?: string; text?: string; number?: boolean; own?: true; hint?: Rect | null; form?: Pointed['form']; strong: boolean }
const EVERY = 7, MOST = 8;
/** what is to be drawn in this edit (pure): what the user's Claude asked for, then what the voice points at, never two close together */
export function wantedMarks(p: Project): Wanted[] {
  const theory = subjectOf(p) === 'theorie', timed = layoutShots(p), { sentences } = narration(p), out: Wanted[] = [], aim = (s: Shot) => s.stage?.aim ?? s.rect;
  for (const d of p.directed ?? []) {
    const spot = d.spots[0], mine = d.show && timed.filter((t) => t.shot.pageId === spot.pageId && t.shot.match && plain(t.shot.match.sentence) === plain(d.said) && overlap(aim(t.shot), spot.rect) > 0.5);
    if (d.show && mine?.length) out.push({ ids: mine.map((t) => t.shot.id), pageId: spot.pageId, panel: aim(mine[0].shot), at: mine[0].start, said: d.show.words || d.said, own: true, thing: d.show.thing, hint: d.show.box, form: d.show.form, strong: true });
  }
  for (const se of sentences) for (const q of pointsIn(se.words, theory)) {
    const w = se.words[q.i], t = timed.find((x) => w.s >= x.start - 0.05 && w.s < x.end - 0.4);
    // a balloon read with the voice is already shown word by word; a shot already drawn on is left alone
    if (!t?.shot.pageId || t.shot.layout !== 'full' || t.shot.diagram || (t.shot.match?.heard && !t.shot.match.heard.off) || t.shot.point?.length || out.some((o) => o.ids.includes(t.shot.id))) continue;
    out.push({ ids: [t.shot.id], pageId: t.shot.pageId, panel: aim(t.shot), at: w.s, said: q.said, thing: q.thing, text: q.text, number: q.number, strong: q.strong });
  }
  out.sort((a, b) => a.at - b.at);
  // « regarde » comes before « ce… », and an effect seen too often says nothing any more
  const keep: Wanted[] = [];
  for (const o of [...out.filter((x) => x.strong), ...out.filter((x) => !x.strong)]) if (keep.length < MOST && keep.every((k) => Math.abs(k.at - o.at) >= (o.strong ? 2.5 : EVERY))) keep.push(o);
  return keep.sort((a, b) => a.at - b.at);
}

/** the edit with a hand-drawn mark on each thing the voice points at, when it is found in its panel for sure */
export async function withPointed(p: Project, step?: (i: number, n: number, load?: number) => void): Promise<{ project: Project; drawn: number }> {
  const list = wantedMarks(p);
  if (!list.length) return { project: p, drawn: 0 };
  const able = canFind((navigator as Navigator & { deviceMemory?: number }).deviceMemory), got = new Map<string, Pointed[]>();
  const placed: { o: Wanted; rect: Rect; form?: Pointed['form']; check?: true }[] = [];
  for (const [i, o] of list.entries()) {
    step?.(i, list.length);
    if (o.text) { const rect = textFor(await linesOf(p, o.pageId), o.panel, o.text, o.number); if (rect) placed.push({ o, rect, form: 'trait' }); continue; }
    // offline, too small a computer, or refused: what Claude showed holds, the rest is left out
    const rect = o.thing && able ? await thingIn(p, o.pageId, o.panel, o.thing, o.hint ?? null, (k) => step?.(i, list.length, k)).catch(() => o.hint ?? null) : o.hint;
    if (rect) placed.push({ o, rect, form: o.form, ...(o.hint ? {} : { check: true as const }) });
  }
  const doubt = placed.filter((q) => q.check), sure = await confirmed(p, doubt.map(({ o, rect }) => ({ pageId: o.pageId, rect, thing: o.thing! }))).catch(() => doubt.map(() => false)), kept = placed.filter((q) => !q.check || sure[doubt.indexOf(q)]);
  kept.forEach(({ o, rect, form }, n) => {
    const mark: Pointed = { pageId: o.pageId, rect, form: form ?? formOf(rect, o.panel, n), said: o.said, ...(o.own ? { own: true as const, at: 0.4 } : {}) };
    for (const id of o.ids) got.set(id, [...(got.get(id) ?? []), mark]);
  });
  return got.size ? { project: { ...p, shots: p.shots.map((s) => (got.has(s.id) ? { ...s, point: [...(s.point ?? []), ...got.get(s.id)!] } : s)) }, drawn: kept.length } : { project: p, drawn: 0 };
}
async function linesOf(p: Project, pageId: string) {
  const pg = p.pages.find((g) => g.id === pageId), { cachedLines, readLines } = await import('./paddleOcr'), kept = pg && cachedLines(pg.mediaId);
  if (!pg || kept) return kept ?? [];
  const { ensureMedia, getImage } = await import('./media'); await ensureMedia(pg.mediaId, 'image').catch(() => undefined);
  const a = getImage(pg.mediaId), { cachedAnalysis, pageSignature } = await import('../lib/analysisCache');
  return a ? cachedAnalysis('lines', pageSignature(a.img, a.width, a.height), '', () => readLines(pg.mediaId, a.img, a.width, a.height)).then((l) => l ?? [], () => []) : [];
}

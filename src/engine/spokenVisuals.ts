/**
 * WHAT THE VOICE DESCRIBES AND NO PANEL SHOWS — two worlds about to collide, a number of planets, a journey between
 * real places, a duel, a ranking: the scene is laid by itself on the very words, over the panels of that moment.
 * Strict rules rather than many scenes: a sentence that only might mean it gets nothing, no name or place is
 * invented, a duel needs a panel known to show each side, and the scenes stay rare. Every one says why it is there.
 */
import type { Diagram, Project, Rect, Shot, Word } from '../types';
import { newShot } from '../store';
import { uid } from '../lib/util';
import { langOf } from './lang';
import { narration, type Sentence } from './narration';
import { subjectOf } from './subject';
import { layoutShots } from './timeline';
import { findPlace } from './viz/geo';
import { visualFor } from './viz/tokens';

export interface SpokenVisual { at: number; end: number; diagram: Diagram; why: string; weight: number }

const bare = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'").replace(/^(l|d|qu|j|n|s|c)'/, '').replace(/[^a-z0-9'-]/g, '');
const clean = (w: string) => w.replace(/^[«“"(]+|[»”").,;:!?…]+$/g, '').replace(/^(?:[ldLD]|qu|Qu)[’']/, '');
const NUM: Record<string, number> = { trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const RANK: Record<string, number> = { un: 1, one: 1, deux: 2, two: 2, ...NUM };
const WORLDS = /^(terres?|mondes?|planetes?|univers|earths?|worlds?|planets?|universes?)$/;
const HIT = /^(percut\w*|heurt\w*|collision\w*|collid\w*|crash\w*|fracass\w*)$/;
const GONE = /^(effac\w*|detrui\w*|detruit\w*|disparai\w*|sacrifi\w*|aneanti\w*|destroy\w*|erased?|vanish\w*|sacrificed?)$/;
const BOOM = /^(explos\w*|explod\w*|pulveris\w*|aneanti\w*|detrui\w*|destroy\w*|shatter\w*)$/;
const NOT = /^(pas|jamais|aucun\w*|sans|not|never|no|without)$/;

const item = (label: string, more: Partial<Diagram['items'][number]> = {}) => ({ id: uid('di_'), label, sub: '', ...more });
const scene = (p: Project, d: Pick<Diagram, 'kind' | 'items'> & Partial<Diagram>): Diagram => ({ title: '', links: [], visual: d.kind === 'stars' || d.kind === 'world' ? 'cinema' : visualFor(p), ...d });

/** said in less than two seconds, the shock would be over before it is understood: the scene comes in with the words that lead to it, from the start of their phrase */
function runUp(s: Sentence, i: number): number {
  if (s.e - s.words[i].s >= 2) return s.words[i].s;
  const opens = (k: number) => k === 0 || /[,;:.!?…]["”»’)]?$/.test(s.words[k - 1].w);
  while (i > 0 && s.e - s.words[i].s < 2.6) i--;
  let k = i; while (!opens(k) && s.words[i].s - s.words[k - 1].s < 1.6) k--;
  return s.words[opens(k) ? k : i].s;
}
function worlds(p: Project, s: Sentence, k: string[]): SpokenVisual | null {
  const at = k.map((w, i) => (WORLDS.test(w) ? i : -1)).filter((i) => i >= 0);
  if (!at.length || k.some((w) => NOT.test(w))) return null;
  const en = langOf(p) === 'en', from = (i: number) => s.words[Math.max(0, i - 1)].s;
  // named as the voice names them: an « Earth » only where one was said
  const said = at.map((i) => k[i].replace(/s$/, '')), word = said.some((w) => /^(terre|earth)$/.test(w)) ? (en ? 'Earth' : 'Terre') : /^univer/.test(said[0]) ? (en ? 'Universe' : 'Univers') : /^planet/.test(said[0]) ? (en ? 'Planet' : 'Planète') : en ? 'World' : 'Monde', low = word === 'Terre' || word === 'Earth' ? word : word.toLowerCase();
  const other = at.find((i) => /^(autre|other|another)$/.test(k[i - 1] ?? ''));
  // « l'autre monde va disparaître » : ours holds, the other one goes, on the word
  const gone = k.findIndex((w, i) => GONE.test(w) && other !== undefined && i > other);
  if (other !== undefined && gone >= 0) {
    const a = from(Math.max(0, other - 1)), end = Math.min(s.e, Math.max(s.words[gone].e + 1.2, a + 3));
    return { at: a, end, why: `« ${clean(s.words[other].w)} … ${clean(s.words[gone].w)} » : l’un tient, l’autre disparaît`, weight: 3,
      diagram: scene(p, { kind: 'stars', comp: 'collision', items: [item(`${en ? 'Our' : 'Notre'} ${low}`), item(`${en ? 'The other' : 'L’autre'} ${low}`)], states: [{ at: +Math.max(0.5, s.words[gone].s - a).toFixed(2), focus: 0 }] }) };
  }
  // « les deux planètes se heurtent », « nos mondes entrent en collision » : two of them, and the shock
  const hit = k.findIndex((w) => HIT.test(w)), two = at.some((i) => /^(deux|two|nos|les|both)$/.test(k[i - 1] ?? '') && /s$/.test(k[i])) || (at.length > 1 && k.some((w) => /^(contre|against)$/.test(w)));
  const start = hit >= 0 && two ? runUp(s, Math.max(0, Math.min(at[0], hit) - 1)) : 0;
  if (hit >= 0 && two) return { at: start, end: Math.max(s.e, s.words[hit].s + 1.5), why: `« ${clean(s.words[at[0]].w)} … ${clean(s.words[hit].w)} » : deux mondes qui se percutent`, weight: 3, diagram: scene(p, { kind: 'stars', comp: 'collision', items: [item(word), item(word)], states: [{ at: +Math.max(0.5, s.words[hit].s - start).toFixed(2) }] }) };
  // « sept planètes »
  const n = at.find((i) => /^(planetes|mondes|planets|worlds)$/.test(k[i]) && ((NUM[k[i - 1]] ?? +k[i - 1]) >= 3) && ((NUM[k[i - 1]] ?? +k[i - 1]) <= 12));
  if (n !== undefined) {
    const count = NUM[k[n - 1]] ?? +k[n - 1], title = `${clean(s.words[n - 1].w)} ${clean(s.words[n].w)}`;
    return { at: s.words[n - 1].s, end: Math.max(s.words[n - 1].s + 2.6, Math.min(s.e, s.words[n].e + 2)), why: `« ${title} » : elles sont toutes là`, weight: 2,
      diagram: scene(p, { kind: 'stars', comp: 'systeme', reveal: 'cascade', title: title[0].toUpperCase() + title.slice(1), items: Array.from({ length: count }, () => item('')) }) };
  }
  return null;
}

const DIES = /^(meurt|meurent|mourir|mort|mourant|eteint|eteindre|eteindra|explos\w*|dies|die|dying|died|explod\w*)$/;
const BREAKS = /^(explos\w*|explod\w*|bris\w*|eclat\w*|pulveris\w*|detrui\w*|fend|fendue?|fissur\w*|shatter\w*|destroy\w*|cracks?|cracked|breaks?|broken)$/;
const DARK = /^(eteint|eteignent|eteindre|blackout|panne|electricite|dark|darkness)$/;
/** the great events of the sky and the town whose light fails: the thing AND what happens to it, close together, never denied */
function events(p: Project, s: Sentence, k: string[]): SpokenVisual | null {
  if (k.some((w) => NOT.test(w))) return null;
  const find = (re: RegExp, from = 0, to = k.length) => k.findIndex((w, i) => i >= from && i < to && re.test(w));
  const make = (comp: string, first: number, hit: number, why: string, tail = 2.4): SpokenVisual => {
    const at = hit > first ? runUp(s, Math.max(0, first - 1)) : s.words[Math.max(0, first - 1)].s, on = s.words[hit].s;
    return { at, end: Math.max(at + 3, on + tail), why, weight: 2, diagram: scene(p, { kind: 'stars', comp, items: [item('')], ...(hit > first ? { states: [{ at: +Math.max(0.5, on - at).toFixed(2) }] } : {}) }) };
  };
  const said = (a: number, b = a) => `« ${clean(s.words[a].w)}${b > a + 1 ? ' … ' : ' '}${b > a ? clean(s.words[b].w) : ''} »`.replace(/ {2,}/g, ' ');
  const hole = k.findIndex((w, i) => (/^trous?$/.test(w) && /^noirs?$/.test(k[i + 1] ?? '')) || (w === 'black' && /^holes?$/.test(k[i + 1] ?? '')));
  if (hole >= 0) return make('trounoir', hole, hole, `${said(hole, hole + 1)} : on le voit courber la lumière`);
  const sun = find(/^(soleils?|suns?|etoiles?|stars?)$/), ends = sun < 0 ? -1 : find(DIES, sun + 1, sun + 6);
  if (ends >= 0) return make('soleil', sun, ends, `${said(sun, ends)} : il gonfle, rougit et explose sur le mot`);
  const moon = find(/^(lunes?|moons?)$/), cracks = moon < 0 ? -1 : find(BREAKS, moon + 1, moon + 6);
  if (cracks >= 0) return make('lune', moon, cracks, `${said(moon, cracks)} : elle se brise sur le mot`);
  const worm = k.findIndex((w, i) => (/^trous?$/.test(w) && k[i + 1] === 'de' && k[i + 2] === 'ver') || /^wormholes?$/.test(w)), gate = worm >= 0 ? worm : find(/^(portails?|passages?|breches?|failles?|portes?|portals?|rifts?|gateways?)$/), beyond = find(/^(univers|dimensions?|mondes?|realites?|universes?|worlds?|realit(y|ies))$/), open = find(/^(ouvr\w*|open\w*|ouverte?)$/);
  if (gate >= 0 && (worm >= 0 || (beyond > gate && open >= 0))) return make('portail', Math.min(gate, open < 0 ? gate : open), Math.max(gate, open), `${said(gate)} vers un autre univers : il s’ouvre`);
  const town = find(/^(villes?|cites?|metropoles?|city|cities|town)$/), dark = town < 0 ? -1 : k.findIndex((w, i) => Math.abs(i - town) < 8 && (DARK.test(w) || (w === 'noir' && /^plong/.test(k.slice(Math.max(0, i - 3), i).find((x) => /^plong/.test(x)) ?? ''))));
  if (dark >= 0) return make('ville', Math.min(town, dark), Math.max(town, dark), `${said(Math.min(town, dark), Math.max(town, dark))} : les quartiers s’éteignent l’un après l’autre`, 3);
  return null;
}

/** a world has just been destroyed, and the voice says it came from another universe: ours holds, that one goes, on the word */
function elsewhere(p: Project, all: Sentence[], K: string[][], n: number): SpokenVisual | null {
  const k = K[n], s = all[n], w = k.findIndex((x, i) => WORLDS.test(x) && /^(autre|other|another)$/.test(k[i - 1] ?? ''));
  if (w < 0 || k.some((x) => NOT.test(x) || HIT.test(x) || GONE.test(x))) return null;
  let j = n - 1; while (j >= 0 && s.s - all[j].e < 7 && !K[j].some((x) => BOOM.test(x))) j--;
  if (j < 0 || s.s - all[j].e >= 7 || K[j].some((x) => NOT.test(x)) || !K[j].some((x) => WORLDS.test(x))) return null;
  // both are seen for a moment first: from the start of the phrase before when the word comes at once
  const said = Math.min(w, k.findIndex((x) => WORLDS.test(x))), on = s.words[said].s;
  let a = s.s; for (let q = n - 1; q > j && on - a < 1; q--) a = all[q].s;
  if (on - a < 1) { const boom = all[j]; a = Math.max(boom.words[K[j].findIndex((x) => BOOM.test(x))].e, on - 1); }
  if (on - a > 2.6) a = on - 2.6;
  const en = langOf(p) === 'en', earth = K.slice(j, n + 1).flat().some((x) => /^(terres?|earths?)$/.test(x)), low = earth ? (en ? 'Earth' : 'Terre') : en ? 'world' : 'monde';
  return { at: a, end: Math.max(s.e, on + 1.6), why: `« ${clean(s.words[w - 1].w)} ${clean(s.words[w].w)} », juste après sa destruction : la nôtre tient, l’autre explose`, weight: 3,
    diagram: scene(p, { kind: 'stars', comp: 'collision', items: [item(`${en ? 'Our' : 'Notre'} ${low}`), item(`${en ? 'The other' : 'L’autre'} ${low}`)], states: [{ at: +Math.max(0.5, on - a).toFixed(2), focus: 0 }] }) };
}

/** « de Paris à Tokyo » : at least two real places in one sentence, written as names, with a word that goes there */
function journey(p: Project, s: Sentence, k: string[]): SpokenVisual | null {
  if (!k.some((w) => /^(voyage\w*|part|partent|quitt\w*|direction|arriv\w*|travers\w*|rejoin\w*|fui\w*|vol|route|depuis|from|travel\w*|flies|flew|leaves?|arrives?|heads?)$/.test(w)) && !/\bde \S+( \S+)? (a|en|au|aux|jusqu'a) /.test(k.join(' '))) return null;
  const found: { name: string; i: number; lat: number; lon: number }[] = [];
  for (let i = 0; i < s.words.length; i++) for (const n of [2, 1]) {
    const w = s.words.slice(i, i + n).map((x) => clean(x.w)), name = w.join(' ');
    if (w.length < n || !w.every((x) => /^\p{Lu}/u.test(x))) continue;
    const g = findPlace(name);
    if (g && !found.some((f) => Math.abs(f.lat - g.lat) + Math.abs(f.lon - g.lon) < 0.5)) { found.push({ name, i, ...g }); i += n - 1; break; }
  }
  if (found.length < 2) return null;
  const a = s.words[Math.max(0, found[0].i - 1)].s;
  return { at: a, end: Math.max(a + 3, Math.min(s.e, s.words[found[found.length - 1].i].e + 1.4)), why: `trajet dit par la voix : ${found.map((f) => f.name).join(' → ')}`, weight: 2,
    diagram: scene(p, { kind: 'world', comp: 'globe', items: found.slice(0, 5).map((f) => item(f.name, { lat: f.lat, lon: f.lon })) }) };
}

/** a panel KNOWN to show someone: named by the user in the gallery, or the character was recognised in it */
function portrait(p: Project, name: string): { pageId: string; rect: Rect } | null {
  const k = name.toLowerCase(), c = p.cast?.find((x) => x.name.toLowerCase() === k);
  if (c) return { pageId: c.pageId, rect: c.rect };
  const s = p.shots.find((x) => x.pageId && (x.nameTag?.toLowerCase() === k || (x.chars?.length === 1 && x.chars[0].toLowerCase() === k)));
  return s ? { pageId: s.pageId!, rect: s.rect } : null;
}
function duel(p: Project, s: Sentence, k: string[]): SpokenVisual | null {
  const m = k.findIndex((w, i) => /^(contre|versus|vs|against)$/.test(w) || (w === 'face' && k[i + 1] === 'a'));
  if (m < 1) return null;
  const known = [...new Set([...(p.cast ?? []).map((c) => c.name), ...p.shots.flatMap((x) => [...(x.chars ?? []), ...(x.nameTag ? [x.nameTag] : [])])])];
  const near = (from: number, to: number) => known.find((n) => ` ${k.slice(Math.max(0, from), to).join(' ')} `.includes(` ${n.split(' ').map(bare).join(' ')} `));
  const a = near(m - 4, m), b = near(m + 1, m + 6), A = a && portrait(p, a), B = b && portrait(p, b);
  if (!a || !b || a === b || !A || !B) return null;
  const at = s.words[Math.max(0, m - a.split(' ').length)].s;
  return { at, end: Math.max(at + 2.4, Math.min(s.e, at + 4)), why: `« ${a} contre ${b} » : les deux face à face`, weight: 2, diagram: scene(p, { kind: 'versus', comp: 'face', items: [item(a, A), item(b, B)] }) };
}

/** « numéro 5 : Thor … numéro 1 : Hulk » : the whole ranking once, on the last sentence, never before the first place is told */
function ranking(p: Project, all: Sentence[], K: string[][]): SpokenVisual | null {
  const got = new Map<number, { name: string; i: number }>();
  all.forEach((s, i) => K[i].forEach((w, j) => {
    if (!/^(numero|number)$/.test(w)) return;
    const n = RANK[K[i][j + 1]] ?? +K[i][j + 1];
    if (!(n >= 1 && n <= 10) || got.has(n)) return;
    // the name just after, in capitals: here, or opening the next sentence (« Numéro 3. Thor… »)
    const rest = [...s.words.slice(j + 2, j + 8), ...(s.words.length <= j + 3 ? all[i + 1]?.words.slice(0, 5) ?? [] : [])], name: string[] = [];
    for (const x of rest) { const c = clean(x.w); if (/^\p{Lu}/u.test(c) && !/^(Le|La|Les|Un|Une|Il|Elle|Et|C’est|The|A|He|She|It)$/.test(c)) name.push(c); else if (name.length) break; else if (!/^(c'est|cest|est|is|it's|le|la|the|et|bien|sur|evidemment)$/.test(bare(x.w))) break; if (name.length && /[.,;:!?…]$/.test(x.w)) break; }
    if (name.length) got.set(n, { name: name.slice(0, 3).join(' '), i });
  }));
  const n = got.size, last = all[all.length - 1];
  if (n < 3 || !got.has(1) || Math.max(...got.keys()) !== n || Math.max(...[...got.values()].map((g) => g.i)) > all.length - 3) return null;
  return { at: last.s, end: Math.max(last.e, last.s + 3), why: `classement de ${n} récapitulé à la fin`, weight: 2, diagram: scene(p, { kind: 'ranking', items: [...got].sort((a, b) => a[0] - b[0]).map(([, g]) => item(g.name, portrait(p, g.name) ?? {})) }) };
}

/** what the voice calls for, the strongest first kept: one per forty seconds, ten seconds apart, none over the opening */
export function spokenVisuals(p: Project, only: (v: SpokenVisual) => boolean = () => true): SpokenVisual[] {
  const { sentences, source } = narration(p), timed = layoutShots(p), total = timed[timed.length - 1]?.end ?? 0;
  if (source === 'none' || p.aroll || total < 12) return [];
  const K = sentences.map((s) => s.words.map((w: Word) => bare(w.w))), found: SpokenVisual[] = [];
  sentences.forEach((s, i) => { if (!s.words.length) return; const v = worlds(p, s, K[i]) ?? elsewhere(p, sentences, K, i) ?? events(p, s, K[i]) ?? duel(p, s, K[i]) ?? journey(p, s, K[i]); if (v) found.push(v); });
  const r = ranking(p, sentences, K); if (r) found.push(r);
  const out: SpokenVisual[] = [], most = Math.max(1, Math.round(total / 40));
  for (const v of found.filter(only).sort((a, b) => b.weight - a.weight || a.at - b.at)) {
    v.end = Math.min(v.end, v.at + 6, total);
    if (out.length < most && v.at >= 3 && v.end - v.at >= 1.5 && out.every((o) => Math.abs(o.at - v.at) >= 10)) out.push(v);
  }
  return out.sort((a, b) => a.at - b.at);
}

/** the scenes laid over the automatic panels of their moment: the voice and every other cut stay where they are */
export function withSpokenVisuals(p: Project, only?: (v: SpokenVisual) => boolean): { project: Project; placed: SpokenVisual[] } {
  const placed: SpokenVisual[] = []; let cur = p;
  for (const v of spokenVisuals(p, only)) {
    const timed = layoutShots(cur); let { at, end } = v;
    // a sliver of panel before or after would only flicker: the scene takes it
    for (const t of timed) { if (at > t.start && at - t.start < 1) at = t.start; if (end < t.end && t.end - end < 1) end = t.end; }
    const under = timed.filter((t) => t.start < end - 1e-3 && t.end > at + 1e-3);
    // a camera path is no obstacle: on an automatic shot the edit drew it, and the staging draws it again on what is left
    if (!under.length || under.some((t) => !t.shot.auto || !t.shot.pageId || t.shot.diagram || t.shot.cutout)) continue;
    const cut = (s: Shot, d: number, more: Partial<Shot> = {}): Shot => ({ ...s, ...more, duration: +d.toFixed(3), auto: s.auto && { ...s.auto, duration: +d.toFixed(3) } });
    const a = under[0], z = under[under.length - 1], shot = newShot(cur, { pageId: null, duration: +(end - at).toFixed(3), layout: 'full', transition: 'fade', transitionDur: 0.3, caption: { ...cur.defaultCaption, text: '' }, diagram: at === v.at || !v.diagram.states ? v.diagram : { ...v.diagram, states: v.diagram.states.map((st) => ({ ...st, at: +(st.at + v.at - at).toFixed(2) })) }, why: `Schéma posé seul : ${v.why}` });
    shot.id = `sv_${Math.round(at * 100)}`;
    const mid = [...(at - a.start > 1e-3 ? [cut(a.shot, at - a.start)] : []), shot, ...(z.end - end > 1e-3 ? [cut(z.shot, z.end - end, { id: a === z ? `${z.shot.id}_v` : z.shot.id, transition: 'cut', transitionDur: 0 })] : [])];
    cur = { ...cur, shots: [...cur.shots.slice(0, a.index), ...mid, ...cur.shots.slice(z.index + 1)] };
    placed.push({ ...v, at, end });
  }
  return { project: cur, placed };
}

/**
 * what Forge lays by itself: every scene on an explanation, a theory, a portrait. A story stays on its drawings, but for two
 * worlds that collide or where one must go: an idea the voice explains, which a page rarely shows whole.
 */
export const ownVisuals = (p: Project) => withSpokenVisuals(p, subjectOf(p) === 'recit' ? (v) => v.diagram.comp === 'collision' : undefined);

import type { Marked, Page, Pointed, Project, Rect, Shot, Word } from '../types';
import type { TextLine } from './paddleOcr';
import { arrowLength, edgeAt, penFor, ringOf, roomOf } from './handMarks';
import { narration } from './narration';
import { spoken, wordsOf } from './readAlong';
import { layoutShots } from './timeline';

/**
 * WHAT THE VOICE POINTS AT — « regarde bien sa main », « tu vois l'ombre derrière lui ? », « ce symbole » : the thing
 * said is looked for in the panel on screen (engine/findThing), and a hand draws on it at that very word.
 *
 * 1. `pointsIn`: the words that point, and what they point at, in French. Nothing is guessed: a thing that cannot be
 *    drawn (« la suite », « ce que je veux dire ») is not one;
 * 2. `formOf`: a circle, an arrow (a long thing, one that fills the panel), a line under words;
 * 3. `marksFor`: each on the shot where it is said, as the cuts are.
 */

/** what a drawing can show, and how the finder calls it; the others are never looked for */
const THINGS: Record<string, string> = Object.fromEntries(`
main:hand mains:hands doigt:finger poing:fist bras:arm epaule:shoulder jambe:leg pied:foot genou:knee tete:head visage:face oeil:eye yeux:eyes regard:eyes bouche:mouth sourire:mouth dent:teeth langue:tongue nez:nose oreille:ear cheveux:hair barbe:beard moustache:mustache cou:neck dos:back torse:chest poitrine:chest ventre:belly aile:wings queue:tail corne:horn griffe:claw croc:fangs tentacule:tentacle crane:skull squelette:skeleton os:bone cicatrice:scar tatouage:tattoo blessure:wound sang:blood larme:tear
masque:mask casque:helmet capuche:hood couronne:crown chapeau:hat lunettes:glasses cape:cape armure:armor costume:costume uniforme:uniform manteau:coat veste:jacket robe:dress chemise:shirt pantalon:pants ceinture:belt gant:glove gantelet:gauntlet botte:boot chaussure:shoe collier:necklace medaillon:medallion pendentif:pendant bague:ring anneau:ring bracelet:bracelet montre:watch badge:badge
symbole:symbol logo:logo embleme:emblem insigne:badge drapeau:flag blason:emblem signe:symbol marque:mark lettre:letter panneau:sign affiche:poster carte:map photo:photograph tableau:painting portrait:portrait livre:book journal:newspaper parchemin:scroll dossier:file ecran:screen ordinateur:computer telephone:phone camera:camera
arme:weapon epee:sword lame:blade couteau:knife dague:dagger hache:axe marteau:hammer lance:spear javelot:spear fleche:arrow arc:bow bouclier:shield pistolet:gun fusil:rifle revolver:gun mitrailleuse:machine-gun canon:cannon bombe:bomb grenade:grenade missile:missile fouet:whip baton:staff sceptre:scepter faux:scythe chaine:chain corde:rope menotte:handcuffs
pierre:stone gemme:gem cristal:crystal joyau:jewel diamant:diamond cube:cube sphere:sphere boule:ball orbe:orb cle:key coffre:chest boite:box valise:suitcase sac:bag verre:glass bouteille:bottle tasse:cup bougie:candle lampe:lamp torche:torch lanterne:lantern horloge:clock miroir:mirror poupee:doll jouet:toy statue:statue tombe:grave cercueil:coffin croix:cross obelisque:obelisk monument:monument tour:tower colonne:column trone:throne chaise:chair fauteuil:armchair table:table lit:bed bureau:desk porte:door fenetre:window vitre:window escalier:stairs mur:wall pont:bridge portail:portal
ombre:shadow silhouette:silhouette reflet:reflection fissure:crack fumee:smoke flamme:flames feu:fire incendie:fire eclair:lightning explosion:explosion rayon:beam lumiere:light lueur:glow etincelle:sparks trou:hole cratere:crater tache:stain trace:footprint empreinte:footprint
planete:planet terre:planet lune:moon soleil:sun etoile:star nuage:cloud montagne:mountain volcan:volcano arbre:tree branche:branch fleur:flower feuille:leaf foret:forest riviere:river lac:lake ile:island plage:beach neige:snow
voiture:car moto:motorcycle camion:truck avion:airplane helicoptere:helicopter vaisseau:spaceship navire:ship bateau:boat fusee:rocket train:train robot:robot drone:drone machine:machine satellite:satellite
homme:man femme:woman enfant:child garcon:boy fille:girl bebe:baby vieillard:old-man soldat:soldier garde:guard policier:policeman foule:crowd monstre:monster creature:creature dragon:dragon demon:demon ange:angel fantome:ghost zombie:zombie araignee:spider serpent:snake loup:wolf chien:dog chat:cat cheval:horse lion:lion tigre:tiger ours:bear oiseau:bird corbeau:raven aigle:eagle chauve-souris:bat requin:shark
immeuble:building batiment:building maison:house chateau:castle eglise:church ville:city ruine:ruins base:base
`.trim().split(/\s+/).map((x) => { const i = x.lastIndexOf(':'); return [x.slice(0, i), x.slice(i + 1).replace(/-/g, ' ')]; }));
/** words that point at lettering: a line goes under it */
const WORDS = new Set('mot mots phrase texte inscription titre date annee chiffre numero nom'.split(' '));
const NUMBERS = new Set('date annee chiffre numero'.split(' '));
const COLORS: Record<string, string> = { rouge: 'red', bleu: 'blue', bleue: 'blue', vert: 'green', verte: 'green', noir: 'black', noire: 'black', blanc: 'white', blanche: 'white', jaune: 'yellow', dore: 'golden', doree: 'golden', argente: 'silver', violet: 'purple', violette: 'purple', rose: 'pink', orange: 'orange', brillant: 'glowing', brillante: 'glowing', lumineux: 'glowing', lumineuse: 'glowing' };
const DET = new Set('le la l les un une des du ce cet cette ces son sa ses leur leurs mon ton ma ta mes tes au aux'.split(' ')), THIS = new Set(['ce', 'cet', 'cette', 'ces']);
const SMALL = new Set('petit petite petits petites grand grande grands grandes gros grosse grosses autre autres meme memes vieux vieille etrange etranges deux trois quatre bien aussi drole enorme enormes minuscule minuscules seul seule'.split(' '));
/** « regarde », « tu vois », « fais attention à »… */
const LOOK = /^(regardez|regardons|observez|observons|remarquez|remarquons)$/;
/** also what someone does in the story (« il regarde sa main »): an order only at the head of a phrase */
const ORDER = /^(regarde|observe|remarque)$/, BEFORE = new Set('et mais alors maintenant puis donc la ici stop attends bon ok allez'.split(' '));
const SEE = [['tu', 'regardes'], ['vous', 'regardez'], ['tu', 'vois'], ['vous', 'voyez'], ['vois', 'tu'], ['voyez', 'vous'], ['on', 'voit'], ['on', 'apercoit'], ['on', 'distingue'], ['on', 'remarque'], ['tu', 'remarques'], ['vous', 'remarquez'], ['as', 'tu', 'vu'], ['avez', 'vous', 'vu'], ['tu', 'as', 'vu'], ['vous', 'avez', 'vu'], ['fais', 'attention', 'a'], ['fais', 'attention', 'au'], ['faites', 'attention', 'a'], ['faites', 'attention', 'au'], ['zoom', 'sur'], ['zoome', 'sur'], ['zoomez', 'sur'], ['jette', 'un', 'oeil', 'a'], ['jetez', 'un', 'oeil', 'a'], ['concentre', 'toi', 'sur'], ['concentrez', 'vous', 'sur']];

const flat = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe');
interface Tok { t: string; i: number; end: boolean }
/** « l'ombre » is two words: the article and the thing */
const toks = (words: Word[]): Tok[] => words.flatMap((w, i) => { const l = flat(w.w).replace(/chauve-souris/g, 'chauve~souris').split(/[^a-z0-9~]+/).filter(Boolean).map((t) => t.replace('~', '-')); return l.map((t, k) => ({ t, i, end: k === l.length - 1 && /[.!?…]["»\s]*$/.test(w.w) })); });
const known = (t: string): string | null => { for (const k of [t, t.replace(/[sx]$/, ''), t.replace(/aux$/, 'al'), t.replace(/aux$/, 'au')]) if (Object.hasOwn(THINGS, k)) return k; return null; };

export interface Point { /** index of the word that names it */ i: number; /** the words that call it, the thing last */ said: string; /** what the finder looks for (English) */ thing?: string; /** lettering, with the sentence around it */ text?: string; number?: boolean; /** « regarde », « tu vois »: not only « ce… » */ strong: boolean }
/** the things these words point at (pure). `theory`: « ce symbole » alone is enough */
export function pointsIn(words: Word[], theory = false): Point[] {
  const T = toks(words), out: Point[] = [];
  const nounAt = (j: number): { j: number; thing?: string; word?: string } | null => {
    if (!DET.has(T[j]?.t)) return null;
    let k = j + 1;
    while (SMALL.has(T[k]?.t) && !T[k].end) k++;
    const t = T[k]; if (!t) return null;
    if (WORDS.has(t.t)) return { j: k, word: t.t };
    const n = known(t.t); if (!n) return null;
    // « le bras droit » is a side, « les yeux rouges » is a colour
    const next = !t.end ? T[k + 1]?.t : undefined, hue = next && (COLORS[next] ?? COLORS[next.replace(/s$/, '')]);
    return { j: k, thing: hue ? `${hue} ${THINGS[n]}` : THINGS[n] };
  };
  const add = (from: number, n: { j: number; thing?: string; word?: string }, strong: boolean) => {
    const a = T[from].i, b = T[n.j].i;
    if (out.some((o) => Math.abs(o.i - b) < 4)) return;
    out.push({ i: b, said: words.slice(a, b + 1).map((w) => w.w).join(' '), strong, ...(n.word ? { text: words.map((w) => w.w).join(' '), ...(NUMBERS.has(n.word) ? { number: true } : {}) } : { thing: n.thing }) });
  };
  for (let j = 0; j < T.length; j++) {
    const see = SEE.find((s) => s.every((w, k) => T[j + k]?.t === w)), len = LOOK.test(T[j].t) || (ORDER.test(T[j].t) && (!j || T[j - 1].end || /[,;:—–-]$/.test(words[T[j - 1].i].w) || BEFORE.has(T[j - 1].t))) ? 1 : see?.length ?? 0;
    if (!len) continue;
    // « on ne voit pas son visage »: it is not there to be shown
    if (T.slice(Math.max(0, j - 2), j + len).some((q) => q.t === 'ne' || q.t === 'n') || T.slice(j + len, j + len + 2).some((q) => q.t === 'pas' || q.t === 'jamais' || q.t === 'plus')) continue;
    // « fais attention à la porte », « au mur »: its last word is the article
    const start = j + len - (/^(au|aux)$/.test(T[j + len - 1].t) ? 1 : 0);
    for (let k = start; k < Math.min(T.length, start + 9); k++) { const n = nounAt(k); if (n) { add(j, n, true); break; } if (T[k].end) break; }
  }
  if (theory) for (let j = 0; j < T.length; j++) if (THIS.has(T[j].t)) { const n = nounAt(j); if (n) add(j, n, false); }
  return out.sort((a, b) => a.i - b.i);
}

const covers = (a: Rect, b: Rect) => { const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); return w > 0 && h > 0 ? (w * h) / Math.max(1, a.w * a.h) : 0; };
/** how this thing is shown; `n`: how many were already drawn, so they don't all look alike */
export function formOf(r: Rect, panel: Rect, n: number): Pointed['form'] {
  const long = Math.max(r.w / r.h, r.h / r.w), share = (r.w * r.h) / Math.max(1, panel.w * panel.h);
  return long > 3.2 || share > 0.28 || r.w > panel.w * 0.62 || n % 3 === 2 ? 'fleche' : 'cercle';
}
/** the lettering the sentence speaks of: the line that shares its words, or the one with a number */
export function textFor(lines: TextLine[], panel: Rect, text: string, number = false): Rect | null {
  const own = lines.filter((l) => covers(l, panel) > 0.7), said = new Set(flat(text).split(/[^a-z0-9]+/).filter((w) => w.length > 2));
  const box = (l: { x: number; y: number; w: number; h: number }[]): Rect => { const x = Math.min(...l.map((q) => q.x)), y = Math.min(...l.map((q) => q.y)); return { x, y, w: Math.max(...l.map((q) => q.x + q.w)) - x, h: Math.max(...l.map((q) => q.y + q.h)) - y }; };
  let best: { r: Rect; n: number } | null = null;
  for (const l of own) {
    const hit = wordsOf(l).filter((w) => (number ? /\d/.test(w.t) : flat(w.t).split(/[^a-z0-9]+/).some((x) => said.has(x)))), n = hit.reduce((a, w) => a + w.t.length, 0);
    if (hit.length && n >= (number ? 1 : 4) && (!best || n > best.n)) best = { r: box(hit), n };
  }
  return best && best.r;
}
/** the side an arrow comes from: room for it in the panel, no face nor lettering under it */
export function freeSide(r: Rect, panel: Rect, pg: Pick<Page, 'faces' | 'letters'>, width: number): number {
  const len = arrowLength(width), keep = [...(pg.faces ?? []), ...(pg.letters ?? [])].filter((q) => covers(q, r) < 0.5);
  let best = -Math.PI / 4, cost = Infinity;
  for (const deg of [-45, -135, 45, 135, -20, -160, 20, 160, -90, 90]) {
    const a = (deg * Math.PI) / 180, [x0, y0] = edgeAt(r, a, width), [x1, y1] = [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len], arrow = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(width, Math.abs(x1 - x0)), h: Math.max(width, Math.abs(y1 - y0)) };
    const c = (1 - covers(arrow, panel)) * 6 + keep.reduce((n, q) => n + covers(arrow, q) * 3 + (covers(q, arrow) > 0.6 ? 0.6 : 0), 0) + Math.abs(Math.abs(Math.sin(2 * a)) - 1) * 0.25;
    if (c < cost - 1e-9) { cost = c; best = a; }
  }
  return +best.toFixed(4);
}

/** what the camera shows of this shot at this moment, whoever computes it (engine/render: `fullView`) */
type ViewOf = (p: Project, s: Shot, k: number, aspect: number) => { cx: number; cy: number; vw: number };
/** a mark counts when it is seen: whole or nearly, and not a speck */
const seenIn = (r: Rect, v: { cx: number; cy: number; vw: number }, A: number) => covers(r, { x: v.cx - v.vw / 2, y: v.cy - v.vw / A / 2, w: v.vw, h: v.vw / A }) > 0.8;
const near = (a: Rect, b: Rect) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) + Math.abs(a.h - b.h) < 8;

/** the marks of the edit, by shot: each at its word, on the shot that shows its detail. Worked out from the voice and the cuts as they are, never stored */
export function marksFor(p: Project, viewOf: ViewOf, aspect: number): Map<string, Marked[]> {
  const out = new Map<string, Marked[]>();
  if (!p.shots.some((s) => s.point?.length)) return out;
  const { sentences } = narration(p), timed = layoutShots(p);
  timed.forEach((t, i) => {
    const s = t.shot, last = timed[i - 1]?.shot, next = timed[i + 1]?.shot;
    if (!s.point?.length || s.layout !== 'full' || s.diagram || s.cutout || !s.pageId || s.stage?.mix) return;
    const pg = p.pages.find((q) => q.id === s.pageId), words = sentences.filter((q) => q.s < t.end + 0.5 && q.e > t.start - 0.5).flatMap((q) => q.words), marks: Marked[] = [];
    for (const m of s.point) {
      if (m.pageId !== s.pageId || covers(m.rect, s.rect) < 0.6) continue;
      const w = m.said ? spoken(words, m.said) : [], at = w.length ? w[w.length - 1].s - t.start - 0.1 : m.own ? m.at ?? 0.3 : null;
      if (at === null || at > s.duration - 0.45) continue;
      // said just before, on the same panel: already there when this shot opens
      const held = at < -0.15 && !!last && last.pageId === s.pageId && near(last.rect, s.rect) && !!out.get(last.id)?.some((q) => near(q.rect, m.rect));
      if (at < -0.15 && !held) continue;
      const from = held ? -9 : Math.max(s.transition === 'cut' ? 0.08 : (s.transitionDur ?? 0) * 0.8, at), v = viewOf(p, s, Math.min(1, (Math.max(0, from) + 0.6) / s.duration), aspect), width = penFor(v.vw, aspect);
      if (!seenIn(m.rect, v, aspect) || Math.max(m.rect.w, m.rect.h) < v.vw * 0.02) continue;
      // the camera glides away to another panel: the mark leaves with it
      const leaves = next?.transition === 'glide' && !(next.pageId === s.pageId && near(next.rect, s.rect));
      marks.push({ form: m.form, rect: m.rect, at: +from.toFixed(3), pen: +width.toFixed(3), ...(m.form === 'fleche' ? { a: m.a ?? freeSide(m.rect, seenPart(s.rect, v, aspect), pg ?? {}, width) } : {}), ...(leaves ? { out: s.duration } : {}) });
    }
    if (marks.length) out.set(s.id, marks);
  });
  return out;
}
const seenPart = (r: Rect, v: { cx: number; cy: number; vw: number }, A: number): Rect => { const x = Math.max(r.x, v.cx - v.vw / 2), y = Math.max(r.y, v.cy - v.vw / A / 2); return { x, y, w: Math.min(r.x + r.w, v.cx + v.vw / 2) - x, h: Math.min(r.y + r.h, v.cy + v.vw / A / 2) - y }; };

/** when these words of the voice call the mark: null when they are not said in them */
export const calledAt = (m: Pointed, words: Word[]): number | null => { const w = m.said ? spoken(words, m.said) : []; return w.length ? w[w.length - 1].s : null; };
/** what the camera must show for this mark: the detail and its ring, or its arrow */
export function shownWith(m: Pointed, vw: number, aspect: number): Rect {
  const width = penFor(vw, aspect);
  return m.form === 'cercle' ? ringOf(m.rect, width) : m.form === 'trait' ? roomOf({ form: 'trait', rect: m.rect }, width) : { x: m.rect.x - arrowLength(width) * 0.6, y: m.rect.y - arrowLength(width) * 0.6, w: m.rect.w + arrowLength(width) * 1.2, h: m.rect.h + arrowLength(width) * 1.2 };
}

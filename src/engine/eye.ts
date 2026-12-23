/**
 * THE EYE — an AI that looks at the pages picks, for each sentence, the panel that shows it and the camera move.
 * Pure logic (tested): what is shown, what is asked, what is believed. The pictures and the calls are given to it.
 *
 * One planner, several workers, everything checked:
 *  - the local match runs first: it narrows the pages for the services that take few pictures, and stands behind
 *    any sentence nobody answered;
 *  - the services take turns in the order of the route. A service that stops (limit reached, refused key, network)
 *    is not asked again: the next one takes over the sentences STILL without an answer, nothing is asked twice;
 *  - an answer is believed only if it names real panels; the doubtful ones are looked at again, larger, once.
 * Nothing goes around a limit: a service that says « enough » is left alone (ai/ledger).
 */
import type { ProviderId } from '../ai/types';
import type { Schema } from '../ai/schemas';

export const MOVES = ['glisser', 'approcher', 'reculer', 'page', 'descendre'] as const;
export type Move = (typeof MOVES)[number];
export interface EyePanel { /** panel (shot) id */ id: string; /** page, in reading order */ page: number; text?: string }
export interface EyeGuess { /** index in the panel list */ panel: number; alts: number[]; conf: number }
export interface Choice { sentence: number; /** indexes in the panel list, first = the one shown */ panels: number[]; conf: number; move?: Move; why?: string; by: ProviderId }

/** the name written on a panel */
export const tag = (i: number) => `P${i + 1}`;

/* -------------------------------------------------------------- how much a service takes at once */
export interface Reach { pages: number; sentences: number; /** can look again at the doubtful ones */ again: boolean }
/** Gemini reads a whole issue in one request; the others get the few pages each passage may be on */
export const reachOf = (p: ProviderId): Reach => (p === 'gemini' ? { pages: 30, sentences: 80, again: true } : { pages: 3, sentences: 5, again: false });

export interface Window { sentences: number[]; pages: number[] }
/** the sentences still to place, cut into requests, each with the pages it may be on (the local match says where to look) */
export function windowsOf(todo: number[], guess: EyeGuess[], panels: EyePanel[], r: Reach): Window[] {
  const pages = [...new Set(panels.map((p) => p.page))].sort((a, b) => a - b), out: Window[] = [];
  for (let k = 0; k < todo.length; k += r.sentences) {
    const sentences = todo.slice(k, k + r.sentences);
    if (pages.length <= r.pages) { out.push({ sentences, pages }); continue; }
    const votes = new Map<number, number>(), vote = (g: number | undefined, v: number) => { if (g !== undefined) votes.set(g, (votes.get(g) ?? 0) + v); };
    for (const s of sentences) {
      const g = guess[s];
      if (!g) continue;
      const here = panels[g.panel]?.page, at = pages.indexOf(here);
      vote(here, 3);
      g.alts.forEach((a, i) => vote(panels[a]?.page, 1.2 - i * 0.3));
      vote(pages[at + 1], 0.7); if (at > 0) vote(pages[at - 1], 0.5);
    }
    const best = [...votes].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, r.pages).map(([g]) => g);
    out.push({ sentences, pages: (best.length ? best : pages.slice(0, r.pages)).sort((a, b) => a - b) });
  }
  return out;
}

/* -------------------------------------------------------------- the question */
const RULES =
  'Tu es le monteur d’une chaîne qui raconte des comics en vidéo verticale, sur une voix off. Regarde vraiment les dessins et lis les bulles (souvent en anglais). ' +
  'Chaque case porte son nom sur une étiquette jaune (P1, P2…). Pour chaque phrase demandée, choisis LA case qui MONTRE ce qui est dit.\n' +
  'Règles :\n' +
  '- le personnage, le lieu, l’objet ou l’action nommés doivent être visibles ; à défaut, la case où une bulle dit la même chose ;\n' +
  '- lis les phrases voisines : elles disent où on en est dans l’histoire. L’histoire avance dans l’ordre des pages ; ne reviens en arrière que si la phrase le fait ;\n' +
  '- deux phrases de suite prennent deux cases différentes, sauf si elles parlent vraiment de la même image ;\n' +
  '- jamais une couverture, une page de crédits ou une publicité, sauf si la phrase en parle ;\n' +
  '- mouvement : « glisser » (la caméra voyage vers la case, le choix habituel), « approcher » (un visage, une menace, un détail), « reculer » (révéler un lieu, une foule, une grande image), ' +
  '« page » (poser un nouveau décor en montrant toute la page puis plonger), « descendre » (une case haute). Varie selon ce qui est raconté ;\n' +
  '- « sur » : de 0 à 1, honnête. Sous 0.5 si aucune case ne montre vraiment la phrase.';
const SHAPE = 'Réponds seulement avec ce JSON : {"choix":[{"phrase":3,"raison":"ce qu’on voit, en 12 mots au plus","cases":["P7"],"mouvement":"glisser","sur":0.9}]}. ' +
  'Une ligne par phrase demandée, aucune oubliée. « cases » : la meilleure d’abord, puis au plus 2 autres à montrer ensuite si la phrase est longue.';

export function askFor(w: Window, sentences: string[], panels: EyePanel[], context = ''): string {
  const from = Math.max(0, w.sentences[0] - 2), to = Math.min(sentences.length, w.sentences[w.sentences.length - 1] + 3);
  // a whole script when it is all asked at once; else the passage and what surrounds it
  const lines = sentences.slice(from, to).map((s, i) => `[${from + i}] ${s}`).join('\n');
  const said = panels.map((p, i) => (w.pages.includes(p.page) && p.text?.trim() ? `${tag(i)} : « ${p.text.replace(/\s+/g, ' ').trim().slice(0, 110)} »` : '')).filter(Boolean).join('\n');
  return `${RULES}\n\n${context}NARRATION :\n${lines}\n\n${said ? `CE QUE DISENT LES BULLES (lecture automatique, parfois fautive) :\n${said}\n\n` : ''}` +
    `Les images sont ${w.pages.length > 1 ? `${w.pages.length} pages, dans l’ordre de l’histoire` : 'une page'}.\nPHRASES DEMANDÉES : ${w.sentences.join(', ')}.\n${SHAPE}`;
}
/** second look: only the candidates, one picture each */
export function askAgain(items: { sentence: number; candidates: number[] }[], sentences: string[]): string {
  return `${RULES}\n\nTu as hésité sur ces phrases. Voici leurs cases possibles, en grand, une image par case, dans cet ordre : ${[...new Set(items.flatMap((x) => x.candidates))].map(tag).join(', ')}.\n` +
    items.map((x) => `[${x.sentence}] ${sentences[x.sentence]}\n   avant : ${sentences[x.sentence - 1] ?? '(début)'}\n   après : ${sentences[x.sentence + 1] ?? '(fin)'}\n   choisis entre ${x.candidates.map(tag).join(', ')}`).join('\n') + `\n${SHAPE}`;
}
export const eyeSchema = (sentences: number[], tags: string[]): Schema => ({
  type: 'object', additionalProperties: false, required: ['choix'],
  properties: { choix: { type: 'array', minItems: sentences.length, maxItems: sentences.length, items: {
    type: 'object', additionalProperties: false, required: ['phrase', 'raison', 'cases', 'mouvement', 'sur'],
    properties: { phrase: { type: 'integer', enum: sentences }, raison: { type: 'string', maxLength: 120 }, cases: { type: 'array', minItems: 1, maxItems: 3, items: { type: 'string', enum: tags } }, mouvement: { type: 'string', enum: [...MOVES] }, sur: { type: 'number' } },
  } } },
});

/* -------------------------------------------------------------- the answer */
/** what is believed of an answer: asked sentences, panels that were really shown; the rest is ignored, never repaired */
export function readChoices(json: unknown, asked: number[], shown: (panel: number) => boolean, by: ProviderId): Choice[] {
  const rows = Array.isArray(json) ? json : (json as { choix?: unknown })?.choix;
  if (!Array.isArray(rows)) return [];
  const out = new Map<number, Choice>();
  for (const r of rows as Record<string, unknown>[]) {
    const sentence = Number(r?.phrase);
    if (!r || !asked.includes(sentence) || out.has(sentence)) continue;
    const list = (Array.isArray(r.cases) ? r.cases : [r.cases]).map((c) => Number(/^\s*P?(\d+)\s*$/i.exec(String(c))?.[1] ?? NaN) - 1).filter((i) => Number.isInteger(i) && shown(i));
    if (!list.length) continue;
    let sure = Number(r.sur);
    if (sure > 1 && sure <= 100) sure /= 100;
    const why = typeof r.raison === 'string' ? r.raison.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
    out.set(sentence, {
      sentence, panels: [...new Set(list)].slice(0, 3), conf: Number.isFinite(sure) ? Math.max(0.2, Math.min(0.97, sure)) : 0.6, by,
      ...(MOVES.includes(r.mouvement as Move) ? { move: r.mouvement as Move } : {}), ...(why ? { why } : {}),
    });
  }
  return [...out.values()];
}

/** the answers worth a second look: the AI hesitates, or its page breaks the story while the pages around agree */
export function doubtful(choices: Choice[], guess: EyeGuess[], panels: EyePanel[], max = 10): { sentence: number; candidates: number[] }[] {
  const at = new Map(choices.map((c) => [c.sentence, c]));
  return choices.map((c) => {
    const g = panels[c.panels[0]].page, a = at.get(c.sentence - 1), b = at.get(c.sentence + 1), pa = a && panels[a.panels[0]].page, pb = b && panels[b.panels[0]].page;
    const lost = pa !== undefined && pb !== undefined && pa <= pb && (g < pa - 1 || g > pb + 1);
    const candidates = [...new Set([...c.panels, guess[c.sentence]?.panel, ...(guess[c.sentence]?.alts ?? [])])].filter((x): x is number => x !== undefined && !!panels[x]).slice(0, 4);
    return { sentence: c.sentence, candidates, weight: (lost ? 1 : 0) + Math.max(0, 0.6 - c.conf) * 2 };
  }).filter((x) => x.weight > 0 && x.candidates.length > 1).sort((x, y) => y.weight - x.weight).slice(0, max).sort((x, y) => x.sentence - y.sentence)
    .map(({ sentence, candidates }) => ({ sentence, candidates }));
}

/* -------------------------------------------------------------- the relay */
export interface EyeWork {
  sentences: string[]; panels: EyePanel[]; guess: EyeGuess[]; context?: string;
  /** the services that can look, best first */
  services: ProviderId[];
  /** a service that sends nothing out of this computer: still asked after « ne rien envoyer » */
  stays?: (p: ProviderId) => boolean;
  /** a sentence this service is not asked for (already settled, or better left to the local match) */
  skip?: (sentence: number, by: ProviderId) => boolean;
  /** one request; throws when the service stops: `last` = 'blocked' (the user refused to send), 'invalid-answer' (cut or broken: asked again in two halves) */
  ask: (by: ProviderId, prompt: string, images: string[], schema: Schema) => Promise<unknown>;
  drawPage: (page: number) => Promise<string>;
  drawPanel: (panel: number) => Promise<string>;
  label: (p: ProviderId) => string;
  onProgress?: (label: string, p: number) => void;
}
export interface EyeResult { choices: Choice[]; /** why a service stopped, in the words shown to the user */ stopped: string[] }

export async function look(w: EyeWork): Promise<EyeResult> {
  const done = new Map<number, Choice>(), stopped: string[] = [], N = w.sentences.length;
  let refused = false;
  for (const by of w.services) {
    if (refused && !w.stays?.(by)) continue;
    const r = reachOf(by), todo = w.sentences.map((_, i) => i).filter((i) => !done.has(i) && !w.skip?.(i, by));
    if (!todo.length) continue;
    const mine: Choice[] = [];
    let alive = true, empty = 0;
    const queue = windowsOf(todo, w.guess, w.panels, r);
    let second = false;
    for (let win = queue.shift(); win; win = queue.shift()) {
      const { sentences } = win;
      w.onProgress?.(`${w.label(by)} regarde les pages… ${done.size}/${N} phrases`, done.size / N);
      try {
        const images = await Promise.all(win.pages.map(w.drawPage));
        const shown = (i: number) => !!w.panels[i] && win.pages.includes(w.panels[i].page);
        const got = readChoices(await w.ask(by, askFor(win, w.sentences, w.panels, w.context), images, eyeSchema(win.sentences, w.panels.map((_, i) => tag(i)).filter((_, i) => shown(i)))), win.sentences, shown, by);
        got.forEach((c) => { done.set(c.sentence, c); mine.push(c); });
        // a service that answers beside the point twice in a row is not asked for the rest
        empty = got.length ? 0 : empty + 1;
        // a few sentences forgotten in a good answer: asked once more, together
        const missed = sentences.filter((s) => !done.has(s));
        if (!queue.length && !second && got.length && missed.length) { second = true; queue.push(...windowsOf(todo.filter((s) => !done.has(s)), w.guess, w.panels, r)); }
        if (empty === 2) { stopped.push(`${w.label(by)} : réponses inutilisables`); alive = false; break; }
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e;
        const last = (e as { last?: string }).last;
        if (last === 'invalid-answer' && sentences.length > 8) { const h = Math.ceil(sentences.length / 2); queue.unshift({ ...win, sentences: sentences.slice(0, h) }, { ...win, sentences: sentences.slice(h) }); continue; }
        refused ||= last === 'blocked';
        stopped.push((e as Error).message); alive = false; break; // the next service takes what is left
      }
    }
    const again = alive && r.again ? doubtful(mine, w.guess, w.panels) : [];
    if (again.length) try {
      w.onProgress?.(`${w.label(by)} vérifie ${again.length} choix de plus près…`, 0.95);
      const list = [...new Set(again.flatMap((x) => x.candidates))], images = await Promise.all(list.map(w.drawPanel));
      const ids = again.map((x) => x.sentence), may = new Map(again.map((x) => [x.sentence, x.candidates]));
      for (const c of readChoices(await w.ask(by, askAgain(again, w.sentences), images, eyeSchema(ids, list.map(tag))), ids, (i) => list.includes(i), by)) {
        const first = done.get(c.sentence)!;
        if (may.get(c.sentence)!.includes(c.panels[0]) && c.conf >= first.conf) done.set(c.sentence, { ...first, ...c, panels: [...new Set([c.panels[0], ...(c.panels[0] === first.panels[0] ? first.panels : [])])] });
      }
    } catch (e) { if ((e as Error).name === 'AbortError') throw e; /* the first look stands */ }
  }
  return { choices: [...done.values()].sort((a, b) => a.sentence - b.sentence), stopped };
}

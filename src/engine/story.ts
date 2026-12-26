import type { Project, Rect, Shot } from '../types';
import type { Sentence } from './narration';
import { matchLocal, panelDocs, type Assignment, type Doc } from './understand';
import { embed, meaningFor } from './embed';
import { dot, embedImages } from './clip';
import { ensureMedia, getImage } from './media';
import { CLAUDE, directedPlan, panelsOf } from './directed';
import { fitOf, inContext, linesOf, matchMeaning, namesSaid, onlyNames, phrasesOf, repeatsBalloon, type Clue, type Fit } from './storyMatch';
import { geminiMatchStory, hasGoogle, type SchemaIdea } from './google';
import { applySourceHints } from './sourceHints';
import { look as lookAtPages, type Choice, type EyePanel, type Move } from './eye';
import { drawnPage, drawnPanel } from './eyePictures';
import { extractJson, plan, run } from '../ai/orchestrator';
import { INFO } from '../ai/providers';
import { modelsOf, refreshModels } from '../ai/models';
import { getConfig, routeFor } from '../ai/config';
import { cooling } from '../ai/ledger';
import { hasKey } from '../ai/vault';
import { overlap, panelOf, settled } from './corrections';
import { asContext, lesson, reflectPrompt, type LessonWork } from './lessons';
import { ideasOf, narration } from './narration';
import { uid } from '../lib/util';
import { betterThanLocal, byTrust, rates, weakerThanLocal } from './trust';
import type { AiTask, ProviderId } from '../ai/types';

/**
 * Decide which panels illustrate which sentence. Google understands meaning
 * (theories, cosmology, recaps, translations); the local matcher uses
 * the meaning of the balloons, the drawings and the order of the story (engine/storyMatch),
 * or shared words when no model can be loaded.
 */
export interface StoryPlan { /** how well every panel answers every sentence (absent without the models): what a panel is replaced by */ fit?: Fit; /** what a model that could not be downloaded left undone */ missing?: string[]; assign: (Assignment & { more: string[]; seen?: { by: string; why?: string; move?: NonNullable<Shot['match']>['move'] }; /** picked by the user */ fixed?: boolean; /** these panels and no other */ exact?: boolean })[]; /** sentences the user had settled */ fixed?: number; /** sentences the user's own Claude decided */ directed?: number; schemas: SchemaIdea[]; engine: 'local' | 'google'; /** who looked at the pages, in words */ by?: string; /** why Google was not used when it was asked for (refused by the cost mode, quota, network…) */ fallback?: string; /** the balloons could not be read (reader not downloaded): the match used the script, the names and the order only */ unread?: boolean }

/** a picture reduced to the square the picture model looks at: the whole of it, nothing cut from a tall page */
async function square(img: CanvasImageSource, r: Rect): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = c.height = 224;
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, 224, 224);
  return new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92));
}
const pictures = new Map<string, ArrayLike<number>>();
/** picture vectors, kept: a second edit of the same pages does not look at them again */
async function look(p: Project, list: { pageId: string; rect: Rect }[], onProgress?: (l: string, p: number) => void): Promise<(ArrayLike<number> | null)[]> {
  const media = (x: { pageId: string }) => p.pages.find((g) => g.id === x.pageId)?.mediaId;
  const key = (x: { pageId: string; rect: Rect }) => [media(x), x.rect.x, x.rect.y, x.rect.w, x.rect.h].map((v) => (typeof v === 'number' ? Math.round(v) : v)).join('|');
  const todo: { k: string; b: Blob }[] = [];
  for (const x of list) {
    const k = key(x), id = media(x);
    if (pictures.has(k) || !id || todo.some((t) => t.k === k)) continue;
    if (!getImage(id)) await ensureMedia(id, 'image').catch(() => null);
    const a = getImage(id), b = a && await square(a.img, x.rect);
    if (b) todo.push({ k, b });
  }
  if (todo.length) (await embedImages(todo.map((t) => t.b), onProgress)).forEach((v, i) => pictures.set(todo[i].k, v));
  return list.map((x) => pictures.get(key(x)) ?? null);
}

/**
 * The local match by meaning: what the balloons say and what the drawings show, sentence in context × page and
 * panel (engine/storyMatch); called again with the panels already known, it places the others around them. Null when no model could be loaded: the shared words and the order still guide.
 */
async function byMeaning(p: Project, panels: Shot[], sentences: Sentence[], docs: Doc[], missing: string[], onProgress?: (l: string, p: number) => void): Promise<{ place: (known?: Map<number, number>) => Assignment[]; fit: Fit } | null> {
  const said = sentences.map((s) => s.text), around = inContext(said);
  const pageIds = [...new Set(panels.map((s) => s.pageId ?? ''))];
  const ofPage = panels.map((s) => pageIds.indexOf(s.pageId ?? '')), ofPanel = panels.map((_, j) => j);
  const clues: Clue[] = [];
  const table = (q: ArrayLike<number>[], d: (ArrayLike<number> | null)[]) => q.map((a) => d.map((b) => (b?.length ? dot(a, b) : NaN)));
  /** sentences that repeat a balloon → its panel */
  let quoted = new Map<number, number>();
  const says = new Map<number, { said: string; line: string }>();

  const names = namesSaid(said), panelText = docs.map((d) => (d.text.trim().length > 2 && !onlyNames(d.text, names) ? d.text.slice(0, 1000) : ''));
  const pageText = pageIds.map((id) => [p.pages.find((g) => g.id === id)?.summary, ...panels.filter((s) => (s.pageId ?? '') === id).map((s) => [s.text, s.desc ?? s.seen].filter(Boolean).join(' '))].filter(Boolean).join(' ').slice(0, 2000));
  if (pageText.some(Boolean)) {
    const had = clues.length;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    for (const m of meaningFor(mem) === 'large' ? (['large', 'small'] as const) : (['small'] as const)) {
      try {
        // a sentence that repeats a balloon: only the large model tells
        const ph = m === 'large' ? said.flatMap((t, i) => phrasesOf(t).map((x) => ({ x, i }))) : [], ln = m === 'large' ? docs.flatMap((d, j) => linesOf(d.text).map((x) => ({ x, j }))) : [];
        // read in one go (it has a single way of reading): the model is not put away and loaded again between two lists
        if (m === 'large') await embed([...around, ...pageText, ...panelText, ...ph.map((o) => o.x), ...ln.map((o) => o.x)], m, 'query', onProgress);
        const q = await embed(around, m, 'query', onProgress), pg = await embed(pageText, m, 'passage', onProgress), pn = await embed(panelText, m, 'passage', onProgress);
        clues.push({ sim: table(q, pg), of: ofPage, weight: 1 }, { sim: table(q, pn), of: ofPanel, weight: 1 });
        if (ph.length && ln.length) {
          const which = new Map<number, [number, number]>();
          quoted = repeatsBalloon(table(await embed(ph.map((o) => o.x), m, 'query'), await embed(ln.map((o) => o.x), m, 'passage')), ph.map((o) => o.i), ln.map((o) => o.j), which);
          for (const [i, [q, k]] of which) says.set(i, { said: ph[q].x, line: ln[k].x });
        }
        break;
      } catch { /* too big for this computer, or not downloaded: the lighter one, else the drawings alone */ }
    }
    if (clues.length === had) missing.push('comprendre les bulles');
  }
  try {
    const whole = pageIds.map((id) => { const g = p.pages.find((x) => x.id === id); return { pageId: id, rect: { x: 0, y: 0, w: g?.width ?? 1, h: g?.height ?? 1 } }; });
    const seen = await look(p, [...whole, ...panels.map((s) => ({ pageId: s.pageId ?? '', rect: s.rect }))], onProgress);
    if (seen.some(Boolean)) {
      const pg = seen.slice(0, whole.length), pn = seen.slice(whole.length);
      // a drawing shows what has been told so far, not what the next sentence will say (measured on four narrations, two comics)
      for (const q of [await embed(said, 'picture', 'query', onProgress), await embed(inContext(said, 1, 0), 'picture', 'query', onProgress)])
        clues.push({ sim: table(q, pg), of: ofPage, weight: 0.5, drawn: true }, { sim: table(q, pn), of: ofPanel, weight: 0.5, drawn: true });
    }
    else missing.push('regarder les dessins');
  } catch { missing.push('regarder les dessins'); /* offline: the balloons alone */ }
  const list = panels.map((s) => ({ id: s.id, page: s.pageId ?? '' }));
  // a picture lasts until the next sentence begins
  const secs = sentences.map((s, i) => Math.max(0, (sentences[i + 1]?.s ?? s.e) - s.s));
  // what the user or an AI chose wins over a repeated balloon
  const place = (known?: Map<number, number>) => matchMeaning(clues, list, new Map([...quoted, ...(known ?? [])]), secs).map((a) => (quoted.has(a.sentence) && panels[quoted.get(a.sentence)!].id === a.shotId ? { ...a, conf: 0.95, quote: true as const, says: says.get(a.sentence) } : a));
  return clues.length ? { place, fit: fitOf(clues, list) } : null;
}

const eyeTask = (over: Partial<AiTask> = {}): AiTask => ({ kind: 'edit.choose', needs: ['text', 'json', 'vision'], data: ['texte', 'images'], json: true, ...over });
/** the services that can look at the pages right now (key there, allowed by the cost mode, not paused, able to see) */
export const eyes = (): ProviderId[] => plan(eyeTask()).filter((s) => !s.skip && s.provider !== 'local').map((s) => s.provider);
const TREAT: Record<Move, NonNullable<NonNullable<Shot['match']>['move']>> = { glisser: 'travel', approcher: 'push', reculer: 'open', page: 'page', descendre: 'tilt' };

/** a service that could look if we knew its models: switched on, its key there, not paused, and nothing known about it yet */
const unknown = () => { const c = getConfig(); return routeFor('edit.choose').filter((x) => x !== 'gemini' && x !== 'local' && c.providers[x]?.enabled && !(c.localOnly && !STAYS.has(x)) && !(INFO[x].needsKey && !hasKey(x)) && !cooling(x) && !modelsOf(x).length); };
/** the services ready to look; the catalogues say which model sees pictures: read once, nothing of the project is sent */
export async function openEyes(): Promise<ProviderId[]> {
  await Promise.all(unknown().map((x) => refreshModels(x, AbortSignal.timeout(8000)).catch(() => undefined)));
  // a service whose catalogue stays unknown is only kept when it is Gemini (every one of its models sees)
  const ready = eyes().filter((x) => (x === 'gemini' || modelsOf(x).length > 0) && !(saidNo && !STAYS.has(x)));
  // the order the user set is his; Forge's own order follows what the finished videos showed
  return getConfig().routes['edit.choose'] ? ready : byTrust(ready, (x) => INFO[x].label);
}
const STAYS = new Set<ProviderId>(['pc', 'ollama', 'lmstudio']);
/** the user refused to send the pages: not asked again until Forge is opened again */
let saidNo = false;
export const refusedToSend = () => saidNo;

/**
 * Is this AI only asked where Forge's own match hesitates? Yes for a small model of this computer nobody measured
 * (Qwen3-VL-4B: 14 pages right of 15 where the match had 15, « sure at 0.9 » of everything), until the finished videos
 * say it does better. The PC app's own model is known, and did better on a whole narration (Qwen3.5-4B: 26 of 29 where
 * the match had 22, some of its mistakes being sure ones): it looks at every sentence, until the videos say otherwise.
 */
export const onlyInDoubt = (x: ProviderId, list = rates()): boolean => weakerThanLocal(INFO[x].label, list) || (STAYS.has(x) && x !== 'pc' && !betterThanLocal(INFO[x].label, list));

/** an AI looks at the pages and chooses; whatever it leaves, or a service that stops, goes to the next one, then to the local match */
async function byEye(services: ProviderId[], p: Project, panels: Shot[], sentences: Sentence[], guess: Assignment[], fixed: Map<number, number>, onProgress?: (l: string, p: number) => void) {
  const weak = new Set(services.filter((x) => onlyInDoubt(x)));
  const pageIds = [...new Set(panels.map((s) => s.pageId ?? ''))], at = new Map(panels.map((s, i) => [s.id, i]));
  const list: EyePanel[] = panels.map((s) => ({ id: s.id, page: pageIds.indexOf(s.pageId ?? ''), text: s.text }));
  const pages = new Map<number, Promise<string>>();
  return lookAtPages({
    sentences: sentences.map((s) => s.text), panels: list, services, onProgress, skip: (i, by) => fixed.has(i) || weak.has(by) && (guess[i]?.conf ?? 0) >= 0.6, stays: (x) => STAYS.has(x), label: (x) => INFO[x].label,
    guess: guess.map((g) => ({ panel: at.get(g.shotId ?? '') ?? 0, alts: g.alts.map((a) => at.get(a)).filter((x): x is number => x !== undefined), conf: g.conf })),
    context: contextOf(p, lesson()?.text ?? ''),
    drawPage: (n) => { let d = pages.get(n); if (!d) pages.set(n, d = drawnPage(p, pageIds[n], panels.flatMap((s, i) => (s.pageId === pageIds[n] ? [{ rect: s.rect, i }] : [])), pageIds.length)); return d; },
    drawPanel: (i) => drawnPanel(p, panels[i], i),
    ask: async (by, prompt, images, schema) => {
      try { return JSON.parse(extractJson((await run(eyeTask({ prompt, images, schema, only: [by] }))).answer.text)); }
      catch (e) { if ((e as { last?: string }).last === 'blocked') saidNo = true; throw e; }
    },
  });
}
const contextOf = (p: Project, guideline: string) => (p.research ? `CONTEXTE : ${p.research.title}. ${p.research.summary}\n\n` : '') + asContext(guideline);

/**
 * What engine/lessons needs to learn from this project: the sentences settled by hand, the panels of its pages and
 * the first AI able to look at them. Null when no AI can.
 */
export async function lessonWork(p: Project, signal?: AbortSignal): Promise<{ work: LessonWork; by: string; asked: number } | null> {
  const by = (await openEyes())[0];
  if (!by) return null;
  const sentences = ideasOf(narration(p).sentences), said = sentences.map((s) => s.text);
  const like = p.shots.find((s) => s.pageId);
  const shot = (pageId: string, rect: Rect): Shot => { const s = p.shots.find((x) => x.pageId === pageId && overlap(panelOf(x), rect) > 0.7); return { ...(s ?? like!), id: uid(), pageId, rect, stage: undefined, group: undefined, text: s?.text, desc: s?.desc }; };
  const panels = like ? p.pages.filter((g) => !g.skip).flatMap((g) => panelsOf(p, g.id).map((r) => shot(g.id, r))) : [];
  // a frame drawn by hand may be none of the panels found: it is offered to the AI too
  for (const f of p.fixes ?? []) if (p.pages.some((g) => g.id === f.pageId && !g.skip) && !panels.some((s) => s.pageId === f.pageId && overlap(s.rect, f.rect) >= 0.5)) panels.push(shot(f.pageId, f.rect));
  const order = new Map(p.pages.map((g, i) => [g.id, i]));
  panels.sort((a, b) => order.get(a.pageId!)! - order.get(b.pageId!)!);
  const cases = [...settled(p.fixes, said, panels)].map(([sentence, panel]) => ({ sentence, panel })).sort((a, b) => a.sentence - b.sentence).slice(0, by === 'gemini' ? 60 : 20);
  const local = matchLocal(sentences, panelDocs(p, panels)), at = new Map(panels.map((s, i) => [s.id, i])), pageIds = [...new Set(panels.map((s) => s.pageId!))];
  const ask = async (prompt: string, images: string[], schema: AiTask['schema']) => JSON.parse(extractJson((await run(eyeTask({ prompt, images, schema, only: [by] }), signal)).answer.text)) as unknown;
  const pages = new Map<number, Promise<string>>(), what = (i: number) => (panels[i].text || panels[i].desc || 'une image sans texte').replace(/\s+/g, ' ').slice(0, 160);
  const work: LessonWork = {
    cases, same: (a, b) => panels[a].pageId === panels[b].pageId && overlap(panels[a].rect, panels[b].rect) >= 0.5,
    answer: async (guideline) => {
      const r = await lookAtPages({
        sentences: said, panels: panels.map((s) => ({ id: s.id, page: pageIds.indexOf(s.pageId!), text: s.text })), services: [by], label: (x) => INFO[x].label,
        guess: local.map((g) => ({ panel: at.get(g.shotId ?? '') ?? 0, alts: g.alts.map((a) => at.get(a)).filter((x): x is number => x !== undefined), conf: g.conf })),
        skip: (i) => !cases.some((c) => c.sentence === i), context: contextOf(p, guideline),
        drawPage: (n) => { let d = pages.get(n); if (!d) pages.set(n, d = drawnPage(p, pageIds[n], panels.flatMap((s, i) => (s.pageId === pageIds[n] ? [{ rect: s.rect, i }] : [])), pageIds.length)); return d; },
        drawPanel: (i) => drawnPanel(p, panels[i], i), ask: (_, prompt, images, schema) => ask(prompt, images, schema),
      });
      if (!r.choices.length && r.stopped.length) throw new Error(r.stopped.join(' · '));
      return r.choices;
    },
    reflect: async (wrong, refused) => {
      const list = wrong.slice(0, 10), seen = list.slice(0, by === 'gemini' ? 6 : 2);
      const images = await Promise.all(seen.flatMap((x) => (x.given ? [x.given.panels[0], x.right] : [x.right]).map((i) => drawnPanel(p, panels[i], i))));
      const j = await ask(reflectPrompt(list.map((x) => ({ said: said[x.sentence], before: said[x.sentence - 1] ?? '', after: said[x.sentence + 1] ?? '', given: x.given ? what(x.given.panels[0]) : '', why: x.given?.why ?? '', right: what(x.right) })), refused, lesson()?.text ?? ''), images,
        { type: 'object', additionalProperties: false, required: ['consigne'], properties: { consigne: { type: 'string', maxLength: 600 } } });
      const t = (j as { consigne?: unknown })?.consigne;
      return typeof t === 'string' ? t : '';
    },
  };
  return { work, by: INFO[by].label, asked: cases.length };
}

/** « Google Gemini (41 phrases), puis Groq (6) » */
const credits = (c: Choice[]) => [...new Set(c.map((x) => x.by))].map((b, i) => { const n = c.filter((x) => x.by === b).length; return `${INFO[b].label} (${n}${i ? '' : ` phrase${n > 1 ? 's' : ''}`})`; }).join(', puis ');

/**
 * Where the repeated balloon stands on its page, word by word: it is read with the voice (engine/readAlong). Without the
 * line (an AI only said that the voice repeats this panel, or the small model runs here), the words themselves are looked
 * for: enough when the voice speaks the language of the page.
 */
async function placeQuotes(p: Project, panels: Shot[], sentences: Sentence[], plan: StoryPlan): Promise<StoryPlan> {
  if (!plan.assign.some((a) => a.quote && a.shotId)) return plan;
  const { findWords, lightestIn } = await import('./readAlong'), { readLines } = await import('./paddleOcr'), { cachedAnalysis, pageSignature } = await import('../lib/analysisCache');
  const pages = new Map<string, Awaited<ReturnType<typeof readLines>>>();
  const assign: StoryPlan['assign'] = [];
  for (const a of plan.assign) {
    const s = a.quote ? panels.find((x) => x.id === a.shotId) : undefined, pg = s?.pageId ? p.pages.find((g) => g.id === s.pageId) : undefined, text = sentences[a.sentence]?.text;
    if (!s || !pg || !text) { assign.push(a); continue; }
    try {
      if (!getImage(pg.mediaId)) await ensureMedia(pg.mediaId, 'image');
      const img = getImage(pg.mediaId);
      if (!img) { assign.push(a); continue; }
      if (!pages.has(pg.id)) pages.set(pg.id, await cachedAnalysis('lines', pageSignature(img.img, img.width, img.height), '', () => readLines(pg.mediaId, img.img, img.width, img.height)));
      const lines = (pages.get(pg.id) ?? []).filter((l) => l.conf >= 0.5);
      // as it is written, else each phrase of the voice, the longest first
      const tries = a.says?.line ? [{ said: a.says.said || text, line: a.says.line }] : phrasesOf(text).sort((x, y) => y.length - x.length).map((x) => ({ said: x, line: x }));
      let heard: Assignment['heard'];
      for (const t of tries) { const words = findWords(lines, s.rect, t.line); if (words) { heard = { pageId: pg.id, said: t.said, words, light: lightestIn(img.img, words) }; break; } }
      assign.push(heard ? { ...a, heard } : a);
    } catch { assign.push(a); /* the balloon is only shown */ }
  }
  return { ...plan, assign };
}

/** what the user already settled by hand holds; the rest is matched around it */
export const planStory = async (p: Project, panels: Shot[], sentences: Sentence[], engine: 'auto' | 'local' | 'google', onProgress?: (l: string, p: number) => void): Promise<StoryPlan> =>
  placeQuotes(p, panels, sentences, await settleStory(p, panels, sentences, engine, onProgress));
async function settleStory(p: Project, panels: Shot[], sentences: Sentence[], engine: 'auto' | 'local' | 'google', onProgress?: (l: string, p: number) => void): Promise<StoryPlan> {
  const said = sentences.map((s) => s.text), fixed = settled(p.fixes, said, panels);
  // then what the user's own Claude decided after looking at the pages (src/claude)
  const directed = directedPlan(p.directed, said, panels);
  for (const i of fixed.keys()) directed.delete(i);
  const known = new Map([...[...directed].map(([i, d]) => [i, d.panels[0]] as [number, number]), ...fixed]);
  // every sentence settled: nothing left to look for, no model to load
  const plan: StoryPlan = known.size === sentences.length ? { assign: [], schemas: [], engine: 'local' } : await matchStory(p, panels, sentences, engine, known, onProgress);
  if (!known.size) return plan;
  const rest = plan.assign.filter((a) => !known.has(a.sentence)), old = new Map(plan.assign.map((a) => [a.sentence, a]));
  const held = [...known].map(([sentence, j]) => {
    const was = old.get(sentence), d = directed.get(sentence);
    return { sentence, shotId: panels[j].id, conf: d?.sure ?? 1, ...(d?.quote || was?.quote && was.shotId === panels[j].id ? { quote: true as const, says: d?.balloon ? { said: d.words ?? '', line: d.balloon } : was?.shotId === panels[j].id ? was.says : undefined } : {}), alts: [...new Set([was?.shotId, ...(was?.alts ?? [])])].filter((x): x is string => !!x && x !== panels[j].id).slice(0, 3),
      more: d ? d.panels.slice(1).map((k) => panels[k].id) : [], fixed: true, ...(d ? { exact: true, seen: { by: CLAUDE, why: d.why, move: d.move } } : {}) };
  });
  return { ...plan, assign: [...rest, ...held].sort((a, b) => a.sentence - b.sentence), schemas: plan.schemas.filter((s) => !known.has(s.sentence)), ...(fixed.size ? { fixed: fixed.size } : {}), ...(directed.size ? { directed: directed.size } : {}) };
}

async function matchStory(p: Project, panels: Shot[], sentences: Sentence[], engine: 'auto' | 'local' | 'google', fixed: Map<number, number>, onProgress?: (l: string, p: number) => void): Promise<StoryPlan> {
  // matching needs to know what each panel SAYS: read the balloons now if nobody did (once; kept in the project)
  const unread = panels.filter((s) => !s.text?.trim() && !s.desc?.trim());
  let blind = false;
  if (unread.length > panels.length * 0.4) {
    try {
      const { ocrPages } = await import('./understand');
      const texts = await ocrPages({ ...p, shots: unread }, (i, n) => onProgress?.(i < 0 ? 'Lecture des bulles : chargement du lecteur…' : `Lecture des bulles ${Math.min(n, i + 1)}/${n} (une seule fois)…`, n ? 0.1 + 0.25 * (i / n) : 0.1));
      for (const s of unread) { const t = texts.get(s.id); if (t) s.text = t; }
    } catch { blind = true; /* offline: names in the script and the order of the story still guide the match */ }
  }
  const docs = panelDocs(p, panels);
  const missing: string[] = [], meaning = await byMeaning(p, panels, sentences, docs, missing, onProgress);
  const place = (known?: Map<number, number>) => meaning?.place(known) ?? matchLocal(sentences, docs);
  const local = place(fixed.size ? fixed : undefined);
  const online = engine === 'google' || engine === 'auto';
  let fallback: string | undefined;
  const services = online && fixed.size < sentences.length ? await openEyes() : [];
  if (services.length) {
    const { choices, stopped } = await byEye(services, p, panels, sentences, local, fixed, onProgress);
    fallback = stopped.join(' · ') || undefined;
    // what it says of its own certainty is worth nothing: where it leaves the page of the match, the user is asked to check
    for (const c of choices) if (STAYS.has(c.by) && panels[c.panels[0]].pageId !== panels.find((s) => s.id === local[c.sentence]?.shotId)?.pageId) c.conf = Math.min(c.conf, 0.45);
    if (choices.length) {
      // the panels seen by an AI hold; the sentences left without one are placed around them by the local match
      const around = place(new Map([...choices.map((c) => [c.sentence, c.panels[0]] as [number, number]), ...fixed])), seen = new Map(choices.map((c) => [c.sentence, c]));
      const assign = around.map((a) => {
        const c = seen.get(a.sentence);
        if (!c) return { ...a, more: [] };
        const ids = c.panels.map((k) => panels[k].id);
        return { ...(a.quote && a.shotId === ids[0] ? { quote: true as const, says: a.says } : {}), sentence: a.sentence, shotId: ids[0], conf: c.conf, alts: [...new Set([local[a.sentence]?.shotId, ...a.alts])].filter((x): x is string => !!x && x !== ids[0]).slice(0, 3), more: ids.slice(1), seen: { by: INFO[c.by].label, why: c.why, move: c.move && TREAT[c.move] } };
      });
      const left = sentences.length - choices.length - fixed.size;
      return applySourceHints({ assign, schemas: [], engine: 'google', by: credits(choices) + (left > 0 ? `, puis l’IA locale (${left})` : ''), fallback, unread: blind, missing, fit: meaning?.fit }, p, panels, sentences);
    }
  }
  // no service can look at the pages, but Gemini may still read their description (images refused, for one)
  if (engine === 'google' && hasGoogle() || engine === 'auto' && hasGoogle() && !saidNo && panels.some((s) => s.desc)) try {
    // short aliases keep the request small: P1, P2…
    const alias = new Map(panels.map((s, i) => [`P${i + 1}`, s.id]));
    const catalog = panels.map((s, i) => {
      const pg = p.pages.find((x) => x.id === s.pageId);
      const bits = [s.desc ?? s.seen, s.text && `« ${s.text.slice(0, 90)} »`, s.chars?.length ? `(${s.chars.join(', ')})` : '', !s.desc && !s.seen && pg?.summary ? `page : ${pg.summary.slice(0, 120)}` : ''].filter(Boolean);
      return { id: `P${i + 1}`, line: `${pg?.name ?? ''} — ${bits.join(' ') || 'case sans description'}` };
    });
    const assign: StoryPlan['assign'] = [];
    const schemas: SchemaIdea[] = [];
    for (let k = 0; k < sentences.length; k += 70) {
      const chunk = sentences.slice(k, k + 70);
      const ctx = p.research ? `CONTEXTE (recherche) : ${p.research.title}. ${p.research.summary}\n` : '';
      const r = await geminiMatchStory(chunk.map((s) => s.text), catalog, undefined, ctx);
      for (const m of r.matches) {
        const ids = m.panels.map((a) => alias.get(a)).filter((x): x is string => !!x);
        if (m.sentence < 0 || m.sentence >= chunk.length) continue;
        assign.push({ sentence: k + m.sentence, shotId: ids[0] ?? null, conf: m.conf, alts: [], more: ids.slice(1) });
      }
      for (const sc of r.schemas) schemas.push({ ...sc, sentence: k + sc.sentence, items: sc.items.map((it) => ({ ...it, panel: alias.get(it.panel) ?? '' })).filter((it) => it.panel) });
    }
    // sentences Google skipped: filled by the local match so nothing is left empty
    for (const l of local) if (!assign.some((a) => a.sentence === l.sentence)) assign.push({ ...l, conf: Math.min(l.conf, 0.4), more: [] });
    for (const a of assign) a.alts = local[a.sentence]?.alts.filter((x) => x !== a.shotId) ?? [];
    return applySourceHints({ assign: assign.sort((a, b) => a.sentence - b.sentence), schemas, engine: 'google', unread: blind, missing, fit: meaning?.fit }, p, panels, sentences);
  } catch (e) {
    // Google refused or unreachable (cost mode, budget, quota, network): the edit goes on with the local matcher, and says why
    fallback = [...new Set([fallback, (e as Error).message])].filter(Boolean).join(' · ');
  }
  return applySourceHints({ assign: local.map((a) => ({ ...a, more: [] })), schemas: [], engine: 'local', fallback, unread: blind, missing, fit: meaning?.fit }, p, panels, sentences);
}

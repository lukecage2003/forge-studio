import type { Project, Rect, Shot } from '../types';
import type { Sentence } from './narration';
import { matchLocal, panelDocs, type Assignment, type Doc } from './understand';
import { embed, meaningFor } from './embed';
import { dot, embedImages } from './clip';
import { ensureMedia, getImage } from './media';
import { inContext, matchMeaning, type Clue } from './storyMatch';
import { geminiMatchStory, hasGoogle, type SchemaIdea } from './google';
import { applySourceHints } from './sourceHints';

/**
 * Decide which panels illustrate which sentence. Google understands meaning
 * (theories, cosmology, recaps, translations); the local matcher uses
 * the meaning of the balloons, the drawings and the order of the story (engine/storyMatch),
 * or shared words when no model can be loaded.
 */
export interface StoryPlan { assign: (Assignment & { more: string[] })[]; schemas: SchemaIdea[]; engine: 'local' | 'google'; /** why Google was not used when it was asked for (refused by the cost mode, quota, network…) */ fallback?: string; /** the balloons could not be read (reader not downloaded): the match used the script, the names and the order only */ unread?: boolean }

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
 * panel (engine/storyMatch). Null when no model could be loaded: the shared words and the order still guide.
 */
async function byMeaning(p: Project, panels: Shot[], sentences: Sentence[], docs: Doc[], onProgress?: (l: string, p: number) => void): Promise<Assignment[] | null> {
  const said = sentences.map((s) => s.text), around = inContext(said);
  const pageIds = [...new Set(panels.map((s) => s.pageId ?? ''))];
  const ofPage = panels.map((s) => pageIds.indexOf(s.pageId ?? '')), ofPanel = panels.map((_, j) => j);
  const clues: Clue[] = [];
  const table = (q: ArrayLike<number>[], d: (ArrayLike<number> | null)[]) => q.map((a) => d.map((b) => (b?.length ? dot(a, b) : NaN)));

  const panelText = docs.map((d) => (d.text.trim().length > 2 ? d.text.slice(0, 1000) : ''));
  const pageText = pageIds.map((id) => [p.pages.find((g) => g.id === id)?.summary, ...panels.filter((s) => (s.pageId ?? '') === id).map((s) => [s.text, s.desc ?? s.seen].filter(Boolean).join(' '))].filter(Boolean).join(' ').slice(0, 2000));
  if (pageText.some(Boolean)) {
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    for (const m of meaningFor(mem) === 'large' ? (['large', 'small'] as const) : (['small'] as const)) {
      try {
        const q = await embed(around, m, 'query', onProgress), pg = await embed(pageText, m, 'passage', onProgress), pn = await embed(panelText, m, 'passage', onProgress);
        clues.push({ sim: table(q, pg), of: ofPage, weight: 1 }, { sim: table(q, pn), of: ofPanel, weight: 1 });
        break;
      } catch { /* too big for this computer, or not downloaded: the lighter one, else the drawings alone */ }
    }
  }
  try {
    const whole = pageIds.map((id) => { const g = p.pages.find((x) => x.id === id); return { pageId: id, rect: { x: 0, y: 0, w: g?.width ?? 1, h: g?.height ?? 1 } }; });
    const seen = await look(p, [...whole, ...panels.map((s) => ({ pageId: s.pageId ?? '', rect: s.rect }))], onProgress);
    if (seen.some(Boolean)) {
      const pg = seen.slice(0, whole.length), pn = seen.slice(whole.length);
      for (const q of [await embed(said, 'picture', 'query', onProgress), await embed(around, 'picture', 'query', onProgress)])
        clues.push({ sim: table(q, pg), of: ofPage, weight: 0.5 }, { sim: table(q, pn), of: ofPanel, weight: 0.5 });
    }
  } catch { /* offline: the balloons alone */ }
  return clues.length ? matchMeaning(clues, panels.map((s) => ({ id: s.id, page: s.pageId ?? '' }))) : null;
}


export async function planStory(p: Project, panels: Shot[], sentences: Sentence[], engine: 'auto' | 'local' | 'google', onProgress?: (l: string, p: number) => void): Promise<StoryPlan> {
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
  const useGoogle = engine === 'google' || (engine === 'auto' && hasGoogle());
  let fallback: string | undefined;
  if (useGoogle) try {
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
    // sentences Google skipped: fill from the local matcher so nothing is left empty
    const docsG = panelDocs(p, panels);
    const local = await byMeaning(p, panels, sentences, docsG, onProgress) ?? matchLocal(sentences, docsG);
    for (const l of local) if (!assign.some((a) => a.sentence === l.sentence)) assign.push({ ...l, conf: Math.min(l.conf, 0.4), more: [] });
    for (const a of assign) a.alts = local[a.sentence]?.alts.filter((x) => x !== a.shotId) ?? [];
    return applySourceHints({ assign: assign.sort((a, b) => a.sentence - b.sentence), schemas, engine: 'google', unread: blind }, p, panels, sentences);
  } catch (e) {
    // Google refused or unreachable (cost mode, budget, quota, network): the edit goes on with the local matcher, and says why
    fallback = (e as Error).message;
  }
  const docs = panelDocs(p, panels);
  const found = await byMeaning(p, panels, sentences, docs, onProgress) ?? matchLocal(sentences, docs);
  return applySourceHints({ assign: found.map((a) => ({ ...a, more: [] })), schemas: [], engine: 'local', fallback, unread: blind }, p, panels, sentences);
}

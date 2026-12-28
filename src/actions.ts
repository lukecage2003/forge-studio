import { DIAGRAM_3D, type DiagramItem, type DiagramKind, type FxItem, type FxKind } from './types';
import { BLUE, wasYellow } from './engine/shades';
import { findPlace, visualFor } from './engine/viz';
import { WALL } from './engine/viz/wall';
import { CINE_BY, type CineId } from './engine/cine';
import { tr } from './engine/lang';
import type { AudioClip, AudioKind, Overlay, OverlaySource, Page, Project, Rect, Shot } from './types';
import { FORMATS } from './types';
import { amend, getState, newShot, setUI, update, updateSilently } from './store';
import { ensureMedia, getAudio, getImage, importAudio, importImage, importVideo } from './engine/media';
import { bestPlace, chooseCorner, detailOf } from './engine/overlays';
import { createRenderer, fullView } from './engine/render';
import { cachedLines, readLines } from './engine/paddleOcr';
import { lettered } from './lib/letters';
import { cachedDetection } from './engine/panelAI';
import { cutPage } from './engine/detect';
import { filesToPages } from './engine/importers';
import { classifyPage, hashDistance, kindFromText, medianAspect, pageHash, trimBottomToArt, type PageText } from './engine/classify';
import { comicOrder, cutPageSmart, detectWithAI } from './engine/panelAI';
import { panelShape } from './engine/comicCamera';
import { gutterAt, mergeShots, reframe, splitAxis, splitRect } from './engine/panelEdit';
import type { PageCut } from './engine/detect';
import { PAGE_KINDS, type PageKind } from './types';
import { panelOf, withFix } from './engine/corrections';
import { withPanel } from './engine/staging';
import { alone } from './engine/mix';
import { calm } from './engine/moments';
import { uid } from './lib/util';
import { informative } from './lib/mediaLibrary';
import { layoutShots } from './engine/timeline';
import { ask, askBoth } from './lib/ask';
import { fixRepeats, insertAtTime, suggestionElement } from './engine/suggest';
import { toast } from './components/Toast';
import { ownWords } from './engine/takes';


/** Pages from images, PDF or CBZ files; panels are cut right away (with a safe fallback). */
export async function importPages(files: File[], opts: { autoCut?: boolean } = { autoCut: true }) {
  if (!files.length) return;
  setUI({ busy: 'Lecture des fichiers…' });
  try {
    const read = await filesToPages(files, (label) => setUI({ busy: label })), { errors } = read, { joinStrips } = await import('./engine/strip');
    // a webtoon comes in slices cut anywhere: put back end to end, then cut where nothing is drawn
    const imgs = opts.autoCut === false ? read.pages : await joinStrips(read.pages, (label) => setUI({ busy: label }));
    errors.forEach((e) => toast(e, 'error'));
    if (!imgs.length) return;
    if (imgs.some((x) => x.strip)) toast('Webtoon reconnu : la bande est recoupée entre les dessins, et défilera avec ta voix.');
    const pages: Page[] = [];
    for (let i = 0; i < imgs.length; i++) {
      setUI({ busy: `Préparation des pages ${i + 1}/${imgs.length}…` });
      try {
        const { id, asset } = await importImage(imgs[i].blob);
        pages.push({ id: uid('pg_'), name: imgs[i].name, mediaId: id, width: asset.width, height: asset.height, source: imgs[i].source, srcIndex: imgs[i].srcIndex, srcCount: imgs[i].srcCount, kindWhy: imgs[i].hint, ...(imgs[i].strip ? { strip: true as const } : {}) });
      } catch {
        toast(`${imgs[i].name} : image illisible, ignorée.`, 'error');
      }
    }
    // the pages are in the project at once: an interruption never loses an import
    for (const pg of pages) if (opts.autoCut) pg.analysing = true;
    const cards = Object.fromEntries(imgs.filter((x) => x.card).map((x) => [x.source, x.card!]));
    update((p) => ({ ...p, pages: [...p.pages, ...pages], ...(Object.keys(cards).length ? { comics: { ...p.comics, ...cards } } : {}) }));
    setUI({ activePageId: pages[0]?.id ?? null, selection: pages[0] ? { kind: 'page', id: pages[0].id } : null });
    if (!opts.autoCut) { toast(`${pages.length} page${pages.length > 1 ? 's' : ''} importée${pages.length > 1 ? 's' : ''}`); return; }
    // reading and classifying run as resumable tasks (production orchestrator): one per page, then the issue
    const { analysePages } = await import('./production/kinds');
    await analysePages(pages.map((x) => x.id));
    toast(`${pages.length} page${pages.length > 1 ? 's' : ''} ajoutée${pages.length > 1 ? 's' : ''} : lecture des cases en cours (file de tâches)`);
  } finally {
    setUI({ busy: null });
  }
}

/**
 * Classify the pages of an import with the context of the whole issue and cut
 * them into shots, from the panel readings and page texts of the tasks.
 * Pages the user already cut by hand meanwhile (or removed) are left alone.
 */
export function applyPageAnalysis(pageIds: string[], cuts: Map<string, PageCut & { by: 'ia' | 'algo'; bubbles: number }>, texts: Map<string, PageText>, nots: Map<string, { kind: PageKind; why: string }> = new Map()) {
  let zones = 0, byAI = 0, dups = 0, done = 0;
  const kinds: Partial<Record<PageKind, number>> = {};
  update((p) => {
    const ids = new Set(pageIds);
    const pages = p.pages.filter((pg) => ids.has(pg.id) && !p.shots.some((s) => s.pageId === pg.id)).map((pg) => ({ ...pg }));
    if (!pages.length) return { ...p, pages: p.pages.map((pg) => (ids.has(pg.id) ? { ...pg, analysing: undefined } : pg)) };
    // scan duplicates: same picture as an earlier page of the project
    const seen = p.pages.map((pg) => {
      const a = getImage(pg.mediaId);
      return { id: pg.id, w: pg.width, h: pg.height, hash: a ? pageHash(a.img, a.width, a.height) : '' };
    });
    for (const pg of pages) {
      const i = seen.findIndex((o) => o.id === pg.id);
      if (i < 0 || !seen[i].hash) continue;
      // a nearly flat page has a fingerprint that tells nothing: never a duplicate on that basis
      const twin = informative(seen[i].hash) ? seen.slice(0, i).find((o) => o.hash && informative(o.hash) && hashDistance(o.hash, seen[i].hash) <= 4 && Math.abs(o.w / o.h - pg.width / pg.height) < 0.02) : undefined;
      pg.hash = seen[i].hash;
      if (twin) { pg.dupOf = twin.id; dups++; }
    }
    let next: Project = p;
    const aspects = new Map<string, number>();
    for (const src of new Set(pages.map((x) => x.source ?? ''))) aspects.set(src, medianAspect(pages.filter((x) => x.source === src)));
    let prev: { source?: string; kind?: PageKind } = {};
    const newShots: Shot[] = [];
    for (const pg of pages) {
      const a = getImage(pg.mediaId);
      if (!a) continue;
      const cut = cuts.get(pg.id) ?? { ...cutPage(a.img, a.width, a.height, p.readingOrder === 'rtl'), by: 'algo' as const, bubbles: -1 };
      if (cut.by === 'ia') byAI++;
      const cls = classifyPage(a.img, a.width, a.height, cut, {
        srcIndex: pg.srcIndex ?? 0, srcCount: pg.srcCount ?? 1, medianAspect: aspects.get(pg.source ?? '') ?? 0.65,
        hint: pg.kindWhy, strip: pg.strip, prevKind: prev.source === pg.source ? prev.kind : undefined, bubbles: cut.bubbles,
      });
      const pt = texts.get(pg.id);
      const byText = pt && !(pg.kindWhy && cls.why === 'ComicInfo.xml') ? kindFromText(pt, cut.bubbles, cut.diag?.biggest ?? (cut.kind === 'splash' ? 1 : 0), cut.kind === 'panels' ? cut.rects.length : 0) : null;
      // the first page of a file stays its cover even when it names its authors
      if (byText && !(cls.kind === 'cover' && pg.srcIndex === 0)) { cls.kind = byText.kind; cls.why = byText.why; }
      // letters, catalogue, logo: seen from where the text stands (the archive's own label still wins)
      else if (nots.has(pg.id) && cls.kind !== 'cover' && cls.why !== 'ComicInfo.xml') { const x = nots.get(pg.id)!; cls.kind = x.kind; cls.why = x.why; }
      // front matter with names and no balloons: the cast / team roster page, not story
      else if (!byText && pt && (pg.srcIndex ?? 9) <= 5 && cut.bubbles === 0 && pt.words >= 20 && cls.kind === 'story') { cls.kind = 'text'; cls.why = `page de présentation (${pt.words} mots, aucune bulle, début du numéro)`; }
      // opening page: panels that sit on the credits block are not story
      if (byText?.dropCredits) cut.rects = cut.rects.map((r) => trimBottomToArt(a.img, a.width, a.height, r));
      // the credits stay hidden when the camera films the page (immersion): masks on the block and on every credit line
      if (byText?.dropCredits) pg.hide = [...(pt?.creditsBox ? [pt.creditsBox] : []), ...(pt?.creditLines ?? [])];
      // any other page filmed (a splash, a title page): its unmistakable credit lines are masked too
      else if (pt?.strictCredits?.length && cls.kind !== 'cover') pg.hide = pt.strictCredits;
      if (byText?.dropCredits && pt?.creditsBox) {
        const cb = pt.creditsBox;
        const over = (r: Rect) => { const w = Math.min(r.x + r.w, cb.x + cb.w) - Math.max(r.x, cb.x), h = Math.min(r.y + r.h, cb.y + cb.h) - Math.max(r.y, cb.y); return w > 0 && h > 0 ? (w * h) / (r.w * r.h) : 0; };
        // a panel that runs into the block from above stops where the block starts;
        // a panel inside the block goes
        cut.rects = cut.rects
          .map((r) => (over(r) > 0 && cb.y > r.y + r.h * 0.25 ? { ...r, h: Math.round(cb.y - r.y) } : r))
          .filter((r) => over(r) < 0.4);
      }
      prev = { source: pg.source, kind: cls.kind };
      pg.kind = cls.kind;
      pg.kindWhy = cls.why;
      pg.skip = PAGE_KINDS[cls.kind].skip;
      if (pg.dupOf && cls.kind !== 'cover') { pg.skip = true; pg.kindWhy = `${cls.why} · doublon d'une page précédente`; }
      pg.cut = cut.kind;
      pg.cutBy = cut.by;
      if (cut.doubt && cut.rects.length > 2) pg.orderDoubt = cut.doubt;
      pg.bubbles = cut.bubbles;
      { const det = cachedDetection(pg.mediaId); if (det) Object.assign(pg, lettered(pg, det)); }
      pg.analysing = undefined;
      kinds[cls.kind] = (kinds[cls.kind] ?? 0) + 1;
      const whole = cls.kind === 'cover' || cls.kind === 'variant' || cls.kind === 'title' || cls.kind === 'splash' || cls.kind === 'text' || cls.kind === 'ad' || cls.kind === 'blank';
      if (!whole && cut.kind === 'zones') zones++;
      const rects = whole ? [{ x: 0, y: 0, w: a.width, h: a.height }] : cut.rects;
      // the real outline of each panel (slanted gutters): a mask, never a crop of the neighbour
      for (const rect of rects) {
        const shape = !whole && cut.kind === 'panels' ? panelShape(a.img, a.width, a.height, rect) : null;
        newShots.push(newShot(next, { pageId: pg.id, rect, zone: whole ? 'splash' : cut.kind === 'panels' ? undefined : cut.kind, ...(shape ? { shape } : {}) }));
      }
      done++;
    }
    const byId = new Map(pages.map((x) => [x.id, x]));
    // shots keep the page order of the project
    const order = new Map(p.pages.map((pg, i) => [pg.id, i]));
    newShots.sort((x, y) => (order.get(x.pageId!) ?? 0) - (order.get(y.pageId!) ?? 0));
    next = { ...p, pages: p.pages.map((pg) => byId.get(pg.id) ?? (ids.has(pg.id) ? { ...pg, analysing: undefined } : pg)), shots: [...p.shots, ...newShots] };
    return next;
  });
  if (!done) return;
  const n = getState().project.shots.length;
  toast(`${done} page${done > 1 ? 's' : ''} analysée${done > 1 ? 's' : ''} · ${n} plans${zones ? ` · ${zones} page${zones > 1 ? 's' : ''} animée${zones > 1 ? 's' : ''} par bandes` : ''}`);
  const skipped = Object.entries(kinds).filter(([k]) => PAGE_KINDS[k as PageKind].skip).map(([k, v]) => `${v} ${PAGE_KINDS[k as PageKind].label.toLowerCase()}`);
  const covers = kinds.cover ?? 0;
  toast(`Pages reconnues : ${covers} couverture${covers > 1 ? 's' : ''}, ${kinds.story ?? 0} planches${kinds.splash ? `, ${kinds.splash} pleines pages` : ''}${kinds.spread ? `, ${kinds.spread} doubles pages` : ''}${kinds.title ? `, ${kinds.title} page${kinds.title > 1 ? 's' : ''} de titre` : ''}${dups ? ` · ${dups} doublon${dups > 1 ? 's' : ''} écarté${dups > 1 ? 's' : ''}` : ''}${byAI ? ` · cases lues par l'IA locale sur ${byAI}/${done} pages` : ''}${skipped.length ? ` · exclues : ${skipped.join(', ')}` : ''}`);
}

export async function redetect(pageId: string) {
  const { project } = getState();
  const pg = project.pages.find((p) => p.id === pageId);
  const a = pg && getImage(pg.mediaId);
  if (!pg || !a) return;
  if (pg.locked) { toast('Page verrouillée : déverrouille-la pour relancer la détection.', 'error'); return; }
  setUI({ busy: 'Lecture des cases…' });
  const cut = await cutPageSmart(pg.mediaId, a.img, a.width, a.height, project.readingOrder === 'rtl', pg.strip).finally(() => setUI({ busy: null }));
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pageId ? { ...x, cut: cut.kind, cutBy: cut.by, bubbles: cut.bubbles } : x)) }));
  replacePageShots(pageId, cut.rects, cut.kind === 'panels' ? undefined : cut.kind);
  const who = cut.by === 'ia' ? ' (IA locale)' : '';
  toast(cut.kind === 'panels' ? `${cut.rects.length} cases détectées${who}` : cut.kind === 'splash' ? `Pleine page${who}` : `Cases non fiables : page animée par zones (${cut.rects.length})`);
}

/** another picture for a page: what was found on the one before no longer stands, its panels are looked for again */
async function repicture(pageId: string, mediaId: string, photo: string | undefined) {
  const a = await ensureMedia(mediaId, 'image').then(() => getImage(mediaId)); if (!a) return;
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pageId ? { ...x, mediaId, photo, width: a.width, height: a.height, fine: undefined, faces: undefined, bodies: undefined, letters: undefined, noises: undefined, panels: undefined, hide: undefined } : x)) }));
  await redetect(pageId);
}
/** a page photographed bent or askew, made flat on this computer; the photo is kept */
export async function flattenPage(pageId: string) {
  const pg = getState().project.pages.find((p) => p.id === pageId), a = pg && getImage(pg.mediaId);
  if (!pg || !a || pg.photo) return;
  setUI({ busy: 'Je redresse la photo…' });
  try {
    const { unwarp } = await import('./engine/unwarp'), c = await unwarp(a.img, a.width, a.height, (k) => setUI({ busy: k < 1 ? `Outil à télécharger une fois : ${Math.round(k * 100)} %` : 'Je redresse la photo…' }));
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/webp', 0.95)); if (!b) throw new Error('image illisible');
    await repicture(pageId, (await importImage(b)).id, pg.mediaId);
  } catch (e) { toast(`La photo n’a pas pu être redressée : ${(e as Error).message}`, 'error'); } finally { setUI({ busy: null }); }
}
export async function photoPage(pageId: string) {
  const pg = getState().project.pages.find((p) => p.id === pageId); if (pg?.photo) await repicture(pageId, pg.photo, undefined);
}

/** classic gutter algorithm only, for comparison or when the AI cut is wrong */
export function redetectClassic(pageId: string) {
  const { project } = getState();
  const pg = project.pages.find((p) => p.id === pageId);
  const a = pg && getImage(pg.mediaId);
  if (!pg || !a) return;
  const cut = cutPage(a.img, a.width, a.height, project.readingOrder === 'rtl');
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pageId ? { ...x, cut: cut.kind, cutBy: 'algo' } : x)) }));
  replacePageShots(pageId, cut.rects, cut.kind === 'panels' ? undefined : cut.kind);
  toast(cut.kind === 'panels' ? `${cut.rects.length} cases (algorithme classique)` : `Algorithme classique : zones (${cut.rects.length})`);
}

export function wholePage(pageId: string) {
  const pg = getState().project.pages.find((p) => p.id === pageId);
  if (!pg) return;
  replacePageShots(pageId, [{ x: 0, y: 0, w: pg.width, h: pg.height }]);
}

function replacePageShots(pageId: string, rects: Rect[], zone?: 'zones' | 'splash') {
  update((p) => {
    const idx = p.shots.findIndex((s) => s.pageId === pageId);
    const others = p.shots.filter((s) => s.pageId !== pageId);
    const created = rects.map((rect) => newShot(p, { pageId, rect, zone }));
    const at = idx < 0 ? others.length : Math.min(idx, others.length);
    return { ...p, shots: [...others.slice(0, at), ...created, ...others.slice(at)] };
  });
}

export function clearPage(pageId: string) {
  update((p) => ({ ...p, shots: p.shots.filter((s) => s.pageId !== pageId) }));
}

export function addShotRect(pageId: string, rect: Rect) {
  const p0 = getState().project;
  const shot = newShot(p0, { pageId, rect });
  update((p) => {
    let last = -1;
    p.shots.forEach((s, i) => { if (s.pageId === pageId) last = i; });
    const at = last < 0 ? p.shots.length : last + 1;
    return { ...p, shots: [...p.shots.slice(0, at), shot, ...p.shots.slice(at)] };
  });
  setUI({ selection: { kind: 'shot', id: shot.id } });
}

export function addTitleCard(text: string = tr(getState().project, 'titleCard')) {
  const p0 = getState().project;
  const shot = newShot(p0, {
    pageId: null, duration: 2.5, transition: 'fade',
    caption: { ...p0.defaultCaption, text, preset: 'impact', anim: 'pop' },
    titleBg: '#0E0E11',
  });
  const sel = getState().ui.selection;
  update((p) => {
    const i = sel?.kind === 'shot' ? p.shots.findIndex((s) => s.id === sel.id) + 1 : 0;
    return { ...p, shots: [...p.shots.slice(0, i), shot, ...p.shots.slice(i)] };
  });
  setUI({ selection: { kind: 'shot', id: shot.id } });
}

export function removePage(pageId: string) {
  update((p) => ({ ...p, pages: p.pages.filter((x) => x.id !== pageId), shots: p.shots.filter((s) => s.pageId !== pageId) }));
  const { project } = getState();
  setUI({ activePageId: project.pages[0]?.id ?? null, selection: null });
}

export function moveShot(from: number, to: number) {
  update((p) => {
    const s = [...p.shots];
    const [m] = s.splice(from, 1);
    s.splice(to > from ? to - 1 : to, 0, m);
    return { ...p, shots: s };
  });
}

export function duplicateShot(id: string) {
  update((p) => {
    const i = p.shots.findIndex((s) => s.id === id);
    if (i < 0) return p;
    const c = { ...p.shots[i], id: uid('s_'), caption: { ...p.shots[i].caption } };
    return { ...p, shots: [...p.shots.slice(0, i + 1), c, ...p.shots.slice(i + 1)] };
  });
}

export function deleteSelection() {
  const { ui } = getState();
  const sel = ui.selection;
  if (!sel) return;
  if (sel.kind === 'shot') update((p) => ({ ...p, shots: p.shots.filter((s) => s.id !== sel.id) }));
  if (sel.kind === 'audio') update((p) => ({ ...p, audio: p.audio.filter((s) => s.id !== sel.id) }));
  if (sel.kind === 'page') return removePage(sel.id);
  if (sel.kind === 'fx') update((p) => ({ ...p, fx: p.fx.filter((f) => f.id !== sel.id) }));
  if (sel.kind === 'overlay') update((p) => { const o = p.overlays?.find((x) => x.id === sel.id); return { ...p, overlays: (p.overlays ?? []).filter((x) => x.id !== sel.id), audio: o?.soundClip ? p.audio.filter((c) => c.id !== o.soundClip) : p.audio }; });
  setUI({ selection: null });
}

/* ---------------------------------------------------------------- overlay tracks (B-roll) */

export const OVERLAY_TRACKS = 3;
/** pure: the lowest track free over [start, start + duration), else the top one */
export function freeTrack(p: Project, start: number, duration: number): number {
  for (let k = 1; k <= OVERLAY_TRACKS; k++) {
    if (!(p.overlays ?? []).some((o) => o.track === k && o.start < start + duration && start < o.start + o.duration)) return k;
  }
  return OVERLAY_TRACKS;
}
/** the place that cuts the least of this picture in the project's format (a video fills the screen) */
function defaultPlace(src: OverlaySource): Overlay['place'] {
  const { w, h } = FORMATS[getState().project.format];
  if (src.kind === 'panel') return bestPlace(src.rect.w, src.rect.h, w, h);
  if (src.kind === 'image') { const a = getImage(src.mediaId); return a ? bestPlace(a.width, a.height, w, h) : 'full'; }
  return 'full';
}
/** width / height of an overlay's picture */
function sourceAspect(src: OverlaySource): number {
  if (src.kind === 'panel') return src.rect.w / Math.max(1, src.rect.h);
  if (src.kind === 'video') return src.width / Math.max(1, src.height);
  const a = getImage(src.mediaId); return a ? a.width / a.height : 0.8;
}
/** the corner where a picture-in-picture hides the least of the frame at t (drawn small, without overlays) */
function quietCorner(p: Project, t0: number, aspect = 0.8, dur = 1): Overlay['corner'] {
  if (typeof document === 'undefined') return 'tr';
  try {
    const { w, h } = FORMATS[p.format];
    const k = 360 / w, W = Math.round(w * k), H = Math.round(h * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const rd = createRenderer(W, H);
    const bare: Project = { ...p, overlays: [], subtitleStyle: { ...p.subtitleStyle, on: false } };
    // the main track can change shot, and its camera move, while the overlay is on screen:
    // measured every 0.4 s over its whole life (at most 12 frames)
    const n = Math.max(1, Math.min(12, Math.round(dur / 0.4)));
    const times = Array.from({ length: n }, (_, i) => t0 + ((i + 0.5) / n) * dur);
    const frames = times.map((t) => {
      rd.draw(ctx, bare, t);
      const data = ctx.getImageData(0, 0, W, H).data;
      // the balloons and lettering of the main panel, where the camera shows them at t: covering text always costs
      // more than covering drawing (a caption is a flat box: its drawing score alone would look « calm »)
      const texts: { x: number; y: number; w: number; h: number }[] = [];
      const ts = layoutShots(p).find((x) => t >= x.start && t < x.end);
      if (ts?.shot.pageId && (ts.shot.layout ?? 'full') === 'full') {
        const pg = p.pages.find((x) => x.id === ts.shot.pageId);
        // balloons (local detector) and every text line read on the page (PaddleOCR, when already read)
        const rects = [...(ts.shot.balloons ?? []), ...((pg && cachedLines(pg.mediaId)) ?? [])];
        if (rects.length) {
          const v = fullView(p, ts.shot, (t - ts.start) / Math.max(0.01, ts.shot.duration), W / H);
          const sc = W / v.vw;
          for (const b of rects) texts.push({ x: (b.x - v.cx) * sc + W / 2, y: (b.y - v.cy) * sc + H / 2, w: b.w * sc, h: b.h * sc });
        }
      }
      return { data, texts };
    });
    const overlap = (b: { x: number; y: number; w: number; h: number }, texts: { x: number; y: number; w: number; h: number }[]) => texts.reduce((a, r) => a + Math.max(0, Math.min(b.x + b.w, r.x + r.w) - Math.max(b.x, r.x)) * Math.max(0, Math.min(b.y + b.h, r.y + r.h) - Math.max(b.y, r.y)), 0) / Math.max(1, b.w * b.h);
    return chooseCorner(W, H, (b) => frames.reduce((a, f) => a + detailOf(f.data, W, b) + 80 * overlap(b, f.texts), 0), !!p.subtitleStyle.on && p.subtitles.length > 0, aspect);
  } catch (e) { console.warn('Coin de l’incrustation : mesure impossible, haut droite par défaut', e); return 'tr'; }
}
/** place a picture on an overlay track at the playhead; undoable, selected for editing */
export function addOverlay(source: OverlaySource, opts: Partial<Overlay> = {}) {
  const start = opts.start ?? getState().ui.playhead;
  const duration = opts.duration ?? (source.kind === 'video' ? Math.min(5, Math.max(0.5, source.sourceDuration - source.offset)) : 3);
  const place = opts.place ?? defaultPlace(source);
  const o: Overlay = {
    corner: place === 'pip' && !opts.corner ? quietCorner(getState().project, start, sourceAspect(source), duration) : opts.corner,
    id: uid('ov_'), start, duration, source,
    track: opts.track ?? freeTrack(getState().project, start, duration),
    place,
    zoom: opts.zoom ?? (source.kind === 'video' ? 0 : 1),
    fade: opts.fade ?? 0.25,
  };
  update((p) => ({ ...p, overlays: [...(p.overlays ?? []), o] }));
  setUI({ selection: { kind: 'overlay', id: o.id } });
  return o;
}
export function patchOverlay(id: string, patch: Partial<Overlay>, key?: string) {
  update((p) => {
    const overlays = (p.overlays ?? []).map((o) => (o.id === id ? { ...o, auto: false, ...patch } : o));
    const o = overlays.find((x) => x.id === id);
    // the video's own sound follows its picture (same start, length and place in the file)
    const audio = o?.soundClip && o.source.kind === 'video'
      ? p.audio.map((c) => (c.id === o.soundClip ? { ...c, start: o.start, duration: o.duration, offset: (o.source as { offset: number }).offset } : c))
      : p.audio;
    return { ...p, overlays, audio };
  }, key);
}
/** keep or drop the sound of a video overlay: it becomes a sound-effects clip on the timeline, kept in step */
export function setOverlaySound(id: string, on: boolean) {
  const o = getState().project.overlays?.find((x) => x.id === id);
  if (!o || o.source.kind !== 'video') return;
  if (!on) { update((p) => ({ ...p, audio: p.audio.filter((c) => c.id !== o.soundClip), overlays: (p.overlays ?? []).map((x) => (x.id === id ? { ...x, soundClip: undefined } : x)) })); return; }
  if (!getAudio(o.source.mediaId)) { toast('Cette vidéo n’a pas de son lisible.', 'error'); return; }
  const clip: AudioClip = { id: uid('a_'), kind: 'sfx', name: `Son : ${o.source.name ?? 'vidéo en calque'}`, mediaId: o.source.mediaId, start: o.start, offset: o.source.offset, duration: o.duration, sourceDuration: o.source.sourceDuration, volume: 1, fadeIn: 0.1, fadeOut: 0.2 };
  update((p) => ({ ...p, audio: [...p.audio, clip], overlays: (p.overlays ?? []).map((x) => (x.id === id ? { ...x, soundClip: clip.id } : x)) }));
}
/** the selected panel, on an overlay track (its page stays where it is) */
export function overlaySelectedPanel(): boolean {
  const { ui, project } = getState();
  const sh = ui.selection?.kind === 'shot' ? project.shots.find((x) => x.id === (ui.selection as { id: string }).id) : null;
  if (!sh?.pageId) { toast('Sélectionne d’abord une case dans la timeline.', 'error'); return false; }
  addOverlay({ kind: 'panel', pageId: sh.pageId, rect: sh.rect });
  return true;
}
/** pictures and videos from files, each on an overlay track at the playhead (one after the other) */
export async function importOverlayFiles(files: File[]) {
  let at = getState().ui.playhead;
  for (const f of files) {
    try {
      if (f.type.startsWith('video/')) {
        const { id, asset } = await importVideo(f);
        const o = addOverlay({ kind: 'video', mediaId: id, name: f.name, offset: 0, sourceDuration: asset.duration, width: asset.width, height: asset.height }, { start: at });
        at += o.duration;
        // a large video gets a light copy for a fluid preview, like the rush
        const { needsProxy } = await import('./engine/proxy');
        if (needsProxy(asset.width, asset.height)) void import('./production/kinds').then((K) => K.proxyMedia(id, asset.width, asset.height));
      } else if (f.type.startsWith('image/')) {
        const { id } = await importImage(f);
        const o = addOverlay({ kind: 'image', mediaId: id, name: f.name }, { start: at });
        at += o.duration;
      } else toast(`${f.name} : seulement des images ou des vidéos en superposition.`, 'error');
    } catch (e) { toast(`${f.name} : ${(e as Error).message}`, 'error'); }
  }
}

export async function importAudioFiles(kind: AudioKind, files: File[] | Blob[], names?: string[]) {
  let at = getState().ui.playhead;
  if (kind === 'music') at = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const { id, buffer } = await importAudio(f);
    const name = names?.[i] ?? ((f as File).name?.replace(/\.[^.]+$/, '') || (kind === 'voice' ? 'Voix off' : 'Audio'));
    const clip = {
      id: uid('a_'), kind, name, mediaId: id, start: at, offset: 0,
      duration: buffer.duration, sourceDuration: buffer.duration,
      volume: kind === 'music' ? 0.7 : 1, fadeIn: kind === 'music' ? 0.5 : 0, fadeOut: kind === 'music' ? 1.5 : 0,
    };
    update((p) => ({ ...p, audio: [...p.audio, clip] }));
    setUI({ selection: { kind: 'audio', id: clip.id } });
    at += buffer.duration;
  }
}

/** lay a sound of the pack on the « Bruitages » track, its strongest moment on the cursor */
export async function addSound(name: string, sound: { id: string; at: number }) {
  const r = await fetch(`${import.meta.env.BASE_URL}sfx/${sound.id}.mp3`).catch(() => null);
  if (!r?.ok) { toast('Ce bruitage n’a pas pu se charger (connexion ?).', 'error'); return; }
  const at = Math.max(0, getState().ui.playhead - sound.at), before = new Set(getState().project.audio.map((a) => a.id));
  await importAudioFiles('sfx', [new File([await r.blob()], `${sound.id}.mp3`, { type: 'audio/mpeg' })], [name]);
  updateSilently((p) => ({ ...p, audio: p.audio.map((a) => (before.has(a.id) ? a : { ...a, start: at, volume: 0.35 })) }));
}

/** Fit the music to the video length: trims to the video and adds a fade. */
export function fitMusicToVideo(id: string, videoLen: number) {
  update((p) => ({
    ...p,
    audio: p.audio.map((c) => (c.id === id ? { ...c, start: 0, duration: Math.min(c.sourceDuration - c.offset, videoLen), fadeOut: 1.5 } : c)),
  }));
}

export function applyDefaultCaptionToAll() {
  update((p) => ({ ...p, shots: p.shots.map((s) => (s.pageId == null ? s : { ...s, caption: { ...s.caption, ...p.defaultCaption } })) }));
  toast('Style appliqué à tous les sous-titres');
}

/** accents and plurals the transcription missed, in the voice and in the subtitles already made from it (engine/french) */
export async function spellSubtitles() {
  const [{ frenchWords, spellVoice }, { spellFrench }] = await Promise.all([import('./lib/frenchWords'), import('./engine/french')]);
  const p = getState().project, names = [...new Set(p.shots.flatMap((s) => s.chars ?? []))], fr = await frenchWords();
  if (!fr) { toast('Liste de mots introuvable : vérifie ta connexion, puis réessaie.', 'error'); return; }
  const inSubs: string[] = [], flat = spellFrench(p.subtitles.flatMap((s) => s.words), fr, names);
  inSubs.push(...flat.fixed);
  const inVoice = await spellVoice(names);
  if (inSubs.length) { let i = 0; update((x) => ({ ...x, subtitles: x.subtitles.map((s) => { const words = s.words.map(() => flat.words[i++]); return words.some((w, k) => w !== s.words[k]) ? { ...s, words, text: words.map((w) => w.w).join(' ') } : s; }) })); }
  const all = [...new Set([...inSubs, ...inVoice])];
  toast(all.length ? `Corrigé : ${all.slice(0, 6).join(', ')}${all.length > 6 ? '…' : ''}` : 'Rien à corriger dans les sous-titres.');
}

/* ------------------------------------------------------- effects & schemas */


export function addFx(kind: FxKind, extra: Partial<FxItem> = {}) {
  const t = getState().ui.playhead;
  const fx: FxItem = {
    id: uid('fx_'), kind, start: t, duration: kind === 'callout' ? 1.2 : 2.5,
    ...(kind === 'cine' ? { duration: CINE_BY[extra.effect ?? 'shock'].dur, x: 0.5, y: 0.45, size: 1 } : {}),
    text: kind === 'textBehind' ? 'BATMAN' : kind === 'callout' ? 'BOUM !' : undefined, ...extra,
  };
  if (kind === 'panelBehind' && !fx.pageId) {
    const first = getState().project.shots.find((s) => s.pageId);
    if (first) { fx.pageId = first.pageId!; fx.rect = first.rect; }
  }
  update((p) => ({ ...p, fx: [...(p.fx ?? []), fx] }));
  setUI({ selection: { kind: 'fx', id: fx.id } });
}

/** a cinema effect at the playhead */
export const addCine = (effect: CineId) => addFx('cine', { effect });

export const patchFx = (id: string, patch: Partial<FxItem>, key?: string) =>
  update((p) => ({ ...p, fx: p.fx.map((f) => (f.id === id ? { ...f, ...patch } : f)) }), key);

export function addDiagram(kind: DiagramKind = 'timeline', comp?: string) {
  const wall = comp === WALL;
  const p0 = getState().project;
  const panels = p0.shots.filter((s) => s.pageId).slice(0, kind === 'versus' ? 2 : kind === 'orbit' ? 6 : wall ? 5 : 4);
  const items: DiagramItem[] = kind === 'map' ? [1, 2, 3].map((i) => ({ id: uid('di_'), label: `Lieu ${i}`, sub: '' }))
    // real places to start from; the other new kinds start with names to replace and no invented figure
    : kind === 'world' ? ['New York', 'Paris', 'Tokyo'].map((label) => ({ id: uid('di_'), label, sub: '', ...findPlace(label)! }))
    : kind === 'chart' ? [1, 2, 3, 4].map((i) => ({ id: uid('di_'), label: `Point ${i}`, sub: String(i) }))
    : kind === 'stars' ? [1, 2, 3, 4, 5].map((i) => ({ id: uid('di_'), label: `Monde ${i}` }))
    : panels.map((s, i) => ({ id: uid('di_'), label: kind === 'timeline' ? `Étape ${i + 1}` : `Personnage ${i + 1}`, sub: kind === 'scale' || kind === 'tiers' ? String((i + 1) * 10) : '', pageId: s.pageId!, rect: s.rect }));
  const titles: Record<DiagramKind, string> = { world: 'Où ça se passe', tree: 'La famille', process: 'Comment ça marche', chart: 'L’évolution', stars: 'Les mondes', timeline: 'La chronologie', network: 'Qui est lié à qui', versus: 'Le duel', ranking: 'Le top', scale: 'Échelle de puissance', orbit: 'Les personnages', cosmos: 'Au-delà', tiers: 'Du plus faible au plus fort', quote: 'Citation', map: 'La carte' };
  const shot = newShot(p0, {
    pageId: null, duration: wall ? 14 : kind === 'map' ? 10 : kind === 'orbit' || kind === 'cosmos' || kind === 'tiers' ? 8 : 6, transition: 'fade', transitionDur: 0.4, layout: 'full',
    start: p0.aroll ? getState().ui.playhead : undefined,
    caption: { ...p0.defaultCaption, text: '' },
    diagram: { kind, title: titles[kind], items, links: kind === 'tree' ? items.slice(1).map((_, i) => ({ a: 0, b: i + 1, kind: 'famille' as const })) : wall ? items.slice(1).map((_, i) => ({ a: i, b: i + 1 })) : [], ...(comp ? { comp } : {}), ...(DIAGRAM_3D.includes(kind) ? {} : { visual: visualFor(p0), reveal: 'cascade' as const }) },
  });
  const sel = getState().ui.selection;
  update((p) => {
    const i = sel?.kind === 'shot' ? p.shots.findIndex((s) => s.id === sel.id) + 1 : p.shots.length;
    return { ...p, shots: [...p.shots.slice(0, i), shot, ...p.shots.slice(i)] };
  });
  // show the new diagram right away
  const at = layoutShots(getState().project).find((t) => t.shot.id === shot.id);
  setUI({ selection: { kind: 'shot', id: shot.id }, mode: 'preview', ...(at ? { playhead: at.start + Math.min(1.5, at.shot.duration * 0.4) } : {}) });
}

export const togglePageSkip = (id: string) =>
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === id ? { ...x, skip: !x.skip } : x)) }));

/** Re-cut pages with Google Gemini (precise boxes); pages animated by zones by default. */
export async function aiRecut(pageIds?: string[]) {
  const { geminiPanels, hasGoogle } = await import('./engine/google');
  if (!hasGoogle()) { setUI({ settingsOpen: true }); toast('Ajoute ta clé Google dans les réglages pour la détection IA.', 'error'); return 0; }
  const p0 = getState().project;
  const ids = pageIds ?? p0.pages.filter((pg) => pg.cut === 'zones' && !pg.skip).map((pg) => pg.id);
  let done = 0;
  for (const [k, id] of ids.entries()) {
    const pg = getState().project.pages.find((x) => x.id === id);
    const a = pg && getImage(pg.mediaId);
    if (!pg || !a) continue;
    setUI({ busy: `Détection IA des cases ${k + 1}/${ids.length}…` });
    try {
      const c = document.createElement('canvas');
      const s = Math.min(1, 1400 / Math.max(a.width, a.height));
      c.width = Math.round(a.width * s); c.height = Math.round(a.height * s);
      c.getContext('2d')!.drawImage(a.img, 0, 0, c.width, c.height);
      const boxes = await geminiPanels(c.toDataURL('image/jpeg', 0.85).split(',')[1], getState().project.readingOrder === 'rtl');
      if (!boxes.length) continue;
      const rects = boxes.map((b) => ({ x: Math.round(b.x0 * a.width), y: Math.round(b.y0 * a.height), w: Math.round((b.x1 - b.x0) * a.width), h: Math.round((b.y1 - b.y0) * a.height) }));
      const kind = rects.length === 1 && rects[0].w * rects[0].h > a.width * a.height * 0.7 ? 'splash' : 'panels';
      update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === id ? { ...x, cut: kind } : x)) }));
      replacePageShots(id, rects, kind === 'splash' ? 'splash' : undefined);
      done++;
    } catch (e) {
      toast((e as Error).message, 'error');
      break;
    }
  }
  setUI({ busy: null });
  if (done) toast(`${done} page${done > 1 ? 's' : ''} recoupée${done > 1 ? 's' : ''} par l’IA Google`);
  return done;
}

/** change what a page is; covers/splashes/text become one whole-page shot, story pages are cut again */
export function setPageKind(id: string, kind: PageKind) {
  const pg = getState().project.pages.find((x) => x.id === id);
  const a = pg && getImage(pg.mediaId);
  if (!pg || !a) return;
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === id ? { ...x, kind, kindWhy: 'choisi à la main', skip: PAGE_KINDS[kind].skip } : x)) }));
  if (kind === 'story' || kind === 'spread') redetect(id);
  else replacePageShots(id, [{ x: 0, y: 0, w: a.width, h: a.height }], 'splash');
}

/** Classify every page with Google Gemini in one request per 40 pages. */
export async function classifyWithGoogle() {
  const { geminiClassify, hasGoogle } = await import('./engine/google');
  if (!hasGoogle()) { setUI({ settingsOpen: true }); return; }
  const pages = getState().project.pages;
  try {
    for (let k = 0; k < pages.length; k += 40) {
      setUI({ busy: `Google classe les pages ${k + 1}–${Math.min(pages.length, k + 40)}…` });
      const batch = pages.slice(k, k + 40);
      const thumbs = batch.map((pg) => {
        const a = getImage(pg.mediaId)!;
        const c = document.createElement('canvas');
        const s = 320 / Math.max(a.width, a.height);
        c.width = Math.round(a.width * s); c.height = Math.round(a.height * s);
        c.getContext('2d')!.drawImage(a.img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.75).split(',')[1];
      });
      const kinds = await geminiClassify(thumbs);
      batch.forEach((pg, i) => { const kd = kinds[i]; if (kd && kd !== pg.kind) setPageKind(pg.id, kd); });
    }
    toast('Pages classées par Google');
  } catch (e) {
    toast((e as Error).message, 'error');
  } finally {
    setUI({ busy: null });
  }
}

/* --------------------------------------------- reading the comics (AI) */

/** Read every page: local OCR of the balloons, or Google (summary + panel descriptions + characters). */
/** `wait`: come back once the balloons are read (the automatic edit needs their names), not when the task is queued */
export async function analyzeComics(engine: 'local' | 'google', wait = false) {
  const p0 = getState().project;
  try {
    if (engine === 'local') {
      // a production task: resumable, and panels whose text was typed by hand meanwhile are left alone
      const { runTask } = await import('./production/kinds');
      toast('Lecture des bulles ajoutée à la file de tâches');
      const reading = runTask('comics.read', { n: p0.pages.filter((pg) => !pg.skip).length });
      if (!wait) return;
      const t = await reading;
      // the texts are written into the project just after the task ends
      for (let k = 0; k < 40 && t.state === 'done' && !getState().project.shots.some((s) => s.text); k++) await new Promise((r) => setTimeout(r, 100));
      return;
    }
    const { geminiReadPages, hasGoogle } = await import('./engine/google');
    if (!hasGoogle()) { setUI({ settingsOpen: true }); toast('Ajoute ta clé Google dans les réglages.', 'error'); return; }
    const pages = p0.pages.filter((pg) => !pg.skip);
    for (let k = 0; k < pages.length; k += 4) {
      setUI({ busy: `Google lit les pages ${k + 1}–${Math.min(pages.length, k + 4)} / ${pages.length}…` });
      const batch = pages.slice(k, k + 4);
      const jpegs = batch.map((pg) => {
        const a = getImage(pg.mediaId)!;
        const c = document.createElement('canvas');
        const s = Math.min(1, 1100 / Math.max(a.width, a.height));
        c.width = Math.round(a.width * s); c.height = Math.round(a.height * s);
        c.getContext('2d')!.drawImage(a.img, 0, 0, c.width, c.height);
        return c.toDataURL('image/jpeg', 0.82).split(',')[1];
      });
      const reads = await geminiReadPages(jpegs);
      batch.forEach((pg, i) => {
        const r = reads[i];
        const a = getImage(pg.mediaId)!;
        const boxes = r.panels.map((q) => ({ ...q, rect: { x: Math.round(q.box.x0 * a.width), y: Math.round(q.box.y0 * a.height), w: Math.round((q.box.x1 - q.box.x0) * a.width), h: Math.round((q.box.y1 - q.box.y0) * a.height) } }))
          .filter((q) => q.rect.w > 20 && q.rect.h > 20);
        const iou = (x: Rect, y: Rect) => { const w = Math.min(x.x + x.w, y.x + y.w) - Math.max(x.x, y.x), h = Math.min(x.y + x.h, y.y + y.h) - Math.max(x.y, y.y); const i2 = w > 0 && h > 0 ? w * h : 0; return i2 / (x.w * x.h + y.w * y.h - i2); };
        update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pg.id ? { ...x, summary: r.summary } : x)) }));
        const page = getState().project.pages.find((x) => x.id === pg.id)!;
        // uncertain pages take Google's panels; good pages keep their cut and get the descriptions
        if ((page.cut === 'zones' || !getState().project.shots.some((s) => s.pageId === pg.id)) && page.kind !== 'cover' && boxes.length) {
          replacePageShots(pg.id, boxes.map((b) => b.rect));
          update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pg.id ? { ...x, cut: 'panels' } : x)) }));
          const created = getState().project.shots.filter((s) => s.pageId === pg.id);
          update((p) => ({ ...p, shots: p.shots.map((s) => { const k2 = created.findIndex((c) => c.id === s.id); return k2 >= 0 && boxes[k2] ? { ...s, desc: boxes[k2].desc, text: boxes[k2].dialogue, chars: boxes[k2].characters } : s; }) }));
        } else {
          update((p) => ({
            ...p,
            shots: p.shots.map((s) => {
              if (s.pageId !== pg.id) return s;
              let best = -1, bv = 0.2;
              boxes.forEach((b, j) => { const v = iou(s.rect, b.rect); if (v > bv) { bv = v; best = j; } });
              if (best < 0) return { ...s, desc: s.desc ?? r.summary };
              const b = boxes[best];
              return { ...s, desc: b.desc, text: b.dialogue || s.text, chars: b.characters };
            }),
          }));
        }
      });
    }
    toast(`Google a lu ${pages.length} pages`);
  } catch (e) {
    toast((e as Error).message, 'error');
  } finally {
    setUI({ busy: null });
  }
}

/** describe the panels with the local model that sees pictures (a task: on the graphics card in the PC app, else on the processor) */
export async function describePanels() {
  const { panelsToSee } = await import('./engine/seePanels');
  const { WLLAMA, wllamaFor } = await import('./ai/providers/wllama');
  const n = panelsToSee(getState().project).length;
  if (!n) { toast('Description des cases : toutes les cases sont déjà décrites, ou aucune planche n’est importée.'); return; }
  const { runTask } = await import('./production/kinds'), { pcBrain } = await import('./lib/pcApp');
  if ((await pcBrain())?.ready) { toast('Description des cases ajoutée à la file de tâches'); void runTask('comics.see', { n, pc: true }); return; }
  if (wllamaFor((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? null) !== 'qwen3-vl-2b') { toast('Description des cases : il faut un ordinateur avec 8 Go de mémoire.', 'error'); return; }
  const { hfKept } = await import('./engine/hfModel');
  const M = WLLAMA['qwen3-vl-2b'], have = (await Promise.all(M.files.map(hfKept))).every(Boolean);
  if (!window.confirm(`Décrire ${n} case${n > 1 ? 's' : ''} sur ton ordinateur ?\n\n${have ? '' : `Un modèle de ${(M.mb / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Go sera téléchargé une seule fois. `}C’est long : de 15 secondes (application PC) à plus d’une minute par case (site). Tu peux continuer à monter, mettre en pause ou arrêter depuis la file de tâches.`)) return;
  toast('Description des cases ajoutée à la file de tâches');
  void runTask('comics.see', { n });
}

/** pick another panel for a placed shot (keeps its timing) */
export function swapPanel(shotId: string, pageId: string, rect: Rect) {
  update((p) => { const x = withPanel(withFix(p, shotId, pageId, rect), shotId, pageId, rect); return { ...x, shots: x.shots.map((s) => (s.id === shotId ? { ...s, match: s.match ? { ...s.match, conf: 1 } : undefined } : s)) }; });
}
const confirmed = (p: Project, id: string) => { const s = p.shots.find((x) => x.id === id); return s?.pageId ? withFix(p, id, s.pageId, panelOf(s)) : p; };
export const confirmMatch = (shotId: string) =>
  update((p) => ({ ...confirmed(p, shotId), shots: p.shots.map((s) => (s.id === shotId && s.match ? { ...s, match: { ...s.match, conf: 1 } } : s)) }));

/** Google search in the background: identify the comics, cast, summary, key facts */
export async function researchComics() {
  const { geminiResearch, hasGoogle } = await import('./engine/google');
  if (!hasGoogle()) { setUI({ settingsOpen: true }); return; }
  const p = getState().project;
  const titles = [...new Set(p.pages.map((pg) => (pg.source ?? pg.name).replace(/^[0-9a-f]{6,}-/i, '').replace(/_/g, ' ')))].slice(0, 6);
  const hints = p.shots.map((s) => s.text).filter(Boolean).join(' ').slice(0, 1500);
  setUI({ busy: 'Recherche Google sur les comics…' });
  try {
    const r = await geminiResearch(titles, hints);
    const { tagCharacters } = await import('./engine/lexicon');
    update((x) => tagCharacters({ ...x, research: r }));
    toast(`Recherche : ${r.title} · ${r.characters.length} personnages`);
  } catch (e) {
    toast((e as Error).message, 'error');
  } finally {
    setUI({ busy: null });
  }
}

/* ------------------------------------------------ 2.5D + balloon prep */

const balloonCache = new Map<string, Rect[]>();

/** balloons per panel (for the pop-in) and depth layers (for the 2.5D parallax) of the edit's shots */
export async function prepareMotion(opts: { quiet?: boolean; step?: (i: number, n: number) => Promise<void> } = {}) {
  const { findBalloons } = await import('./engine/understand');
  const { ensureLayers } = await import('./engine/layers');
  const { withLetters } = await import('./lib/letters');
  // the lettering of every page shown: subtitles keep off it
  { const seen = await withLetters(getState().project), got = new Map(seen.pages.map((g) => [g.id, g])), missing = (g: Project['pages'][number]) => !g.letters && !!got.get(g.id)?.letters; amend((x) => (x.pages.some(missing) ? { ...x, pages: x.pages.map((g) => (missing(g) ? { ...g, letters: got.get(g.id)!.letters, noises: got.get(g.id)!.noises } : g)) } : x)); }
  const p = getState().project;
  // balloons: one detection per page
  const withBalloons = new Map<string, Rect[]>();
  for (const s of p.shots) {
    if (!s.pageId || s.zone) continue;
    const pg = p.pages.find((x) => x.id === s.pageId);
    const a = pg && getImage(pg.mediaId);
    if (!pg || !a) continue;
    if (!balloonCache.has(pg.id)) {
      // the local AI detector knows real balloons and captions; the heuristic is the fallback
      const det = await detectWithAI(pg.mediaId, a.img, a.width, a.height).catch(() => null);
      balloonCache.set(pg.id, det ? det.bubbles.filter((b) => b.s >= 0.35).map(({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })) : findBalloons(a.img, a.width, a.height));
    }
    const inside = comicOrder(balloonCache.get(pg.id)!.filter((b) => {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      return cx > s.rect.x && cx < s.rect.x + s.rect.w && cy > s.rect.y && cy < s.rect.y + s.rect.h;
    }), getState().project.readingOrder === 'rtl').slice(0, 6);
    withBalloons.set(s.id, inside);
  }
  // only a real change becomes an undo step (otherwise Ctrl+Z after an edit would seem to do nothing)
  const changed = (s: Shot) => withBalloons.has(s.id) && JSON.stringify(s.balloons ?? null) !== JSON.stringify(withBalloons.get(s.id) ?? null);
  amend((x) => (x.shots.some(changed) ? { ...x, shots: x.shots.map((s) => (changed(s) ? { ...s, balloons: withBalloons.get(s.id) } : s)) } : x));
  // the strong moments made of a figure: each one is really cut out, or another is chosen in its place
  if (p.staging === 'cases') {
    const { settleMoments, settlePauses } = await import('./engine/momentsSettle'), before = getState().project, after = await settlePauses(await settleMoments(before, opts.step));
    if (after !== before) amend((x) => (x.shots === before.shots ? { ...x, shots: after.shots, audio: after.audio, subtitles: after.subtitles, fx: after.fx, subtitleStyle: after.subtitleStyle, ...(after.emphasis ? { emphasis: after.emphasis } : {}) } : x));
  }
  // a story told simply: the words are not read over a balloon or a face of a panel shown large
  if (p.staging === 'cases') { const { clearOfWords } = await import('./engine/staging'), before = getState().project, after = clearOfWords(before); if (after !== before) amend((x) => (x.shots === before.shots ? { ...x, shots: after.shots } : x)); }
  if (p.look?.parallax === false) return;
  const todo = getState().project.shots.filter((s) => s.pageId && !s.zone && s.layout === 'full');
  for (let i = 0; i < todo.length; i++) {
    await opts.step?.(i, todo.length);
    if (!opts.quiet) setUI({ busy: `Relief 2.5D ${i + 1}/${todo.length}…` });
    await ensureLayers(getState().project, todo[i], (pr) => !opts.quiet && setUI({ busy: `Modèle de profondeur… ${Math.round(pr * 100)} %` }));
  }
  if (!opts.quiet) setUI({ busy: null });
}

/** « Case par case »: only framed and whole-screen panels, one after the other (engine/alternate), or every effect; what was set by hand stays, one undo step */
export async function setEffects(effects: 'simple' | 'riches') {
  if (!getState().project.shots.some((s) => s.stage?.plain)) { toast('Choisis d’abord la mise en scène « Case par case ».'); return; }
  const { withMoments, withStyles } = await import('./engine/staging');
  update((p) => withMoments(withStyles({ ...p, effects, grands: p.grands ?? true })));
  toast(effects === 'simple' ? `Montage simple : une case encadrée, une case en plein écran${getState().project.grands === false ? ', et rien d’autre' : ', et quelques grands moments'} (Ctrl+Z pour revenir).` : 'Tous les effets : styles de cases et moments forts, choisis selon l’histoire (Ctrl+Z pour revenir).');
  await prepareMotion({ quiet: true });
}

/** the great moments of the video (engine/grand) and the panels that live between them, laid by Forge or taken away; those set by hand stay */
export async function setGrands(on: boolean, light = false) {
  if (!getState().project.shots.some((s) => s.stage?.plain)) { toast('Choisis d’abord la mise en scène « Case par case ».'); return; }
  const { withGrands } = await import('./engine/staging'), { isGrand } = await import('./engine/grand');
  update((p) => withGrands({ ...p, grands: on, grandLight: light || undefined }));
  const n = getState().project.shots.filter(isGrand).length;
  toast(on ? (n ? `${n} grand${n > 1 ? 's' : ''} moment${n > 1 ? 's' : ''} : la case s’ouvre en plein écran sur le mot fort (Ctrl+Z pour revenir).` : 'Aucune case ne se prête à un grand moment ici. Clic droit sur une case > Moment fort pour en poser un.') : 'Grands moments retirés, sauf ceux que tu as posés toi-même.');
  if (on && n) await prepareMotion({ quiet: true });
}
/** how many strong moments the edit holds (engine/moments); those set by hand stay, one undo step */
export async function setMoments(level: 0 | 1 | 2) {
  const { withMoments } = await import('./engine/staging');
  update((p) => withMoments({ ...p, moments: level, effects: 'riches', grands: p.grands ?? true }));
  toast(level ? 'Moments forts choisis : Forge vérifie que chaque personnage peut bien sortir de sa case.' : 'Moments forts retirés, sauf ceux que tu as choisis toi-même.');
  if (level) await prepareMotion({ quiet: true });
}

/* ------------------------------------------------- script suggestions */

export function acceptSuggestion(sg: import('./engine/scriptIntel').Suggestion, passageText = '') {
  const p0 = getState().project;
  const el = suggestionElement(p0, sg, passageText);
  if (el.fx) { addFx('callout', el.fx); return; }
  const shot = el.shot!;
  update((p) => { const q = { ...p, shots: insertAtTime(p, shot, sg.at) }; return { ...q, shots: fixRepeats(q) }; }, 'accept-' + sg.id);
  const at = layoutShots(getState().project).find((t) => t.shot.id === shot.id);
  setUI({ selection: { kind: 'shot', id: shot.id }, ...(at ? { playhead: at.start + Math.min(1.2, at.shot.duration * 0.4) } : {}) });
}

/** the user locks a page: automatic edits (director, re-detection) leave its shots alone */
export function togglePageLock(pageId: string) {
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === pageId ? { ...x, locked: !x.locked } : x)) }), 'lock');
  const pg = getState().project.pages.find((x) => x.id === pageId);
  toast(pg?.locked ? 'Page verrouillée : le montage automatique ne touchera plus ses cases.' : 'Page déverrouillée.');
}

/** reading order by hand: the panel swaps with the previous / next panel of the same page */
export function movePanel(shotId: string, dir: -1 | 1) {
  update((p) => {
    const i = p.shots.findIndex((s) => s.id === shotId);
    if (i < 0) return p;
    const pageId = p.shots[i].pageId;
    let j = i + dir;
    while (j >= 0 && j < p.shots.length && p.shots[j].pageId !== pageId) j += dir;
    if (j < 0 || j >= p.shots.length) return p;
    const shots = [...p.shots];
    [shots[i], shots[j]] = [shots[j], shots[i]];
    // the order is now the user's: no more doubt on this page
    return { ...p, shots, pages: p.pages.map((x) => (x.id === pageId ? { ...x, orderDoubt: undefined } : x)) };
  }, 'order');
}

/* ---------------------------------------------------- manual panel corrections */

/** merge the selected panel with the next panel of the same page (reading order) */
export function mergeWithNext(shotId: string) {
  const p0 = getState().project;
  const i = p0.shots.findIndex((s) => s.id === shotId);
  const a = p0.shots[i];
  if (!a?.pageId) return;
  let j = i + 1;
  while (j < p0.shots.length && p0.shots[j].pageId !== a.pageId) j++;
  const b = p0.shots[j];
  if (!b) { toast('Pas de case suivante sur cette planche.', 'error'); return; }
  update((p) => ({ ...p, shots: p.shots.filter((s) => s.id !== b.id).map((s) => (s.id === a.id ? mergeShots(a, b) : s)) }), 'merge');
  setUI({ selection: { kind: 'shot', id: a.id } });
  toast('Cases fusionnées (mouvement et durée conservés)');
}

/** split the selected panel in two along the gutter found in the artwork */
export function splitPanel(shotId: string, axis?: 'h' | 'v') {
  const p0 = getState().project;
  const s = p0.shots.find((x) => x.id === shotId);
  const pg = s?.pageId ? p0.pages.find((x) => x.id === s.pageId) : null;
  if (!s || !pg) return;
  if (s.rect.w < 60 || s.rect.h < 60) { toast('Case trop petite pour être coupée.', 'error'); return; }
  const ax = axis ?? splitAxis(s.rect);
  const a = getImage(pg.mediaId);
  let grey: Parameters<typeof gutterAt>[2];
  if (a) {
    // greyscale copy of the page at about 600 px: enough to see gutters, cheap to read
    const scale = Math.min(1, 600 / Math.max(a.width, a.height));
    const w = Math.max(1, Math.round(a.width * scale)), h = Math.max(1, Math.round(a.height * scale));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true });
    if (x) {
      x.drawImage(a.img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h).data, g = new Uint8ClampedArray(w * h);
      for (let k = 0; k < w * h; k++) g[k] = (d[k * 4] * 299 + d[k * 4 + 1] * 587 + d[k * 4 + 2] * 114) / 1000;
      grey = { data: g, w, h, scale };
    }
  }
  const [r1, r2] = splitRect(s.rect, ax, gutterAt(s.rect, ax, grey));
  const half = +(s.duration / 2).toFixed(2);
  const first = { ...reframe(s, r1), duration: half };
  const second = { ...reframe(s, r2), id: newShot(p0, {}).id, duration: +(s.duration - half).toFixed(2), caption: { ...s.caption, text: '' }, transition: 'glide' as const };
  update((p) => ({ ...p, shots: p.shots.flatMap((x) => (x.id === s.id ? [first, second] : [x])) }), 'split');
  setUI({ selection: { kind: 'shot', id: s.id } });
  toast(ax === 'h' ? 'Case coupée en haut / bas' : 'Case coupée en gauche / droite');
}

/**
 * One gesture: the shot now shows another panel (from any page). Its motion,
 * duration, transition, caption and sound stay; only the frame changes.
 */
export function replacePanel(shotId: string, pageId: string, rect: Rect) {
  const p0 = getState().project;
  const s = p0.shots.find((x) => x.id === shotId);
  const pg = p0.pages.find((x) => x.id === pageId);
  if (!s || !pg) return;
  // balloons of the new panel: those detected on its page that fall inside it
  const pool = p0.shots.filter((x) => x.pageId === pageId).flatMap((x) => x.balloons ?? []);
  update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === shotId ? { ...reframe(x, rect, pool), pageId, zone: undefined } : x)) }), 'replace-' + shotId);
  setUI({ selection: { kind: 'shot', id: shotId } });
  toast('Case remplacée (mouvement et durée conservés)');
}

/**
 * The user picks a camera move. Page-level moves (glide, panel to panel,
 * reveal) get their path built from the page's geometry; any other move
 * clears the path and the shared composition, so the panel is framed again.
 */
export async function setCameraMode(shotId: string, motion: import('./types').Motion) {
  const { pageGlide, panelNavigation, reveal } = await import('./engine/comicCamera');
  const p = getState().project;
  const s = p.shots.find((x) => x.id === shotId);
  const pg = s?.pageId ? p.pages.find((x) => x.id === s.pageId) : null;
  if (!s) return;
  const pageLevel = motion === 'page-glide' || motion === 'panel-nav' || motion === 'reveal';
  if (!pageLevel || !pg) {
    update((x) => ({ ...x, shots: x.shots.map((q) => (q.id === shotId ? { ...alone(q), motion, path: undefined, shared: undefined, wake: undefined, auto: undefined } : q)) }), 'motion');
    return;
  }
  const { w: W, h: H } = (await import('./types')).FORMATS[p.format];
  const det = cachedDetection(pg.mediaId);
  const info = {
    w: pg.width, h: pg.height, kind: pg.kind,
    panels: p.shots.filter((x) => x.pageId === pg.id && x.id !== shotId).map((x) => x.rect).concat(s.rect.w < pg.width * 0.95 ? [s.rect] : []),
    balloons: det ? comicOrder(det.bubbles.filter((b) => b.s >= 0.35).map(({ x, y, w, h }) => ({ x, y, w, h })), p.readingOrder === 'rtl') : (s.balloons ?? []),
  };
  info.panels = comicOrder(info.panels, p.readingOrder === 'rtl');
  const aspect = W / H;
  const focus = info.balloons[0] ?? s.rect;
  const path = motion === 'page-glide' ? pageGlide(info, aspect) : motion === 'panel-nav' ? panelNavigation(info, aspect) : reveal(info, focus, aspect);
  update((x) => ({ ...x, shots: x.shots.map((q) => (q.id === shotId ? { ...q, motion, path, shared: true, wake: motion === 'reveal' ? undefined : true, auto: undefined } : q)) }), 'motion');
}

/** pages of other projects (media library) added to this one: the same file is referenced, never copied */
export async function addFromLibrary(items: { id: string; name: string; width?: number; height?: number; source?: string; srcIndex?: number; srcCount?: number }[]) {
  const have = new Set(getState().project.pages.map((pg) => pg.mediaId));
  const todo = items.filter((x) => !have.has(x.id));
  if (!todo.length) { toast('Ces pages sont déjà dans le projet'); return 0; }
  const { ensureMedia } = await import('./engine/media');
  const pages: Page[] = [];
  for (const x of todo) {
    try {
      await ensureMedia(x.id, 'image');
      const a = getImage(x.id);
      pages.push({ id: uid('pg_'), name: x.name, mediaId: x.id, width: a?.width ?? x.width ?? 1000, height: a?.height ?? x.height ?? 1500, source: x.source, srcIndex: x.srcIndex, srcCount: x.srcCount, analysing: true });
    } catch { toast(`${x.name} : image introuvable dans l’espace de projets`, 'error'); }
  }
  if (!pages.length) return 0;
  update((p) => ({ ...p, pages: [...p.pages, ...pages] }));
  const { analysePages } = await import('./production/kinds');
  await analysePages(pages.map((pg) => pg.id));
  toast(`${pages.length} page${pages.length > 1 ? 's' : ''} ajoutée${pages.length > 1 ? 's' : ''} depuis la médiathèque (lecture des cases en cours)`);
  return pages.length;
}


/* ---------------------------------------------------------------- precise editing at the playhead */

/** S: cut the selected shot, overlay, sound clip or effect in two at the playhead (one undo step) */
export function splitAtPlayhead(): boolean {
  const { ui, project } = getState();
  const t = ui.playhead, sel = ui.selection;
  if (!sel || !('id' in sel)) { toast('Sélectionne un plan, un calque, un son ou un effet à couper.', 'error'); return false; }
  const inside = (s: number, d: number) => t > s + 0.05 && t < s + d - 0.05;
  if (sel.kind === 'shot') {
    const ts = layoutShots(project).find((x) => x.shot.id === sel.id);
    if (!ts || !inside(ts.start, ts.shot.duration)) { toast('Place le curseur dans le plan à couper.', 'error'); return false; }
    const a = t - ts.start;
    // a great moment stays whole on the first half, or goes
    const m = ts.shot.stage?.moment, big = m?.kind === 'grand', head = big && (m.at ?? 0) > a - 0.5 ? calm(ts.shot) : null;
    const second: Shot = { ...alone(big ? calm(ts.shot) : ts.shot), id: uid('s_'), duration: ts.shot.duration - a, transition: 'cut', ...(ts.shot.start != null ? { start: ts.shot.start + a } : {}) };
    update((p) => { const i = p.shots.findIndex((x) => x.id === sel.id); const shots = [...p.shots]; shots.splice(i, 1, { ...(head ?? p.shots[i]), duration: a }, second); return { ...p, shots }; });
    return true;
  }
  if (sel.kind === 'overlay') {
    const o = project.overlays?.find((x) => x.id === sel.id);
    if (!o || !inside(o.start, o.duration)) { toast('Place le curseur dans le calque à couper.', 'error'); return false; }
    const a = t - o.start;
    const src = o.source.kind === 'video' ? { ...o.source, offset: o.source.offset + a } : o.source;
    const second: Overlay = { ...o, id: uid('ov_'), start: t, duration: o.duration - a, source: src, soundClip: undefined, box: o.boxEnd ?? o.box, boxEnd: undefined };
    update((p) => ({ ...p, overlays: (p.overlays ?? []).flatMap((x) => (x.id === o.id ? [{ ...x, duration: a }, second] : [x])) }));
    return true;
  }
  if (sel.kind === 'audio') {
    const c = project.audio.find((x) => x.id === sel.id);
    if (!c || !inside(c.start, c.duration)) { toast('Place le curseur dans le son à couper.', 'error'); return false; }
    const a = t - c.start;
    update((p) => ({ ...p, audio: p.audio.flatMap((x) => (x.id === c.id ? [ownWords({ ...x, duration: a, fadeOut: 0.05 }), ownWords({ ...x, id: uid('a_'), start: t, offset: x.offset + a, duration: x.duration - a, fadeIn: 0.05 })] : [x])) }));
    return true;
  }
  if (sel.kind === 'fx') {
    const f = project.fx.find((x) => x.id === sel.id);
    if (!f || !inside(f.start, f.duration)) { toast('Place le curseur dans l’effet à couper.', 'error'); return false; }
    const a = t - f.start;
    update((p) => ({ ...p, fx: p.fx.flatMap((x) => (x.id === f.id ? [{ ...x, duration: a }, { ...x, id: uid('fx_'), start: t, duration: x.duration - a }] : [x])) }));
    return true;
  }
  return false;
}

/** [ and ]: the selected element starts (or ends) at the playhead */
export function trimToPlayhead(side: 'start' | 'end'): boolean {
  const { ui, project } = getState();
  const t = ui.playhead, sel = ui.selection;
  if (!sel || !('id' in sel)) return false;
  const trim = (s: number, d: number) => {
    const end = s + d;
    if (side === 'start') return t < end - 0.1 ? { start: Math.max(0, t), duration: end - Math.max(0, t), cut: Math.max(0, t) - s } : null;
    return t > s + 0.1 ? { start: s, duration: t - s, cut: 0 } : null;
  };
  if (sel.kind === 'overlay') {
    const o = project.overlays?.find((x) => x.id === sel.id); const r = o && trim(o.start, o.duration);
    if (!o || !r) return false;
    const src = o.source.kind === 'video' ? { ...o.source, offset: Math.max(0, o.source.offset + r.cut) } : o.source;
    patchOverlay(o.id, { start: r.start, duration: r.duration, source: src });
    return true;
  }
  if (sel.kind === 'audio') {
    const c = project.audio.find((x) => x.id === sel.id); const r = c && trim(c.start, c.duration);
    if (!c || !r) return false;
    update((p) => ({ ...p, audio: p.audio.map((x) => (x.id === c.id ? { ...x, start: r.start, duration: r.duration, offset: Math.max(0, x.offset + r.cut) } : x)) }));
    return true;
  }
  if (sel.kind === 'fx') {
    const f = project.fx.find((x) => x.id === sel.id); const r = f && trim(f.start, f.duration);
    if (!f || !r) return false;
    update((p) => ({ ...p, fx: p.fx.map((x) => (x.id === f.id ? { ...x, start: r.start, duration: r.duration } : x)) }));
    return true;
  }
  if (sel.kind === 'shot' && side === 'end') {
    const ts = layoutShots(project).find((x) => x.shot.id === sel.id);
    if (!ts || t <= ts.start + 0.3) return false;
    update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === sel.id ? { ...x, duration: t - ts.start } : x)) }));
    return true;
  }
  return false;
}


/**
 * Overlays the auto edit places from the script (comparison, « meanwhile », reminder),
 * each explained. The ones the user placed or changed are kept; the previous automatic
 * ones are replaced. A picture-in-picture goes where it hides the least drawing.
 */
export async function withAutoOverlays(p: Project): Promise<Project> {
  const { suggestOverlays } = await import('./engine/overlaySuggest');
  let cur: Project = { ...p, overlays: (p.overlays ?? []).filter((o) => !o.auto) };
  const props = suggestOverlays(cur);
  // a picture-in-picture must not hide text: the lettering of the pages under them is read first (local, cached)
  if (props.some((x) => x.place === 'pip')) {
    const used = new Set(layoutShots(cur).filter((t) => props.some((x) => t.start < x.at + x.duration && x.at < t.end)).map((t) => t.shot.pageId).filter(Boolean) as string[]);
    for (const pg of cur.pages.filter((x) => used.has(x.id))) { const a = getImage(pg.mediaId); if (a) await readLines(pg.mediaId, a.img, a.width, a.height).catch(() => null); }
  }
  for (const s of props) {
    const o: Overlay = {
      id: uid('ov_'), start: s.at, duration: s.duration, track: freeTrack(cur, s.at, s.duration),
      source: { kind: 'panel', pageId: s.pageId, rect: s.rect }, place: s.place, zoom: 1, fade: 0.35,
      enter: s.place === 'pip' ? 'pop' : 'slide', corner: s.place === 'pip' ? quietCorner(cur, s.at, s.rect.w / Math.max(1, s.rect.h), s.duration) : undefined,
      auto: true, why: s.raison,
    };
    cur = { ...cur, overlays: [...(cur.overlays ?? []), o] };
  }
  return cur;
}


/* ---------------------------------------------------------------- music, series, short version */

/**
 * a voice-led edit keeps its cuts on the voice; the music is moved instead so a bar
 * starts on the revelation of the creative director (the strongest moment lands on a beat)
 */
export async function alignMusicOnReveal(p: Project): Promise<{ project: Project; shift: number } | null> {
  const rev = p.direction?.sequences?.find((q) => q.type === 'revelation');
  const music = p.audio.find((c) => c.kind === 'music');
  const buf = music && getAudio(music.mediaId);
  if (!rev || !music || !buf || rev.start < music.start || rev.start > music.start + music.duration) return null;
  const { trackBeats } = await import('./engine/beats');
  const g = await trackBeats(buf, music.offset, Math.min(buf.duration, music.offset + 600));
  if (!g || g.confidence <= 1.15) return null;
  let step = 60 / g.bpm; while (step < 0.3) step *= 2;
  const bar = step * 4;
  const src = music.offset + (rev.start - music.start);
  const target = g.offset + Math.round((src - g.offset) / bar) * bar;
  let off = music.offset + (target - src);
  if (off < 0) off += bar;
  if (off + music.duration > buf.duration || Math.abs(off - music.offset) < 0.02) return null;
  return { project: { ...p, audio: p.audio.map((c) => (c.id === music.id ? { ...c, offset: off } : c)) }, shift: off - music.offset };
}

/** the look of a series (art direction, subtitles, colours), kept in this browser and given back to its next videos */
const THEMES = 'forge.seriesThemes';
type SeriesTheme = Pick<Project, 'art' | 'accent' | 'diagramStyle' | 'titleStyle'> & { subtitleStyle: Project['subtitleStyle']; look: Project['look']; profile?: string; savedAt: string };
const readThemes = (): Record<string, SeriesTheme> => { try { return JSON.parse(localStorage.getItem(THEMES) || '{}'); } catch { return {}; } };
async function seriesName(p: Project): Promise<string> {
  const { seriesOf } = await import('./engine/publish');
  return seriesOf(p)[0] ?? p.name.replace(/\s*[—-]\s*épisode\s*\d+\s*$/i, '').trim();
}
export async function saveSeriesTheme(): Promise<string> {
  const p = getState().project; const name = await seriesName(p);
  const all = readThemes();
  all[name] = { art: p.art, accent: p.accent, diagramStyle: p.diagramStyle, titleStyle: p.titleStyle, subtitleStyle: p.subtitleStyle, look: p.look, profile: p.direction?.profile, savedAt: new Date().toISOString() };
  try { localStorage.setItem(THEMES, JSON.stringify(all)); } catch { /* storage blocked */ }
  toast(`Thème de la série « ${name} » enregistré : il sera proposé pour ses prochaines vidéos.`);
  return name;
}
export async function applySeriesTheme(): Promise<boolean> {
  const p = getState().project; const name = await seriesName(p); const th = readThemes()[name];
  if (!th) { toast(`Aucun thème enregistré pour « ${name} » : règle une vidéo de la série puis « Enregistrer le thème de la série ».`, 'error'); return false; }
  update((x) => ({ ...x, art: th.art ?? x.art, accent: th.accent ?? x.accent, diagramStyle: th.diagramStyle ?? x.diagramStyle, titleStyle: th.titleStyle ?? x.titleStyle, subtitleStyle: { ...x.subtitleStyle, ...th.subtitleStyle }, look: { ...x.look, ...th.look }, direction: th.profile ? { ...(x.direction ?? { profile: th.profile }), profile: th.profile } : x.direction }));
  toast(`Thème « ${name} » appliqué (annulable avec Ctrl+Z).`);
  return true;
}

/** the last second goes back to the first picture (engine/loop), or not */
export async function toggleLoopBack() {
  const L = await import('./engine/loop'), p = getState().project;
  if (L.loopsBack(p)) { update(L.withoutLoopBack); toast('Boucle enlevée : la vidéo finit sur sa dernière image.'); return; }
  if (!L.canLoopBack(p)) { toast('Boucle : il faut une vidéo d’au moins 8 secondes, avec trois plans.', 'error'); return; }
  update(L.withLoopBack);
  toast('La dernière seconde revient à l’image du début : sur TikTok, on ne voit pas où la vidéo recommence.');
}

/** the characters speak with a voice of their own when their balloon is read (engine/castVoice), or not */
export async function toggleCastVoices() {
  const C = await import('./engine/castVoice'), p = getState().project, on = !p.castVoices?.on;
  if (!on) { update((x) => ({ ...x, castVoices: { on: false, by: x.castVoices?.by ?? {} } })); toast('Voix des personnages enlevées : ta voix partout.'); return; }
  const next = { ...p, castVoices: { on: true, by: p.castVoices?.by ?? {} } }, l = C.castLines(next), known = l.filter((q) => q.voice);
  if (!l.length) { toast('Voix des personnages : dans cette vidéo, ta voix ne lit aucune bulle.', 'error'); return; }
  update(() => next);
  const who = [...new Map(known.flatMap((q) => (q.who ? [[q.who, C.CAST_VOICES[q.voice!].label] as const] : []))).entries()].slice(0, 4).map(([n, v]) => `${n} (${v.toLowerCase()})`);
  toast(known.length ? `Voix des personnages : ${who.join(', ')}. Clic droit sur la case, « Voix du personnage », pour changer.` : `${l.length} bulle${l.length > 1 ? 's' : ''} lue${l.length > 1 ? 's' : ''}, mais Forge ne sait pas qui parle : clic droit sur la case, « Voix du personnage ».`);
}
/** the names of the heroes at their first appearance (engine/heroNames), or not */
export async function toggleHeroNames() {
  const N = await import('./engine/heroNames'), p = getState().project;
  if (N.hasNames(p)) { update(N.withoutNames); toast('Noms des héros enlevés.'); return; }
  const { project, names } = N.withNames(p);
  if (!names.length) { toast('Aucun nom à afficher : Forge ne connaît pas encore les personnages. Choisis une case, puis Ctrl+K, « Nommer le personnage ».', 'error'); return; }
  update(() => project);
  toast(`${names.length} nom${names.length > 1 ? 's' : ''} affiché${names.length > 1 ? 's' : ''} à la première apparition : ${names.slice(0, 5).join(', ')}${names.length > 5 ? '…' : ''}. La même commande les enlève.`);
}
/** the episode before this one: the project it was made from, else the one just before it in the series */
async function episodeBefore(p: Project): Promise<Project | null> {
  const St = await import('./lib/studio'), read = async (id: string) => (await St.workspace()?.readProject(id).catch(() => null))?.project ?? null;
  if (p.previous) { const q = await read(p.previous); if (q) return q; }
  const { seriesOf } = await import('./engine/publish'), name = async (q: Project) => (await seriesName(q)).toLowerCase(), mine = await name(p);
  if (!seriesOf(p)[0] && !p.episode) return null;
  let best: Project | null = null;
  for (const m of (await St.listProjects()).filter((x) => x.id !== p.id && x.shots > 0).slice(0, 40)) { const q = await read(m.id); if (q && (await name(q)) === mine && (q.episode ?? 1) === (p.episode ?? 2) - 1) { best = q; break; } }
  return best;
}
/** ten seconds of the last episode in front of this one (engine/recap), or not */
export async function toggleRecap() {
  const R = await import('./engine/recap'), p = getState().project;
  if (R.hasRecap(p)) { update(R.withoutRecap); toast('Résumé enlevé : la vidéo commence comme avant.'); return; }
  const prev = await episodeBefore(p);
  if (!prev) { toast('Résumé : je ne trouve pas l’épisode précédent. Crée celui-ci avec « Créer l’épisode suivant » depuis l’ancien.', 'error'); return; }
  const x = R.withRecapOf(p, prev, p.lang === 'en' ? 'Previously' : 'Précédemment');
  if (!x) { toast(`Résumé : « ${prev.name} » n’a pas de voix off transcrite, ou celui-ci n’est pas encore monté.`, 'error'); return; }
  const { ensureMedia } = await import('./engine/media');
  await Promise.all([...x.pages.filter((g) => x.recap!.pages.includes(g.id)).map((g) => ensureMedia(g.mediaId, 'image')), ...x.audio.map((a) => ensureMedia(a.mediaId, 'audio'))].map((q) => q.catch(() => null)));
  update(() => x);
  toast(`Résumé de « ${prev.name} » ajouté au début (${x.recap!.d.toFixed(0)} s), avec sa vraie voix et ses vraies cases. La même commande l’enlève.`);
}

/** series mode: a new project for the next episode, with this one's settings and look, numbered */
export async function nextEpisode(): Promise<void> {
  const p = getState().project; const name = await seriesName(p);
  const n = (p.episode ?? 1) + 1;
  const { freshProject, openAsNewProject } = await import('./lib/studio');
  const { templateFrom } = await import('./lib/workspace');
  const next: Project = { ...freshProject(`${name} — ${tr(p, 'episode')} ${n}`, { id: 'ep', name, createdAt: new Date().toISOString(), settings: templateFrom(p) }), episode: n, previous: p.id };
  if (!p.episode) update((x) => ({ ...x, episode: 1 }));
  await openAsNewProject(next);
  toast(`Épisode ${n} de « ${name} » créé, avec le style de l’épisode précédent.`);
}

/**
 * a Short (≤ 45 s) from a long voice-over video: the hook, the revelation, the
 * named characters and the conclusion, in their order, as a new project (the long
 * one is untouched). Pictures, voice, subtitles and overlays follow the cut.
 */
export async function makeShortVersion(target = 45, o: { p?: Project; ranges?: { s: number; e: number; why: string }[]; name?: string; quiet?: boolean; /** where the music starts, seconds of the long video */ musicAt?: number } = {}): Promise<boolean> {
  const p = o.p ?? getState().project;
  if (p.aroll) { toast('Version courte : pour l’instant, les vidéos en voix off seulement (pas encore avec un rush face caméra).', 'error'); return false; }
  const { shortRanges } = await import('./engine/polish');
  const ranges = o.ranges ?? shortRanges(p, target);
  if (!ranges.length) { toast('Version courte : il faut une voix off transcrite ou un script calé sur la voix.', 'error'); return false; }
  const { excerptOf } = await import('./engine/excerpt'), { shots, audio, subtitles, overlays, length: at } = excerptOf(p, ranges);
  const music = p.audio.find((c) => c.kind === 'music');
  // a trailer opens on the music of its strongest passage, not on the first quiet bars
  const offset = music ? Math.min(Math.max(0, music.offset + (o.musicAt ?? 0)), Math.max(0, music.sourceDuration - at)) : 0;
  if (music) audio.push({ ...music, id: uid('a_'), start: 0, offset, duration: Math.min(at, music.sourceDuration - offset), fadeOut: o.musicAt === undefined ? 1.5 : 0.25 });
  const { openAsNewProject } = await import('./lib/studio');
  // a Short loops on itself (engine/pro)
  const { startsLarge, withFormat } = await import('./engine/staging');
  const { withLoopBack } = await import('./engine/loop'), short = withFormat({ ...p, name: o.name ?? `${p.name} (version courte)`, shots: shots.map((s) => ({ ...s, back: undefined })), audio, subtitles, overlays, fx: [], storyboard: undefined, musicCurve: undefined, emphasis: undefined, loopEnd: true }, '9:16');
  await openAsNewProject(withLoopBack(startsLarge(short)));
  if (!o.quiet) toast(`Version courte : ${at.toFixed(0)} s, ${ranges.length} passages (${[...new Set(ranges.map((r) => r.why))].join(', ')}). La version longue n’est pas modifiée.`);
  return true;
}


/** fifteen seconds that make people want the rest, from the finished edit, as a new project (engine/trailer) */
export async function makeTrailer(): Promise<boolean> {
  const p = getState().project, [{ trailerRanges }, { energyAt, energyOf }] = await Promise.all([import('./engine/trailer'), import('./engine/energy')]), ranges = trailerRanges(p);
  if (!ranges.length) { toast('Bande-annonce : il faut une vidéo montée, avec sa voix transcrite (au moins quelques phrases).', 'error'); return false; }
  const e = energyOf(p), total = ranges.reduce((t, r) => t + r.e - r.s, 0), best = ranges.reduce((a, b) => (energyAt(e, (b.s + b.e) / 2) > energyAt(e, (a.s + a.e) / 2) ? b : a));
  // what is played under the strongest passage falls on it again
  const before = ranges.slice(0, ranges.indexOf(best)).reduce((t, r) => t + r.e - r.s, 0), done = await makeShortVersion(15, { ranges, name: `${p.name} (bande-annonce)`, quiet: true, musicAt: Math.max(0, best.s - before - (p.audio.find((c) => c.kind === 'music')?.start ?? 0)) });
  if (done) toast(`Bande-annonce : ${total.toFixed(0)} s, ${ranges.length} passages, elle s’arrête sur ${ranges[ranges.length - 1].why === 'juste avant le grand moment' ? 'ce qui précède le grand moment' : 'une question laissée ouverte'}. La vidéo complète n’est pas modifiée.`);
  return done;
}

/* ---------------------------------------------------------------- the channel's look: blue on night */
/** the channel's art direction applied to a project: blue accent (keywords, progress bar, titles), white
 * subtitles outlined in black with blue keywords, ink diagrams with ice captions, and the shades of blue behind the panels */
export function withMyDA(p: Project): Project {
  return {
    ...p, accent: BLUE.accent, diagramStyle: 'encre',
    // simple subtitles, the spoken word in blue, on printed paper (never the blurred page, never a black screen)
    subtitleStyle: { ...p.subtitleStyle, preset: 'tiktok', keywords: true, mode: 'vivant' },
    background: p.background === 'blur' || p.background === 'color' ? 'paper' : p.background,
    brand: { ...(p.brand ?? {}), bg: BLUE.bg, ink: BLUE.accent, ...(p.brand?.tint && !wasYellow(p.brand.tint) ? {} : { tint: BLUE.accent }), shades: true, pulse: p.brand?.pulse ?? true },
  };
}
export const myDAForNewProjects = () => { try { return localStorage.getItem('forge.myDA') !== 'off'; } catch { return true; } };
export function applyMyDA() { update((x) => withMyDA(x)); toast('Charte bleue appliquée (accent, sous-titres simples, schémas, décor et couleurs de la chaîne) — annulable avec Ctrl+Z.'); }

/** pro finish on the current edit (engine/pro): one undo step, only untouched auto shots change */
export async function applyProFinish() {
  const { withProFinish, onomatopoeias } = await import('./engine/pro');
  const before = getState().project;
  update((x) => withProFinish(x));
  const after = getState().project;
  const changed = after.shots.filter((s, i) => s !== before.shots[i]).length;
  const chap = (after.fx ?? []).filter((f) => f.kind === 'chapter').length;
  toast(`Finition pro : ${changed} plan(s) ajusté(s), ${onomatopoeias(after).length} impact(s), ${chap} chapitre(s)${after.musicCurve ? ', musique selon l’histoire' : ''}${after.loopEnd ? ', fin en boucle' : ''} — annulable avec Ctrl+Z.`);
}


/** hook A/B/C: three versions of the opening (another strong image first), kept as versions to compare; the project stays on A */
export async function hookVariants() {
  const { withHookVariant } = await import('./engine/pro');
  const { takeVersion } = await import('./lib/studio');
  const a = getState().project;
  const b = withHookVariant(a, 1), c = withHookVariant(a, 2);
  if (!b) { toast('Accroches A/B : il faut au moins deux images fortes (pleine page ou grande case) dans le montage.', 'error'); return; }
  await takeVersion('Accroche A');
  update(() => b); await takeVersion('Accroche B');
  if (c) { update(() => c); await takeVersion('Accroche C'); }
  update(() => a);
  toast(`Accroches ${c ? 'A, B et C' : 'A et B'} enregistrées comme versions (Projets › Versions) : publie-les à quelques jours d’écart et garde celle qui retient le mieux. Le projet reste sur A.`);
}

/** the YouTube long version: the same story re-edited in 16:9 (wide framing, no loop), as a new project */
export async function makeLongVersion() {
  const p = getState().project;
  if (!p.shots.length) { toast('Version 16:9 : fais d’abord le montage.', 'error'); return; }
  // panels cut out one by one: the same edit, each panel framed for the wide video
  const { cutOut, withFormat } = await import('./engine/staging');
  if (cutOut(p)) {
    const { openAsNewProject } = await import('./lib/studio');
    await openAsNewProject({ ...withFormat(p, '16:9'), name: `${p.name} (YouTube 16:9)`, loopEnd: false });
    toast('Version YouTube 16:9 créée : le même montage, chaque case recadrée. Le projet vertical n’a pas changé.');
    return;
  }
  const { autoMontage } = await import('./engine/auto');
  const { withProFinish } = await import('./engine/pro');
  const hasVoice = !!p.aroll || p.audio.some((c) => c.kind === 'voice');
  toast('Version YouTube 16:9 : remontage en cours…');
  const { project } = await autoMontage({ ...p, format: '16:9', loopEnd: false }, { style: 'dynamic', length: hasVoice ? 'voice' : 'auto', hook: '', redetect: false, beatSync: false, captionStyle: true, subtitles: true, story: p.script?.trim() || hasVoice ? 'local' : false });
  const { openAsNewProject } = await import('./lib/studio');
  await openAsNewProject({ ...withProFinish(project), name: `${p.name} (YouTube 16:9)`, loopEnd: false });
  toast('Version YouTube 16:9 créée : cadrages larges, mêmes voix et sous-titres. Le projet vertical n’a pas changé.');
}

/** drawn faces on every page (local task): the camera aims at the eyes */
export async function aimFaces() {
  const ids = getState().project.pages.filter((pg) => !pg.skip).map((pg) => pg.id);
  if (!ids.length) { toast('Visages : importe d’abord des planches.', 'error'); return; }
  const K = await import('./production/kinds');
  await K.runTask('pages.faces', { pageIds: ids }, true);
  toast('Recherche des visages dessinés lancée (file de tâches, local et gratuit).');
}

/** small pages enlarged twice with waifu2x (a task); without `ids`, the ones the camera comes too close to */
export async function enlargePages(ids?: string[]) {
  const p = getState().project, { pagesToEnlarge } = await import('./engine/upscale');
  const list = ids ?? pagesToEnlarge(p, (navigator as Navigator & { deviceMemory?: number }).deviceMemory).map((x) => x.id);
  if (!list.length) { toast(p.shots.some((s) => s.pageId) ? 'Pages : aucune à agrandir, la caméra ne s’approche pas trop de leurs pixels.' : 'Pages : fais d’abord le montage, Forge agrandira celles qui en ont besoin.'); return; }
  const K = await import('./production/kinds');
  await K.runTask('pages.enlarge', { pageIds: list }, true);
  toast(`Agrandissement de ${list.length} page${list.length > 1 ? 's' : ''} lancé (file de tâches, sur ton ordinateur). Tu peux continuer à monter.`);
}
export function originalPage(id: string) {
  update((p) => ({ ...p, pages: p.pages.map((x) => (x.id === id ? { ...x, fine: undefined, closer: undefined } : x)) }));
}

/* ---------------------------------------------------------------- channel tools (engine/channelPro, cast) */
/** a script format that works: its skeleton in the video's language, to fill in (undoable) */
export async function applyFormat(id: string) {
  const { FORMATS, formatScript } = await import('./engine/channelPro');
  const { langOf } = await import('./engine/lang');
  const f = FORMATS.find((x) => x.id === id);
  if (!f) return;
  const p = getState().project, text = formatScript(f, langOf(p));
  update((x) => ({ ...x, script: x.script?.trim() ? `${x.script.trim()}\n\n${text}` : text }));
  toast(`Modèle « ${f.label} » (${f.seconds}) ${p.script?.trim() ? 'ajouté à la fin de ton script' : 'posé dans le script'} : remplace les [CROCHETS], puis enregistre ta voix au prompteur.`);
  setUI({ scriptOpen: true });
}

/** a long video → n Shorts that stand alone, each a new project (the long one is untouched) */
export async function makeShorts(n = 3, quiet = false): Promise<string[] | undefined> {
  const p = getState().project;
  const { shortClips } = await import('./engine/polish');
  const clips = shortClips(p, n);
  if (!clips.length) { toast('Shorts : il faut une voix off transcrite ou un script calé sur la voix, d’au moins 40 s.', 'error'); return; }
  const { clipTitle } = await import('./engine/polish'), made: string[] = [];
  for (let k = 0; k < clips.length; k++) { const title = clipTitle(p, clips[k]) ?? undefined; if (await makeShortVersion(45, { p: { ...p, short: { of: p.name, ...(title ? { title } : {}) }, spoiler: undefined, reply: undefined }, ranges: [clips[k]], name: `${p.name} (Short ${k + 1})`, quiet: true })) made.push(getState().project.id); }
  if (quiet) return made;
  toast(`${clips.length} Shorts créés (${clips.map((c) => `${(c.e - c.s).toFixed(0)} s`).join(', ')}), chacun en projet à part, avec son titre et une fin en boucle. La vidéo longue n’est pas modifiée.`);
  return made;
}
/** the three Shorts of this video made and exported one after the other, each with its own texts; the long video is open again at the end */
export async function exportShorts(platforms: import('./engine/delivery').PlatformId[], say: (what: string) => void = () => {}): Promise<number> {
  const long = getState().project.id, [S, K] = await Promise.all([import('./lib/studio'), import('./production/kinds')]), ids = (await makeShorts(3, true)) ?? []; let n = 0;
  try {
    for (const id of ids) { say(`Short ${n + 1} sur ${ids.length}`); if (!(await S.openProject(id))) throw new Error('Short introuvable'); await K.deliverAndWait({ name: `${getState().project.name.replace(/[\\/:*?"<>|]/g, '_')}.mp4`, quality: 'high', fps: 30, burn: true, platforms }); n++; }
  } finally { await S.openProject(long); }
  return n;
}

/** the subtitles in the two languages at once (engine/twoLangs), or in one again. The sentences are translated here, or by the AI the user turned on for it */
export async function toggleTwoLangs() {
  const T = await import('./engine/twoLangs'), p = getState().project;
  if (p.twoLangs) { update((x) => ({ ...x, twoLangs: undefined })); toast('Sous-titres dans une seule langue.'); return; }
  if (!p.subtitles.length) { toast('Deux langues : cette vidéo n’a pas encore de sous-titres.', 'error'); return; }
  const lang = T.otherOf(p), n = await translateLines(p, lang); if (!n) return;
  toast(`Sous-titres en deux langues : ${n} phrases en ${lang === 'en' ? 'anglais' : 'français'}. ${local ? 'Traduites sur ton ordinateur : ce petit traducteur se trompe parfois, relis-les.' : 'Relis-les avant de publier.'}`);
  setUI({ langsOpen: true });
}
let local = false;
async function translateLines(p: Project, lang: 'fr' | 'en'): Promise<number> {
  const T = await import('./engine/twoLangs'), todo = T.untranslated({ ...p, twoLangs: p.twoLangs?.lang === lang ? p.twoLangs : undefined }); if (!todo.length) return p.twoLangs?.lines.length ?? 0;
  toast(`Traduction de ${todo.length} phrases…`);
  try {
    let lines: string[] | null = null;
    try {
      const { run } = await import('./ai/orchestrator'), r = await run({ kind: 'script.translate', system: `Tu traduis des sous-titres de vidéos sur les comics vers ${lang === 'en' ? 'un anglais oral naturel' : 'un français oral naturel'}. Une ligne par phrase reçue, dans le même ordre, sans numéro ni commentaire. Garde les noms des personnages.`, prompt: todo.join('\n'), needs: ['text'], data: ['texte'] });
      lines = T.parseLines(r.answer.text, todo.length);
    } catch { /* no AI turned on for texts: the translator of this computer */ }
    local = !lines;
    if (!lines) { const { translate } = await import('./engine/translate'); lines = await translate(todo, lang, (label, k) => setUI({ busy: `${label} · ${Math.round(k * 100)} %` })); }
    const fresh = todo.map((of, i) => ({ of, text: lines![i].trim() })).filter((l) => l.text);
    if (getState().project.id !== p.id) { toast('Traduction : le projet a changé entre-temps, rien n’est posé.', 'error'); return 0; }
    update((x) => ({ ...x, twoLangs: { lang, lines: [...(x.twoLangs?.lang === lang ? x.twoLangs.lines : []), ...fresh] } }));
    return fresh.length;
  } catch (e) { toast(`Traduction impossible : ${(e as Error).message}`, 'error'); return 0; } finally { setUI({ busy: null }); }
}
/** the translation read again and corrected; the sentences said since are translated first */
export async function fixTranslation() {
  const T = await import('./engine/twoLangs'), p = getState().project; if (!p.twoLangs) return;
  if (T.untranslated(p).length) await translateLines(p, p.twoLangs.lang);
  setUI({ langsOpen: true });
}
/** the comment this video answers (engine/notices): shown at the start, or taken off when it is left empty */
export async function replyToComment() {
  const now = getState().project.reply, a = await askBoth({ title: 'Répondre à un commentaire', help: 'Colle le commentaire : il s’affiche au début de la vidéo, comme dans TikTok. Laisse vide pour l’enlever.', value: now?.text ?? '', long: true, also: { label: 'De qui (facultatif)', value: now?.who ?? '' }, ok: 'Afficher' });
  if (!a) return;
  const text = a.text.trim(), who = a.also.trim().replace(/^@+/, '@');
  update((x) => ({ ...x, reply: text ? { text, ...(who ? { who } : {}) } : undefined }));
  if (text) setUI({ playhead: 0.6, mode: 'preview' });
  toast(text ? 'Commentaire affiché pendant ta première phrase. Il est aussi dans le texte de publication.' : now ? 'Commentaire enlevé.' : 'Aucun commentaire collé.');
}
/** a warning before the end of the story is told, with the time where to come back (engine/notices) */
export async function toggleSpoiler(from?: string) {
  const N = await import('./engine/notices'), st = getState(), p = st.project;
  if (p.spoiler && !from) { update((x) => ({ ...x, spoiler: undefined })); toast('Avertissement spoiler enlevé.'); return; }
  const at = from ? layoutShots(p).find((t) => t.shot.id === from)?.start ?? 0 : st.ui.playhead, found = N.findSpoiler(p, at);
  if (!found) { toast('Avertissement spoiler : il faut une vidéo montée.', 'error'); return; }
  const spoiler = from ? { from, ...(p.spoiler?.to && p.spoiler.to !== from ? { to: p.spoiler.to } : found.spoiler.to && found.spoiler.from === from ? { to: found.spoiler.to } : {}) } : found.spoiler;
  update((x) => ({ ...x, spoiler }));
  const s = N.spoilerSpan(getState().project); if (!s) return;
  setUI({ playhead: s.s + 0.6, mode: 'preview' });
  toast(`Avertissement à ${N.mmss(s.s)}${s.end ? ', jusqu’à la fin' : ` : « reprends à ${N.mmss(Math.ceil(s.e))} »`}${found.heard && !from ? ', là où ta voix le dit' : ''}. Pour changer la fin : clic droit sur le plan où l’histoire redevient sûre.`);
}
export function endSpoilerAt(id: string) { update((x) => ({ ...x, spoiler: x.spoiler && { ...x.spoiler, to: id } })); void import('./engine/notices').then((N) => { const s = N.spoilerSpan(getState().project); toast(s && !s.end ? `« Reprends à ${N.mmss(Math.ceil(s.e))} ».` : 'Ce plan est avant le passage à cacher : choisis-en un après.', s && !s.end ? 'info' : 'error'); }); }

/** the selected panel's character, named once: Forge finds them on the other panels (a task, CLIP) */
export async function nameCharacter() {
  const st = getState(), sel = st.ui.selection;
  const shot = sel?.kind === 'shot' ? st.project.shots.find((s) => s.id === sel.id) : null;
  if (!shot?.pageId) { toast('Galerie : sélectionne d’abord une case où le personnage se voit bien.', 'error'); return; }
  const name = (await ask({ title: 'Nom du personnage', help: 'Celui qu’on voit sur cette case (ex. Rorschach).', value: shot.chars?.[0] ?? '' }))?.trim();
  if (!name) return;
  update((x) => ({ ...x, cast: [...(x.cast ?? []).filter((c) => !(c.name === name && c.pageId === shot.pageId)), { name, pageId: shot.pageId!, rect: shot.rect }], shots: x.shots.map((s) => (s.id === shot.id ? { ...s, chars: [...new Set([...(s.chars ?? []), name])] } : s)) }));
  const K = await import('./production/kinds');
  await K.runTask('cast.find', { refs: (getState().project.cast ?? []).length }, true);
  const n = (getState().project.cast ?? []).filter((c) => c.name === name).length;
  // measured: one panel 53 % of right answers, three 69 %
  toast(`${name} ajouté à la galerie${n > 1 ? ` (${n} cases)` : ''} : Forge le cherche ailleurs (file de tâches).${n < 3 ? ' Nomme-le sur 2 ou 3 cases différentes : il sera bien mieux reconnu.' : ''}`);
}

export function toggleSourceTag() {
  const on = !getState().project.sourceTag;
  update((x) => ({ ...x, sourceTag: on }));
  toast(on ? 'Source affichée sur les cases (« Watchmen #3 »).' : 'Source masquée.');
}

/** a French project in English: the script translated (names kept), a new project ready for the English voice */
export async function translateProject() {
  const p = getState().project;
  if (!p.script?.trim()) { toast('Traduction : ce projet n’a pas de script.', 'error'); return; }
  let text = '';
  try {
    const { run } = await import('./ai/orchestrator');
    const r = await run({ kind: 'script.translate', system: 'Tu traduis des scripts de vidéos YouTube et TikTok sur les comics, du français vers un anglais oral naturel (américain). Garde exactement le même nombre de phrases, les noms officiels anglais des personnages et des équipes (Le Comédien → The Comedian), le ton et les chiffres. Réponds uniquement avec le texte traduit.', prompt: p.script, needs: ['text'], data: ['texte'], size: p.script.length });
    text = r.answer.text.trim();
  } catch { /* no AI allowed or reachable: the user pastes the translation */ }
  const { openAsNewProject } = await import('./lib/studio');
  await openAsNewProject({ ...p, name: `${p.name} (EN)`, lang: 'en', script: text || p.script, subtitles: [], audio: p.audio.filter((c) => c.kind !== 'voice'), storyboard: undefined });
  toast(text ? 'Projet anglais créé : script traduit (relis-le), montage et style gardés. Enregistre ta voix au prompteur.' : 'Projet anglais créé, montage gardé. Aucune IA disponible pour traduire : colle ta traduction dans le script, puis enregistre ta voix.', text ? 'info' : 'error');
  setUI({ recordOpen: true });
}

/** a shot takes the next panel thought of for its sentence, filmed anew; the one it had goes to the end of the list */
export function otherPanel(p: Project, id: string): Project | null {
  const shot = p.shots.find((s) => s.id === id), [next, ...rest] = shot?.match?.altPanels ?? []; if (!shot?.pageId || !next) return null;
  const x = withPanel(p, id, next.pageId, next.rect);
  return { ...x, shots: x.shots.map((s) => (s.id === id ? { ...s, match: { ...shot.match!, altPanels: [...rest, { pageId: shot.pageId!, rect: panelOf(shot), why: 'case d’avant' }] }, why: `case changée à la main (${next.why})` } : s)) };
}
/** the selected shot takes its next alternative panel (the matcher's other candidates) */
export function swapAlternative() {
  const st = getState(), sel = st.ui.selection, id = sel?.kind === 'shot' ? sel.id : '', n = st.project.shots.find((s) => s.id === id)?.match?.altPanels?.length ?? 0;
  if (!otherPanel(st.project, id)) { toast('Pas d’autre case proposée pour ce plan : choisis-en une dans la planche.', 'error'); return; }
  update((p) => otherPanel(p, id) ?? p);
  toast(`Case changée (${n} autre${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''} : relance la commande pour la suivante). Ctrl+Z annule.`);
}

/** one render, checked for TikTok, YouTube Shorts and Instagram Reels, with the publication kit of each */
export async function deliverAll() {
  const p = getState().project;
  const K = await import('./production/kinds');
  await K.deliver({ name: `${(p.name || 'video').replace(/[\\/:*?"<>|]/g, '_')}.mp4`, quality: 'high', fps: 30, burn: true, platforms: ['tiktok', 'shorts', 'reels'] });
  toast('Export lancé pour TikTok, Shorts et Reels (file de tâches) : la vidéo et les 3 kits de publication arrivent dans « exports ».');
}

/** this video worked: its settings (look, rhythm, captions, sound, language) start every new project */
export async function markBest() {
  const { templateFrom } = await import('./lib/workspace');
  try { localStorage.setItem('forge.bestTemplate', JSON.stringify(templateFrom(getState().project))); } catch { toast('Réglages non gardés : stockage du navigateur bloqué.', 'error'); return; }
  toast('Vidéo marquée « réussie » : ses réglages (style, rythme, sous-titres, son, langue) serviront aux nouveaux projets.');
}
export function bestSettings(): Partial<Project> | null {
  try { return JSON.parse(localStorage.getItem('forge.bestTemplate') ?? 'null'); } catch { return null; }
}

/** 7. the weakest moments of the edit, one after the other (playhead on each, what to fix said) */
let weakAt = 0;
export async function nextWeakMoment() {
  const { checkProject } = await import('./engine/qc');
  const p = getState().project;
  const list = checkProject(p).filter((i) => i.at != null).sort((a, b) => (a.level === b.level ? a.at! - b.at! : a.level === 'error' ? -1 : 1)).slice(0, 5);
  if (!list.length) { toast('Aucun moment faible repéré : la vidéo tient d’un bout à l’autre.'); return; }
  const i = weakAt++ % list.length;
  setUI({ playhead: list[i].at!, mode: 'preview' });
  toast(`Moment faible ${i + 1}/${list.length} (${list[i].at!.toFixed(1)} s) : ${list[i].text}${list[i].fix ? ` — correction possible : « ${list[i].fix!.label} » (revue qualité)` : ''}`);
}

/** 10. the edit's numbers, saved at each export, compared with the channel's previous videos */
function editStats(p: Project) {
  const timed = layoutShots(p);
  const dur = timed.reduce((m, t) => Math.max(m, t.end), 0);
  const pics = timed.filter((t) => t.shot.pageId);
  const voiced = p.subtitles.reduce((a, s) => a + Math.max(0, s.e - s.s), 0);
  return { at: new Date().toISOString(), name: p.name, duration: +dur.toFixed(1), shots: timed.length, perShot: pics.length ? +(dur / pics.length).toFixed(2) : 0, cutsPerMin: dur ? +((timed.length / dur) * 60).toFixed(1) : 0, voice: dur ? Math.round((voiced / dur) * 100) : 0 };
}
export function saveStats(p: Project) {
  // what became of each automatic decision, once the video is finished (engine/taste)
  void import('./engine/taste').then((t) => t.noteChoices(p));
  // and what this video looks like, so that the next one is different
  void import('./lib/identity').then((t) => t.noteVideo(p));
  // the panels it has shown, so that another video shows others (engine/seenPanels)
  void import('./lib/seenPanels').then((t) => t.notePanels(p));
  void import('./engine/trust').then((t) => t.noteTrust(p));
  // for how long its own choice of picture was the right one, video after video (engine/exam)
  void import('./engine/exam').then((t) => t.notePaper(p));
  try { const all = JSON.parse(localStorage.getItem('forge.stats') ?? '[]'); all.push(editStats(p)); localStorage.setItem('forge.stats', JSON.stringify(all.slice(-50))); } catch { /* storage blocked */ }
}
export function showStats() {
  const now = editStats(getState().project);
  let prev: ReturnType<typeof editStats>[] = [];
  try { prev = JSON.parse(localStorage.getItem('forge.stats') ?? '[]'); } catch { /* none */ }
  const avg = (k: 'perShot' | 'cutsPerMin' | 'voice') => (prev.length ? prev.reduce((a, s) => a + s[k], 0) / prev.length : null);
  const cmp = (k: 'perShot' | 'cutsPerMin' | 'voice', unit: string) => { const a = avg(k); return `${now[k]}${unit}${a != null ? ` (moyenne de tes ${prev.length} vidéos : ${a.toFixed(1)}${unit})` : ''}`; };
  toast(`Cette vidéo : ${now.duration} s · une image toutes les ${cmp('perShot', ' s')} · ${cmp('cutsPerMin', ' coupes/min')} · voix sur ${cmp('voice', ' %')}.`);
}

/* ---------------------------------------------------------------- the speaker's own voice */
/**
 * measures the voice of the project's takes (up to 40 s of them), keeps the correction for the
 * project and for the channel (every later take starts with it); undoable
 */
export async function measureMyVoice(): Promise<string | null> {
  const p = getState().project;
  const clips = p.audio.filter((a) => a.kind === 'voice').slice(0, 12);
  if (!clips.length) { toast('Enregistre d’abord ta voix : la mesure se fait sur une vraie prise.', 'error'); return null; }
  const { ensureMedia, getAudio } = await import('./engine/media');
  const parts: Float32Array[] = [];
  let sr = 48000, total = 0;
  for (const c of clips) {
    await ensureMedia(c.mediaId, 'audio').catch(() => null);
    const buf = getAudio(c.mediaId); if (!buf) continue;
    sr = buf.sampleRate;
    const a = Math.floor(c.offset * sr), b = Math.min(buf.length, Math.floor((c.offset + c.duration) * sr));
    if (b > a) { parts.push(buf.getChannelData(0).slice(a, b)); total += b - a; }
    if (total > sr * 40) break;
  }
  const x = new Float32Array(total); let k = 0; for (const q of parts) { x.set(q, k); k += q.length; }
  const { matchVoice, describeEq } = await import('./engine/voiceMatch');
  const m = matchVoice(x, sr);
  if (!m) { toast('Pas assez de voix pour mesurer (il faut au moins quelques phrases).', 'error'); return null; }
  update((y) => ({ ...y, mix: { voiceClean: true, target: -14, ...(y.mix ?? {}), voice: 'radio', voiceEq: m.eq } }));
  const { setChannel } = await import('./lib/channel');
  setChannel({ voiceEq: m.eq });
  const d = describeEq(m.eq);
  toast(`Voix mesurée : ${d}. Gardé pour tes prochaines prises ; Ctrl+Z annule.`);
  return d;
}

/**
 * Every page still in the edit is checked once more before it is used: the ones in the middle of an issue (an ad in
 * prose, a letters page) are not suspected at import. The reading is kept: the matching uses it right after.
 * A kind chosen by hand or given by the archive is never changed.
 */
export async function skipNonComics(onProgress?: (i: number, n: number) => void): Promise<string[]> {
  const { readLines } = await import('./engine/paddleOcr');
  const { notComics, pageStats } = await import('./engine/classify');
  const pages = getState().project.pages.filter((g) => !g.skip && !(g.strip && (g.srcIndex ?? 0) < (g.srcCount ?? 1) - 2) && g.kind !== 'cover' && g.kindWhy !== 'choisi à la main' && g.kindWhy !== 'ComicInfo.xml');
  const found = new Map<string, { kind: PageKind; why: string }>();
  for (const [i, g] of pages.entries()) {
    onProgress?.(i, pages.length);
    const a = getImage(g.mediaId);
    const lines = a && await readLines(g.mediaId, a.img, a.width, a.height).catch(() => null);
    if (!a || !lines) continue;
    const x = notComics(lines, a.width, a.height, pageStats(a.img, a.width, a.height).flat, g.bubbles ?? -1);
    if (x) found.set(g.id, x);
  }
  if (found.size) update((p) => ({ ...p, pages: p.pages.map((g) => { const x = found.get(g.id); return x ? { ...g, kind: x.kind, kindWhy: x.why, skip: true } : g; }) }));
  return pages.filter((g) => found.has(g.id)).map((g) => g.name);
}

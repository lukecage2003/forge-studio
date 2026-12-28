import { aloneRect, aloneView, isAlone, trimmed } from './alone';
import { plainLift, wayTo } from './cases';
import { arrivesAt, boardAt, boardFloor, CLASH, COUNT, countAt, HEAVY, isBoard, sinceHit, splitAt2, splitTime, TRAVEL, WALL_TIME, wallCards, wallZoom, type Card } from './mix';
import { drawMosaic, MOSAIC } from './mosaic';
import { drawColourless, drawGlass, drawHeart, drawLife, drawQuestion, drawSameFace, drawShadow, drawSlant, drawTear, drawThroughEye, drawTide, drawTorch, drawVote, drawWet, eyeOf, glassOver, pulseAt } from './spectacle';
import { drawCorridor, drawDominos, drawPopup, drawSaga } from './stage3d';
import { backAt, loopsBack } from './loop';
import { memoryAt, RECALL_TIME } from './recall';
import { cameraTime, COLOUR_TIME, DROP_HIT, FIGURE, isBreaking, keptBy, leapOf, REVEAL_TIME, SAGA_TIME, stillness, stopOf, tideAt, TITLE_TIME, wordPlace, type Edge, type Figure, type Leap } from './moments';
import { drawAir, drawClash, drawCracks, drawDrop, drawFigure, drawInk, drawShards, drawSolidWord, drawTitle, drawTrail, drawWord, edgeOf, featherEdge, figureIn, jolt, leapTime, noiseTime, ONE, wordBox } from './momentsDraw';
import { OPENING } from './alternate';
import { GRAND_TIME } from './grand';
import { coverFor, drawCover } from './coverShot';
import { chunkAt, chunksOf, drawSimple } from './simpleSubs';
import { holdTable, lookOf } from './attention';
import { loadLetters } from './glyphs';
import { drawLiving, HAND_TURN, heroFont, groupAt, groupsOf, layGroup, type Block, type Group } from './livingSubs';
import { badgeSpot, busyIn, detailOf, passagesOf, placeCaptions, type CapItem, type Detail, type Hazard, type Spot as CapSpot } from './capPlace';
import { DIAGRAM_3D, FORMATS, type Caption, type Diagram, type FxItem, type Grade, type Layout, type Marked, type Page, type Project, type Rect, type Shot, type Subtitle, type CutoutPlan } from '../types';
import { toneFilter } from './color';
import { drawOverlays, otherHalf, splitAt, type OverlayVideoSource } from './overlays';
import { balloonTimes } from './polish';
/** split screen draws the main track through a second renderer: never recursively */
let splitDepth = 0;
import { personMask } from './segment';
import { faceAt } from './faces';
import { layersFor, softOf, type Layers } from './layers';
import { pinsOf, reliefAt } from './relief';
import { aliveFor, drawAlive, drawGrand } from './aliveShot';
import { drawWake, sleepers, wakings, type Waking } from './wake';
import { deepFor, drawDeep, orbit } from './deep';
import { emphasisAt } from './emphasis';
import { brandOf, drawChapter, drawEndScreen, drawIntro, groundOf } from './brand';
import { CARD, cutToCard, drawGround } from './ground';
import { edgeShade, groundAt } from './groundLight';
import { BLUE, shadeAt, shadesOf, type Shades } from './shades';
import { langOf, tr } from './lang';
import { sourceLabel } from './channelPro';
import { clamp, easeInOutCubic, easeInOutSine, easeOutBack, easeOutCubic, lerp } from '../lib/util';
import { getImage, notifyMedia } from './media';
import { sharpest } from './upscale';
import { hashSeed, rng } from './rng';
import { TRANSITION, tp } from './effects';
import { EASE, spring } from './motion';
import { evalPath } from './camerapath';
import { cachedLines } from './paddleOcr';
import { lightOn, litAt, readingFor, type Lit, type ReadWord } from './readAlong';
import { marksFor } from './pointing';
import { drawMark, roomOf } from './handMarks';
import { drawLetterBox, layoutPhrase, phraseAt, phrasesOf, pickSpot, spotRect, stressWords, type Phrase, type Spot } from './lettering';
import { arrowHead, balloon, benDay, boil, bowPath, brush, caption, feltCircle, inkBox, inkFor, INK, LETTER, PAPER_CARD, CAPTION, paperBackground, PAPER, panelFrame, paperTexture, TITLE } from './ink';
import { drawGlTransition, sharpenFrame } from './gl';
import { draw3D, itemValues } from './scene3d';
import { COMIC_TIME, drawComic } from './comic3d';
import { nebula } from './planet';
import { mix } from './viz/tokens';
import { drawGrading } from './grading';
import { drawCine } from './cine';
import { drawsVisual, drawVisual, ensureViz, vizReady } from './viz';
import type { Picture, TextLog } from './viz/kit';
import { shadeAtName } from './heroShade';
import { keyToken, keywordsOf } from './scriptIntel';

const keyCache = new WeakMap<object, Set<string>>();
/** keywords of the subtitles, computed once per subtitle list */
function subtitleKeys(p: Project): Set<string> {
  let k = keyCache.get(p.subtitles);
  if (!k) { k = keywordsOf(p.subtitles.map((s) => s.text), p.shots.flatMap((s) => s.chars ?? [])); keyCache.set(p.subtitles, k); }
  return k;
}
import { laidOut, overlayMode, segmentsOf, shotAt, type TimedShot } from './timeline';
import { secondFor, secondLines } from './twoLangs';
import { drawNotice, layNotice, noticesOf, placeNotice, type Notice } from './notices';
import { toSource, type Seg } from './speech';

type Ctx = CanvasRenderingContext2D;
interface View { cx: number; cy: number; vw: number } // view rect in page px, aspect = box aspect
interface Box { x: number; y: number; w: number; h: number }

const FONT_STACK = {
  anton: '"Anton", Impact, sans-serif',
  bangers: '"Bangers", "Comic Sans MS", cursive',
  inter: '"Inter Variable", Inter, system-ui, sans-serif',
  grotesk: '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif',
};

/** the type of the subtitles, first name only (the strong words, in the « vivant » mode) */
export function subtitleFont(p: Project): string {
  const st = p.subtitleStyle, f = st.mode === 'vivant' ? heroFont(st.type ?? 'affiche', 80).replace(/^.*?px /, '') : st.mode === 'simple' ? FONT_STACK.inter : st.mode === 'lettreur' ? '"Comic Neue"' : (PRESET[st.preset] ?? PRESET.tiktok).font;
  return f.split(',')[0].trim();
}
/** the parts of the fonts that hold the rare letters of this project (« Ō », « Š », Cyrillic): without it a name changes type for a few frames */
export const loadRare = (p: Project) => loadLetters(p, [...Object.values(FONT_STACK), '"Comic Neue"', '"Newsreader Variable"'].map((f) => `700 80px ${f}`));

export async function loadFonts() {
  await Promise.all([
    // the serif of the « Roman » subtitles
    import('./viz/fonts').then(() => document.fonts.load('italic 600 80px "Newsreader Variable"')),
    // the user's own handwriting, when there is one in this browser
    import('./myHand').then((m) => m.loadHand()),
    document.fonts.load(`80px ${FONT_STACK.anton}`),
    document.fonts.load(`80px ${FONT_STACK.bangers}`),
    document.fonts.load(`700 80px ${FONT_STACK.inter}`),
    document.fonts.load(`800 80px ${FONT_STACK.inter}`),
    document.fonts.load(`700 80px ${FONT_STACK.grotesk}`),
    document.fonts.load(`700 80px "Comic Neue"`),
    document.fonts.load(`italic 700 80px "Comic Neue"`),
  ]).catch(() => {});
}

/** Provides the face-cam frame for a given source time. */
type FaceSource = (src: number) => CanvasImageSource | null;

/* ---------------------------------------------------------------- camera */

/** balloons far enough apart inside the panel for the camera to travel between them */
export function readable(shot: Shot) {
  const b = shot.balloons;
  if (!b || b.length < 2) return false;
  const cx = b.map((r) => r.x + r.w / 2), cy = b.map((r) => r.y + r.h / 2);
  const spread = Math.max((Math.max(...cx) - Math.min(...cx)) / shot.rect.w, (Math.max(...cy) - Math.min(...cy)) / shot.rect.h);
  return spread >= 0.3;
}

export function resolveMotion(shot: Shot, aspect: number, rtl: boolean) {
  if (shot.path?.length) return { motion: shot.motion, framing: 'fit' as const };
  const ratio = shot.rect.w / shot.rect.h / aspect;
  // a panel much longer than the frame (a strip in a tall video, a column in a wide one), with a move the
  // auto edit chose: framed big and travelled along its long side; a thin strip in a blurred frame, or a
  // pan across its short side, is never the result. A move set by hand is kept as it is.
  const autoMove = !!shot.auto && shot.auto.motion === shot.motion;
  if (autoMove && !shot.keepFrame && (ratio > 1.35 || ratio < 1 / 1.35) && (['zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'pan-up', 'pan-down', 'static'].includes(shot.motion) || (shot.motion === 'read' && !readable(shot)))) {
    if (shot.motion === 'static') return { motion: 'static' as const, framing: 'fill' as const };
    if (ratio > 1.35) return { motion: shot.motion === 'pan-left' || (rtl && shot.motion !== 'pan-right') ? 'pan-left' as const : 'pan-right' as const, framing: 'fill' as const };
    return { motion: shot.motion === 'pan-up' ? 'pan-up' as const : 'pan-down' as const, framing: 'fill' as const };
  }
  const long = ratio > 1.35 || ratio < 1 / 1.35;
  // exploring a long panel starts and ends framed big too (never on the thin whole strip)
  if (shot.motion === 'tour') return { motion: 'tour' as const, framing: long && autoMove ? 'fill' as const : 'fit' as const };
  if (shot.motion === 'read') return readable(shot) ? { motion: 'read' as const, framing: 'fill' as const } : { motion: 'zoom-in' as const, framing: shot.framing };
  if (shot.motion !== 'auto') return { motion: shot.motion, framing: shot.framing };
  if (readable(shot)) return { motion: 'read' as const, framing: 'fill' as const };
  if (ratio > 1.35) return { motion: rtl ? 'pan-left' : 'pan-right', framing: 'fill' as const };
  if (ratio < 1 / 1.35) return { motion: 'pan-down' as const, framing: 'fill' as const };
  return { motion: 'zoom-in' as const, framing: shot.framing };
}

/**
 * the widest view still sharp: the export's frame width (1080 in a tall frame, 1920 in a wide one) over
 * 1.8 — comic line art enlarged up to ~1.8× its scan stays clean, beyond that it turns soft
 */
const sharpVw = (aspect: number) => (aspect < 1 ? 1080 : 1920) / 1.8;
function baseView(r: Rect, aspect: number, framing: 'fit' | 'fill', pad = 1.08, camera = false): View {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  // a box filled exactly (diagram thumbnails, backgrounds): plain cover
  if (framing === 'fill' && !camera) return { cx, cy, vw: Math.min(r.w, r.h * aspect) };
  if (framing === 'fill') {
    // fill the frame with the panel, but never show less than half of it nor blow it up past « sharp »
    const fill = Math.min(r.w, r.h * aspect);
    const longW = r.w / r.h > aspect; // panel wider than the frame: its width is the long side
    const vw = longW ? Math.min(r.w, Math.max(fill, r.w * 0.5, sharpVw(aspect))) : Math.min(r.w, Math.max(fill, r.h * 0.5 * aspect, sharpVw(aspect)));
    return { cx, cy, vw };
  }
  return { cx, cy, vw: Math.max(r.w * pad, r.h * pad * aspect) };
}

/** keep a view on the page (same zoom): clamped inside it, or centred on the axis where the page is smaller than the view */
export function onPage(v: View, pw: number, ph: number, aspect: number): View {
  const vh = v.vw / aspect;
  const cx = pw > v.vw ? clamp(v.cx, v.vw / 2, pw - v.vw / 2) : pw / 2;
  const cy = ph > vh ? clamp(v.cy, vh / 2, ph - vh / 2) : ph / 2;
  return cx === v.cx && cy === v.cy ? v : { ...v, cx, cy };
}

/**
 * Cut-out panels (Encyclopédie, the user's choice of 18/12): where each panel of a plan goes on the screen.
 * 'seule'/'page': the panel (or page) alone, covering the whole frame (cropped at the sides if needed).
 * 'pile': rows of panels (side by side in a row, justified to the width) stacked edge to edge with thin gutters,
 * scaled to fill the height (0.78..1.35: a little cropped at the sides rather than an empty band).
 * Never a blurred or dark background, never a travel across the page.
 */
/** a subtitle word without punctuation (TikTok style): « MEURT. » → MEURT ; inner apostrophes and hyphens stay */
export function bareWord(w: string): string {
  return w.replace(/[«»"“”„.,;:!?…()[\]]/g, '').replace(/^[-–—']+|[-–—]+$/g, '').trim();
}
const bareMemo = new WeakMap<Subtitle[], Subtitle[]>();
/** the subtitles as shown when punctuation is off: empty words (a lone « ») dropped, times kept */
export function bareSubtitles(list: Subtitle[]): Subtitle[] {
  let out = bareMemo.get(list);
  if (!out) {
    out = list.map((s, i) => {
      const words = s.words.map((w) => ({ ...w, w: bareWord(w.w) })).filter((w) => w.w);
      // the full stop goes, not the end of the sentence: the next words still start a group of their own
      return { ...s, ...(i && /[.!?…:;]["”’)»\s]*$/.test(list[i - 1].text) ? { cut: true } : {}), words, text: words.length ? words.map((w) => w.w).join(' ') : bareWord(s.text) };
    });
    bareMemo.set(list, out);
  }
  return out;
}

export function cutoutBoxes(plan: CutoutPlan, pw: number, ph: number, W: number, H: number) {
  const px = (c: number[]) => ({ x: c[0] * pw, y: c[1] * ph, w: c[2] * pw, h: c[3] * ph });
  if (plan.kind !== 'pile') {
    const r = px(plan.rows[0][0]), sc = Math.max(W / r.w, H / r.h), sw = W / sc, sh = H / sc;
    return [{ src: { x: r.x + (r.w - sw) / 2, y: r.y + (r.h - sh) / 2, w: sw, h: sh }, dst: { x: 0, y: 0, w: W, h: H }, row: 0 }];
  }
  const gap = Math.round(Math.min(W, H) * 0.014);
  const rows = plan.rows.map((row) => {
    const cs = row.map(px), a = cs.reduce((t, c) => t + c.w / c.h, 0);
    return { cs, h: (W - gap * (cs.length - 1)) / a };
  });
  const T = rows.reduce((t, r) => t + r.h, 0) + gap * (rows.length - 1);
  const k = clamp(H / T, 0.78, plan.whole ? 1 : 1.35);
  const out: { src: Rect; dst: Rect; row: number }[] = [];
  let y = (H - T * k) / 2;
  rows.forEach((r, ri) => {
    let x = (W - W * k) / 2;
    for (const c of r.cs) {
      const w = r.h * k * c.w / c.h;
      out.push({ src: c, dst: { x, y, w, h: r.h * k }, row: ri });
      x += w + gap * k;
    }
    y += r.h * k + gap * k;
  });
  return out;
}

function drawCutout(ctx: Ctx, project: Project, shot: Shot, W: number, H: number, local: number, p: number) {
  const page = project.pages.find((x) => x.id === shot.pageId);
  const asset = page && getImage(page.mediaId);
  ctx.fillStyle = project.bgColor || '#0b0b0d';
  ctx.fillRect(0, 0, W, H);
  if (!asset || !shot.cutout) return;
  const art = sharpest(page, asset);
  const boxes = cutoutBoxes(shot.cutout, asset.width, asset.height, W, H);
  // the camera (the model videos hold their images, but they live): a pile opens on the whole stack and moves
  // slowly to the row the voice talks about; when the shot before showed the same stack, it starts where that one
  // ended (one continuous move from panel to panel, no cut). A panel alone or a page: a slow 10 % push.
  const same = (s?: Shot) => !!s && s.pageId === shot.pageId && !!s.cutout && JSON.stringify(s.cutout.rows) === JSON.stringify(shot.cutout!.rows);
  const i = project.shots.indexOf(shot), prev = i > 0 ? project.shots[i - 1] : undefined;
  const first = !same(prev);
  // where the camera ends: the row (pile) or the panel / bubble (whole page) the voice talks about
  const viewOf = (plan: CutoutPlan) => {
    const whole = { z: 1, cx: W / 2, cy: H / 2 };
    let r: Rect | null = null;
    if (plan.kind === 'pile' && plan.focus !== undefined) {
      const bs = boxes.filter((b) => b.row === plan.focus);
      if (bs.length) {
        const y0 = Math.min(...bs.map((b) => b.dst.y)), y1 = Math.max(...bs.map((b) => b.dst.y + b.dst.h));
        r = { x: 0, y: y0, w: W, h: y1 - y0 };
      }
    }
    if (plan.box) {
      // the panel or the bubbles the voice talks about, in the panel of the plan that holds them
      const bx = plan.box[0] * asset.width, by = plan.box[1] * asset.height, bw = plan.box[2] * asset.width, bh = plan.box[3] * asset.height;
      const b = boxes.find((q) => bx + bw / 2 >= q.src.x && bx + bw / 2 <= q.src.x + q.src.w && by + bh / 2 >= q.src.y && by + bh / 2 <= q.src.y + q.src.h);
      if (b) {
        const sx = b.dst.w / b.src.w, sy = b.dst.h / b.src.h;
        r = { x: b.dst.x + (bx - b.src.x) * sx, y: b.dst.y + (by - b.src.y) * sy, w: bw * sx, h: bh * sy };
      }
    }
    if (!r) return whole;
    // at most 1.22 on a stack (the bubbles at the sides stay in), 1.5 on a page (beyond, the art turns blurry)
    const z = clamp(Math.min((W * 0.92) / Math.max(1, r.w), (H * 0.8) / Math.max(1, r.h)), 1.06, plan.kind === 'pile' && !plan.box ? 1.22 : 1.5);
    return { z, cx: clamp(r.x + r.w / 2, W / 2 / z, W - W / 2 / z), cy: clamp(r.y + r.h / 2, H / 2 / z, H - H / 2 / z) };
  };
  const aimed = (c: CutoutPlan) => c.focus !== undefined || !!c.box;
  const end = viewOf(shot.cutout);
  const start = !first && aimed(prev!.cutout!) ? viewOf(prev!.cutout!) : { z: 1, cx: W / 2, cy: H / 2 };
  const e = easeInOutSine(clamp(local / Math.max(0.6, shot.duration * 0.85), 0, 1));
  let z = lerp(start.z, end.z, e), cx = lerp(start.cx, end.cx, e), cy = lerp(start.cy, end.cy, e);
  if (!aimed(shot.cutout)) {
    // one slow push over the whole time the image stays (held over several shots: no jump)
    const key = JSON.stringify(shot.cutout);
    let before = 0, after = 0;
    for (let j = i - 1; j >= 0 && project.shots[j].pageId === shot.pageId && JSON.stringify(project.shots[j].cutout) === key; j--) before += project.shots[j].duration;
    for (let j = i + 1; j < project.shots.length && project.shots[j].pageId === shot.pageId && JSON.stringify(project.shots[j].cutout) === key; j++) after += project.shots[j].duration;
    const u = clamp((before + local) / Math.max(0.01, before + shot.duration + after), 0, 1);
    z = shot.motion === 'zoom-out' ? 1.1 - 0.1 * u : 1 + 0.1 * u; cx = W / 2; cy = H / 2;
  }
  void p;
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cx, -cy);
  ctx.imageSmoothingQuality = SMOOTH;
  // a stack whose panels arrive one after another: the rows not shown yet stay dark; the one that just arrived
  // slides in from the right in 0.35 s (the shot before, on the same stack, showed up to prevUp)
  // beats: the new rows arrive one after another while the voice speaks (from nothing on a new stack);
  // slam (the opening): each one lands with a shock, scaled down from 125 %, a white flash and a shake
  const plan = shot.cutout, beats = plan.beats?.length ? plan.beats : null;
  const up = plan.kind === 'pile' ? (plan.upto ?? Infinity) : 0;
  const prevUp = first ? (plan.from ?? (beats || plan.slam ? -1 : Infinity)) : (prev!.cutout!.upto ?? Infinity);
  const arriveOf = (row: number) => (row > prevUp && beats ? beats[clamp(row - prevUp - 1, 0, beats.length - 1)] * shot.duration : 0);
  let lastArrive = -1;
  for (const b of boxes) if (b.row <= up && b.row > prevUp && arriveOf(b.row) <= local) lastArrive = Math.max(lastArrive, arriveOf(b.row));
  if (plan.slam && lastArrive >= 0) {
    const a = Math.min(W, H) * 0.018 * Math.exp(-(local - lastArrive) * 9);
    ctx.translate(a * Math.sin(local * 61), a * Math.cos(local * 47));
  }
  // the rows still to come are not a black hole: the whole stack is there, dimmed, and each row lights up when
  // the voice reaches it (no empty half-screen while the panels arrive)
  const DIM = 0.16;
  for (const b of boxes) {
    const fresh = b.row > prevUp, at = arriveOf(b.row);
    if (b.row > up || (fresh && local < at)) {
      ctx.globalAlpha = DIM;
      ctx.drawImage(art.img, b.src.x * art.k, b.src.y * art.k, b.src.w * art.k, b.src.h * art.k, b.dst.x, b.dst.y, b.dst.w, b.dst.h);
      continue;
    }
    if (fresh) {
      // the dimmed row stays under the one landing on it
      ctx.globalAlpha = DIM;
      ctx.drawImage(art.img, b.src.x * art.k, b.src.y * art.k, b.src.w * art.k, b.src.h * art.k, b.dst.x, b.dst.y, b.dst.w, b.dst.h);
    }
    const ea = fresh ? 1 - (1 - clamp((local - at) / (plan.slam ? 0.22 : 0.35), 0, 1)) ** 3 : 1;
    ctx.globalAlpha = ea;
    if (fresh && plan.slam) {
      const s = 1 + 0.25 * (1 - ea), cx0 = b.dst.x + b.dst.w / 2, cy0 = b.dst.y + b.dst.h / 2;
      ctx.drawImage(art.img, b.src.x * art.k, b.src.y * art.k, b.src.w * art.k, b.src.h * art.k, cx0 - b.dst.w * s / 2, cy0 - b.dst.h * s / 2, b.dst.w * s, b.dst.h * s);
      ctx.globalAlpha = 0.75 * (1 - ea);
      ctx.fillStyle = '#fff';
      ctx.fillRect(b.dst.x, b.dst.y, b.dst.w, b.dst.h);
    } else {
      ctx.drawImage(art.img, b.src.x * art.k, b.src.y * art.k, b.src.w * art.k, b.src.h * art.k, b.dst.x + (fresh ? (1 - ea) * W * 0.3 : 0), b.dst.y, b.dst.w, b.dst.h);
    }
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

/** the view a full-frame shot really shows: its camera, kept on its page (what the renderer draws) */
/** never more than 1.6 screen pixels per page pixel: beyond, the comic art turns blurry */
export const MAX_UPSCALE = 1.6;
/** a staged shot (engine/staging) may go closer: a short, moving view of a printed page stays pleasant up to here */
export const STAGE_UPSCALE = 2.2;
/** a page drawn twice as large (engine/upscale) has the pixels for a closer view. Only for a panel cut out whose camera path asks for it: enlarging the pages never reframes an edit already made */
export const FINE_CLOSER = 1.4;
export function fullView(project: Project, shot: Shot, p: number, aspect: number): View {
  const rtl = project.readingOrder === 'rtl';
  let v = cameraAt(shot, p, aspect, rtl);
  if (isAlone(project, shot)) {
    const widest = Math.max(...[0, 0.25, 0.5, 0.75, 1].map((q) => cameraAt(shot, q, aspect, rtl).vw));
    return aloneView(v, aloneRect(project, shot), aspect, (FORMATS[project.format]?.w ?? 1080) / MAX_UPSCALE, widest, shot.focus);
  }
  const pg = shot.pageId ? project.pages.find((x) => x.id === shot.pageId) : null;
  const outW = FORMATS[project.format]?.w ?? 1080;
  // …but never wider than the whole panel (a low-resolution page shows its panel entire, not a tiny panel in its page)
  const r = shot.rect, fitVw = Math.max(r.w, r.h * aspect) * 1.08;
  const minVw = Math.min(outW / ((shot.stage ? STAGE_UPSCALE : MAX_UPSCALE) * (pg?.fine && shot.stage?.plain && shot.path?.length ? pg.closer ?? FINE_CLOSER : 1)), fitVw, pg?.width ? Math.max(pg.width, pg.height * aspect) : Infinity);
  // a panel on the whole screen has its own limit (engine/alternate): wider than its path, what surrounds it would be seen
  if (v.vw < minVw && !shot.stage?.mix?.screen) v = { ...v, vw: minVw };
  // cut out on a plain ground: the page does not bound it, and on a vertical video it sits a little high, over its subtitles
  if (shot.stage?.plain) {
    const cy = v.cy + (aspect < 1 && !shot.stage.mix?.screen ? (v.vw / aspect) * plainLift((r.h * aspect) / v.vw) : 0);
    if (project.background !== 'chaine') return { ...v, cy };
    // on the channel's ground the same picture is laid as a card, a little smaller, so that the ground is seen
    return { cx: v.cx, cy, vw: v.vw / cardOf(shot, p) };
  }
  return pg?.width && pg.height ? onPage(v, pg.width, pg.height, aspect) : v;
}

export function cameraAt(shot: Shot, p: number, aspect: number, rtl: boolean, r: Rect = shot.rect): View {
  // a camera path (comic camera engine or the user's preset) drives everything
  if (shot.path?.length && r === shot.rect) return evalPath(shot.path, cameraTime(shot, p));
  const { motion, framing } = resolveMotion({ ...shot, rect: r }, aspect, rtl);
  const v = baseView(r, aspect, framing, 1.08, true);
  const vh = v.vw / aspect;
  const k = shot.intensity;
  // cut on motion: the camera never fully stops at a cut (part linear, part eased),
  // so consecutive shots flow instead of start-stop-start
  const pc = clamp(p, 0, 1);
  // « dérive » (shot.linear) : vitesse constante, comme les chaînes comics ; sinon part linéaire, part adoucie
  const e = shot.linear ? pc : 0.4 * pc + 0.6 * easeInOutSine(pc);
  // dérive : environ 4 % de largeur d'écran par seconde, jamais toute la case d'un coup
  const drift = (span: number, size: number) => Math.min(span > 1 ? span / 2 : size * 0.06 * k, size * 0.02 * Math.max(1, shot.duration));
  switch (motion) {
    case 'zoom-in':
    case 'zoom-out': {
      // aim at the point of interest (faces, action) rather than the geometric centre
      const f = shot.focus && r === shot.rect ? shot.focus : { x: 0.5, y: 0.5 };
      const fx = r.x + f.x * r.w, fy = r.y + f.y * r.h;
      const a = motion === 'zoom-in' ? e : 1 - e;
      const vw = v.vw * lerp(1, 1 - 0.24 * k, a);
      return { cx: lerp(v.cx, fx, a * 0.75), cy: lerp(v.cy, fy, a * 0.75), vw };
    }
    case 'pan-left':
    case 'pan-right': {
      // a very wide panel in a tall frame: show at least half of it, never a blurry close-up
      if (framing === 'fill') v.vw = Math.min(r.w, Math.max(v.vw, r.w * 0.5));
      const span = r.w - v.vw;
      const range = shot.linear ? drift(span, v.vw) : span > 1 ? span / 2 : v.vw * 0.06 * k;
      const d = motion === 'pan-right' ? lerp(-range, range, e) : lerp(range, -range, e);
      return { ...v, cx: v.cx + d };
    }
    case 'pan-up':
    case 'pan-down': {
      const span = r.h - vh;
      const range = shot.linear ? drift(span, vh) : span > 1 ? span / 2 : vh * 0.06 * k;
      const d = motion === 'pan-down' ? lerp(-range, range, e) : lerp(range, -range, e);
      return { ...v, cy: v.cy + d };
    }
    case 'tour': {
      // wide → push to the first point of interest → pan to the second → back to wide
      const pts = (shot.balloons?.length ? shot.balloons.map((q) => ({ x: q.x + q.w / 2, y: q.y + q.h / 2 }))
        : [shot.focus ? { x: r.x + shot.focus.x * r.w, y: r.y + shot.focus.y * r.h } : { x: r.x + r.w * 0.35, y: r.y + r.h * 0.35 }, { x: r.x + r.w * 0.68, y: r.y + r.h * 0.65 }]);
      const A = pts[0], B = pts.length > 1 ? pts[pts.length - 1] : null;
      const close = Math.max(v.vw * lerp(0.62, 0.48, k), Math.min(r.w, r.h * aspect) * 0.45);
      const ch = close / aspect;
      const fit = (x: number, y: number) => ({
        cx: r.w > close ? clamp(x, r.x + close / 2, r.x + r.w - close / 2) : r.x + r.w / 2,
        cy: r.h > ch ? clamp(y, r.y + ch / 2, r.y + r.h - ch / 2) : r.y + r.h / 2,
      });
      const wide = { cx: v.cx, cy: v.cy, vw: v.vw };
      const a = { ...fit(A.x, A.y), vw: close }, b = B ? { ...fit(B.x, B.y), vw: close } : a;
      const keys: [number, View][] = B ? [[0, wide], [0.14, wide], [0.34, a], [0.5, a], [0.66, b], [0.78, b], [1, wide]] : [[0, wide], [0.18, wide], [0.45, a], [0.75, a], [1, wide]];
      const q = clamp(p, 0, 1);
      let i = 0;
      while (i < keys.length - 2 && q > keys[i + 1][0]) i++;
      const [t0, v0] = keys[i], [t1, v1] = keys[i + 1];
      const m = easeInOutCubic(clamp((q - t0) / Math.max(1e-6, t1 - t0), 0, 1));
      return { cx: lerp(v0.cx, v1.cx, m), cy: lerp(v0.cy, v1.cy, m), vw: lerp(v0.vw, v1.vw, m) };
    }
    case 'read': {
      // the eye goes balloon to balloon: hold on each, then a smooth move to the next
      const b = shot.balloons ?? [];
      // close enough to read, never so close that a balloon is cut
      const need = Math.max(...b.map((q) => Math.max(q.w * 1.25, q.h * 1.3 * aspect)));
      const vw = Math.min(Math.max(v.vw * lerp(1, 0.84, k), need, r.w * 0.45), Math.max(v.vw, r.w)), h2 = vw / aspect;
      const fit = (x: number, y: number) => ({
        cx: r.w > vw ? clamp(x, r.x + vw / 2, r.x + r.w - vw / 2) : r.x + r.w / 2,
        cy: r.h > h2 ? clamp(y, r.y + h2 / 2, r.y + r.h - h2 / 2) : r.y + r.h / 2,
      });
      const pts = b.map((q) => fit(q.x + q.w / 2, q.y + q.h / 2));
      const seg = clamp(p, 0, 1) * (pts.length - 1);
      const i = Math.min(pts.length - 2, Math.floor(seg)), f = seg - i;
      const m = easeInOutCubic(clamp((f - 0.45) / 0.55, 0, 1));
      return { cx: lerp(pts[i].cx, pts[i + 1].cx, m), cy: lerp(pts[i].cy, pts[i + 1].cy, m), vw };
    }
    default: return v;
  }
}

/* ------------------------------------------------------------ textures */

const halftoneCache = new Map<string, HTMLCanvasElement>();
function halftone(W: number, H: number, accent: string) {
  const key = `${W}x${H}:${accent}`;
  let c = halftoneCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#101014');
  g.addColorStop(1, '#07070a');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const glow = x.createRadialGradient(W * 0.8, H * 0.15, 0, W * 0.8, H * 0.15, Math.max(W, H) * 0.8);
  glow.addColorStop(0, hexA(accent, 0.22));
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = glow;
  x.fillRect(0, 0, W, H);
  // halftone dots, bigger towards the top-right glow
  const step = Math.max(10, Math.round(Math.min(W, H) / 70));
  x.fillStyle = 'rgba(255,255,255,0.05)';
  for (let yy = 0; yy < H + step; yy += step) {
    for (let xx = (yy / step) % 2 ? step / 2 : 0; xx < W + step; xx += step) {
      const d = Math.hypot(xx - W * 0.85, yy - H * 0.1) / Math.max(W, H);
      const r = step * 0.42 * clamp(1 - d * 1.1, 0.08, 1);
      x.beginPath();
      x.arc(xx, yy, r, 0, Math.PI * 2);
      x.fill();
    }
  }
  halftoneCache.set(key, c);
  return c;
}

function hexA(hex: string, a: number) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/* --------------------------------------------------------- drawing kit */

/** page shown blurred when nothing else fills the frame: never a black screen */
let bgPageHint: string | null = null;
/** the instant being drawn: the channel's ground runs on the time of the video, unbroken over the cuts */
let clock = 0;
/** an explained scene in the shades of the channel's colour, when the video plays on them; a colour chosen by hand stays */
const toned = new WeakMap<Diagram, { hex: string; d: Diagram }>();
function inTones(d: Diagram, p: Project): Diagram {
  if (!p.brand?.shades || !d.visual || d.style?.accent || d.style?.bg) return d;
  const had = toned.get(d);
  if (had?.hex === p.accent) return had.d;
  const out = { ...d, style: { ...d.style, tones: p.accent } };
  toned.set(d, { hex: p.accent, d: out });
  return out;
}
/** the panels alone, on nothing: they slide over a ground that stays where it is */
let bare = false;
/** the shades of the channel's colour, when the video plays on them (engine/shades); set at each image */
let tones: Shades | null = null;
/** the colour of the edge of a panel */
const edgeTint = (project: Project) => (project.background !== 'chaine' ? 'rgba(255,255,255,0.78)' : tones ? shadeAt(tones, edgeShade(project, clock)) : groundOf(project).tint);

/** the ground stops with everything else when time is suspended (engine/moments) */
function heldAt(project: Project, t: number): number {
  const ts = shotAt(laidOut(project), t, overlayMode(project)), still = ts?.shot.stage?.moment?.still;
  return ts && still ? Math.min(t, ts.end - still) : t;
}
/** the side the figure comes from: behind its head, or behind its back when the face tells nothing */
function trailSide(project: Project, shot: Shot, f: Figure, r: Rect): number {
  const face = project.pages.find((g) => g.id === shot.pageId)?.faces?.filter((q) => q.x + q.w / 2 > r.x && q.x + q.w / 2 < r.x + r.w && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const d = face ? (face.x + face.w / 2 - r.x) / r.w - (f.box.x + f.box.w / 2) : 0;
  return Math.abs(d) > f.box.w * 0.06 ? (d > 0 ? -1 : 1) : f.box.x + f.box.w / 2 < 0.5 ? 1 : -1;
}
/** where the figure may be seen while the card closes in: a side that holds it follows the edge */
const unclosed = (l: Leap, now: Rect, card: Rect): Rect => {
  const x = l.clip.x < card.x ? l.clip.x : now.x, y = l.clip.y < card.y ? l.clip.y : now.y, r = l.clip.x + l.clip.w > card.x + card.w ? l.clip.x + l.clip.w : now.x + now.w;
  return { x, y, w: r - x, h: now.y + now.h - y };
};
/** where a panel is hit when it breaks: on the face it showed, or a little off its middle */
function blowOf(project: Project, prev: Shot | null, W: number, H: number): { x: number; y: number } {
  if (!prev?.pageId || prev.stage?.mix) return { x: W * 0.5, y: H * 0.46 };
  const v = fullView(project, prev, 1, W / H), k = W / v.vw, r = rng(hashSeed(prev.id)), f = project.pages.find((g) => g.id === prev.pageId)?.faces?.filter((q) => Math.abs(q.x + q.w / 2 - v.cx) < v.vw * 0.42 && Math.abs(q.y + q.h / 2 - v.cy) < (H / k) * 0.42).sort((a, b) => b.w * b.h - a.w * a.h)[0];
  return f ? { x: W / 2 + (f.x + f.w / 2 - v.cx) * k, y: H / 2 + (f.y + f.h / 2 - v.cy) * k } : { x: W * (0.4 + 0.2 * r()), y: H * (0.4 + 0.12 * r()) };
}

/** the share of the frame a panel takes on the channel's ground: a strong moment grows to the whole of it, at once */
const cardOf = (shot: Shot, p: number) => (!shot.stage?.full ? CARD : shot.stage.mix?.screen === 'stays' || shot.stage.mix?.screen === 'first' ? 1 : lerp(CARD, 1, EASE.enter(clamp((p * shot.duration - (shot.stage.mix?.opensAt ?? 0)) / (shot.stage.mix?.opensAt !== undefined ? GRAND_TIME.open : shot.stage.mix?.screen === 'opens' ? OPENING : 0.28), 0, 1))));
/** the part of the page a panel shows at one moment of its shot (page px): what the moments are measured on (engine/momentsSettle) */
export function cardAt(project: Project, shot: Shot, p: number, W: number, H: number): { view: Rect; card: Rect } {
  const v = fullView(project, shot, p, W / H), h = v.vw * (H / W), k = project.background === 'chaine' && shot.stage?.plain ? cardOf(shot, p) : 1, r = trimmed(project, shot, (1 - k) / (1 - CARD));
  const x = Math.max(r.x, v.cx - (v.vw * k) / 2), y = Math.max(r.y, v.cy - (h * k) / 2);
  return { view: { x: v.cx - v.vw / 2, y: v.cy - h / 2, w: v.vw, h }, card: { x, y, w: Math.min(r.x + r.w, v.cx + (v.vw * k) / 2) - x, h: Math.min(r.y + r.h, v.cy + (h * k) / 2) - y } };
}
/** the largest face a panel shows (page px) */
const bigFace = (p: Project, s: Shot): Rect | null => p.pages.find((g) => g.id === s.pageId)?.faces?.filter((f) => f.x + f.w / 2 > s.rect.x && f.x + f.w / 2 < s.rect.x + s.rect.w && f.y + f.h / 2 > s.rect.y && f.y + f.h / 2 < s.rect.y + s.rect.h).sort((a, b) => b.w * b.h - a.w * a.h)[0] ?? null;
/** the issue the video was in just before this shot */
const sourceBefore = (p: Project, s: Shot): string | undefined => { const n = p.shots.findIndex((q) => q.id === s.id); for (let k = n - 1; k >= 0; k--) { const g = p.shots[k].pageId && p.pages.find((q) => q.id === p.shots[k].pageId); if (g) return g.source; } return undefined; };
/** a panel cut out, alone in the frame */
const panelOnly = (project: Project, s?: Shot | null) => !!s?.stage?.plain && !!s.pageId && effectiveLayout(s, !!project.aroll) === 'full';

/* the wall: the ground goes the way the panels go, slower than them, so that they seem to hang in front of it */
const WALL_PUSH = 0.32, WALL_GLIDE = 0.14;
interface WallStep { at: number; d: number; x: number; y: number; push: boolean }
const wallMemo = new WeakMap<Shot[], WallStep[]>();
function wallSteps(project: Project): WallStep[] {
  const had = wallMemo.get(project.shots);
  if (had) return had;
  const out: WallStep[] = [], timed = laidOut(project);
  timed.forEach(({ shot, start }, i) => {
    const prev = timed[i - 1]?.shot, push = shot.transition === 'slide';
    if (!prev || (!push && shot.transition !== 'glide') || !panelOnly(project, shot) || !panelOnly(project, prev)) return;
    const same = !push && Math.abs(prev.rect.x - shot.rect.x) + Math.abs(prev.rect.y - shot.rect.y) < 24;
    if (same) return;
    const [x, y] = push ? shot.stage?.way ?? [0, 1] : wayTo(prev.rect, shot.rect), k = push ? WALL_PUSH : WALL_GLIDE;
    out.push({ at: start, d: Math.max(0.01, Math.min(shot.transitionDur, shot.duration * 0.9)), x: x * k, y: y * k, push });
  });
  wallMemo.set(project.shots, out);
  return out;
}
/** how far the wall has gone at one instant (shares of the frame's width) */
function wallAt(project: Project, t: number): { x: number; y: number } {
  let x = 0, y = 0;
  for (const s of wallSteps(project)) { if (t <= s.at) break; const a = clamp((t - s.at) / s.d, 0, 1), e = s.push ? EASE.push(a) : easeInOutCubic(a); x += s.x * e; y += s.y * e; }
  return { x, y };
}

/** panels laid on the ground as cards (engine/mix), the one in front last */
/** `share`: how much of its box a card takes; the rest is the room of its shadow */
function drawCards(ctx: Ctx, project: Project, cards: Card[], U: number, read?: Reading, share = 0.8) {
  const tint = edgeTint(project);
  for (const c of cards) {
    const { box: b, view: v, piece } = c, pg = project.pages.find((x) => x.id === piece.pageId), x = b.x + b.w / 2, y = b.y + b.h / 2;
    if (b.w < 1 || b.h < 1) continue;
    ctx.save();
    ctx.translate(x, y); ctx.rotate((c.rot * Math.PI) / 180); ctx.translate(-x, -y);
    // room around the card for its edge and its shadow; the edge as thick on a small card as on a large one
    const box = { x: x - b.w / share / 2, y: y - b.h / share / 2, w: b.w / share, h: b.h / share };
    drawPanelIn(ctx, project, piece.pageId, box, { cx: v.x + v.w / 2, cy: v.y + v.h / 2, vw: v.w / share }, piece.rect, { bg: false, card: { tint, share, edge: U * 0.0046 }, dim: c.dim, mark: c.mark, shape: piece.shape, hide: pg?.hide, read: c.dim < 0.2 ? read : undefined });
    ctx.restore();
  }
}

/** the same words in the other language: one quiet line under the subtitle */
function drawSecond(ctx: Ctx, W: number, H: number, text: string, x: number, y: number, k: number, local: number) {
  let fs = Math.min(W, H) * SECOND.size * k; ctx.save(); ctx.font = `600 ${fs}px ${FONT_STACK.inter}`; const w = ctx.measureText(text).width, max = W * 0.88; if (w > max) { fs *= max / w; ctx.font = `600 ${fs}px ${FONT_STACK.inter}`; }
  const half = Math.min(w, max) / 2, cx = Math.min(W * 0.94 - half, Math.max(W * 0.06 + half, x * W)); ctx.globalAlpha *= clamp(local / 0.1, 0, 1) * 0.94; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.82)'; ctx.lineWidth = fs * 0.2; ctx.strokeText(text, cx, y); ctx.fillStyle = '#EAF1FF'; ctx.fillText(text, cx, y); ctx.restore();
}
/** a panel on the ground of the video, as a picture (lib/carousel) */
export function drawStill(ctx: Ctx, W: number, H: number, project: Project, piece: Card['piece'], box: Rect): void {
  const was = tones, at = clock; clock = 2; tones = project.brand?.shades ? shadesOf(project.accent) : null;
  try { drawBackground(ctx, project.background === 'blur' || project.background === 'page' ? { ...project, background: 'paper' } : project, { x: 0, y: 0, w: W, h: H }, piece.pageId, piece.rect); drawCards(ctx, project, [{ piece, view: piece.rect, box, rot: 0, dim: 0 }], Math.min(W, H), undefined, 0.5); } finally { tones = was; clock = at; }
}
function channelGround(ctx: Ctx, project: Project, box: Box) {
  if (bare) { ctx.clearRect(box.x, box.y, box.w, box.h); return; }
  ctx.save();
  ctx.translate(box.x, box.y);
  drawGround(ctx, box.w, box.h, groundAt(project, clock), clock, wallAt(project, clock));
  ctx.restore();
}

function pageBlur(ctx: Ctx, project: Project, box: Box, pageId?: string | null, region?: Rect | null) {
  if (project.background === 'chaine') { channelGround(ctx, project, box); return; }
  const page = project.pages.find((p) => p.id === (pageId ?? bgPageHint)) ?? project.pages.find((p) => !p.skip && getImage(p.mediaId)) ?? project.pages[0];
  const asset = page && getImage(page.mediaId);
  if (!asset) {
    ctx.drawImage(halftone(Math.max(8, Math.round(box.w)), Math.max(8, Math.round(box.h)), project.accent), box.x, box.y, box.w, box.h);
    return;
  }
  const b = asset.blur;
  // the whole page, covering the box, centred on the region of interest
  const sc = Math.max(box.w / b.width, box.h / b.height) * 1.25;
  const dw = b.width * sc, dh = b.height * sc;
  const cx = region ? ((region.x + region.w / 2) / asset.width) * dw : dw / 2;
  const cy = region ? ((region.y + region.h / 2) / asset.height) * dh : dh / 2;
  const ox = clamp(box.x + box.w / 2 - cx, box.x + box.w - dw, box.x);
  const oy = clamp(box.y + box.h / 2 - cy, box.y + box.h - dh, box.y);
  ctx.save();
  ctx.imageSmoothingQuality = SMOOTH;
  ctx.drawImage(b, ox, oy, dw, dh);
  const g = ctx.createLinearGradient(0, box.y, 0, box.y + box.h);
  g.addColorStop(0, 'rgba(8,8,10,0.5)');
  g.addColorStop(0.5, 'rgba(8,8,10,0.32)');
  g.addColorStop(1, 'rgba(8,8,10,0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(box.x, box.y, box.w, box.h);
  ctx.restore();
}

function clipBox(ctx: Ctx, b: Box, r = 0) {
  ctx.beginPath();
  if (r > 0) ctx.roundRect(b.x, b.y, b.w, b.h, r);
  else ctx.rect(b.x, b.y, b.w, b.h);
  ctx.clip();
}

function drawBackground(ctx: Ctx, project: Project, box: Box, pageId: string | null, region: Rect | null) {
  if (project.background === 'chaine') { channelGround(ctx, project, box); return; }
  const page = pageId ? project.pages.find((p) => p.id === pageId) : null;
  const asset = page && getImage(page.mediaId);
  if (project.background === 'color' || !asset || !region) {
    if (project.background === 'halftone' || !asset) {
      ctx.drawImage(halftone(Math.round(box.w), Math.round(box.h), project.accent), box.x, box.y, box.w, box.h);
    } else {
      ctx.fillStyle = project.bgColor;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    return;
  }
  if (project.background === 'halftone') {
    ctx.drawImage(halftone(Math.round(box.w), Math.round(box.h), project.accent), box.x, box.y, box.w, box.h);
    return;
  }
  if (project.background === 'paper') {
    // the panel lies on newsprint, like a page cut out of the comic
    ctx.save();
    ctx.translate(box.x, box.y);
    paperBackground(ctx, box.w, box.h, project.accent, Math.min(box.w, box.h) * 0.035, 0, false);
    ctx.restore();
    return;
  }
  if (project.background === 'blur' || project.background === 'page') {
    pageBlur(ctx, project, box, pageId, region);
  }}

/**
 * Lay panels out like a comic page: consecutive panels share a row whose height
 * makes them fill the width exactly (keeping each panel's own shape). Every way
 * of splitting the list into rows is tried; the one that covers the most of the
 * frame, without making one panel tiny next to the others, wins. Centred.
 */
export function justifiedBoxes(aspects: number[], area: { x: number; y: number; w: number; h: number }, gap: number): Box[] {
  const n = aspects.length;
  if (!n) return [];
  let best: { score: number; boxes: Box[] } | null = null;
  for (let mask = 0; mask < 1 << Math.max(0, n - 1); mask++) {
    // bit i set = row break after panel i
    const rows: number[][] = [[]];
    for (let i = 0; i < n; i++) { rows[rows.length - 1].push(i); if (i < n - 1 && mask & (1 << i)) rows.push([]); }
    const hs = rows.map((r) => (area.w - gap * (r.length - 1)) / r.reduce((a, i) => a + aspects[i], 0));
    const total = hs.reduce((a, h) => a + h, 0) + gap * (rows.length - 1);
    const k = Math.min(1, area.h / total);
    const boxes: Box[] = [];
    let y = area.y + (area.h - total * k) / 2;
    rows.forEach((r, ri) => {
      const h = hs[ri] * k;
      const rowW = r.reduce((a, i) => a + aspects[i] * h, 0) + gap * k * (r.length - 1);
      let x = area.x + (area.w - rowW) / 2;
      for (const i of r) { boxes[i] = { x, y, w: aspects[i] * h, h }; x += aspects[i] * h + gap * k; }
      y += h + gap * k;
    });
    const areas = boxes.map((b) => b.w * b.h);
    const cover = areas.reduce((a, v) => a + v, 0) / (area.w * area.h);
    const score = cover * Math.pow(Math.min(...areas) / Math.max(...areas), 0.2);
    if (!best || score > best.score) best = { score, boxes };
  }
  return best!.boxes;
}

/** behind a panel cut out of its page */
const PLAIN = '#0b0b0d';
/** biggest enlargement of a scan in the current frame (screen px per page px), for the sharpening radius */
let lastMag = 0;

/** everything the words of the voice set off on the page: balloons read, marks drawn. Kept until the voice, the cuts or the format change */
let onWords: { of: unknown[]; read: Map<string, ReadWord[]>; marks: Map<string, Marked[]> } | null = null;
function onTheWords(p: Project) {
  const of = [p.shots, p.audio, p.script, p.pages, p.format, p.alone, p.subtitles, p.id];
  if (!onWords || of.some((v, i) => v !== onWords!.of[i])) { const F = FORMATS[p.format]; onWords = { of, read: readingFor(p), marks: marksFor(p, fullView, F.w / F.h) }; }
  return onWords;
}
/** the panels the camera has not come to yet (engine/wake): worked out once for a shot */
const wakes = new WeakMap<Shot, Waking[]>();
function wakeOver(project: Project, shot: Shot, aspect: number, t: number): ((c: Ctx) => void) | undefined {
  let l = wakes.get(shot);
  if (!l) { const g = project.pages.find((q) => q.id === shot.pageId); wakes.set(shot, l = g ? wakings(sleepers(g, shot.rect), (s) => { const v = fullView(project, shot, clamp(s / shot.duration, 0, 1), aspect); return { cx: v.cx, cy: v.cy, vw: v.vw, vh: v.vw / aspect }; }, shot.duration) : []); }
  return l.length ? (c) => drawWake(c, l, t) : undefined;
}
interface Reading { pageId: string; lit: Lit[]; color: string }
/** what the voice has read of the cited balloon at this moment (engine/readAlong) */
const readingAt = (project: Project, shot: Shot, local: number): Reading | undefined => {
  const read = shot.pageId ? onTheWords(project).read.get(shot.id) : undefined, lit = read ? litAt(read, local) : [];
  return lit.length ? { pageId: shot.pageId!, lit, color: lightOn(project.accent || '#FFE500', shot.match?.heard?.light) } : undefined;
};
/** a marker over the letters: multiplied, so the ink stays black on the paper, and white letters take its colour */
function drawReading(ctx: Ctx, r: Reading) {
  ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = r.color;
  for (const l of r.lit) {
    const pad = l.h * 0.06, box = (x: number, w: number) => { ctx.beginPath(); ctx.roundRect(x - pad, l.y, w + pad * 2, l.h, l.h * 0.16); ctx.fill(); };
    // what is read already stays lit, softer than the word being said
    ctx.globalAlpha = l.a * 0.5; box(l.x, l.w);
    if (l.now) { ctx.globalAlpha = l.a; box(l.now.x, l.now.w); }
  }
  ctx.restore();
}

const boundsOf = (l: { x: number; y: number }[]): Rect => { const x = Math.min(...l.map((q) => q.x)), y = Math.min(...l.map((q) => q.y)); return { x, y, w: Math.max(...l.map((q) => q.x)) - x, h: Math.max(...l.map((q) => q.y)) - y }; };

/** the title of the real cover comes off it (engine/coverShot); nothing until its letters are cut out */
function coverOver(p: Project, s: Shot, view: View, W: number, H: number, local: number): ((c: Ctx) => void) | undefined {
  const A = coverFor(p, s), g = p.pages.find((q) => q.id === s.pageId); if (!A || !g) return undefined;
  const w = view.vw, h = (view.vw * H) / W, k = W / w;
  return (c) => drawCover(c as CanvasRenderingContext2D, A, { x: view.cx - w / 2, y: view.cy - h / 2, w, h }, (g.fine ? 3.2 : 2) / k, local - (s.stage?.mix?.hit ?? 0), s.duration - local);
}
interface PanelOpts { /** laid over the art, inside the panel, in page px: a shadow, a torch, what is still without colour */ over?: (c: Ctx) => void; /** the cited balloon lights up with the voice */ read?: Reading; hide?: Rect[]; /** nothing of the page around the panel: plain paper */ alone?: boolean; bg?: boolean; /** laid as a card on the channel's ground: the colour of its edge, the share of the frame it takes */ card?: { /** the part of the panel that is shown: just inside its own line (engine/alone) */ pane?: Rect; tint: string; share: number; edge?: number; /** closed in further than the frame of the camera (page px) */ cut?: Rect }; /** in the shade, 0..1: another panel has the light */ dim?: number; /** a line around a part of the drawing (page px) */ mark?: Rect; dimPage?: number; border?: number; layers?: { L: Layers; dx: number; dy: number; s: number }; /** the figure of a panel moving in front of its page */ lifted?: { L: Layers; rect: Rect; dx: number; dy: number; s: number; blur: number }; /** a moment of the panel (engine/moments): the figure taken off its scenery, something between the two */ inside?: { L?: Layers; rect: Rect; figure?: boolean; between?: (c: Ctx) => void }; /** the outline of the card made alive by what is said */ edge?: { kind: Edge; t: number; since: number; seed: string }; balloons?: BalloonAnim; shape?: { x: number; y: number }[] }

/** Draw a panel of a page inside `box`, seen through `view`, clipped to `clip`. */
const cornersOf = (r: Rect) => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
function drawPanelIn(ctx: Ctx, project: Project, pageId: string, box: Box, view: View, clip: Rect, opts: PanelOpts = {}) {
  const page = project.pages.find((p) => p.id === pageId);
  const asset = page && getImage(page.mediaId);
  ctx.save();
  clipBox(ctx, box);
  if (opts.bg !== false) drawBackground(ctx, opts.alone && (project.background === 'blur' || project.background === 'page') ? { ...project, background: 'paper' } : project, box, pageId, clip);
  if (!asset) { ctx.restore(); return; }
  const s = box.w / view.vw, art = sharpest(page, asset);
  // the enlarged copy has twice the pixels: it needs half the sharpening
  lastMag = Math.max(lastMag, s / art.k);
  ctx.translate(box.x + box.w / 2 - view.cx * s, box.y + box.h / 2 - view.cy * s);
  ctx.scale(s, s);
  if (opts.dimPage) {
    ctx.drawImage(art.img, 0, 0, asset.width, asset.height);
    ctx.fillStyle = `rgba(6,6,8,${opts.dimPage})`;
    ctx.fillRect(0, 0, asset.width, asset.height);
  }
  const paper = (project.background === 'paper' || (!!opts.alone && project.background !== 'color' && project.background !== 'halftone' && project.background !== 'chaine')) && opts.bg !== false;
  if (paper && !opts.dimPage && !opts.alone) {
    // the rest of the real page, printed faintly into the paper around the panel (as a magazine lifts one
    // panel out of its page): the reader keeps the page's context, nothing is invented or blurred
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.2;
    ctx.drawImage(art.img, 0, 0, asset.width, asset.height);
    ctx.restore();
    // never-shown parts (a credits block) stay blank paper
    if (opts.hide?.length) { ctx.fillStyle = PAPER; for (const r of opts.hide) ctx.fillRect(r.x, r.y, r.w, r.h); }
  }
  // the part of the panel that the card holds, in its real shape
  if (opts.card) {
    const w = (box.w / s) * opts.card.share, h = (box.h / s) * opts.card.share;
    opts = { ...opts, shape: cutToCard(opts.shape?.length ? opts.shape : cornersOf(opts.card.pane ?? clip), opts.card.cut ?? { x: view.cx - w / 2, y: view.cy - h / 2, w, h }) };
    if (!opts.shape!.length) { ctx.restore(); return; }
  }
  const soft = opts.edge?.kind === 'doux', cutOut = opts.card ? boundsOf(opts.shape!) : clip;
  if (opts.edge && !soft) opts = { ...opts, shape: edgeOf(opts.shape?.length ? opts.shape : cornersOf(clip), opts.edge.kind, Math.min(box.w, box.h) / s, opts.edge.t, opts.edge.seed, page?.letters) };
  // outline of what is shown: the panel's real shape, or its box
  const outline = (dx = 0, dy = 0) => {
    ctx.beginPath();
    if (opts.shape?.length) { opts.shape.forEach((q, i) => (i ? ctx.lineTo(q.x + dx, q.y + dy) : ctx.moveTo(q.x + dx, q.y + dy))); ctx.closePath(); }
    else ctx.rect(clip.x + dx, clip.y + dy, clip.w, clip.h);
  };
  if (paper) {
    // printed look: a hard ink shadow, no blur
    const d = Math.min(box.w, box.h) * 0.016 / s;
    ctx.fillStyle = INK;
    outline(d, d); ctx.fill();
  } else if (!soft) {
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 44 / s;
    ctx.shadowOffsetY = 12 / s;
    ctx.fillStyle = '#000';
    outline(); ctx.fill();
    ctx.shadowColor = 'transparent';
  }
  ctx.save();
  ctx.beginPath();
  // the panel's real outline (slanted gutters) when known: a mask, never a crop of the art
  if (opts.shape?.length) { opts.shape.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); }
  else ctx.rect(clip.x, clip.y, clip.w, clip.h);
  ctx.clip();
  ctx.imageSmoothingQuality = SMOOTH;
  // the scan's colour harmonisation (quality review, applied by the user)
  if (page?.tone) ctx.filter = toneFilter(page.tone);
  if (opts.layers) {
    // 2.5D: background drifts a little, the subject drifts more and comes forward
    const { L, dx, dy, s: sc } = opts.layers;
    // background: moved back by 35 % of the drift and enlarged just enough to cover its own move (1 at rest)
    const g = 1 + (2 * Math.max(Math.abs(dx), Math.abs(dy)) * 0.35) / Math.min(clip.w, clip.h);
    ctx.drawImage(L.bg, clip.x - (clip.w * (g - 1)) / 2 - dx * 0.35, clip.y - (clip.h * (g - 1)) / 2 - dy * 0.35, clip.w * g, clip.h * g);
    const fw = clip.w * sc, fh = clip.h * sc;
    ctx.drawImage(L.fg, clip.x + clip.w / 2 - fw / 2 + dx * 0.65, clip.y + clip.h / 2 - fh / 2 + dy * 0.65, fw, fh);
  } else ctx.drawImage(art.img, 0, 0, asset.width, asset.height);
  if (opts.lifted) {
    // filmed inside the page: the scenery stays where it is printed, only the figure of the panel moves (engine/relief)
    const { L, rect: r, dx, dy, s: g, blur } = opts.lifted, between = opts.inside?.L ? undefined : opts.inside?.between;
    if (dx || dy || g !== 1 || blur || between) {
      ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
      ctx.drawImage(L.bg, r.x, r.y, r.w, r.h);
      if (blur > 0) { ctx.globalAlpha = blur; ctx.drawImage(softOf(L), r.x, r.y, r.w, r.h); ctx.globalAlpha = 1; }
      between?.(ctx);
      ctx.drawImage(L.fg, r.x + dx - L.at.x * r.w * (g - 1), r.y + dy - L.at.y * r.h * (g - 1), r.w * g, r.h * g);
      ctx.restore();
    }
  }
  if (opts.inside && (opts.inside.L || !opts.lifted)) {
    const { L, rect: r, figure, between } = opts.inside;
    if (L) ctx.drawImage(L.bg, r.x, r.y, r.w, r.h);
    between?.(ctx);
    if (L && figure) ctx.drawImage(L.fg, r.x, r.y, r.w, r.h);
  }
  if (page?.tone) ctx.filter = 'none';
  // parts of the page never shown (a credits block): a strong blur of that area, so it cannot be read
  if (opts.hide?.length) for (const r of opts.hide) {
    ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    ctx.filter = `blur(${Math.max(8, Math.min(r.w, r.h) * 0.12)}px)`; ctx.drawImage(art.img, 0, 0, asset.width, asset.height); ctx.restore();
  }
  if (opts.balloons) drawBalloons(ctx, { ...asset, ...art }, opts.balloons);
  opts.over?.(ctx);
  if (opts.read?.pageId === pageId) drawReading(ctx, opts.read);
  if (opts.dim) { ctx.fillStyle = `rgba(7,7,9,${opts.dim})`; ctx.fillRect(clip.x, clip.y, clip.w, clip.h); }
  if (opts.mark && opts.card) { ctx.strokeStyle = opts.card.tint; ctx.lineWidth = (opts.card.edge ?? 2) / s; ctx.strokeRect(opts.mark.x, opts.mark.y, opts.mark.w, opts.mark.h); }
  ctx.restore();
  if (paper) {
    ctx.lineWidth = Math.min(box.w, box.h) * 0.007 / s;
    ctx.strokeStyle = INK;
    outline(); ctx.stroke();
  }
  if (opts.edge?.kind === 'casse') { ctx.save(); outline(); ctx.clip(); drawCracks(ctx, cutOut, Math.min(box.w, box.h) / s, opts.edge.since, opts.card?.tint ?? '#ffffff', opts.edge.seed, page?.letters); ctx.restore(); }
  // filling the whole screen, it has no edge left
  if (opts.card && !soft && opts.card.edge !== 0) {
    ctx.lineWidth = (opts.card.edge ?? Math.min(box.w, box.h) * 0.0046) / s;
    ctx.lineJoin = 'miter';
    ctx.strokeStyle = opts.card.tint;
    outline(); ctx.stroke();
  }
  if (opts.border) {
    ctx.lineWidth = opts.border / s;
    ctx.strokeStyle = '#fff';
    ctx.strokeRect(clip.x, clip.y, clip.w, clip.h);
  }
  ctx.restore();
}

/* -------------------------------------------- balloons popping in order */

interface BalloonAnim { rects: Rect[]; local: number; dur: number; /** 'accent' (default): always visible, a short pop when its turn comes; 'reveal': hidden until then */ mode?: 'accent' | 'reveal'; /** the camera reads them: each pops as the camera arrives */ follow?: boolean; /** when the voice says it: seconds into the shot, one per balloon */ times?: number[] | null }

/** each balloon pops when the voice reaches it; in 'reveal' mode it is hidden under a soft patch of its surroundings before that */
function drawBalloons(ctx: Ctx, asset: { img: CanvasImageSource; k: number; blur: HTMLCanvasElement; width: number; height: number }, b: BalloonAnim) {
  const n = b.rects.length;
  if (!n) return;
  // all balloons out by mid-shot at the latest: a hidden balloon must never linger
  const span = Math.min(b.dur * 0.42, 0.3 * n + 0.2);
  b.rects.forEach((r, i) => {
    // following camera: it reaches balloon i at i/(n-1) of the shot; pop a beat before
    const t0 = !b.follow && b.times ? b.times[i] : b.follow && n > 1 ? Math.max(0.08, (i / (n - 1)) * b.dur - (b.dur / (n - 1)) * 0.3) : 0.12 + (i * span) / n;
    if (b.mode !== 'reveal') {
      // the balloon never disappears (it is the art): it only swells a little and settles when its turn comes
      const k = (b.local - t0) / 0.36;
      if (k <= 0 || k >= 1) return;
      const sc = 1 + 0.075 * Math.sin(Math.PI * k) * (1 - k * 0.35);
      ctx.save();
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(sc, sc);
      ctx.shadowColor = 'rgba(0,0,0,0.28)'; ctx.shadowBlur = Math.max(r.w, r.h) * 0.05 * Math.sin(Math.PI * k);
      ctx.drawImage(asset.img, r.x * asset.k, r.y * asset.k, r.w * asset.k, r.h * asset.k, -r.w / 2, -r.h / 2, r.w, r.h);
      ctx.restore();
      return;
    }
    const a = clamp((b.local - t0) / 0.28, 0, 1);
    if (a >= 1) return; // fully shown: it's already in the art
    const pad = Math.max(r.w, r.h) * 0.06;
    const bx = (r.x - pad) / asset.width * asset.blur.width, by = (r.y - pad) / asset.height * asset.blur.height;
    const bw = (r.w + pad * 2) / asset.width * asset.blur.width, bh = (r.h + pad * 2) / asset.height * asset.blur.height;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2 + pad, r.h / 2 + pad, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(asset.blur, bx, by, bw, bh, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2);
    ctx.restore();
    if (a > 0) {
      const e = easeOutBack(a);
      const sc = lerp(0.55, 1, e);
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.translate(r.x + r.w / 2, r.y + r.h / 2);
      ctx.scale(sc, sc);
      ctx.drawImage(asset.img, r.x * asset.k, r.y * asset.k, r.w * asset.k, r.h * asset.k, -r.w / 2, -r.h / 2, r.w, r.h);
      ctx.restore();
    }
  });
}

const GRADE: Record<Grade, string> = {
  natural: 'none',
  cinema: 'contrast(1.08) saturate(0.88) sepia(0.12) brightness(0.98)',
  warm: 'contrast(1.05) saturate(1.1) sepia(0.22) brightness(1.02)',
  punch: 'contrast(1.18) saturate(1.3)',
  noir: 'grayscale(1) contrast(1.3) brightness(0.95)',
};

interface Placement { img: CanvasImageSource; ox: number; oy: number; dw: number; dh: number; src: number }

/** where the face-cam frame lands in `box`: cover-fit on the focus point, punch-ins on cuts, slow drift */
function placeFace(project: Project, box: Box, face: FaceSource, segs: Seg[], t: number): Placement | null {
  const ar = project.aroll;
  if (!ar || !segs.length) return null;
  const { src, i, local } = toSource(segs, t);
  const img = face(src);
  if (!img) return null;
  const vw = ar.width, vh = ar.height;
  let z = 1;
  if (ar.punchIn > 0) z *= [1, 1 + 0.16 * ar.punchIn, 1 + 0.07 * ar.punchIn][i % 3];
  const segLen = segs[i].e - segs[i].s;
  if (ar.drift > 0) z *= 1 + 0.05 * ar.drift * clamp(local / Math.max(segLen, 0.5), 0, 1);
  const fk = faceAt(ar.faceTrack, src);
  // never zoom so far that the face fills more than ~45 % of the width
  if (fk && fk.s > 0) {
    const base = Math.max(box.w / vw, box.h / vh);
    const faceW = fk.s * vw * base;
    z = Math.min(z, Math.max(1, (box.w * 0.45) / faceW));
  }
  z *= 1 + 0.05 * emphasisAt(project.emphasis, t);
  const sc = Math.max(box.w / vw, box.h / vh) * z;
  const dw = vw * sc, dh = vh * sc;
  const focus = fk ?? ar.focus;
  const fx = focus.x * dw, fy = focus.y * dh;
  const ox = clamp(box.x + box.w / 2 - fx, box.x + box.w - dw, box.x);
  const oy = clamp(box.y + box.h * 0.42 - fy, box.y + box.h - dh, box.y);
  return { img, ox, oy, dw, dh, src };
}

function drawFace(ctx: Ctx, project: Project, box: Box, face: FaceSource, segs: Seg[], t: number, radius = 0) {
  ctx.save();
  clipBox(ctx, box, radius);
  const pl = placeFace(project, box, face, segs, t);
  if (!pl || pl.dw < box.w - 1 || pl.dh < box.h - 1) pageBlur(ctx, project, box);
  if (pl) {
    ctx.imageSmoothingQuality = SMOOTH;
    const g = GRADE[project.look?.grade ?? 'natural'];
    if (g !== 'none') ctx.filter = g;
    ctx.drawImage(pl.img, pl.ox, pl.oy, pl.dw, pl.dh);
    ctx.filter = 'none';
  }
  ctx.restore();
}

/* ---------------------------------------------------- face-cam effects */

let personBuf: HTMLCanvasElement | null = null;

function bigText(ctx: Ctx, W: number, H: number, fx: FxItem, local: number, accent: string, behind: boolean) {
  const text = (fx.text || '').toUpperCase();
  if (!text) return;
  const size = Math.min(W, H) * (behind ? 0.24 : 0.16) * (fx.size ?? 1);
  ctx.save();
  ctx.font = `${behind ? '400' : '400'} ${size}px ${behind ? FONT_STACK.anton : FONT_STACK.bangers}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, text, W * 0.92);
  const a = easeOutCubic(clamp(local / 0.35, 0, 1));
  const out = clamp((fx.duration - local) / 0.25, 0, 1);
  ctx.globalAlpha = Math.min(a, out);
  const y0 = (fx.y ?? (behind ? 0.33 : 0.45)) * H;
  const lh = size * (behind ? 0.95 : 1.05);
  const scale = behind ? lerp(1.12, 1, a) : lerp(0.4, 1, easeOutBack(clamp(local / 0.3, 0, 1)));
  ctx.translate(W / 2, y0);
  ctx.scale(scale, scale);
  if (!behind) {
    const sh = Math.max(0, 1 - local / 0.4) * size * 0.06;
    ctx.translate(Math.sin(local * 80) * sh, Math.cos(local * 63) * sh);
    ctx.rotate(-0.05);
  }
  lines.forEach((l, i) => {
    const y = (i - (lines.length - 1) / 2) * lh;
    if (behind) {
      ctx.fillStyle = fx.color || '#FFFFFF';
      ctx.fillText(l, 0, y);
    } else {
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.16;
      ctx.strokeStyle = '#000';
      ctx.fillStyle = '#000';
      ctx.fillText(l, size * 0.06, y + size * 0.06);
      ctx.strokeText(l, 0, y);
      ctx.fillStyle = fx.color || accent;
      ctx.fillText(l, 0, y);
    }
  });
  ctx.restore();
}

/** Full-frame face with background effects; the person is cut out and put back on top. */
function drawFaceWithFx(ctx: Ctx, project: Project, W: number, H: number, face: FaceSource, segs: Seg[], t: number, active: FxItem[]) {
  const box: Box = { x: 0, y: 0, w: W, h: H };
  const behind = active.filter((f) => f.kind !== 'cine' && f.kind !== 'callout' && f.kind !== 'chapter' && f.kind !== 'hook');
  if (!behind.length) { drawFace(ctx, project, box, face, segs, t); return; }
  const pl = placeFace(project, box, face, segs, t);
  const mask = pl && project.look?.cutout !== false ? personMask(pl.img, pl.src) : null;
  // 1. background: the room, replaced or treated
  const bgFx = behind.find((f) => f.kind === 'panelBehind' || f.kind === 'bgHalftone' || f.kind === 'bgBlur');
  if (bgFx?.kind === 'panelBehind' && bgFx.pageId && bgFx.rect && mask) {
    drawPanelIn(ctx, project, bgFx.pageId, box, baseView(bgFx.rect, W / H, 'fill'), bgFx.rect, { bg: false });
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(0, 0, W, H);
  } else if (bgFx?.kind === 'bgHalftone' && mask) {
    ctx.drawImage(halftone(W, H, project.accent), 0, 0);
  } else {
    drawFace(ctx, project, box, face, segs, t);
    if (bgFx?.kind === 'bgBlur' && mask && pl) {
      ctx.save();
      ctx.filter = 'blur(' + Math.round(Math.min(W, H) * 0.012) + 'px) brightness(0.8)';
      ctx.drawImage(pl.img, pl.ox, pl.oy, pl.dw, pl.dh);
      ctx.restore();
    }
  }
  // 2. what goes behind the person
  for (const f of behind) if (f.kind === 'textBehind') bigText(ctx, W, H, f, t - f.start, project.accent, true);
  // 3. the person on top
  if (pl && mask) {
    personBuf ??= document.createElement('canvas');
    if (personBuf.width !== W || personBuf.height !== H) { personBuf.width = W; personBuf.height = H; }
    const p = personBuf.getContext('2d')!;
    p.globalCompositeOperation = 'source-over';
    p.clearRect(0, 0, W, H);
    const g = GRADE[project.look?.grade ?? 'natural'];
    if (g !== 'none') p.filter = g;
    p.drawImage(pl.img, pl.ox, pl.oy, pl.dw, pl.dh);
    p.filter = 'none';
    p.globalCompositeOperation = 'destination-in';
    p.imageSmoothingQuality = SMOOTH;
    p.drawImage(mask, pl.ox, pl.oy, pl.dw, pl.dh);
    p.globalCompositeOperation = 'source-over';
    ctx.drawImage(personBuf, 0, 0);
  }
}

/* ------------------------------------------------------------ diagrams */

/** "Encre" style is on while a diagram is drawn (set by drawDiagram) */
let encre = false;
let inkT = 0;

/** a comic panel on paper: hard spot-colour shadow, wobbly ink, the name on a caption over its bottom edge */
function cardInk(ctx: Ctx, project: Project, it: { label: string; sub?: string; pageId?: string; rect?: Rect }, cx: number, cy: number, w: number, h: number, a: number, accent: string, U: number) {
  if (a <= 0) return;
  const key = hashSeed(it.label || 'x');
  const seed = key + boil(inkT) * 131;
  const e = easeOutCubic(clamp(a, 0, 1));
  ctx.save();
  ctx.globalAlpha = Math.min(1, a * 2);
  ctx.translate(cx, cy + (1 - e) * U * 1.6);
  const tilt = ((key % 7) - 3) * 0.007;
  ctx.rotate(tilt * (1 + (1 - e) * 4));
  const s = lerp(1.14, 1, e);
  ctx.scale(s, s);
  const capFs = Math.min(U * 1.05, w * 0.16);
  const capH = capFs * 1.25 + (it.sub ? capFs * 0.7 : 0);
  inkBox(ctx, -w / 2, -h / 2, w, h, { fill: PAPER_CARD, lw: U * 0.16, shadow: accent, shadowOff: U * 0.42, seed });
  const m = U * 0.32;
  const inner = { x: -w / 2 + m, y: -h / 2 + m, w: w - 2 * m, h: h - 2 * m - capH * 0.45 };
  if (it.pageId && it.rect) {
    drawPanelIn(ctx, project, it.pageId, inner, baseView(it.rect, inner.w / inner.h, 'fill'), it.rect, { bg: false });
    ctx.strokeStyle = INK; ctx.lineWidth = U * 0.07; ctx.strokeRect(inner.x, inner.y, inner.w, inner.h);
  } else if (it.label) {
    // no panel: initials over a disc of spot-colour dots, printed not glowing
    const rr = Math.min(inner.w, inner.h) * 0.38, cy0 = inner.y + inner.h * 0.48;
    ctx.save();
    ctx.beginPath(); ctx.arc(0, cy0, rr, 0, Math.PI * 2); ctx.clip();
    benDay(ctx, -rr, cy0 - rr, rr * 2, rr * 2, accent, rr * 0.22, 'left');
    ctx.restore();
    ctx.strokeStyle = INK; ctx.lineWidth = U * 0.1;
    ctx.beginPath(); ctx.arc(0, cy0, rr, 0, Math.PI * 2); ctx.stroke();
    const mono = it.label.replace(/[^\p{L}\d ]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '•';
    ctx.font = `400 ${rr * (mono.length > 1 ? 0.95 : 1.2)}px ${TITLE}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = rr * 0.12; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
    ctx.strokeText(mono, 0, cy0 + rr * 0.06);
    ctx.fillStyle = '#fff';
    ctx.fillText(mono, 0, cy0 + rr * 0.06);
  }
  if (it.label) caption(ctx, it.label, it.sub, 0, h / 2 - capH * 0.75, capFs, { align: 'center', tilt: -tilt * 2, seed: seed + 11, maxW: w * 1.08 });
  ctx.restore();
}

function card(ctx: Ctx, project: Project, it: { label: string; sub?: string; pageId?: string; rect?: Rect }, cx: number, cy: number, w: number, h: number, a: number, accent: string, U: number) {
  if (a <= 0) return;
  if (encre) return cardInk(ctx, project, it, cx, cy, w, h, a, accent, U);
  ctx.save();
  ctx.globalAlpha = Math.min(1, a * 1.5);
  ctx.translate(cx, cy + (1 - a) * U * 3);
  const s = lerp(0.85, 1, easeOutBack(clamp(a, 0, 1)));
  ctx.scale(s, s);
  const imgH = it.pageId && it.rect ? h - U * 2.6 : 0;
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = U * 1.2;
  ctx.fillStyle = '#16161b';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, U * 0.5);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  if (imgH > 0) {
    const box: Box = { x: -w / 2 + U * 0.3, y: -h / 2 + U * 0.3, w: w - U * 0.6, h: imgH - U * 0.3 };
    drawPanelIn(ctx, project, it.pageId!, box, baseView(it.rect!, box.w / box.h, 'fill'), it.rect!, { bg: false });
  }
  ctx.strokeStyle = accent;
  ctx.lineWidth = U * 0.18;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, U * 0.5);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (imgH <= 0 && it.label) {
    // no panel: a monogram in an accent ring instead of an empty frame
    const rr = Math.min(w * 0.3, h * 0.24);
    const cy0 = -h / 2 + h * 0.36;
    const g = ctx.createRadialGradient(0, cy0, rr * 0.2, 0, cy0, rr);
    g.addColorStop(0, hexA(accent, 0.35)); g.addColorStop(1, hexA(accent, 0.08));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, cy0, rr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = accent; ctx.lineWidth = U * 0.12; ctx.stroke();
    const mono = it.label.replace(/[^\p{L}\d ]/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase() || '•';
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${rr * (mono.length > 1 ? 0.8 : 1)}px ${FONT_STACK.grotesk}`;
    ctx.fillText(mono, 0, cy0 + rr * 0.04);
  }
  const ly = imgH > 0 ? -h / 2 + imgH + U * 1.05 : it.label ? -h / 2 + h * 0.36 + Math.min(w * 0.3, h * 0.24) + U * 1.1 : -U * 0.5;
  ctx.fillStyle = '#fff';
  ctx.font = `700 ${U * 0.95}px ${FONT_STACK.grotesk}`;
  ctx.fillText(it.label.toUpperCase(), 0, ly, w - U * 0.6);
  if (it.sub) {
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = `500 ${U * 0.7}px ${FONT_STACK.inter}`;
    ctx.fillText(it.sub, 0, ly + U * 1.0, w - U * 0.6);
  }
  ctx.restore();
}

/** where each place sits (0..1 of the map); places not yet positioned are spread on a diagonal */
export function mapPoints(d: Diagram): { x: number; y: number; placed: boolean }[] {
  const n = d.items.length;
  return d.items.map((it, i) => (it.x != null && it.y != null ? { x: it.x, y: it.y, placed: true } : { x: 0.2 + (0.6 * (i + 0.5)) / Math.max(1, n), y: 0.3 + (0.4 * (i + 0.5)) / Math.max(1, n), placed: false }));
}

/**
 * Animated map. The camera opens on the whole map, travels to each place in
 * turn (the route draws as it goes), the pin drops with a pulse and its label,
 * then pulls back to show the whole journey.
 */
function drawMap(ctx: Ctx, project: Project, W: number, H: number, d: Diagram, local: number, dur: number, U: number, accent: string) {
  const n = d.items.length;
  const box = { x: 0, y: 0, w: W, h: H };
  const m = d.map;
  const area: Rect = m ? m.rect : { x: 0, y: 0, w: W, h: H };
  const pts = mapPoints(d).map((p) => ({ ...p, px: area.x + p.x * area.w, py: area.y + p.y * area.h }));
  const aspect = W / H;
  const whole: View = baseView(area, aspect, 'fit', 1.06);
  const zoomW = Math.max(area.w / 2.6, area.h * aspect / 2.6);
  const near = (i: number): View => ({ cx: pts[i].px, cy: pts[i].py, vw: zoomW });
  const intro = dur * 0.12, outro = dur * 0.14;
  const slot = n ? (dur - intro - outro) / n : 1;
  const cur = n ? Math.min(n - 1, Math.max(-1, Math.floor((local - intro) / slot))) : -1;
  const ease = EASE.cinematic;
  let view = whole;
  let travel = 0; // 0..1 of the trip to place `cur`
  if (local >= dur - outro && n) {
    const e = ease(clamp((local - (dur - outro)) / (outro * 0.8), 0, 1));
    const a = near(n - 1);
    view = { cx: lerp(a.cx, whole.cx, e), cy: lerp(a.cy, whole.cy, e), vw: lerp(a.vw, whole.vw, e) };
  } else if (cur >= 0) {
    travel = clamp((local - intro - cur * slot) / (slot * 0.42), 0, 1);
    const e = ease(travel);
    const a = cur === 0 ? whole : near(cur - 1), b = near(cur);
    // a long trip pulls back a little in the middle, like a camera on a crane
    const lift = Math.sin(Math.PI * e) * Math.hypot(b.cx - a.cx, b.cy - a.cy) * 0.35;
    view = { cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e), vw: lerp(a.vw, b.vw, e) + (cur === 0 ? 0 : lift) };
  }
  if (m) drawPanelIn(ctx, project, m.pageId, box, view, area, { bg: true });
  else if (encre) paperBackground(ctx, W, H, accent, U, local);
  else { ctx.drawImage(halftone(W, H, accent), 0, 0); }
  const s = W / view.vw;
  const toScreen = (x: number, y: number) => [W / 2 + (x - view.cx) * s, H / 2 + (y - view.cy) * s] as const;
  if (encre) { if (m) paperTexture(ctx, W, H, 0.4); drawMapInk(ctx, W, H, d, local, dur, U, accent, pts.map((p) => toScreen(p.px, p.py)), cur, travel, intro, slot, outro); return; }
  // routes drawn so far
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineWidth = U * 0.22;
  ctx.setLineDash([U * 0.7, U * 0.45]);
  ctx.strokeStyle = accent;
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = U * 0.4;
  for (let i = 1; i < n; i++) {
    const done = local >= dur - outro ? 1 : i < cur ? 1 : i === cur ? travel : 0;
    if (done <= 0) continue;
    const [x0, y0] = toScreen(pts[i - 1].px, pts[i - 1].py), [x1, y1] = toScreen(pts[i].px, pts[i].py);
    const mx = (x0 + x1) / 2 - (y1 - y0) * 0.15, my = (y0 + y1) / 2 + (x1 - x0) * 0.15;
    ctx.beginPath();
    const steps = 40;
    for (let k = 0; k <= steps * done; k++) {
      const t = k / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const x = a * x0 + b * mx + c * x1, y = a * y0 + b * my + c * y1;
      if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
  // pins and labels
  for (let i = 0; i < n; i++) {
    const shown = local >= dur - outro || i < cur || (i === cur && travel >= 0.85);
    if (!shown) continue;
    const t0 = intro + i * slot + slot * 0.36;
    const pop = local >= dur - outro && i > cur ? 1 : clamp((local - t0) / 0.35, 0, 1);
    const [x, y] = toScreen(pts[i].px, pts[i].py);
    const r = U * 0.55 * lerp(0.2, 1, easeOutBack(pop));
    if (i === cur && local < dur - outro) {
      const ph = ((local - t0) % 1.2) / 1.2;
      ctx.strokeStyle = hexA(accent, 0.8 * (1 - ph));
      ctx.lineWidth = U * 0.12;
      ctx.beginPath(); ctx.arc(x, y, r + U * 1.6 * ph, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = U * 0.5;
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = U * 0.14; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.restore();
    // label: full card on the current place, compact on the others
    const it = d.items[i];
    const big = i === cur && local < dur - outro;
    const la = big ? clamp((local - t0 - 0.15) / 0.3, 0, 1) : 1;
    if (la <= 0 || !it.label) continue;
    ctx.save();
    ctx.globalAlpha = la;
    const fs = U * (big ? 1.25 : 0.75);
    ctx.font = `700 ${fs}px ${FONT_STACK.grotesk}`;
    const tw = ctx.measureText(it.label.toUpperCase()).width;
    ctx.font = `500 ${fs * 0.62}px ${FONT_STACK.inter}`;
    const sw = big && it.sub ? ctx.measureText(it.sub).width : 0;
    const bw = Math.max(tw, sw) + fs * 1.4, bh = fs * (big && it.sub ? 2.35 : 1.55);
    let bx = x + r + U * 0.5, by = y - bh / 2;
    if (bx + bw > W - U) bx = x - r - U * 0.5 - bw;
    by = clamp(by, U, H - bh - U);
    ctx.fillStyle = 'rgba(12,12,16,0.86)';
    ctx.beginPath(); ctx.roundRect(bx, by + (1 - la) * U, bw, bh, fs * 0.3); ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(bx, by + (1 - la) * U, fs * 0.18, bh);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${fs}px ${FONT_STACK.grotesk}`;
    ctx.fillText(it.label.toUpperCase(), bx + fs * 0.6, by + (1 - la) * U + (big && it.sub ? fs * 0.78 : bh / 2));
    if (big && it.sub) { ctx.font = `500 ${fs * 0.62}px ${FONT_STACK.inter}`; ctx.fillStyle = 'rgba(255,255,255,0.78)'; ctx.fillText(it.sub, bx + fs * 0.6, by + (1 - la) * U + fs * 1.72); }
    ctx.restore();
  }
}


/** the map annotated like a comic: brush route with an arrow, felt-pen circles, numbered stamps, yellow captions */
function drawMapInk(ctx: Ctx, W: number, H: number, d: Diagram, local: number, dur: number, U: number, accent: string, scr: (readonly [number, number])[], cur: number, travel: number, intro: number, slot: number, outro: number) {
  const n = d.items.length, end = local >= dur - outro, b = boil(local) * 97;
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  for (let i = 1; i < n; i++) {
    const done = end ? 1 : i < cur ? 1 : i === cur ? travel : 0;
    if (done <= 0) continue;
    const [x0, y0] = scr[i - 1], [x1, y1] = scr[i];
    const full = bowPath(x0, y0, x1, y1, i % 2 ? 0.16 : -0.16, 60);
    // stop short of both places so the line never runs through the felt circles
    const gap = U * 1.7;
    const path = full.filter(([px, py]) => Math.hypot(px - x0, py - y0) > gap && Math.hypot(px - x1, py - y1) > gap);
    if (path.length < 2) continue;
    // paper halo first so the ink reads on dark and light map areas alike
    brush(ctx, path, U * 0.62, 'rgba(251,246,234,0.9)', 5 + i, done, U * 0.95);
    brush(ctx, path, U * 0.3, INK, 9 + i + b, done, U * 0.95);
    arrowHead(ctx, path, done, U * 1.1, INK);
  }
  for (let i = 0; i < n; i++) {
    const shown = end || i < cur || (i === cur && travel >= 0.85);
    if (!shown) continue;
    const t0 = intro + i * slot + slot * 0.36;
    const pop = end && i > cur ? 1 : clamp((local - t0) / 0.5, 0, 1);
    const [x, y] = scr[i];
    const big = i === cur && !end;
    // the exact spot: an ink dot
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(x, y, U * 0.26, 0, Math.PI * 2); ctx.fill();
    feltCircle(ctx, x, y, U * (big ? 1.5 : 1.05), accent, U * (big ? 0.34 : 0.26), pop, 31 * (i + 1) + b);
    // numbered stamp
    const sp = easeOutBack(clamp((local - t0 - 0.1) / 0.3, 0, 1));
    if (end && i > cur) { /* final recap: all stamps */ }
    const st = end ? 1 : sp;
    if (st > 0) {
      const r = U * 0.62 * st, bx = x - U * 1.35, by = y - U * 1.35;
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(bx + U * 0.12, by + U * 0.12, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = CAPTION; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = INK; ctx.lineWidth = U * 0.1; ctx.stroke();
      ctx.fillStyle = INK; ctx.font = `400 ${r * 1.25}px ${TITLE}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), bx, by + r * 0.06);
    }
    const it = d.items[i];
    const la = big ? clamp((local - t0 - 0.2) / 0.35, 0, 1) : 1;
    if (la <= 0 || !it.label) continue;
    // a place out of shot keeps its label out of shot too
    if (x < -U || x > W + U || y < -U || y > H + U) continue;
    const fs = U * (big ? 1.35 : 0.85);
    ctx.font = `400 ${fs}px ${TITLE}`;
    const tw = Math.min(W * 0.62, ctx.measureText(it.label.toUpperCase()).width + fs * 1.2);
    const th = fs * 1.25 + (big && it.sub ? fs * 0.7 : 0);
    const minY = (H > W ? H * 0.075 : H * 0.06) + U * 4.2, maxY = H - U * 4;
    // try right, left, above, below the place; then slide down until no label is hit
    const hits = (bx: number, by: number) => placed.some((q) => bx < q.x + q.w + U * 0.3 && q.x < bx + tw + U * 0.3 && by < q.y + q.h + U * 0.3 && q.y < by + th + U * 0.3)
      || scr.some(([px, py]) => px > bx - U && px < bx + tw + U && py > by - U && py < by + th + U);
    const cands: [number, number][] = [[x + U * 1.9, y - th / 2], [x - U * 1.9 - tw, y - th / 2], [x - tw / 2, y - U * 2 - th], [x - tw / 2, y + U * 2]];
    let lx = cands[0][0], ly = cands[0][1];
    search: for (let dy = 0; dy < H * 0.4; dy += th * 0.6) {
      for (const [cx0, cy0] of cands) {
        const bx = clamp(cx0, U * 1.2, W - tw - U * 1.2), by = clamp(cy0 + dy, minY, maxY);
        if (!hits(bx, by)) { lx = bx; ly = by; break search; }
      }
    }
    placed.push({ x: lx, y: ly, w: tw, h: th });
    caption(ctx, it.label, big ? it.sub : undefined, lx, ly, fs, { tilt: i % 2 ? 0.025 : -0.025, seed: 51 * (i + 1) + b, a: big ? la : 1, maxW: W * 0.62 });
  }
}

const FALLBACK_2D: Partial<Record<Diagram['kind'], Diagram['kind']>> = { orbit: 'ranking', cosmos: 'ranking', tiers: 'scale', world: 'timeline', tree: 'network', process: 'timeline', chart: 'scale', stars: 'network' };

/** a figure that counts up while its bar grows (manim's DecimalNumber) */
function fmtValue(v: number) {
  const a = Math.abs(v);
  if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + ' Md';
  if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + ' M';
  if (a >= 1e4) return Math.round(v / 1e3) + ' k';
  return a >= 100 ? String(Math.round(v)) : String(+v.toFixed(1));
}

/** a comic panel inside a scene of the visual systems, framed to fill its box */
export const pictureFor = (project: Project): Picture => (ctx, it, box, zoom = 1) => {
  if (!it.pageId || !it.rect || box.w < 1 || box.h < 1) return false;
  const pg = project.pages.find((p) => p.id === it.pageId);
  if (!pg || !getImage(pg.mediaId)) return false;
  const view = baseView(it.rect, box.w / box.h, 'fill');
  drawPanelIn(ctx, project, it.pageId, box, { ...view, vw: view.vw / Math.max(1, zoom) }, it.rect, { bg: false });
  return true;
};

function drawDiagram(ctx: Ctx, project: Project, W: number, H: number, d: Diagram, local: number, dur: number) {
  if (drawsVisual(d)) {
    // fonts and geography arrive once; the views redraw when they are there (the export waits for them)
    if (!vizReady(d)) void ensureViz(project.shots).then((ok) => { if (ok) notifyMedia(); });
    drawVisual(ctx, W, H, inTones(d, project), local, dur, pictureFor(project), { subtitles: project.subtitleStyle.on && project.subtitles.length > 0 });
    return;
  }
  const accent = project.accent;
  const vertical = H > W;
  const U = Math.min(W, H) * 0.035;
  const in3D = DIAGRAM_3D.includes(d.kind) && draw3D(ctx, project, d, W, H, local, dur);
  encre = !in3D && (project.diagramStyle ?? 'encre') === 'encre';
  inkT = local;
  if (!in3D) {
    if (d.kind !== 'map') { if (encre) paperBackground(ctx, W, H, accent, U, local); else ctx.drawImage(halftone(W, H, accent), 0, 0); }
    const fb = FALLBACK_2D[d.kind];
    if (fb) d = { ...d, kind: fb };
  }
  // the map fills the frame: drawn first, the title goes on top of it
  if (d.kind === 'map' && !in3D) drawMap(ctx, project, W, H, d, local, dur, U, accent);
  const z = 1 + 0.03 * easeInOutSine(clamp(local / dur, 0, 1));
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(z, z);
  ctx.translate(-W / 2, -H / 2);
  // title
  if (d.title && encre) {
    const a = clamp(local / 0.35, 0, 1);
    const ty = (vertical ? H * 0.075 : H * 0.06) + (d.kind === 'map' ? U * 0.6 : 0);
    caption(ctx, d.title, undefined, W / 2, ty, U * (vertical ? 2.3 : 2.0), { align: 'center', tilt: -0.03, seed: 3 + boil(local) * 17, a: easeOutBack(a), maxW: W * 0.86 });
  } else if (d.title) {
    const a = easeOutCubic(clamp(local / 0.4, 0, 1));
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `700 ${U * 1.8}px ${FONT_STACK.grotesk}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    const ty = vertical ? H * 0.11 : H * 0.12;
    ctx.fillText(d.title.toUpperCase(), W / 2, ty, W * 0.9);
    const tw = Math.min(W * 0.9, ctx.measureText(d.title.toUpperCase()).width);
    ctx.fillStyle = accent;
    ctx.fillRect(W / 2 - (tw / 2) * a, ty + U * 0.6, tw * a, U * 0.22);
    ctx.restore();
  }
  const n = d.items.length;
  if (!n || in3D) { ctx.restore(); if (encre) panelFrame(ctx, W, H, U, 1 + boil(local)); encre = false; return; }
  const span = Math.max(0.5, dur * 0.7);
  const appear = (i: number) => clamp((local - 0.35 - (i * span) / n) / 0.45, 0, 1);
  const top = vertical ? H * 0.17 : H * 0.22, bottom = H * 0.93;

  if (d.kind === 'map') {
    /* drawn before the title (see above) */
  } else if (d.kind === 'quote') {
    // a quotation: the words appear as they are read, then the source signs it
    const it = d.items[0];
    const words = (it.label || '').split(/\s+/).filter(Boolean);
    const hasImg = !!(it.pageId && it.rect);
    const box = vertical ? { x: W * 0.1, y: top + U * 2, w: W * 0.8, h: (bottom - top) * (hasImg ? 0.5 : 0.75) } : { x: hasImg ? W * 0.42 : W * 0.12, y: top + U, w: hasImg ? W * 0.5 : W * 0.76, h: bottom - top - U * 3 };
    if (hasImg) {
      const a = easeOutCubic(clamp((local - 0.1) / 0.6, 0, 1));
      const iw = vertical ? W * 0.7 : W * 0.3, ih = vertical ? (bottom - top) * 0.36 : (bottom - top) * 0.8;
      const ix = vertical ? (W - iw) / 2 : W * 0.07, iy = vertical ? bottom - ih - U : top + (bottom - top - ih) / 2;
      ctx.save(); ctx.globalAlpha = a;
      const pb: Box = { x: ix, y: iy + (1 - a) * U * 2, w: iw, h: ih };
      if (encre) inkBox(ctx, pb.x, pb.y, pb.w, pb.h, { fill: PAPER_CARD, lw: U * 0.16, shadow: accent, shadowOff: U * 0.45, seed: 77 + boil(local) });
      drawPanelIn(ctx, project, it.pageId!, pb, baseView(it.rect!, pb.w / pb.h, 'fill'), it.rect!, { bg: false });
      if (encre) { ctx.strokeStyle = INK; ctx.lineWidth = U * 0.16; ctx.strokeRect(pb.x, pb.y, pb.w, pb.h); }
      else { ctx.strokeStyle = accent; ctx.lineWidth = U * 0.18; ctx.strokeRect(pb.x, pb.y, pb.w, pb.h); }
      ctx.restore();
    }
    const qFont = (f: number) => (encre ? `700 ${f}px ${LETTER}` : `600 ${f}px ${FONT_STACK.grotesk}`);
    if (encre) { box.x += U * 1.2; box.w -= U * 2.4; }
    let fs = U * (words.length > 18 ? 1.5 : words.length > 10 ? 1.9 : 2.4);
    ctx.font = qFont(fs);
    const lines: string[] = [];
    const wrap = () => { lines.length = 0; let cur = ''; for (const w of words) { const t2 = cur ? cur + ' ' + w : w; if (ctx.measureText(t2).width > box.w && cur) { lines.push(cur); cur = w; } else cur = t2; } if (cur) lines.push(cur); };
    wrap();
    while (lines.length * fs * 1.25 > box.h * 0.8 && fs > U) { fs *= 0.9; ctx.font = qFont(fs); wrap(); }
    const per = Math.max(0.05, Math.min(0.22, (dur * 0.55) / Math.max(1, words.length)));
    const shown = Math.floor(clamp((local - 0.3) / per, 0, words.length));
    const y0 = box.y + fs * 1.4;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    if (encre) {
      // the quotation is said: a real speech balloon, its tail toward the speaker's panel
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const bw = widest + fs * 2.6, bh = lines.length * fs * 1.25 + fs * 2.2;
      const bx = box.x + (box.w - widest) / 2 - fs * 1.3, by = y0 - fs * 1.1;
      const pop = easeOutBack(clamp(local / 0.35, 0, 1));
      const tx = hasImg ? (vertical ? W / 2 + W * 0.12 : W * 0.3) : bx + bw * 0.22;
      const ty = hasImg ? (vertical ? by + bh + U * 3 : (top + bottom) / 2) : by + bh + fs * 2.2;
      ctx.save();
      ctx.translate(bx + bw / 2, by + bh / 2); ctx.scale(pop, pop); ctx.translate(-(bx + bw / 2), -(by + bh / 2));
      balloon(ctx, bx, by, bw, bh, tx, ty, U * 0.18, 5 + boil(local));
      ctx.restore();
      box.x = bx + (bw - widest) / 2;
    } else {
      ctx.fillStyle = accent;
      ctx.font = `700 ${fs * 2.6}px ${FONT_STACK.grotesk}`;
      ctx.globalAlpha = clamp(local / 0.3, 0, 1);
      ctx.fillText('«', box.x - fs * 0.4, box.y - fs * 0.9);
      ctx.globalAlpha = 1;
    }
    ctx.font = qFont(fs);
    let k = 0;
    lines.forEach((ln, li) => {
      let x = box.x;
      for (const w of ln.split(' ')) {
        const a = clamp((local - 0.3 - k * per) / 0.25, 0, 1);
        if (a > 0) { ctx.globalAlpha = a; ctx.fillStyle = encre ? INK : '#fff'; ctx.fillText(w, x, y0 + li * fs * 1.25 + (1 - a) * fs * 0.3); }
        x += ctx.measureText(w + ' ').width;
        k++;
      }
    });
    ctx.globalAlpha = 1;
    if (it.sub && shown >= words.length && encre) {
      const a = clamp((local - 0.3 - words.length * per - 0.2) / 0.4, 0, 1);
      caption(ctx, '— ' + it.sub, undefined, box.x + box.w * 0.15, y0 + lines.length * fs * 1.25 + fs * 1.6, fs * 0.75, { tilt: 0.02, seed: 9 + boil(local), a: easeOutBack(a), maxW: W * 0.8 });
    } else if (it.sub && shown >= words.length) {
      const a = easeOutCubic(clamp((local - 0.3 - words.length * per - 0.2) / 0.4, 0, 1));
      ctx.globalAlpha = a;
      ctx.fillStyle = accent;
      ctx.font = `700 ${fs * 0.55}px ${FONT_STACK.inter}`;
      ctx.fillText('— ' + it.sub, box.x, y0 + lines.length * fs * 1.25 + fs * 0.5);
      ctx.globalAlpha = 1;
    }
  } else if (d.kind === 'scale') {
    // manim-style chart: axes are drawn on, bars grow, the figures count up
    const vals = itemValues(d);
    const numeric = d.items.every((it) => Number.isFinite(parseFloat(String(it.sub ?? '').replace(/\s/g, '').replace(',', '.'))));
    const vmax = Math.max(...vals), vmin = Math.min(...vals);
    const useLog = vmax / Math.max(1e-9, vmin) > 40;
    const norm = (v: number) => (useLog ? Math.log1p(v) / Math.log1p(vmax) : v / vmax);
    const ax = EASE.standard(clamp((local - 0.15) / 0.6, 0, 1));
    ctx.strokeStyle = encre ? INK : 'rgba(255,255,255,0.6)';
    ctx.lineWidth = U * (encre ? 0.2 : 0.12);
    ctx.lineCap = 'round';
    const valueFont = (f: number) => (encre ? `400 ${f * 1.25}px ${TITLE}` : `700 ${f}px ${FONT_STACK.grotesk}`);
    /** a printed bar: flat spot colour, a band of dots on its shaded side, ink outline */
    const inkBar = (x: number, y: number, w: number, h: number, i: number) => {
      if (w <= 0 || h <= 0) return;
      inkBox(ctx, x, y, w, h, { fill: accent, lw: U * 0.14, shadow: INK, shadowOff: U * 0.22, seed: 300 + i + boil(local) * 13, amp: U * 0.03 });
      if (vertical) benDay(ctx, x, y + h * 0.62, w, h * 0.38, INK, U * 0.45, 'flat', 0.35);
      else benDay(ctx, x + w * 0.62, y, w * 0.38, h, INK, U * 0.45, 'right', 0.35);
    };
    if (!vertical) {
      const x0 = W * 0.07, x1 = W * 0.95, yb = bottom - U * 1.4, yt = top + U * 0.8;
      ctx.beginPath(); ctx.moveTo(x0, yb); ctx.lineTo(x0 + (x1 - x0) * ax, yb); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0, yb); ctx.lineTo(x0, yb - (yb - yt) * ax); ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.12 * ax; ctx.setLineDash([U * 0.4, U * 0.4]); ctx.lineWidth = U * 0.06;
      for (let k = 1; k <= 4; k++) { const y = yb - ((yb - yt) * k) / 4; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
      ctx.restore();
      const step = (x1 - x0) / n, ch = Math.min((yb - yt) * 0.42, step * 1.1), cw = Math.min(step * 0.86, ch * 0.95);
      d.items.forEach((it, i) => {
        const g = EASE.enter(appear(i));
        const cx = x0 + step * (i + 0.5);
        const bh = (yb - yt - ch - U) * norm(vals[i]) * g;
        if (encre) inkBar(cx - step * 0.22, yb - bh, step * 0.44, bh, i);
        else {
          const grad = ctx.createLinearGradient(0, yb - bh, 0, yb);
          grad.addColorStop(0, accent); grad.addColorStop(1, hexA(accent, 0.25));
          ctx.fillStyle = grad;
          ctx.fillRect(cx - step * 0.22, yb - bh, step * 0.44, bh);
        }
        card(ctx, project, { ...it, sub: numeric ? undefined : it.sub }, cx, yb - bh - ch / 2 - U * 0.3, cw, ch, appear(i), accent, U);
        if (numeric && g > 0) {
          ctx.fillStyle = encre ? '#fff' : '#fff'; ctx.font = valueFont(U * 1.1); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          if (encre) { ctx.lineWidth = U * 0.25; ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.strokeText(fmtValue(vals[i] * g), cx, yb - bh / 2, step * 0.9); }
          ctx.fillText(fmtValue(vals[i] * g), cx, yb - bh / 2, step * 0.9);
        }
      });
    } else {
      const x0 = W * 0.08, x1 = W * 0.94, y0 = top + U, y1 = bottom - U;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0, y0 + (y1 - y0) * ax); ctx.stroke();
      const step = (y1 - y0) / n, ch = step * 0.84, cw = Math.min(W * 0.3, ch * 0.9);
      d.items.forEach((it, i) => {
        const g = EASE.enter(appear(i));
        const cy = y0 + step * (i + 0.5);
        card(ctx, project, { ...it, sub: numeric ? undefined : it.sub }, x0 + U * 0.6 + cw / 2, cy, cw, ch, appear(i), accent, U);
        const bx = x0 + cw + U * 1.2, bw = (x1 - bx) * norm(vals[i]) * g;
        if (encre) inkBar(bx, cy - ch * 0.18, bw, ch * 0.36, i);
        else {
          const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
          grad.addColorStop(0, hexA(accent, 0.3)); grad.addColorStop(1, accent);
          ctx.fillStyle = grad;
          ctx.fillRect(bx, cy - ch * 0.18, bw, ch * 0.36);
        }
        if (numeric && g > 0) {
          ctx.fillStyle = encre ? INK : '#fff'; ctx.font = valueFont(U * 1.1); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
          ctx.fillText(fmtValue(vals[i] * g), bx + U * 0.4, cy - ch * 0.32);
        }
      });
    }
  } else if (d.kind === 'timeline') {
    if (vertical) {
      const x = W / 2, y0 = top + U, y1 = bottom - U;
      const step = (y1 - y0) / Math.max(1, n);
      const prog = clamp((local - 0.3) / span, 0, 1);
      if (encre) brush(ctx, [[x, y0], [x, y0 + (y1 - y0) * 0.5], [x, y1]], U * 0.4, INK, 41 + boil(local), prog);
      else {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x - U * 0.1, y0, U * 0.2, y1 - y0);
      ctx.fillStyle = accent;
      ctx.fillRect(x - U * 0.1, y0, U * 0.2, (y1 - y0) * prog);
      }
      const cw = W * 0.4, ch = Math.min(step * 0.92, cw * 0.95);
      d.items.forEach((it, i) => {
        const cy = y0 + step * (i + 0.5), a = appear(i);
        ctx.fillStyle = a > 0 ? accent : encre ? 'rgba(21,18,15,0.25)' : 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(x, cy, U * 0.45, 0, Math.PI * 2); ctx.fill();
        if (encre) { ctx.strokeStyle = INK; ctx.lineWidth = U * 0.14; ctx.stroke(); }
        card(ctx, project, it, i % 2 ? x + U + cw / 2 : x - U - cw / 2, cy, cw, ch, a, accent, U);
      });
    } else {
      const y = (top + bottom) / 2, x0 = W * 0.06, x1 = W * 0.94;
      const step = (x1 - x0) / Math.max(1, n);
      const prog = clamp((local - 0.3) / span, 0, 1);
      if (encre) brush(ctx, [[x0, y], [(x0 + x1) / 2, y], [x1, y]], U * 0.4, INK, 41 + boil(local), prog);
      else {
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fillRect(x0, y - U * 0.1, x1 - x0, U * 0.2);
      ctx.fillStyle = accent;
      ctx.fillRect(x0, y - U * 0.1, (x1 - x0) * prog, U * 0.2);
      }
      const cw = Math.min(step * 0.92, W * 0.24), ch = (bottom - top) / 2 - U * 1.2;
      d.items.forEach((it, i) => {
        const cx = x0 + step * (i + 0.5), a = appear(i);
        ctx.fillStyle = a > 0 ? accent : encre ? 'rgba(21,18,15,0.25)' : 'rgba(255,255,255,0.3)';
        ctx.beginPath(); ctx.arc(cx, y, U * 0.45, 0, Math.PI * 2); ctx.fill();
        if (encre) { ctx.strokeStyle = INK; ctx.lineWidth = U * 0.14; ctx.stroke(); }
        card(ctx, project, it, cx, i % 2 ? y + U + ch / 2 : y - U - ch / 2, cw, ch, a, accent, U);
      });
    }
  } else if (d.kind === 'versus') {
    const [A, B] = d.items;
    const cw = vertical ? W * 0.62 : W * 0.34, ch = vertical ? (bottom - top) / 2 - U * 2 : (bottom - top) * 0.85;
    const pa = vertical ? [W / 2, top + ch / 2 + U] : [W * 0.26, (top + bottom) / 2];
    const pb = vertical ? [W / 2, bottom - ch / 2 - U] : [W * 0.74, (top + bottom) / 2];
    if (A) card(ctx, project, A, pa[0], pa[1], cw, ch, appear(0), accent, U);
    if (B) card(ctx, project, B, pb[0], pb[1], cw, ch, appear(Math.min(1, n - 1)), accent, U);
    const va = easeOutBack(clamp((local - 0.35 - span * 0.5) / 0.35, 0, 1));
    if (va > 0) {
      ctx.save();
      ctx.translate((pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2);
      ctx.scale(va, va);
      ctx.rotate(-0.08);
      ctx.fillStyle = accent;
      ctx.beginPath();
      for (let k = 0; k < 16; k++) {
        const r = (k % 2 ? 2.2 : 3.4) * U, ang = (k / 16) * Math.PI * 2;
        ctx.lineTo(Math.cos(ang) * r, Math.sin(ang) * r);
      }
      ctx.closePath();
      if (encre) { ctx.save(); ctx.translate(U * 0.3, U * 0.3); ctx.fillStyle = INK; ctx.fill(); ctx.restore(); ctx.fillStyle = CAPTION; }
      ctx.fill();
      if (encre) { ctx.lineWidth = U * 0.18; ctx.strokeStyle = INK; ctx.stroke(); }
      ctx.font = `${U * 2.6}px ${FONT_STACK.bangers}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = U * 0.3;
      ctx.strokeStyle = '#000';
      ctx.strokeText('VS', 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillText('VS', 0, 0);
      ctx.restore();
    }
  } else if (d.kind === 'ranking') {
    const rows = n, rh = (bottom - top) / rows;
    const cw = vertical ? W * 0.62 : W * 0.5;
    d.items.forEach((it, i) => {
      const order = rows - 1 - i; // countdown: last rank appears first
      const a = appear(order);
      const cy = top + rh * (i + 0.5);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.font = `${rh * 0.6}px ${FONT_STACK.bangers}`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      if (encre) {
        ctx.lineJoin = 'round';
        ctx.fillStyle = INK; ctx.fillText(`#${i + 1}`, W / 2 - cw / 2 - U * 0.6 + U * 0.25, cy + U * 0.25);
        ctx.lineWidth = U * 0.18; ctx.strokeStyle = INK; ctx.strokeText(`#${i + 1}`, W / 2 - cw / 2 - U * 0.6, cy);
      }
      ctx.fillStyle = accent;
      ctx.fillText(`#${i + 1}`, W / 2 - cw / 2 - U * 0.6, cy);
      ctx.restore();
      card(ctx, project, it, W / 2 + U, cy, cw, rh * 0.86, a, accent, U);
    });
  } else {
    // network: first item at the centre when there are 4+, others around
    const cx = W / 2, cy = (top + bottom) / 2;
    const hub = n >= 4;
    const ring = hub ? d.items.slice(1) : d.items;
    // cards never overlap: the ring is as tall as the space allows, the cards as big as the ring allows
    const avail = (bottom - top) / 2;
    let cs = Math.min(W, H) * (n > 5 ? 0.2 : 0.25);
    if (hub) cs = Math.min(cs, (avail * 0.55) / 1.15); // leaves a visible gap (and the link) between centre and ring
    const Ry = hub ? Math.max(cs * 1.15, avail - (cs * 1.15) / 2) : Math.min(W * 0.36, (bottom - top) * 0.36);
    const Rx = vertical ? Math.min(W * 0.36, Ry * 0.95) : Math.min(W * 0.4, Math.max(Ry * 1.6, cs * 2.2));
    const pos = d.items.map((_, i) => {
      if (hub && i === 0) return [cx, cy];
      const k = hub ? i - 1 : i, m = ring.length;
      const ang = -Math.PI / 2 + (k / m) * Math.PI * 2;
      return [cx + Math.cos(ang) * Rx, cy + Math.sin(ang) * Ry];
    });
    const linkT = clamp((local - 0.35 - span) / 0.5, 0, 1);
    const links: Diagram['links'] = d.links.length ? d.links : hub ? ring.map((_, k) => ({ a: 0, b: k + 1 })) : [];
    ctx.save();
    // colour = nature of the relation, line = how sure it is (fact, reading, hypothesis)
    const KIND_COL: Record<string, string> = { allie: accent, ennemi: '#ff4d4d', famille: '#6cb8ff', autre: '#d9d9e0' };
    const DASH: Record<string, number[]> = { source: [], interpretation: [U * 0.9, U * 0.5], hypothese: [U * 0.15, U * 0.45] };
    ctx.lineWidth = U * 0.2;
    ctx.lineCap = 'round';
    for (const [li, l] of links.entries()) {
      const pa = pos[l.a], pb = pos[l.b];
      if (!pa || !pb) continue;
      const e = clamp(linkT * links.length - li * 0.5, 0, 1);
      if (e <= 0) continue;
      ctx.strokeStyle = KIND_COL[l.kind ?? ''] ?? accent;
      ctx.setLineDash(l.status ? DASH[l.status] : [U * 0.6, U * 0.4]);
      ctx.globalAlpha = l.status === 'hypothese' ? 0.8 : 1;
      if (encre) {
        const col = l.kind && l.kind !== 'autre' ? (KIND_COL[l.kind] ?? INK) : INK;
        const path = bowPath(pa[0], pa[1], pb[0], pb[1], 0.06, 30);
        const dash = l.status === 'hypothese' ? U * 0.35 : l.status === 'interpretation' ? U * 0.9 : undefined;
        brush(ctx, path, U * 0.5, col, 60 + li + boil(local) * 7, e, dash);
      } else {
        ctx.beginPath();
        ctx.moveTo(pa[0], pa[1]);
        ctx.lineTo(lerp(pa[0], pb[0], e), lerp(pa[1], pb[1], e));
        ctx.stroke();
      }
      if (l.label && e >= 1 && encre) {
        const mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2;
        ctx.save(); ctx.setLineDash([]);
        ctx.font = `400 ${U * 0.75}px ${TITLE}`;
        const tw = ctx.measureText(l.label.toUpperCase()).width + U * 0.75;
        caption(ctx, l.label + (l.status === 'hypothese' ? ' ?' : ''), undefined, mx - tw / 2, my - U * 0.55, U * 0.75, { tilt: (li % 2 ? 1 : -1) * 0.04, seed: 90 + li, fill: '#fff' });
        ctx.restore();
      } else if (l.label && e >= 1) {
        const mx = (pa[0] + pb[0]) / 2, my = (pa[1] + pb[1]) / 2;
        ctx.save();
        ctx.setLineDash([]);
        ctx.font = `700 ${U * 0.7}px ${FONT_STACK.grotesk}`;
        const tw = ctx.measureText(l.label.toUpperCase()).width;
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.roundRect(mx - tw / 2 - U * 0.4, my - U * 0.55, tw + U * 0.8, U * 1.1, U * 0.55);
        ctx.fill();
        ctx.fillStyle = '#140700';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(l.label.toUpperCase() + (l.status === 'hypothese' ? ' ?' : ''), mx, my);
        ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    // legend, only when the diagram mixes certainties
    const used = [...new Set(links.map((l) => l.status).filter(Boolean))] as string[];
    if (used.length && linkT > 0) {
      const LBL: Record<string, string> = { source: 'Fait sourcé', interpretation: 'Interprétation', hypothese: 'Hypothèse' };
      ctx.globalAlpha = clamp(linkT * 2, 0, 1);
      ctx.font = `600 ${U * 0.62}px ${FONT_STACK.inter}`;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      let lx = W * 0.05;
      const ly = H - U * 1.6;
      for (const k of ['source', 'interpretation', 'hypothese'].filter((x) => used.includes(x))) {
        ctx.strokeStyle = encre ? INK : '#fff';
        ctx.setLineDash(DASH[k]);
        ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(lx + U * 2, ly); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = encre ? INK : 'rgba(255,255,255,0.85)';
        if (encre) ctx.font = `700 ${U * 0.7}px ${LETTER}`;
        ctx.fillText(LBL[k], lx + U * 2.4, ly);
        lx += U * 2.8 + ctx.measureText(LBL[k]).width + U * 1.2;
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    d.items.forEach((it, i) => card(ctx, project, it, pos[i][0], pos[i][1], cs, cs * 1.15, appear(i), accent, U));
  }
  ctx.restore();
  if (encre) panelFrame(ctx, W, H, U, 1 + boil(local));
  encre = false;
}

/* ---------------------------------------------------- print & lens */

let paperTile: HTMLCanvasElement | null = null;
/** printed-comic feel: warm paper fibres and a faint halftone over the comic art */
function drawPaper(ctx: Ctx, W: number, H: number, amount: number) {
  if (amount <= 0) return;
  if (!paperTile) {
    paperTile = document.createElement('canvas');
    paperTile.width = paperTile.height = 192;
    const x = paperTile.getContext('2d')!;
    const im = x.createImageData(192, 192);
    const rnd = rng(hashSeed('paper'));
    for (let i = 0; i < im.data.length; i += 4) {
      const p = i / 4, px = p % 192, py = (p / 192) | 0;
      const fibre = Math.sin(px * 0.9 + Math.sin(py * 0.13) * 6) * 8 + (rnd() - 0.5) * 26;
      const dot = ((px % 6) - 3) ** 2 + ((py % 6) - 3) ** 2 < 3 ? -18 : 0;
      const v = 236 + fibre + dot;
      im.data[i] = v; im.data[i + 1] = v - 6; im.data[i + 2] = v - 18; im.data[i + 3] = 255;
    }
    x.putImageData(im, 0, 0);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.55 * amount;
  ctx.fillStyle = ctx.createPattern(paperTile, 'repeat')!;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** lens split on impacts: red and blue fringes that settle in a few frames */
function chroma(ctx: Ctx, W: number, H: number, src: HTMLCanvasElement, amount: number) {
  if (amount <= 0.02) return;
  const d = Math.max(1, Math.round(Math.min(W, H) * 0.012 * amount));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.5 * amount;
  ctx.filter = 'sepia(1) saturate(6) hue-rotate(-50deg)';
  ctx.drawImage(src, -d, 0);
  ctx.filter = 'sepia(1) saturate(6) hue-rotate(170deg)';
  ctx.drawImage(src, d, 0);
  ctx.restore();
}

/* ---------------------------------------------------- vignette & grain */

let grainTile: HTMLCanvasElement | null = null;
function drawLook(ctx: Ctx, project: Project, W: number, H: number, t: number) {
  const look = project.look;
  if (!look) return;
  if (look.vignette > 0) {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${0.75 * look.vignette})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  if (look.grain > 0) {
    if (!grainTile) {
      grainTile = document.createElement('canvas');
      grainTile.width = grainTile.height = 256;
      const x = grainTile.getContext('2d')!;
      const im = x.createImageData(256, 256);
      const rnd = rng(hashSeed('grain'));
      for (let i = 0; i < im.data.length; i += 4) {
        const v = rnd() * 255;
        im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
        im.data[i + 3] = 255;
      }
      x.putImageData(im, 0, 0);
    }
    ctx.save();
    ctx.globalAlpha = 0.09 * look.grain;
    ctx.globalCompositeOperation = 'overlay';
    const pat = ctx.createPattern(grainTile, 'repeat')!;
    const f = Math.floor(t * 24);
    ctx.translate((f * 97) % 256, (f * 61) % 256);
    ctx.fillStyle = pat;
    ctx.fillRect(-256, -256, W + 512, H + 512);
    ctx.restore();
  }
}

/** typography that belongs to each title staging */
const TITLE_PRESET: Record<string, Caption['preset']> = { encre: 'comic', news: 'tiktok', minimal: 'editorial', archive: 'editorial', cinema: 'cinema', cosmic: 'cinema', tactical: 'clean' };

/** title card staging per art direction (backgrounds only: the text is the shot's caption) */
function drawTitleStyle(ctx: Ctx, W: number, H: number, style: string, local: number, accent: string, bg: string): boolean {
  const U = Math.min(W, H) * 0.035;
  const r = rng(hashSeed('title-' + style));
  switch (style) {
    case 'news': {
      // newsroom: deep blue, a red alert band that slides in, thin data rules running
      ctx.fillStyle = '#0b1630'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
      for (let y = 0; y < H; y += U * 1.2) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      const e = easeOutCubic(clamp(local / 0.45, 0, 1));
      ctx.fillStyle = accent; ctx.fillRect(0, H * 0.62, W * e, U * 1.6);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, H * 0.62 + U * 1.6, W * e * 0.7, U * 0.25);
      const off = (local * W * 0.25) % (U * 4);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let x = -off; x < W; x += U * 4) ctx.fillRect(x, H * 0.62 + U * 2.2, U * 2.2, U * 0.12);
      return true;
    }
    case 'minimal': {
      ctx.fillStyle = bg && bg !== '#0E0E11' ? bg : '#f4f2ee'; ctx.fillRect(0, 0, W, H);
      const e = easeOutCubic(clamp(local / 0.6, 0, 1));
      ctx.fillStyle = '#111';
      ctx.fillRect(W * 0.08, H * 0.36, (W * 0.84) * e, Math.max(1, U * 0.06));
      ctx.fillRect(W * 0.08 + W * 0.84 * (1 - e), H * 0.64, W * 0.84 * e, Math.max(1, U * 0.06));
      return true;
    }
    case 'cinema': {
      ctx.fillStyle = '#050505'; ctx.fillRect(0, 0, W, H);
      const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.max(W, H) * 0.6);
      g.addColorStop(0, hexA(accent, 0.12)); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const bar = H * 0.12 * easeOutCubic(clamp(local / 0.8, 0, 1));
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
      return true;
    }
    case 'cosmic': {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#05040c'); g.addColorStop(1, '#120a2a');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // stars drifting slowly toward the viewer
      for (let i = 0; i < 160; i++) {
        const x0 = r() - 0.5, y0 = r() - 0.5, z = ((r() + local * 0.06) % 1) + 0.05;
        const x = W / 2 + (x0 / z) * W * 0.25, y = H / 2 + (y0 / z) * H * 0.25;
        if (x < 0 || x > W || y < 0 || y > H) continue;
        ctx.fillStyle = `rgba(255,255,255,${Math.min(1, 0.25 / z)})`;
        ctx.fillRect(x, y, Math.max(1, 1.6 / z), Math.max(1, 1.6 / z));
      }
      const neb = ctx.createRadialGradient(W * 0.7, H * 0.3, 0, W * 0.7, H * 0.3, Math.max(W, H) * 0.5);
      neb.addColorStop(0, hexA(accent, 0.25)); neb.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = neb; ctx.fillRect(0, 0, W, H);
      return true;
    }
    case 'tactical': {
      ctx.fillStyle = bg || '#0a1418'; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = hexA(accent, 0.12); ctx.lineWidth = 1;
      for (let x = 0; x < W; x += U * 2) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (let y = 0; y < H; y += U * 2) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      // a scanning line and corner brackets
      const sy = (local * 0.35 % 1) * H;
      ctx.fillStyle = hexA(accent, 0.18); ctx.fillRect(0, sy, W, U * 0.15);
      ctx.strokeStyle = accent; ctx.lineWidth = U * 0.12;
      const m = U * 1.5, l = U * 2.5;
      for (const [x, y, dx, dy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
        ctx.beginPath(); ctx.moveTo(x, y + dy * l); ctx.lineTo(x, y); ctx.lineTo(x + dx * l, y); ctx.stroke();
      }
      return true;
    }
    case 'archive': {
      // aged paper, sepia, a thin double frame
      paperBackground(ctx, W, H, '#8a5a2b', U, 0);
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(181,120,60,0.22)'; ctx.fillRect(0, 0, W, H); ctx.restore();
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.6);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,35,10,0.45)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = 'rgba(60,35,10,0.7)'; ctx.lineWidth = U * 0.12;
      ctx.strokeRect(U * 1.2, U * 1.2, W - U * 2.4, H - U * 2.4);
      ctx.lineWidth = U * 0.05; ctx.strokeRect(U * 1.6, U * 1.6, W - U * 3.2, H - U * 3.2);
      return true;
    }
    default: return false;
  }
}

/** the ground of a title, lit like a film: slow gas in the colour of the video, a light behind the words, dust in it; false without WebGL 2 */
function filmedTitle(ctx: Ctx, W: number, H: number, local: number, accent: string, words: string): boolean {
  const seed = hashSeed(words || 'titre'), n = nebula(W, H, seed, ['#06070b', mix('#27476e', accent, 0.35), mix(accent, '#ffffff', 0.12)]);
  if (!n) return false;
  const z = 1.1 + 0.02 * local, U = Math.min(W, H) / 1080, r = rng(seed + 3);
  ctx.save();
  ctx.fillStyle = '#06070b'; ctx.fillRect(0, 0, W, H); ctx.globalAlpha = 0.85; ctx.drawImage(n, -W * (z - 1) / 2, -H * (z - 1) / 2, W * z, H * z); ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'screen';
  const g = ctx.createRadialGradient(W / 2, H * 0.47, 0, W / 2, H * 0.5, Math.max(W, H) * 0.42);
  g.addColorStop(0, hexA(mix(accent, '#ffffff', 0.45), 0.42)); g.addColorStop(0.35, hexA(accent, 0.2)); g.addColorStop(1, hexA(accent, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const d = r(), x = (((r() + local * (0.006 + 0.03 * d) * (r() < 0.5 ? 1 : -1)) % 1) + 1) % 1 * W, y = (((r() - local * (0.008 + 0.025 * d)) % 1) + 1) % 1 * H, s = (1.2 + 9 * d ** 4) * U, near = 1 - Math.min(1, Math.hypot((x - W / 2) / W, (y - H * 0.47) / H) * 1.6), a = (0.08 + 0.5 * near) * (0.55 + 0.45 * Math.sin(local * (0.8 + r()) + i)) * (1 - 0.6 * d ** 4);
    const p = ctx.createRadialGradient(x, y, 0, x, y, s); p.addColorStop(0, hexA('#fff4e0', a)); p.addColorStop(0.5, hexA('#fff4e0', a * 0.5)); p.addColorStop(1, hexA('#fff4e0', 0)); ctx.fillStyle = p; ctx.fillRect(x - s, y - s, 2 * s, 2 * s);
  }
  ctx.globalCompositeOperation = 'source-over';
  const v = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.56); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.72)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  return true;
}
function drawTitleCard(ctx: Ctx, W: number, H: number, shot: Shot, local: number, accent: string, inkStyle = false, style?: string, bg?: string) {
  if (!shot.titleBg && style && style !== 'encre' && style !== 'neon' && drawTitleStyle(ctx, W, H, style, local, accent, bg ?? '')) return;
  // filmed unless the printed page was asked for by name: gas lit from behind the words, dust crossing the light
  if (!shot.titleBg && !style && filmedTitle(ctx, W, H, local, accent, shot.caption.text)) return;
  if (inkStyle && !shot.titleBg && style !== 'neon') {
    // printed look: newsprint, a band of spot-colour dots, a panel border
    const U = Math.min(W, H) * 0.035;
    paperBackground(ctx, W, H, accent, U, local);
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.55, 0); ctx.lineTo(0, H * 0.35); ctx.closePath(); ctx.clip();
    benDay(ctx, 0, 0, W, H, INK, U * 0.7, 'left', 0.18);
    ctx.restore();
    panelFrame(ctx, W, H, U, 7 + boil(local));
    return;
  }
  ctx.fillStyle = shot.titleBg || '#0E0E11';
  ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.5, H * (0.55 - local * 0.01), 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.7);
  g.addColorStop(0, hexA(accent, 0.22));
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

/* -------------------------------------------------------------- captions */

function wrap(ctx: Ctx, text: string, maxW: number) {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}

const PRESET = {
  tiktok: { font: FONT_STACK.anton, weight: '400', upper: true, fill: '#FFFFFF', stroke: '#000000' as string | null, strokeW: 0.16, hi: '#FFE14D', box: null as null | string, rot: 0, lh: 1.08, scale: 1, glow: false },
  comic: { font: FONT_STACK.bangers, weight: '400', upper: true, fill: '#111111', stroke: null, strokeW: 0, hi: '#D7261E', box: '#FFE14D', rot: -1.5, lh: 1.1, scale: 0.9, glow: false },
  clean: { font: FONT_STACK.inter, weight: '700', upper: false, fill: '#FFFFFF', stroke: null, strokeW: 0, hi: '#FFB020', box: 'rgba(10,10,12,0.66)', rot: 0, lh: 1.25, scale: 0.72, glow: false },
  impact: { font: FONT_STACK.bangers, weight: '400', upper: true, fill: '#FFD400', stroke: '#000000', strokeW: 0.14, hi: '#FF5A1F', box: null, rot: -4, lh: 1.0, scale: 1.45, glow: false },
  cinema: { font: FONT_STACK.grotesk, weight: '600', upper: false, fill: '#FFFFFF', stroke: null, strokeW: 0, hi: '#FFB020', box: null, rot: 0, lh: 1.25, scale: 0.6, glow: false },
  neon: { font: FONT_STACK.grotesk, weight: '700', upper: true, fill: '#FFFFFF', stroke: null, strokeW: 0, hi: '#FF5A1F', box: null, rot: 0, lh: 1.1, scale: 0.85, glow: true },
  // dark ink on a light page (magazine, archive, minimal titles); the key word takes the accent
  editorial: { font: FONT_STACK.inter, weight: '800', upper: false, fill: '#141414', stroke: null, strokeW: 0, hi: '#C8102E', box: null, rot: 0, lh: 1.16, scale: 0.95, glow: false },
};

/** a style of caption, its yellow and amber in the shades of the channel's colour when the video plays on them */
function presetOf(id: string): (typeof PRESET)[keyof typeof PRESET] {
  const P = PRESET[id as keyof typeof PRESET] ?? PRESET.tiktok;
  return !tones ? P : { ...P, ...(P === PRESET.impact ? { fill: tones.light } : {}), ...(P === PRESET.comic ? { box: tones.ice } : {}) };
}
/**
 * Draw a caption. `wordTimes` (seconds, relative to `local` origin) drives the
 * karaoke highlight precisely when the words come from a transcript.
 */
function drawCaption(ctx: Ctx, W: number, H: number, cap: Caption, local: number, dur: number, isTitle = false, wordTimes?: number[], accent = '#FF5A1F', keys?: Set<string>) {
  const raw = cap.text.trim();
  if (!raw) return;
  const P = presetOf(cap.preset);
  const hiColor = cap.preset === 'neon' || cap.preset === 'impact' || (cap.preset === 'editorial' && accent.toLowerCase() !== '#111111') || !!tones ? accent : P.hi;
  const text = P.upper ? raw.toUpperCase() : raw;
  const size = Math.min(W, H) * 0.075 * cap.size * P.scale * (isTitle ? 1.4 : 1);
  ctx.save();
  ctx.font = `${P.weight} ${size}px ${P.font}`;
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, text, W * (P.box ? 0.76 : 0.84));
  const lh = size * P.lh;
  const blockH = lines.length * lh;
  const y0 = isTitle ? H / 2 : clamp(cap.y, 0.06, 0.94) * H;

  let scale = 1, alpha = 1, chars = Infinity, wordsShown = Infinity, hiWord = -1;
  const allWords = lines.join(' ').split(' ').length;
  switch (cap.anim) {
    case 'pop': {
      scale = lerp(0.55, 1, easeOutBack(clamp(local / 0.3, 0, 1)));
      alpha = clamp(local / 0.1, 0, 1);
      break;
    }
    case 'slide': {
      const a = easeOutCubic(clamp(local / 0.35, 0, 1));
      alpha = a;
      ctx.translate(0, (1 - a) * size * 0.9);
      break;
    }
    case 'type': {
      const span = Math.min(dur * 0.6, text.length * 0.035);
      chars = Math.floor(text.length * clamp(local / Math.max(span, 0.01), 0, 1));
      break;
    }
    case 'words': {
      if (wordTimes?.length) {
        let k = 0;
        while (k < wordTimes.length && wordTimes[k] <= local) k++;
        wordsShown = Math.max(1, k);
        hiWord = wordsShown - 1;
        scale = lerp(0.85, 1, easeOutBack(clamp(local / 0.18, 0, 1)));
      } else {
        const per = (dur * 0.85) / allWords;
        wordsShown = Math.min(allWords, Math.floor(local / per) + 1);
        hiWord = wordsShown - 1;
      }
      break;
    }
  }

  ctx.globalAlpha = alpha;
  ctx.translate(W / 2, y0);
  ctx.rotate((P.rot * Math.PI) / 180);
  ctx.scale(scale, scale);

  if (P.box) {
    // word by word: the box arrives with the first word, never empty on screen
    const firstIn = cap.anim === 'words' ? clamp(spring(Math.max(0, local - (wordTimes?.[0] ?? 0)), 420, 22) * 1.6, 0, 1) : 1;
    if (firstIn < 1) ctx.globalAlpha = alpha * firstIn;
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const padX = size * 0.5, padY = size * 0.32;
    const bw = widest + padX * 2, bh = blockH + padY * 2;
    if (cap.preset === 'comic') {
      ctx.fillStyle = '#000';
      ctx.fillRect(-bw / 2 + size * 0.1, -bh / 2 + size * 0.1, bw, bh);
      ctx.fillStyle = P.box;
      ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
      ctx.lineWidth = size * 0.07;
      ctx.strokeStyle = '#000';
      ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
    } else {
      ctx.fillStyle = P.box;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, size * 0.35);
      ctx.fill();
    }
    ctx.globalAlpha = alpha;
  } else if (cap.preset === 'cinema') {
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = size * 0.35;
  }

  let charCount = 0, wordIdx = 0;
  const space = ctx.measureText(' ').width;
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    const y = -blockH / 2 + lh * (li + 0.5);
    const words = line.split(' ');
    let x = -ctx.measureText(line).width / 2;
    for (let wi = 0; wi < words.length; wi++) {
      if (wordIdx >= wordsShown || charCount >= chars) break;
      let w = words[wi];
      const ww = ctx.measureText(w).width;
      if (charCount + w.length > chars) w = w.slice(0, chars - charCount);
      charCount += words[wi].length + 1;
      const isHi = wordIdx === hiWord && cap.anim === 'words';
      let ws = 1, enter = 1;
      if (cap.anim === 'words') {
        // every word lands on a spring (rises, overshoots a hair, settles) as it is spoken
        const tw = wordTimes?.[wordIdx] ?? wordIdx * ((dur * 0.85) / allWords);
        enter = spring(Math.max(0, local - tw), 420, 22);
      }
      if (isHi) {
        const t0 = wordTimes?.[hiWord] ?? hiWord * ((dur * 0.85) / allWords);
        ws = lerp(1.2, 1, spring(Math.max(0, local - t0), 300, 15));
      }
      ctx.save();
      ctx.translate(x + ww / 2, y + (1 - enter) * size * 0.32);
      ctx.scale(ws * lerp(0.6, 1, enter), ws * lerp(0.6, 1, enter));
      if (enter < 1) ctx.globalAlpha = alpha * clamp(enter * 1.6, 0, 1);
      ctx.textAlign = 'center';
      if (P.glow) {
        ctx.shadowColor = isHi ? hiColor : 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = size * (isHi ? 0.5 : 0.3);
      }
      if (P.stroke) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = size * P.strokeW;
        ctx.strokeStyle = P.stroke;
        if (cap.preset === 'impact') { ctx.fillStyle = '#000'; ctx.fillText(w, size * 0.07, size * 0.07); }
        ctx.strokeText(w, 0, 0);
      }
      // with keywords on, colour means « important word »: the spoken word only pops (scale), it does not change colour
      const isKey = !!keys?.has(keyToken(words[wi]));
      ctx.fillStyle = isKey ? accent : isHi && !keys ? hiColor : P.fill;
      ctx.fillText(w, 0, 0);
      ctx.restore();
      x += ww + space;
      wordIdx++;
    }
  }
  ctx.restore();
}

function drawNameTag(ctx: Ctx, W: number, H: number, text: string, local: number, dur: number, accent: string) {
  if (!text?.trim()) return;
  const inA = easeOutCubic(clamp(local / 0.35, 0, 1));
  const outA = 1 - easeInOutCubic(clamp((local - (dur - 0.3)) / 0.3, 0, 1));
  const a = Math.min(inA, outA);
  if (a <= 0) return;
  const size = Math.min(W, H) * 0.038;
  const vertical = H > W;
  const x = W * 0.06, y = vertical ? H * 0.14 : H * 0.8;
  ctx.save();
  ctx.font = `700 ${size}px ${FONT_STACK.grotesk}`;
  const tw = ctx.measureText(text.toUpperCase()).width;
  const pad = size * 0.55;
  ctx.globalAlpha = a;
  ctx.translate(lerp(-tw * 0.3, 0, inA), 0);
  ctx.fillStyle = accent;
  ctx.fillRect(x, y - size * 0.95, size * 0.22, size * 1.9);
  ctx.fillStyle = 'rgba(8,8,10,0.86)';
  ctx.fillRect(x + size * 0.22, y - size * 0.95, (tw + pad * 2) * inA, size * 1.9);
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'middle';
  ctx.fillText(text.toUpperCase(), x + size * 0.22 + pad, y + size * 0.04);
  ctx.restore();
}

/**
 * two-size captions (as in the edits that hold): the key word of the line big, in the channel's
 * ink; the other words small, white, above or below it; each word appears when it is said
 */
function drawTierCaption(ctx: Ctx, W: number, H: number, sub: Subtitle, t: number, y: number, project: Project, keys: Set<string>) {
  const words = sub.words.length ? sub.words : sub.text.split(/\s+/).map((w, i, a) => ({ w, s: sub.s + ((sub.e - sub.s) * i) / a.length, e: sub.e }));
  if (!words.length) return;
  // the key word: a name / concept of the script (in the ink colour), else the longest real word
  // of 5 letters or more (white); without one, a single line at one size — never « BUT » in big
  const letters = (w: { w: string }) => w.w.replace(/[^\p{L}\p{N}]/gu, '').length;
  let k = words.findIndex((w) => keys.has(keyToken(w.w)));
  const isKey = k >= 0;
  if (k < 0) { const l = words.reduce((b, w, i) => (letters(w) > letters(words[b]) ? i : b), 0); if (letters(words[l]) >= 5) k = l; }
  if (k < 0) {
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const sz = Math.min(W, H) * 0.075 * (project.subtitleStyle.size ?? 1);
    ctx.font = `900 ${sz}px ${FONT_STACK.grotesk}`;
    const text = words.filter((w) => t >= w.s - 0.02).map((w) => w.w.toUpperCase()).join(' ');
    ctx.lineJoin = 'round'; ctx.lineWidth = sz * 0.2; ctx.strokeStyle = '#000'; ctx.strokeText(text, W / 2, H * y, W * 0.9);
    ctx.fillStyle = '#fff'; ctx.fillText(text, W / 2, H * y, W * 0.9); ctx.restore();
    return;
  }
  const big = words[k], before = words.slice(0, k), after = words.slice(k + 1);
  const scale = project.subtitleStyle.size ?? 1;
  const bs = Math.min(W, H) * 0.1 * scale, ss = bs * 0.45;
  const ink = project.brand?.ink ?? project.accent ?? BLUE.accent;
  const said = (w: { s: number }) => t >= w.s - 0.02;
  const line = (ws: { w: string; s: number }[], size: number, cy: number, color: string) => {
    if (!ws.length) return;
    ctx.font = `900 ${size}px ${FONT_STACK.grotesk}`;
    const text = ws.map((w) => w.w.toUpperCase()).join(' ');
    let w = ctx.measureText(text).width, sz = size;
    if (w > W * 0.9) { sz = (size * W * 0.9) / w; ctx.font = `900 ${sz}px ${FONT_STACK.grotesk}`; w = ctx.measureText(text).width; }
    let x = W / 2 - w / 2;
    for (const it of ws) {
      const s = it.w.toUpperCase(), ww = ctx.measureText(s + ' ').width;
      if (said(it)) {
        const pop = easeOutBack(clamp((t - it.s) / 0.18, 0, 1));
        ctx.save(); ctx.translate(x + ctx.measureText(s).width / 2, cy); ctx.scale(0.8 + 0.2 * pop, 0.8 + 0.2 * pop);
        ctx.lineJoin = 'round'; ctx.lineWidth = sz * 0.2; ctx.strokeStyle = '#000'; ctx.strokeText(s, 0, 0);
        ctx.fillStyle = color; ctx.fillText(s, 0, 0); ctx.restore();
      }
      x += ww;
    }
  };
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const cy = H * y;
  line(before, ss, cy - bs * 0.78, '#fff');
  line([big], bs, cy, isKey ? ink : '#fff');
  line(after, ss, cy + bs * 0.78, '#fff');
  ctx.restore();
}

/** the opening title: big, in the channel's ink with a hard black outline and offset shadow, words popping in */
/** the lines of the opening title, their size and the height of the first one */
function hookLines(ctx: Ctx, W: number, H: number, text: string) {
  // two or three lines, then each line as big as the frame's width allows (the title fills the screen)
  let size = Math.min(W, H) * (H > W ? 0.13 : 0.09);
  ctx.font = `900 ${size}px ${FONT_STACK.grotesk}`;
  const words = text.split(/\s+/), lines: string[] = [];
  let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > W * 0.84 && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
  size = Math.min(size * 1.6, size * ((W * 0.88) / Math.max(1, widest)));
  return { lines, size, y0: (H > W ? H * 0.3 : H * 0.42) - ((lines.length - 1) * size * 1.05) / 2 };
}
function drawHookTitle(ctx: Ctx, W: number, H: number, f: FxItem, local: number, project: Project) {
  const text = (f.text ?? '').trim();
  if (!text) return;
  const ink = project.brand?.ink ?? project.autoAccent ?? BLUE.accent;
  const out = 1 - clamp((local - (f.duration - 0.25)) / 0.25, 0, 1);
  ctx.save();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
  const { lines, size, y0 } = hookLines(ctx, W, H, text);
  ctx.font = `900 ${size}px ${FONT_STACK.grotesk}`;
  lines.forEach((l, i) => {
    const pop = easeOutBack(clamp((local - i * 0.12) / 0.3, 0, 1));
    if (pop <= 0) return;
    const y = y0 + i * size * 1.05;
    ctx.save(); ctx.globalAlpha = out; ctx.translate(W / 2, y); ctx.scale(pop, pop);
    ctx.lineWidth = size * 0.16; ctx.strokeStyle = '#000';
    ctx.fillStyle = '#000'; ctx.fillText(l, size * 0.07, size * 0.07);
    ctx.strokeText(l, 0, 0); ctx.fillStyle = i === lines.length - 1 ? ink : '#fff'; ctx.fillText(l, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

/** chapter card: a night band with the channel's ink, hard offset shadow, slides in and out */
function drawChapterCard(ctx: Ctx, W: number, H: number, f: FxItem, local: number, project: Project) {
  const text = (f.text ?? '').trim();
  if (!text) return;
  const bg = project.brand?.bg ?? BLUE.dark, ink = project.brand?.ink ?? BLUE.accent;
  const inA = easeOutCubic(clamp(local / 0.3, 0, 1)), outA = easeInOutCubic(clamp((local - (f.duration - 0.3)) / 0.3, 0, 1));
  const size = Math.min(W, H) * (H > W ? 0.075 : 0.06);
  ctx.save();
  ctx.font = `900 ${size}px ${FONT_STACK.grotesk}`;
  const tw = ctx.measureText(text).width, pad = size * 0.6;
  const bw = Math.min(W * 0.94, tw + pad * 2), bh = size * 1.7;
  const y = H > W ? H * 0.3 : H * 0.18;
  const x = lerp(-bw - 20, W * 0.04, inA) + lerp(0, W + bw, outA);
  ctx.fillStyle = ink; ctx.fillRect(x + size * 0.14, y + size * 0.14, bw, bh);
  ctx.fillStyle = bg; ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = ink; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + pad, y + bh / 2 + size * 0.04, bw - pad * 2);
  ctx.restore();
}

/** the comic a panel comes from, small, top-right below the platform's top bar (the channel's colours) */
function drawSourceTag(ctx: Ctx, W: number, H: number, text: string, local: number, project: Project) {
  if (!text) return;
  const a = clamp(local / 0.3, 0, 1);
  const size = Math.min(W, H) * 0.026;
  ctx.save();
  ctx.globalAlpha = 0.92 * a;
  ctx.font = `700 ${size}px ${FONT_STACK.grotesk}`;
  const tw = ctx.measureText(text).width, pad = size * 0.5;
  const x = W - tw - pad * 2 - W * 0.04, y = H > W ? H * 0.1 : H * 0.05;
  ctx.fillStyle = project.brand?.bg ?? '#0B0B0B'; ctx.fillRect(x, y, tw + pad * 2, size * 1.7);
  ctx.fillStyle = project.brand?.ink ?? BLUE.accent; ctx.fillRect(x, y + size * 1.7 - size * 0.14, tw + pad * 2, size * 0.14);
  ctx.textBaseline = 'middle'; ctx.fillText(text, x + pad, y + size * 0.85);
  ctx.restore();
}

function drawWatermark(ctx: Ctx, W: number, H: number, text: string) {
  if (!text?.trim()) return;
  const size = Math.min(W, H) * 0.028;
  ctx.save();
  ctx.font = `600 ${size}px ${FONT_STACK.grotesk}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = size * 0.4;
  ctx.fillText(text, W - size * 1.2, size * 1.2 + (H > W ? H * 0.06 : 0));
  ctx.restore();
}

/* ------------------------------------------------------------ the frame */

export interface Renderer {
  W: number;
  H: number;
  /** true when the frame moves fast (transitions, impacts): export renders it with motion blur */
  fast(project: Project, t: number): boolean;
  draw(ctx: Ctx, project: Project, t: number, face?: FaceSource, overlayVideo?: OverlayVideoSource): void;
  /** preview while playing: cheaper image filtering (medium); the export always draws at 'high' */
  live?: boolean;
}

/** image filtering quality of the frame being drawn (set per draw by the renderer) */
let SMOOTH: ImageSmoothingQuality = 'high';

function makeBuf(W: number, H: number) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

/**
 * A whole page with its panels cut out (engine/identity « La page »): nothing of the paper between them is seen, and once
 * the camera is thrown at the one that speaks, the others go dark: it stays alone.
 */
function drawCutOut(ctx: Ctx, page: Rect, panels: Rect[], to: Rect, since: number) {
  const e = page.w * CUT_IN, out = since <= 0 ? 0 : EASE.enter(clamp(since / 0.24, 0, 1)), mine = (r: Rect) => Math.abs(r.x - to.x) + Math.abs(r.y - to.y) + Math.abs(r.w - to.w) + Math.abs(r.h - to.h) < 4;
  const hole = (r: Rect) => ctx.rect(r.x + e, r.y + e, r.w - e * 2, r.h - e * 2);
  ctx.save(); ctx.fillStyle = PLAIN;
  ctx.beginPath(); ctx.rect(page.x - 4, page.y - 4, page.w + 8, page.h + 8); panels.forEach(hole); ctx.fill('evenodd');
  if (out > 0) { ctx.globalAlpha = out; ctx.beginPath(); for (const r of panels) if (!mine(r)) ctx.rect(r.x, r.y, r.w, r.h); ctx.fill(); }
  ctx.restore();
}
/** how far inside its frame a panel is cut, for no white to stay on its edge (a share of the page's width) */
const CUT_IN = 0.011;

/** impact shake: a damped spring (position + a touch of rotation), not random jitter */
function shakeOffset(shot: Shot, at: number, W: number): [number, number, number] {
  const local = sinceHit(shot, at);
  if (!shot.shake || local < 0 || local > 0.7) return [0, 0, 0];
  const env = Math.exp(-local * 7.5) * shot.shake;
  return [Math.cos(local * 41) * env * W * 0.028, Math.sin(local * 33 + 1) * env * W * 0.02, Math.sin(local * 29) * env * 0.025];
}

/** subtle hand-held drift: smooth, never repeating within a shot */
function handheld(amount: number, t: number, W: number): [number, number] {
  if (!amount) return [0, 0];
  const a = amount * W * 0.004;
  return [a * (Math.sin(t * 0.9) + 0.5 * Math.sin(t * 2.3 + 1.7)), a * (Math.cos(t * 0.7 + 0.4) + 0.5 * Math.sin(t * 1.9))];
}

/** manga speed lines on impacts, radiating from the frame edges */
function speedLines(ctx: Ctx, W: number, H: number, local: number, strength: number) {
  if (local > 0.55 || strength <= 0) return;
  const a = (1 - local / 0.55) * Math.min(1, strength) * 0.55;
  ctx.save();
  ctx.translate(W / 2, H / 2);
  const R = Math.hypot(W, H) / 2;
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  for (let i = 0; i < 70; i++) {
    const ang = (i / 70) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.05;
    const inner = R * (0.55 + 0.25 * Math.abs(Math.sin(i * 78.233)));
    const wid = 0.004 + 0.006 * Math.abs(Math.sin(i * 3.1));
    ctx.beginPath();
    ctx.moveTo(Math.cos(ang - wid) * R * 1.1, Math.sin(ang - wid) * R * 1.1);
    ctx.lineTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
    ctx.lineTo(Math.cos(ang + wid) * R * 1.1, Math.sin(ang + wid) * R * 1.1);
    ctx.fill();
  }
  ctx.restore();
}

type State = { kind: 'face' } | { kind: 'shot'; ts: TimedShot } | { kind: 'empty' };

function effectiveLayout(shot: Shot, hasFace: boolean): Layout {
  if (!hasFace && (shot.layout === 'split' || shot.layout === 'pip')) return 'full';
  if (shot.layout === 'grid' && !shot.group?.length) return 'full';
  return shot.layout;
}

/** looping ending: over the last LOOP_S seconds the first frame fades in, so the video's end meets its start */
let loopDepth = 0;
const mute = new WeakMap<Project, Project>();
/** the same project without its subtitles, one object per project (what is laid out is kept by object) */
const wordless = (p: Project): Project => { let q = mute.get(p); if (!q) mute.set(p, (q = { ...p, subtitles: [], progressBar: false, reply: undefined, spoiler: undefined, shots: p.shots.map((x) => (x.match?.heard || x.nameTag ? { ...x, nameTag: undefined, match: x.match && { ...x.match, heard: undefined } } : x)) })); return q; };
const LOOP_S = 0.45;
function withLoop(r: Renderer, W: number, H: number): Renderer {
  let sub: { r: Renderer; c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;
  const self: Renderer = { W: r.W, H: r.H, live: false, fast: (p, t) => r.fast(p, t), draw(ctx, project, t, face, overlayVideo) {
    if (!loopDepth) SMOOTH = self.live ? 'medium' : 'high';
    try { r.draw(ctx, project, t, face, overlayVideo); } finally { if (!loopDepth) SMOOTH = 'high'; }
    if (!project.loopEnd || project.aroll || loopDepth || splitDepth) return;
    const total = laidOut(project).reduce((m, x) => Math.max(m, x.end), 0), back = loopsBack(project) ? backAt(total, t) : null;
    const k = back ? 1 : loopsBack(project) ? 0 : (t - (total - LOOP_S)) / LOOP_S;
    if (k <= 0 || total < 3) return;
    if (!sub) { const c = makeBuf(W, H); sub = { r: createRenderer(W, H), c, ctx: c.getContext('2d')! }; }
    loopDepth++;
    // the opening played the other way, without its words: its last frame is the very first one of the video
    try { sub.r.draw(sub.ctx, back ? wordless(project) : project, back?.at ?? 0, face); } finally { loopDepth--; }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = back ? back.a : easeInOutCubic(clamp(k, 0, 1)); ctx.drawImage(sub.c, 0, 0); ctx.restore();
  } };
  return self;
}

/* ---------------------------------------------- where the subtitles go */

/** every box of a page the words must not cover: balloons, captions, sound effects, lines read by OCR */
export function lettersOf(p: Project, shot: Shot): Rect[] {
  const pg = shot.pageId ? p.pages.find((x) => x.id === shot.pageId) : null;
  return pg ? [...(pg.letters ?? []), ...(shot.balloons ?? []), ...(cachedLines(pg.mediaId) ?? [])] : [];
}
/** the panel carries words: its scenery is never softened behind the figure, the balloons are part of it */
const hasLetters = (p: Project, shot: Shot, r: Rect) => lettersOf(p, shot).some((b) => { const x = b.x + b.w / 2, y = b.y + b.h / 2; return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h; });
const detailMemo = new Map<string, Detail>();
const holdMemo = new Map<string, Detail | null>();
/** where the eye goes in a panel (engine/attention), as a summed table in page pixels; null while the page is not decoded */
function holdFor(pg: Page, r: Rect): Detail | null {
  const key = `${pg.mediaId}:${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}`, had = holdMemo.get(key);
  if (had !== undefined) return had;
  const a = getImage(pg.mediaId);
  if (!a || typeof document === 'undefined' || r.w < 8 || r.h < 8) return null;
  const q = 96 / Math.max(r.w, r.h), c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(r.w * q)); c.height = Math.max(8, Math.round(r.h * q));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  const v = holdTable(lookOf(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height), r.w);
  holdMemo.set(key, v);
  if (holdMemo.size > 600) holdMemo.delete(holdMemo.keys().next().value!);
  return v;
}

function detailFor(mediaId: string, pageW: number, pageH: number): Detail | null {
  const had = detailMemo.get(mediaId);
  if (had) return had;
  const a = getImage(mediaId);
  if (!a || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 160; c.height = Math.max(8, Math.round((160 * pageH) / Math.max(1, pageW)));
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(a.img, 0, 0, c.width, c.height);
  const d = detailOf(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, pageW);
  detailMemo.set(mediaId, d);
  if (detailMemo.size > 200) detailMemo.delete(detailMemo.keys().next().value!);
  return d;
}

const wordsMemo = new Map<string, Rect[]>();
/** the words a drawn scene shows at one instant (fractions of the frame), read on a small copy of it */
function sceneWords(p: Project, shot: Shot, local: number): Rect[] {
  const d = shot.diagram!;
  if (typeof document === 'undefined' || !vizReady(d)) return [];
  const key = `${JSON.stringify(d)}|${local.toFixed(2)}|${shot.duration}|${p.format}`, had = wordsMemo.get(key);
  if (had) return had;
  const { w, h } = FORMATS[p.format], c = document.createElement('canvas'), log: TextLog[] = [];
  c.width = Math.round(w / 4); c.height = Math.round(h / 4);
  drawVisual(c.getContext('2d')!, c.width, c.height, inTones(d, p), local, shot.duration, pictureFor(p), { subtitles: true, log });
  const out = log.map(({ box: r }) => ({ x: r.x / c.width, y: r.y / c.height, w: r.w / c.width, h: r.h / c.height }));
  wordsMemo.set(key, out); if (wordsMemo.size > 400) wordsMemo.delete(wordsMemo.keys().next().value!);
  return out;
}

export interface CapPlaces { spots: (CapSpot & { s: number; e: number; /** height of the block (px of the format) */ h?: number })[]; at: (t: number) => (CapSpot & { h?: number }) | null }
/** size of the subtitles: a little smaller when the other language stands under them */
const wordSize = (p: Project) => (p.subtitleStyle.size ?? 1) * (p.twoLangs?.lines.length ? 0.82 : 1);
/** the line in the other language, under the subtitle (engine/twoLangs): its size and the room it takes, shares of the small side */
const SECOND = { size: 0.05, room: 0.074 };
const placeMemo = new WeakMap<Project, { ready: boolean; /** pages decoded when it was worked out: a page that arrives later has a subject to keep clear */ seen: number; v: CapPlaces }>();
let measureCtx: Ctx | null = null;
const typeReady = () => { try { return document.fonts.check('400 80px Anton') && document.fonts.check('800 80px "Inter Variable"'); } catch { return true; } };
/** the groups of the « Vivant » subtitles of a project */
/** the groups of words; under the big title of the opening they stay small, so that two large texts never compete */
const calmMemo = new WeakMap<Group, Group>();
const livingOf = (p: Project) => {
  const gs = groupsOf(p.subtitles, subtitleKeys(p), p.subtitleStyle.stress), titles = (p.fx ?? []).filter((f) => f.kind === 'hook' && f.text?.trim());
  return titles.length ? gs.map((g): Group => (titles.some((f) => g.s < f.start + f.duration && g.e > f.start) ? calmMemo.get(g) ?? (calmMemo.set(g, { ...g, tone: 'recit', hero: [] }), calmMemo.get(g)!) : g)) : gs;
};
/** the lettering and the faces that the cards of a board show (screen px) */
function onCards(project: Project, cards: Card[], W: number, H: number, pad: number): Hazard[] {
  const out: Hazard[] = [];
  for (const { piece, view: v, box: b } of cards) {
    const pg = project.pages.find((x) => x.id === piece.pageId), k = b.w / v.w;
    const put = (kind: Hazard['kind'], air = kind === 'body' ? 0 : pad) => (r: Rect) => {
      const x0 = Math.max(b.x, b.x + (r.x - v.x) * k), y0 = Math.max(b.y, b.y + (r.y - v.y) * k), x1 = Math.min(b.x + b.w, b.x + (r.x + r.w - v.x) * k), y1 = Math.min(b.y + b.h, b.y + (r.y + r.h - v.y) * k);
      if (x1 > Math.max(0, x0) && y1 > Math.max(0, y0) && x0 < W && y0 < H) out.push({ kind, x: x0 - air, y: y0 - air, w: x1 - x0 + 2 * air, h: y1 - y0 + 2 * air });
    };
    pg?.letters?.forEach(put('text')); pg?.faces?.forEach(put('face')); pg?.bodies?.forEach(put('body'));
  }
  return out;
}
/** the signs to the viewer (engine/notices), each where nothing that matters is under it; computed once per state of the project */
interface Sign { n: Notice; l: ReturnType<typeof layNotice>; at: { x: number; y: number } }
const signMemo = new WeakMap<Project, Map<string, Sign[]>>(), NO_SIGN: Sign[] = [];
function signsOf(project: Project, W: number, H: number): Sign[] {
  if (!project.reply && !project.spoiler) return NO_SIGN;
  let m = signMemo.get(project); if (!m) signMemo.set(project, (m = new Map()));
  const key = `${W}x${H}:${typeReady()}`, had = m.get(key); if (had) return had;
  measureCtx ??= typeof document === 'undefined' ? ({ font: '', measureText(this: { font: string }, x: string) { return { width: x.length * 0.52 * (parseFloat(/([\d.]+)px/.exec(this.font)?.[1] ?? '0')) }; } } as unknown as Ctx) : document.createElement('canvas').getContext('2d')!;
  const c = measureCtx, timed = laidOut(project), lang = langOf(project), list = noticesOf(project).map((n): Sign => {
    const l = layNotice(n, (font, text) => { c.font = font; return c.measureText(text).width; }, W, H, lang), under: Rect[] = [], cards: Rect[] = [];
    for (const q of [0.15, 0.5, 0.85]) {
      const t = lerp(n.s, n.e, q), ts = shotAt(timed, t, overlayMode(project)), pg = ts && project.pages.find((g) => g.id === ts.shot.pageId);
      if (ts && pg && effectiveLayout(ts.shot, !!project.aroll) === 'full') {
        if (isBoard(ts.shot)) { const l = boardAt(project, ts.shot, t - ts.start, W, H); under.push(...onCards(project, l, W, H, 0).filter((h) => h.kind !== 'body')); cards.push(...l.map((x) => x.box)); }
        else {
          // cut out of its page: only what the panel itself holds is on the screen
          const p = clamp((t - ts.start) / Math.max(0.01, ts.shot.duration), 0, 1), v = fullView(project, ts.shot, p, W / H), k = W / v.vw, r = ts.shot.rect, alone = !!ts.shot.stage?.plain, map = (q: Rect): Rect => ({ x: W / 2 + (q.x - v.cx) * k, y: H / 2 + (q.y - v.cy) * k, w: q.w * k, h: q.h * k });
          under.push(...[...(pg.faces ?? []), ...(pg.letters ?? [])].filter((q) => !alone || (q.x + q.w / 2 > r.x && q.x + q.w / 2 < r.x + r.w && q.y + q.h / 2 > r.y && q.y + q.h / 2 < r.y + r.h)).map(map));
          if (alone) { const b = map(r); if (b.w * b.h < W * H * 0.8) cards.push(b); }
        }
      }
      for (const f of project.fx ?? []) if (f.kind === 'hook' && f.text?.trim() && f.start < n.e && n.s < f.start + f.duration) { const h = hookLines(c, W, H, f.text.trim()); under.push({ x: W * 0.04, y: h.y0 - h.size * 0.6, w: W * 0.92, h: h.size * (1.05 * (h.lines.length - 1) + 1.2) }); }
    }
    return { n, l, at: placeNotice(n, l, W, H, under, cards) };
  });
  m.set(key, list); return list;
}
/**
 * the place of every subtitle of the edit (engine/capPlace), from the real size of each block and what the
 * camera shows while it is read. Fractions of the frame, computed once per state of the project.
 */
export function captionPlaces(project: Project): CapPlaces {
  const had = placeMemo.get(project);
  const full = () => typeReady() && project.shots.every((s) => !s.diagram || !drawsVisual(s.diagram) || vizReady(s.diagram));
  const decoded = project.pages.reduce((n, g) => n + (getImage(g.mediaId) ? 1 : 0), 0);
  if (had && had.seen === decoded && (had.ready || !full())) return had.v;
  const { w: W, h: H } = FORMATS[project.format], st = project.subtitleStyle, U = Math.min(W, H), tall = H > W;
  // without a page (tests, a worker), widths are estimated from the size of the type
  measureCtx ??= typeof document === 'undefined' ? ({ font: '', measureText(this: { font: string }, x: string) { return { width: x.length * 0.52 * (parseFloat(/([\d.]+)px/.exec(this.font)?.[1] ?? '0')) }; } } as unknown as Ctx) : document.createElement('canvas').getContext('2d')!;
  const ctx = measureCtx, wide = (font: string, text: string) => { ctx.font = font; return ctx.measureText(text).width; };
  const size = wordSize(project);
  // the blocks as they will be drawn
  let units: { s: number; e: number; w: number; h: number }[];
  if (st.mode === 'vivant') units = livingOf(project).map((g) => { const b = layGroup(g, wide, W, H, size, st.type ?? 'affiche'); return { s: g.s, e: g.e, w: b.w * 1.04, h: b.h * 1.04 }; });
  else if (st.mode === 'simple') units = chunksOf(st.noPunct ? bareSubtitles(project.subtitles) : project.subtitles).map((c) => {
    const fs = U * 0.064 * size, w = wide(`800 ${fs}px ${FONT_STACK.inter}`, c.words.map((x) => x.w).join(' ')), max = W * (tall ? 0.74 : 0.84);
    return { s: c.s, e: c.e, w: Math.min(w, max), h: fs * 1.18 * (w > max ? 2 : 1) };
  });
  else units = (st.noPunct ? bareSubtitles(project.subtitles) : project.subtitles).map((x) => {
    if (st.tier) return { s: x.s, e: x.e, w: W * 0.8, h: H * 0.11 };
    const P = PRESET[st.preset] ?? PRESET.tiktok, fs = U * 0.075 * size * P.scale;
    ctx.font = `${P.weight} ${fs}px ${P.font}`;
    const lines = wrap(ctx, P.upper ? x.text.toUpperCase() : x.text, W * (P.box ? 0.76 : 0.84));
    return { s: x.s, e: x.e, w: Math.max(1, ...lines.map((l) => ctx.measureText(l).width)) + (P.box ? fs : 0), h: lines.length * fs * P.lh + (P.box ? fs * 0.64 : 0) };
  });
  { const two = secondLines(project), f = U * SECOND.size * size; if (two.length) units = units.map((u) => { const t = secondFor(two, u.s, u.e); return t ? { ...u, w: Math.max(u.w, Math.min(W * 0.86, wide(`600 ${f}px ${FONT_STACK.inter}`, t))), h: u.h + U * SECOND.room * size } : u; }); }
  const timed = laidOut(project), over = overlayMode(project);
  // a group that rides over a cut may change place exactly on the cut, where the eye starts afresh
  let first = 0;
  units = units.flatMap((u) => {
    if (over) first = 0; else { while (first > 0 && timed[first - 1].start > u.s + 0.3) first--; while (first < timed.length && timed[first].start <= u.s + 0.3) first++; }
    let cut: TimedShot | undefined; for (let k = first; k < timed.length && (over || timed[k].start < u.e - 0.3); k++) { const x = timed[k]; if (x.start > u.s + 0.3 && x.start < u.e - 0.3 && x.shot.start == null) { cut = x; break; } }
    return cut ? [{ ...u, e: cut.start - 0.001 }, { ...u, s: cut.start + 0.05 }] : [u];
  });
  const titles = (project.fx ?? []).filter((f) => f.kind === 'hook' && f.text?.trim()), pad0 = U * 0.02;
  /** what another picture holds, seen for a moment while the words are read: the panel that leaves, the one remembered */
  const glimpse = (q: Shot, p: number, brief: number): Hazard[] => {
    const pg = project.pages.find((x) => x.id === q.pageId); if (!pg || isBoard(q) || effectiveLayout(q, !!project.aroll) !== 'full') return [];
    const v = fullView(project, q, p, W / H), k = W / v.vw, r = q.rect, inside = (b: Rect) => !q.stage?.plain || (b.x + b.w / 2 > r.x && b.x + b.w / 2 < r.x + r.w && b.y + b.h / 2 > r.y && b.y + b.h / 2 < r.y + r.h);
    const at = (kind: Hazard['kind']) => (b: Rect): Hazard => ({ kind, brief, x: W / 2 + (b.x - v.cx) * k, y: H / 2 + (b.y - v.cy) * k, w: b.w * k, h: b.h * k });
    return [...(pg.faces ?? []).filter(inside).map(at('face')), ...lettersOf(project, q).filter(inside).map(at('text'))].filter((b) => b.x + b.w > 0 && b.x < W && b.y + b.h > 0 && b.y < H);
  };
  const itemOf = (u: (typeof units)[number]): CapItem => {
    const seen: Hazard[][] = [], busy: ((b: Rect) => number)[] = [];
    let holds: ((b: Rect) => number) | undefined;
    let run = '-', y0 = st.y, still = !!st.fixed, under: number | undefined;
    // three instants while the words are read; a group that rides over a cut sees both pictures
    const main = shotAt(timed, (u.s + u.e) / 2, over);
    [0.08, 0.5, 0.95].forEach((q, n) => {
      // an instant that spills over a cut by a hair is read on this picture, not on the one before or after
      const at0 = lerp(u.s, u.e, q), t = main && !over ? clamp(at0, at0 < main.start && main.start - at0 < 0.3 ? main.start : -Infinity, at0 >= main.end && at0 - main.end < 0.3 ? main.end - 0.001 : Infinity) : at0, ts = shotAt(timed, t, over), shot = ts?.shot;
      const lay = shot?.pageId ? effectiveLayout(shot, !!project.aroll) : null;
      if (n === 1) {
        run = shot?.id ?? '-';
        if (lay === 'split' && tall) y0 = 0.56;
        else if (lay === 'full' && shot?.cutout?.capY != null) y0 = shot.cutout.capY;
        if (lay !== 'full' && !shot?.diagram) still = true;
      }
      // a scene drawn by Forge: its own words are lettering too
      if (ts && shot?.diagram && drawsVisual(shot.diagram)) { seen.push(sceneWords(project, shot, t - ts.start).map((r) => ({ kind: 'text' as const, x: r.x * W, y: r.y * H, w: r.w * W, h: r.h * H }))); return; }
      if (!ts || !shot || lay !== 'full') return;
      const pg = project.pages.find((x) => x.id === shot.pageId);
      if (!pg) return;
      // the screen cut in two: what each half shows
      const two = shot.stage?.mix?.kind === 'diagonale' ? (() => { const c = cardAt(project, shot, clamp((t - ts.start) / Math.max(0.01, shot.duration), 0, 1), W, H); return splitAt2(project, shot, t - ts.start, W, H, c.view, c.card); })() : null;
      if (two) { seen.push(onCards(project, two.halves.map((h) => h.card), W, H, U * 0.012)); return; }
      // the cover made of every panel, the pop-up book: the words stand under it
      if (shot.stage?.mix?.kind === 'mosaique' || (shot.stage?.moment?.kind === 'popup' && shot.stage.plain)) { if (n === 1) under = Math.max(tall ? 0.775 : 0.88, st.y - u.h / 2 / H); return; }
      if (isBoard(shot)) {
        // several cards: what each one shows, and the words under them, never on them
        seen.push(onCards(project, boardAt(project, shot, t - ts.start, W, H), W, H, U * 0.012));
        // the ground is free there; a user who placed the words lower keeps them there
        if (n === 1) under = Math.max((boardFloor(project, shot, W, H) + U * 0.03) / H, st.y - u.h / 2 / H);
        return;
      }
      // from the wall of panels: between two rows, in the middle, while the camera dives
      if (n === 1 && shot.stage?.mix?.kind === 'mur' && t - ts.start < WALL_TIME) under = 0.638;
      const v = fullView(project, shot, clamp((t - ts.start) / Math.max(0.01, shot.duration), 0, 1), W / H), k = W / v.vw, pad = U * 0.012;
      // (a character needs no air around: the words may stand right under the panel he fills)
      const map = (r: Rect, kind: Hazard['kind'], air = kind === 'body' ? 0 : pad): Hazard => ({ kind, x: W / 2 + (r.x - v.cx) * k - air, y: H / 2 + (r.y - v.cy) * k - air, w: r.w * k + 2 * air, h: r.h * k + 2 * air });
      // cut out of its page: what the neighbours hold is not on screen, and the words go under the panel when there is room
      // (a page whose panels went dark but one: only that one is left)
      const alone = shot.stage?.mix?.to, cut = alone && sinceHit(shot, t - ts.start) > 0.12 ? alone : shot.stage?.plain ? shot.rect : null, shows = (r: Rect) => !cut || (r.x + r.w / 2 > cut.x && r.x + r.w / 2 < cut.x + cut.w && r.y + r.h / 2 > cut.y && r.y + r.h / 2 < cut.y + cut.h);
      // a tall panel shown whole leaves just the room the words need: they stand there, never on the drawing nor beside it
      if (cut && tall) { const foot = 0.5 + ((cut.y + cut.h - v.cy) * k) / H; if (foot > 0.5 && foot < 0.72 && foot + u.h / H + 0.02 > 0.785) under = Math.max(under ?? 0, foot + 0.012); }
      if (cut && n === 1) { const under = (H / 2 + (cut.y + cut.h - v.cy) * k + u.h / 2 + U * 0.02) / H; if (under < 0.76) y0 = Math.max(y0, under);
        // …and never across an edge of it: over the drawing, under it or above it
        const edges = [H / 2 + (cut.y + cut.h - v.cy) * k, H / 2 + (cut.y - v.cy) * k].filter((e) => e > 0 && e < H), slack = U * 0.006, side = [W / 2 + (cut.x - v.cx) * k, W / 2 + (cut.x + cut.w - v.cx) * k].filter((e) => e > 0 && e < W);
        // (across both sides of a narrow panel is fine: the words are in its middle; across one of them, they hang off it)
        if (edges.length) busy.push((b) => (edges.some((e) => b.y < e - slack && b.y + b.h > e + slack) || side.filter((e) => b.x < e - slack && b.x + b.w > e + slack).length === 1 ? 1 : 0)); }
      // what goes past the edge of a panel cut out is not on screen; a face found goes from the brows to the chin: the forehead (or the top of the mask) is his too, and counts for less than the eyes and the mouth
      const kept = (r: Rect): Rect => { if (!cut) return r; const x = Math.max(r.x, cut.x), y = Math.max(r.y, cut.y); return { x, y, w: Math.max(1, Math.min(r.x + r.w, cut.x + cut.w) - x), h: Math.max(1, Math.min(r.y + r.h, cut.y + cut.h) - y) }; };
      const brow = (f: Rect): Rect => ({ x: f.x, y: f.y - f.h * 0.34, w: f.w, h: f.h * 0.34 });
      const on = [...lettersOf(project, shot).filter(shows).map((r) => map(kept(r), 'text')), ...(pg.faces ?? []).filter(shows).flatMap((r): Hazard[] => [map(kept(r), 'face'), { ...map(kept(brow(r)), 'face', 0), brief: 0.45 }]), ...(pg.bodies ?? []).filter(shows).map((r) => map(kept(r), 'body')), ...(onTheWords(project).marks.get(shot.id) ?? []).filter((m) => m.at < t - ts.start + 1).map((m) => map(roomOf(m, m.pen), 'text'))].filter((r) => r.x + r.w > 0 && r.x < W && r.y + r.h > 0 && r.y < H);
      // no face to keep clear: the words stay off what holds the eye in the panel
      const h = n === 1 && !on.some((r) => r.kind !== 'text') ? holdFor(pg, shot.rect) : null;
      if (h) holds = (b) => busyIn(h, { x: v.cx + (b.x - W / 2) / k - shot.rect.x, y: v.cy + (b.y - H / 2) / k - shot.rect.y, w: b.w / k, h: b.h / k });
      seen.push(on);
      const d = st.mode === 'vivant' && n === 1 && !cut ? detailFor(pg.mediaId, pg.width, pg.height) : null;
      if (d) busy.push((b) => busyIn(d, { x: v.cx + (b.x - W / 2) / k, y: v.cy + (b.y - H / 2) / k, w: b.w / k, h: b.h / k }));
    });
    // the panel pushed away by this one is still there for the first words, and « souviens-toi » shows another one
    if (main && !still) {
      const i = timed.indexOf(main), prev = timed[i - 1], tr = main.shot.transition, m = main.shot.stage?.moment;
      if (prev && (tr === 'slide' || tr === 'glide') && u.s < main.start + main.shot.transitionDur * 0.6) seen.push(glimpse(prev.shot, 1, 0.45));
      if (m?.kind === 'souvenir' && m.memory) { const a = main.start + (m.at ?? 0), old = timed.find((q) => q.shot.id === m.memory); if (old && Math.min(u.e, a + RECALL_TIME) - Math.max(u.s, a) > 0.2) seen.push(glimpse(old.shot, 0.5, 0.8)); }
    }
    // the opening title fills the width: the words go above or below it, whatever is filmed
    for (const f of titles) if (f.start < u.e && u.s < f.start + f.duration) {
      const { lines, size: big, y0: top } = hookLines(ctx, W, H, f.text!.trim());
      const box: Hazard = { kind: 'text', x: W * 0.04, y: top - big * 0.6, w: W * 0.92, h: big * (1.05 * (lines.length - 1) + 1.2) };
      if (seen.length) for (const l of seen) l.push(box); else seen.push([box]);
      if (!st.fixed) still = false;
    }
    for (const n of signsOf(project, W, H)) if (n.n.s < u.e && u.s < n.n.e) { const box: Hazard = { kind: 'text', x: n.at.x - pad0, y: n.at.y - pad0, w: n.l.w + 2 * pad0, h: n.l.h + 2 * pad0 }; if (seen.length) for (const l of seen) l.push(box); else seen.push([box]); }
    return { run, w: u.w, h: u.h, y0, still, seen, busy: busy[0], holds, under: st.fixed ? undefined : under };
  };
  const solve = (a: number, b: number) => placeCaptions(units.slice(a, b).map(itemOf), W, H, { sides: st.mode === 'vivant' }).map((x, i) => ({ ...x, s: units[a + i].s, e: units[a + i].e, h: units[a + i].h }));
  // an hour has thousands of them: they are placed passage by passage, when the passage is seen (a passage begins on a new shot)
  const starts = passagesOf(units.map((u) => u.s), timed.map((x) => x.start)), parts: CapPlaces['spots'][] = [];
  const part = (k: number) => (parts[k] ??= solve(starts[k], starts[k + 1] ?? units.length));
  const v: CapPlaces = {
    get spots() { return starts.flatMap((_, k) => part(k)); },
    at: (t) => { let lo = 0, hi = units.length - 1, i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (units[m].s <= t + 0.0501) { i = m; lo = m + 1; } else hi = m - 1; } if (!units.length) return null; i = Math.max(0, i); const k = starts.findLastIndex((x) => x <= i); return part(k)[i - starts[k]] ?? null; },
  };
  placeMemo.set(project, { ready: full(), seen: decoded, v });
  return v;
}

export function createRenderer(W: number, H: number): Renderer {
  const A = makeBuf(W, H), B = makeBuf(W, H);
  const actx = A.getContext('2d')!, bctx = B.getContext('2d')!;
  const vertical = H > W;
  const noFace: FaceSource = () => null;
  let curOverlayVideo: OverlayVideoSource | undefined;
  // split screen: one renderer per half size, reused (the main track drawn for that shape)
  const splitBufs = new Map<string, { r: Renderer; c: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>();
  // the view of the full-screen shot last drawn (the quoted-balloon spotlight maps page px to the screen with it)
  let lastFull: { id: string; view: View } | null = null;
  /** the figure of the shot on screen, drawn again where it is: what comes in volume passes behind it */
  let lastFigure: { id: string; draw: (c: Ctx) => void } | null = null;
  // the picture on its own: seen through the letters of a title, its edges fading away (engine/moments)
  const sheets: { c: HTMLCanvasElement; x: Ctx }[] = [];
  /** a clean transparent sheet as large as the frame: 0 the picture on its own, 1 the panel alone, 2 what is laid over it */
  const sheet = (k: number) => { const b = (sheets[k] ??= (() => { const c = makeBuf(W, H); return { c, x: c.getContext('2d')! }; })()); b.x.setTransform(1, 0, 0, 1, 0, 0); b.x.globalAlpha = 1; b.x.globalCompositeOperation = 'source-over'; b.x.clearRect(0, 0, W, H); return b; };

  const blockMemo = new WeakMap<Group, { key: string; ready: boolean; b: Block }>();
  /* « Lettreur »: the voice lettered phrase by phrase in a comic caption box (engine/lettering) */
  const phraseMemo = new WeakMap<Subtitle[], Phrase[]>();
  const spotMemo = new WeakMap<Project, Map<string, Spot>>();
  /** what must stay readable on screen during [a, b] of a shot (page px → screen): balloons and lettering, and the drawn faces */
  function readables(project: Project, ts: TimedShot, a: number, b: number): { boxes: Rect[]; faces: Rect[] } {
    const shot = ts.shot;
    const pg = shot.pageId ? project.pages.find((x) => x.id === shot.pageId) : null;
    if (!pg) return { boxes: [], faces: [] };
    const src = lettersOf(project, shot);
    const boxes: Rect[] = [], faces: Rect[] = [];
    if (isBoard(shot)) {
      for (const tt of [a, (a + b) / 2, b]) for (const q of onCards(project, boardAt(project, shot, clamp(tt - ts.start, 0, shot.duration), W, H), W, H, 0)) if (q.kind !== 'body') (q.kind === 'face' ? faces : boxes).push(q);
      return { boxes, faces };
    }
    for (const tt of [a, (a + b) / 2, b]) {
      const at = clamp(tt - ts.start, 0, shot.duration);
      // two scenes at the same moment: the faces and balloons of both, each where it is seen
      const c2 = shot.stage?.mix?.kind === 'diagonale' ? cardAt(project, shot, at / Math.max(0.01, shot.duration), W, H) : null, two = c2 && splitAt2(project, shot, at, W, H, c2.view, c2.card);
      if (two) { for (const q of onCards(project, two.halves.map((h) => h.card), W, H, 0)) if (q.kind !== 'body') (q.kind === 'face' ? faces : boxes).push(q); continue; }
      // the glass, and what it shows
      const mo = shot.stage?.moment;
      if (mo?.kind === 'loupe' && mo.spots?.length && at >= stopOf(mo, shot.duration).found - 0.2) { const v = fullView(project, shot, at / Math.max(0.01, shot.duration), W / H), { x, y, R } = glassOver(mo.spots[0], v, W, H); boxes.push({ x: x - R * 1.1, y: y - R * 1.1, w: R * 2.6, h: R * 2.6 }); }
      const v = fullView(project, shot, at / Math.max(0.01, shot.duration), W / H);
      const k = W / v.vw;
      const map = (r: Rect) => ({ x: W / 2 + (r.x - v.cx) * k, y: H / 2 + (r.y - v.cy) * k, w: r.w * k, h: r.h * k });
      const on = (r: Rect) => r.x + r.w > 0 && r.x < W && r.y + r.h > 0 && r.y < H;
      for (const r of src) { const m = map(r); if (on(m)) boxes.push(m); }
      for (const f of pg.faces ?? []) { const m = map(f); if (on(m)) faces.push(m); }
    }
    return { boxes, faces };
  }
  function phrasesFor(project: Project) {
    let ph = phraseMemo.get(project.subtitles);
    if (!ph) { ph = phrasesOf(project.subtitles); phraseMemo.set(project.subtitles, ph); }
    return ph;
  }
  function letterSpotFor(project: Project, ts: TimedShot | null, ph: Phrase, w: number, h: number, keep: Spot | null, lit: Rect | null): Spot {
    let memo = spotMemo.get(project);
    if (!memo) { memo = new Map(); spotMemo.set(project, memo); }
    const key = `${ts?.shot.id ?? '-'}|${Math.round(ph.s * 1000)}|${Math.round(w)}x${Math.round(h)}|${keep ?? ''}|${lit ? 'S' : ''}`;
    const had = memo.get(key);
    if (had) return had;
    const lay = ts && ts.shot.pageId ? effectiveLayout(ts.shot, !!project.aroll) : null;
    const r = ts && lay === 'full' ? readables(project, ts, Math.max(ph.s, ts.start), Math.min(ph.e, ts.end)) : { boxes: [], faces: [] };
    const sp = pickSpot(w, h, W, H, lit ? [...r.boxes, lit] : r.boxes, r.faces, ts?.shot.letterSpot ?? null, keep);
    memo.set(key, sp);
    return sp;
  }
  function drawLettreur(ctx: Ctx, project: Project, t: number, ts: TimedShot | null, lit: Rect | null) {
    const ph = phrasesFor(project);
    const cur = phraseAt(ph, t);
    if (!cur) return;
    const keys = subtitleKeys(project);
    const lay = (p: Phrase) => layoutPhrase(ctx, stressWords(p.text, keys, project.subtitleStyle.stress?.[String(Math.round(p.s * 1000))]), W, H, project.subtitleStyle.size ?? 1);
    const L = lay(cur.p);
    // the previous phrase's place is kept while it stays free (no ping-pong between corners)
    const prev = cur.i > 0 ? ph[cur.i - 1] : null;
    const prevTs = prev ? shotAt(laidOut(project), prev.s, overlayMode(project)) : null;
    let keep: Spot | null = null;
    if (prev && prevTs && ts && prevTs.shot.id === ts.shot.id) { const Lp = lay(prev); keep = letterSpotFor(project, prevTs, prev, Lp.w, Lp.h, null, null); }
    const sp = letterSpotFor(project, ts, cur.p, L.w, L.h, keep, lit);
    const r = spotRect(sp, L.w, L.h, W, H);
    // a quick stamp in, a short fade out: no slide, no blur
    const a = Math.min(easeOutCubic(clamp((t - cur.t0) / 0.14, 0, 1)), clamp((cur.t1 - t) / 0.1, 0, 1));
    drawLetterBox(ctx, L, r.x, r.y, a, hashSeed(String(Math.round(cur.p.s * 1000))) % 997);
  }

  /** the shot before this one is a page reveal (whole page, then the dive into this panel) */
  function prevWasPage(project: Project, ts: TimedShot) {
    const i = project.shots.findIndex((x) => x.id === ts.shot.id);
    return i > 0 && project.shots[i - 1].id.endsWith('_page');
  }

  /** one comic shot, composed according to its layout */
  /** « souviens-toi » (engine/recall): an earlier panel, as it was seen, pale and cold, for a second */
  let old: { c: HTMLCanvasElement; x: CanvasRenderingContext2D; s: HTMLCanvasElement; y: CanvasRenderingContext2D } | null = null;
  const memories = new WeakMap<Shot, Shot>();
  function remember(ctx: Ctx, project: Project, ts: TimedShot, t: number, face: FaceSource, segs: Seg[]) {
    const m = ts.shot.stage?.moment, since = t - ts.start - (m?.at ?? 0), a = m?.kind === 'souvenir' && m.memory ? memoryAt(since) : 0;
    const from = a > 0 ? laidOut(project).find((q) => q.shot.id === m!.memory) : undefined;
    if (!from?.shot.pageId) return;
    let shot = memories.get(from.shot);
    if (!shot) { const { moment: _m, ...stage } = from.shot.stage ?? {}; memories.set(from.shot, (shot = { ...from.shot, stage: from.shot.stage && (stage as Shot['stage']), caption: { ...from.shot.caption, text: '' }, nameTag: undefined, shake: 0, wake: undefined })); }
    if (!old) { const c = makeBuf(W, H), s = makeBuf(Math.max(8, Math.round(W / 12)), Math.max(8, Math.round(H / 12))); old = { c, x: c.getContext('2d')!, s, y: s.getContext('2d')! }; }
    const { c, x, s, y } = old, d = from.shot.duration, at = Math.min(d * 0.95, d * 0.4 + since * 0.7);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#05070b'; x.fillRect(0, 0, W, H);
    renderShot(x, project, { ...from, shot }, from.start + at, face, segs);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 0.78; x.globalCompositeOperation = 'saturation'; x.fillStyle = '#808080'; x.fillRect(0, 0, W, H);
    x.globalAlpha = 0.34; x.globalCompositeOperation = 'soft-light'; x.fillStyle = mix('#7fa8d8', project.accent, 0.35); x.fillRect(0, 0, W, H);
    // the light spills over, as on an old film
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    y.globalAlpha = 1; y.drawImage(c, 0, 0, s.width, s.height);
    x.globalCompositeOperation = 'screen'; x.globalAlpha = 0.34; x.imageSmoothingQuality = 'high'; x.drawImage(s, 0, 0, W, H);
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    const g = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    g.addColorStop(0, 'rgba(4,7,14,0)'); g.addColorStop(1, 'rgba(4,7,14,.86)'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    const k = 1.035 - 0.035 * Math.min(1, since / 1.2);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a; ctx.drawImage(c, (W - W * k) / 2, (H - H * k) / 2, W * k, H * k);
    // it comes in a breath of light, and goes the same way
    const flash = 0.42 * Math.max(0, 1 - Math.abs(since - 0.1) / 0.16); if (flash > 0) { ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = flash; ctx.fillStyle = '#cfe0f4'; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }
  function renderShot(ctx: Ctx, project: Project, ts: TimedShot, t: number, face: FaceSource, segs: Seg[], motionStart = 0, override?: { view: View; clip?: Rect }) {
    const shot = ts.shot;
    const local = t - ts.start;
    const rtl = project.readingOrder === 'rtl';
    const hasFace = !!project.aroll && segs.length > 0;
    const layoutKind = shot.pageId == null ? 'title' : effectiveLayout(shot, hasFace);
    const [sx, sy, rot] = shakeOffset(shot, local, W);
    const [hx, hy] = layoutKind === 'title' ? [0, 0] : handheld(project.look?.handheld ?? 0, t, W);
    const p = (local - motionStart) / Math.max(0.01, shot.duration - motionStart);
    if (shot.pageId) bgPageHint = shot.pageId;
    ctx.save();
    pageBlur(ctx, project, { x: 0, y: 0, w: W, h: H }, shot.pageId, shot.pageId ? shot.rect : null);
    ctx.translate(W / 2 + sx + hx, H / 2 + sy + hy);
    ctx.rotate(rot);
    // a shaking frame is scaled a little so its edges never show
    const pad = (1 + Math.abs(sx) / W * 2.2 + Math.abs(sy) / H * 2.2 + Math.abs(rot) * 1.2 + (hx || hy ? 0.012 : 0)) * (layoutKind === 'title' ? 1 : 1 + 0.035 * emphasisAt(project.emphasis, t));
    ctx.scale(pad, pad);
    ctx.translate(-W / 2, -H / 2);
    const full: Box = { x: 0, y: 0, w: W, h: H };

    switch (layoutKind) {
      case 'title':
        if (shot.titleBg === 'face' && hasFace) {
          drawFace(ctx, project, full, face, segs, t);
          const g = ctx.createLinearGradient(0, 0, 0, H);
          g.addColorStop(0, 'rgba(0,0,0,0.15)');
          g.addColorStop(0.5, 'rgba(0,0,0,0.55)');
          g.addColorStop(1, 'rgba(0,0,0,0.15)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
        } else if (shot.titleBg === 'brand') {
          drawChapter(ctx, W, H, brandOf(project), shot.caption.text, local);
        } else if (shot.titleBg === 'intro') {
          drawIntro(ctx, W, H, brandOf(project), local);
        } else if (shot.titleBg === 'outro') {
          drawEndScreen(ctx, W, H, brandOf(project), local, tr(project, 'subscribe'));
        } else if (shot.diagram) {
          drawDiagram(ctx, project, W, H, shot.diagram, local, shot.duration);
        } else drawTitleCard(ctx, W, H, shot, local, project.accent, (project.diagramStyle ?? 'encre') === 'encre', project.titleStyle, project.bgColor);
        break;
      case 'full': {
        if (shot.cutout && !override) { drawCutout(ctx, project, shot, W, H, local, p); break; }
        // the frame stays on the page: never the page edge with empty paper on one side only; a page shorter
        // (or narrower) than the frame sits centred, with even margins, like a page laid on the table
        const view = override?.view ?? fullView(project, shot, p, W / H);
        if (!override) lastFull = { id: shot.id, view };
        const L = !override && (project.look?.parallax !== false || (!!shot.stage?.moment?.kind && FIGURE.has(shot.stage.moment.kind))) && !shot.zone ? layersFor(project, shot) : null;
        const alone0 = isAlone(project, shot);
        let layers;
        if (L && !shot.relief) {
          // 2.5D: the layers part a little in the middle of the shot and meet again at both ends, so the
          // first and last frames are exactly the drawing (no jump at a cut or a glide); small enough that
          // the filled hole behind the subject never shows (blur); further when the scenery was redrawn (LaMa)
          const env = Math.sin(Math.PI * clamp(p, 0, 1));
          const A = Math.min(shot.rect.w, shot.rect.h) * (L.redrawn ? 0.03 : 0.014) * (0.6 + 0.4 * shot.intensity) * env;
          const m = resolveMotion(shot, W / H, rtl).motion;
          const dir = m === 'pan-right' ? [-1, 0] : m === 'pan-left' ? [1, 0] : m === 'pan-down' ? [0, -1] : m === 'pan-up' ? [0, 1] : [rtl ? 1 : -1, 0];
          layers = { L, dx: dir[0] * A, dy: dir[1] * A, s: 1 + (m === 'zoom-out' ? 0.006 : L.redrawn ? 0.024 : 0.014) * env };
        }
        // what the picture does when the story asks for more (engine/moments); nothing moves any more once everything is suspended
        const mo = !override && shot.stage?.plain && (!shot.stage.mix || shot.stage.moment?.kind === 'grand') ? shot.stage.moment : undefined, now = mo?.still ? Math.min(local, shot.duration - mo.still) : local;
        const solo = () => { if (project.background === 'chaine') channelGround(ctx, project, full); else if (!bare) { ctx.fillStyle = PLAIN; ctx.fillRect(0, 0, W, H); } }, hues = tones ?? shadesOf(project.accent), mk = !override && shot.stage?.plain ? shot.stage.mix?.kind : undefined;
        // a scene in space comes first, until `until`: the camera ends on the panel, and the shot as it is filmed comes through
        const arrive = (until: number, draw: () => boolean): boolean => {
          if (now >= until) return false;
          solo();
          if (!draw()) return false;
          const k = clamp((now - until + 0.24) / 0.24, 0, 1);
          if (k > 0) {
            const b = sheet(0);
            renderShot(b.x, project, { ...ts, shot: { ...shot, stage: { ...shot.stage!, moment: undefined, mix: undefined } } }, t, face, segs);
            ctx.save(); ctx.globalAlpha = EASE.standard(k); ctx.drawImage(b.c, 0, 0); ctx.restore();
          }
          return true;
        };
        if (mo?.kind === 'titre' && mo.text && now < TITLE_TIME.read + TITLE_TIME.through) {
          const b = sheet(0);
          renderShot(b.x, project, { ...ts, shot: { ...shot, stage: { ...shot.stage!, moment: undefined }, caption: { ...shot.caption, text: '' } } }, t, face, segs);
          solo();
          drawTitle(ctx, b.c, mo.text.toUpperCase(), W / 2, H * 0.46, W * 0.94, H * 0.34, now, groundOf(project).tint);
          break;
        }
        // the panel leaves its page as the camera reaches it
        if (mo?.kind === 'numero' && arrive(COMIC_TIME, () => drawComic(ctx, project, shot, cardAt(project, shot, clamp(COMIC_TIME / shot.duration, 0, 1), W, H).view, W, H, now))) break;
        // from one issue to another, all of them side by side in between
        if (mo?.kind === 'saga' && arrive(SAGA_TIME, () => drawSaga(ctx, project, shot, sourceBefore(project, shot), W, H, now, hues))) break;
        // the dominoes, the corridor
        if ((mk === 'dominos' || mk === 'couloir') && now < arrivesAt(shot)) {
          const until = arrivesAt(shot), c = cardAt(project, shot, clamp(until / shot.duration, 0, 1), W, H);
          if (arrive(until, () => (mk === 'dominos' ? drawDominos : drawCorridor)(ctx, project, shot, shot.stage!.mix!.with ?? [], c.view, c.card, W, H, now, hues))) break;
        }
        // the whole shot is a pop-up book
        if (mo?.kind === 'popup' && L && shot.relief) { solo(); if (drawPopup(ctx, L, shot.relief.rect, shot.id, W, H, now, shot.duration, hues)) break; }
        // every panel of the video, and together the cover
        if (mk === 'mosaique') {
          solo();
          const { view: v, card } = cardAt(project, shot, 0, W, H), k = W / v.w;
          if (drawMosaic(ctx, project, shot, card, { x: (card.x - v.x) * k, y: (card.y - v.y) * k, w: card.w * k, h: card.h * k }, W, H, now, edgeTint(project))) break;
        }
        const acts = L && mo?.kind && FIGURE.has(mo.kind) && shot.relief ? { L, r: shot.relief.rect, f: figureIn(L), since: now - (mo.at ?? 0) } : undefined;
        const lifted = L && project.look?.parallax !== false && shot.relief && shot.path?.length && !alone0 && !acts ? { L, rect: shot.relief.rect, ...reliefAt(shot, shot.relief, p, pinsOf(project.shots).get(shot.id) ?? 0), ...(hasLetters(project, shot, shot.relief.rect) ? { blur: 0 } : {}) } : undefined;
        if (!override) {
          const r0 = shot.relief?.rect ?? shot.rect, l = lifted, s = l?.s ?? 1, kk = W / view.vw;
          lastFigure = L && !(layers && L) && !acts ? { id: shot.id, draw: (c) => { c.save(); c.setTransform(kk, 0, 0, kk, W / 2 - view.cx * kk, H / 2 - view.cy * kk); c.beginPath(); c.rect(r0.x, r0.y, r0.w, r0.h); c.clip(); c.drawImage(L.fg, r0.x + (l?.dx ?? 0) - L.at.x * r0.w * (s - 1), r0.y + (l?.dy ?? 0) - L.at.y * r0.h * (s - 1), r0.w * s, r0.h * s); c.restore(); } } : null;
        }
        // balloons pop on the words the voice says over the shot (engine/polish), else at a fixed rhythm
        // right after a page reveal the balloons were just read on the page: they stay, no pop-in again
        const balloons = !override && project.look?.balloonPop && !shot.stage && shot.balloons?.length && !ts.shot.why?.includes('planche entière') && !prevWasPage(project, ts) ? { rects: shot.balloons, local, dur: shot.duration, follow: resolveMotion(shot, W / H, rtl).motion === 'read', times: balloonTimes(project, shot.id, ts.start, shot.duration, shot.balloons.length), mode: project.look?.balloonMode ?? 'accent' } : undefined;
        // shared composition: filmed inside the whole page, the neighbouring art stays
        const alone = alone0;
        const pg = shot.shared && !alone ? project.pages.find((x) => x.id === shot.pageId) : null;
        const clipR = override?.clip ?? (alone ? aloneRect(project, shot) : pg ? { x: 0, y: 0, w: pg.width, h: pg.height } : shot.rect);
        // a panel simply cut out (engine/staging): a plain dark ground, unless the user chose his own
        const onChannel = project.background === 'chaine';
        const ground = shot.stage?.plain && !onChannel && project.background !== 'color' && project.background !== 'halftone' ? { ...project, background: 'color' as const, bgColor: PLAIN } : project;
        // several panels at once, a band on a look: cards on the same ground
        const mixed = !!shot.stage?.mix && !override, onGround = () => { if (!onChannel && !bare) drawBackground(ctx, ground, full, shot.pageId!, shot.rect); };
        // two scenes at the same moment, the screen cut in two; then this one takes the whole place
        const two = mk === 'diagonale' ? (() => { const c = cardAt(project, shot, clamp(p, 0, 1), W, H); return splitAt2(project, shot, now, W, H, c.view, c.card); })() : null;
        if (two) {
          onGround();
          two.halves.forEach((h, i) => { ctx.save(); ctx.beginPath(); h.clip.forEach((q, n) => (n ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y))); ctx.closePath(); ctx.clip(); drawCards(ctx, project, [h.card], Math.min(W, H), i ? readingAt(project, shot, local) : undefined); ctx.restore(); });
          drawSlant(ctx, two.line, Math.min(W, H), hues.light, two.open);
          break;
        }
        if (mixed && isBoard(shot)) {
          onGround();
          // two panels that run into each other, one that falls with all its weight: they jolt, the ground does not
          const mx = shot.stage!.mix!, U = Math.min(W, H), cards = boardAt(project, shot, local, W, H), hit = mx.clash && !mx.i ? CLASH : mx.heavy ? Math.min(HEAVY, shot.duration * 0.8) * DROP_HIT : null, [jx, jy] = hit === null ? [0, 0] : jolt(local - hit, U, mx.clash ? 1.3 : 0.8);
          ctx.save(); ctx.translate(jx, jy); drawCards(ctx, project, cards, U, readingAt(project, shot, local)); ctx.restore();
          if (mx.clash && !mx.i && cards.length === 2) { const c = cards.map((q) => ({ x: q.box.x + q.box.w / 2, y: q.box.y + q.box.h / 2 })); drawClash(ctx, (c[0].x + c[1].x) / 2, (c[0].y + c[1].y) / 2, U, local - CLASH, groundOf(project).tint, shot.id); }
          if (mx.kind === 'vote' && cards.length === 2) { const c = cards.map((q) => ({ x: q.box.x + q.box.w / 2, y: q.box.y + q.box.h / 2 })), set = boardAt(project, shot, Math.max(0, shot.duration - COUNT / 2), W, H), off = set.length === 2 ? badgeSpot(set[0].box, set[1].box, U * 0.115, onCards(project, set, W, H, 0)) : { x: 0, y: 0 }; drawVote(ctx, W, H, { x: (c[0].x + c[1].x) / 2 + off.x, y: (c[0].y + c[1].y) / 2 + off.y }, local, countAt(shot, local), COUNT, { vs: 'VS', call: tr(project, 'vote'), y: Math.min(H * (H > W ? 0.8 : 0.9), boardFloor(project, shot, W, H) + U * 0.1), tint: hues.light, deep: hues.deep, ink: '#ffffff' }); }
          break;
        }
        const far = mixed ? wallZoom(shot, local) : 1;
        if (far < 1) { onGround(); ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(far, far); ctx.translate(-W / 2, -H / 2); drawCards(ctx, project, wallCards(project, shot, W, H).filter((c) => Math.abs(c.box.x + c.box.w / 2 - W / 2) - c.box.w * 0.6 < W / 2 / far && Math.abs(c.box.y + c.box.h / 2 - H / 2) - c.box.h * 0.6 < H / 2 / far), Math.min(W, H)); }
        // the channel's ground already fills the frame, still, whatever the shot does over it
        const kk1 = W / view.vw, U1 = Math.min(W, H), share1 = onChannel && shot.stage?.plain ? (override ? CARD : cardOf(shot, p)) : 1, seen1 = { x: view.cx - (view.vw * share1) / 2, y: view.cy - (H / kk1) * share1 / 2, w: view.vw * share1, h: (H / kk1) * share1 };
        const pane = clipR === shot.rect ? trimmed(project, shot, (1 - share1) / (1 - CARD)) : clipR, card1 = mo ? { x: Math.max(pane.x, seen1.x), y: Math.max(pane.y, seen1.y), w: Math.min(pane.x + pane.w, seen1.x + seen1.w) - Math.max(pane.x, seen1.x), h: Math.min(pane.y + pane.h, seen1.y + seen1.h) - Math.max(pane.y, seen1.y) } : seen1;
        // in page pixels, over or behind the panel
        const onPage = (c: Ctx, draw: () => void) => { c.save(); c.translate(W / 2, H / 2); c.scale(kk1, kk1); c.translate(-view.cx, -view.cy); draw(); c.restore(); };
        const inked = mo?.ink !== undefined && now >= mo.ink, tint1 = groundOf(project).tint;
        if (inked) { onGround(); onPage(ctx, () => drawInk(ctx, card1, U1 / kk1, now - mo!.ink!, shot.duration - local, tint1, shot.id)); }
        const pg0 = project.pages.find((g) => g.id === shot.pageId), deep = mo?.kind === 'relief' ? deepFor(project, shot) : null, lives = mo?.kind === 'vit' || mo?.kind === 'grand' ? aliveFor(project, shot) : null;
        const act = acts && acts.f && acts.since > 0 ? acts : undefined, words = act && (mo!.kind === 'mot' || mo!.kind === 'mot3d'), hollow = act && (mo!.kind === 'sort' || words);
        const inside: PanelOpts['inside'] = hollow ? { L: act!.L, rect: act!.r } : act && mo!.kind === 'trainee' ? { L: act.L, rect: act.r, figure: true, between: (c) => drawTrail(c, act.L, act.r, card1, trailSide(project, shot, act.f!, act.r), act.since, ONE, tint1) } : mo?.kind === 'grand' ? { rect: shot.rect, between: (c) => drawGrand(c, project, shot, lives, now, card1, kk1) } : lives ? { rect: shot.rect, between: (c) => drawAlive(c, project, shot, lives, now, card1, kk1) } : deep ? { rect: shot.rect, between: (c) => drawDeep(c, deep, shot.rect, orbit(p, hashSeed(shot.id) % 2 ? 1 : -1)) } : mo?.air ? { rect: clipR, between: (c) => drawAir(c, mo.air!, card1, U1 / kk1, clock, clamp(now / 0.5, 0, 1), shot.id) } : undefined;
        // the edges of the card close in behind the figure, which stays where it is drawn
        const leap = hollow && !words ? leapOf(card1, act!.r, { x: view.cx - view.vw / 2, y: view.cy - H / kk1 / 2, w: view.vw, h: H / kk1 }, act!.f!, keptBy(pg0, act!.f!, act!.r)) : null, came = leap ? leapTime(act!.since, shot.duration - local) : 0;
        const closed = leap ? { x: lerp(card1.x, leap.cut.x, came), y: lerp(card1.y, leap.cut.y, came), w: lerp(card1.w, leap.cut.w, came), h: lerp(card1.h, leap.cut.h, came) } : undefined;
        const box1 = { x: W / 2 + (card1.x - view.cx) * kk1, y: H / 2 + (card1.y - view.cy) * kk1, w: card1.w * kk1, h: card1.h * kk1 };
        // the panel alone on nothing: its edges fade away, or the wet ground shows it again
        const feather = mo?.edge === 'doux', wet = !!mo?.wet && H - box1.y - box1.h > U1 * 0.06, dc = feather || wet ? sheet(1) : null;
        if (dc) onGround();
        // over the art, on a sheet of their own: the hero is only a shape, everything is in the dark but one round of light, the colour is not there yet
        const u1 = U1 / kk1, veil = (draw: (x: Ctx) => void, how: GlobalCompositeOperation = 'source-over') => (c: Ctx) => {
          const b = sheet(2);
          b.x.translate(W / 2, H / 2); b.x.scale(kk1, kk1); b.x.translate(-view.cx, -view.cy); draw(b.x);
          c.save(); c.globalCompositeOperation = how; c.drawImage(b.c, view.cx - view.vw / 2, view.cy - H / kk1 / 2, view.vw, H / kk1); c.restore();
        };
        const since = now - (mo?.at ?? 0), hero = () => { const f = pg0?.faces?.filter((q) => q.x + q.w / 2 > card1.x && q.x + q.w / 2 < card1.x + card1.w && q.y + q.h / 2 > card1.y && q.y + q.h / 2 < card1.y + card1.h).sort((a, b) => b.w * b.h - a.w * a.h)[0]; return f ? { x: f.x + f.w / 2, y: f.y + f.h / 2 } : { x: card1.x + card1.w / 2, y: card1.y + card1.h * 0.42 }; };
        const over = mo?.kind === 'ombre' && acts?.f && since < REVEAL_TIME ? veil((x) => { const b = acts.f!.box, r = acts.r; drawShadow(x, acts.L, r, card1, u1, clamp(since / REVEAL_TIME, 0, 1), { x: r.x + (b.x + b.w / 2) * r.w, y: r.y + (b.y + b.h * 0.3) * r.h }, hues.base, hues.light); })
          : mo?.kind === 'torche' && mo.spots?.length ? veil((x) => drawTorch(x, card1, u1, mo.spots!, now, shot.duration - now))
          : mo?.kind === 'couleur' && since < COLOUR_TIME ? veil((x) => drawColourless(x, card1, hero(), clamp(since / COLOUR_TIME, 0, 1), shot.id), 'saturation')
          : shot.wake && !override ? wakeOver(project, shot, W / H, local)
          : shot.stage?.cover && !override ? coverOver(project, shot, view, W, H, local)
          : shot.stage?.mix?.to && !override ? (c: Ctx) => drawCutOut(c, shot.rect, pg0?.panels ?? [], shot.stage!.mix!.to!, sinceHit(shot, local)) : undefined;
        // everything is silent: the panel beats like a heart
        const beat = mo?.kind === 'coeur' ? pulseAt(now).s : 1, midY = box1.y + box1.h / 2;
        if (beat !== 1) { ctx.save(); ctx.translate(W / 2, midY); ctx.scale(beat, beat); ctx.translate(-W / 2, -midY); }
        drawPanelIn(dc?.x ?? ctx, ground, shot.pageId!, full, view, clipR, { inside, over, edge: mo?.edge ? { kind: mo.edge, t: now, since: now, seed: shot.id } : undefined, read: override ? undefined : readingAt(project, shot, local), bg: !onChannel && far === 1 && !bare && !inked && !dc, card: onChannel && shot.stage?.plain ? { tint: edgeTint(project), pane, share: override ? CARD : cardOf(shot, p), cut: closed, ...(!override && shot.stage.mix?.screen && cardOf(shot, p) > 0.999 ? { edge: 0 } : {}) } : closed ? { tint: edgeTint(project), share: 1, cut: closed } : undefined, hide: pg?.hide ?? project.pages.find((x) => x.id === shot.pageId)?.hide, alone, dimPage: project.background === 'page' && !alone ? 0.72 : 0, layers: (shot.shared && !alone) || shot.path?.length || clipR !== shot.rect ? undefined : layers, lifted, balloons, shape: override || (shot.shared && !alone) ? undefined : shot.shape });
        if (dc) { if (feather) featherEdge(dc.x, box1, U1 * 0.12, W, H); ctx.drawImage(dc.c, 0, 0); if (wet) drawWet(ctx, dc.c, box1, U1, clock, H, shot.id); }
        if (beat !== 1) ctx.restore();
        if (mo?.kind === 'coeur') drawHeart(ctx, W, H, now, midY);
        if (far < 1) ctx.restore();
        if (act && hollow) onPage(ctx, () => {
          const { L: l, r, f, since } = act, left = shot.duration - local, e = (U1 * 0.0023) / kk1;
          if (words && mo!.text) {
            const text = mo!.text.toUpperCase(), solid = mo!.kind === 'mot3d', ref = cardAt(project, shot, clamp(((mo!.at ?? 0) + 0.4) / shot.duration, 0, 1), W, H), { size, w: wide, h } = wordBox(ctx, text, ref.view, solid), y0 = wordPlace(f!, r, ref.card, wide, h, keptBy(pg0, f!, r), solid ? 0 : 0.03, text.length, ref.view.y + h * 0.12) ?? ref.card.y - h * 0.97, y1 = Math.max(y0, view.cy - H / kk1 / 2 + h * 0.12);
            if (solid) drawSolidWord(ctx, text, ref.card.x + ref.card.w / 2, y1, size, since, left, tint1); else drawWord(ctx, text, ref.card.x + ref.card.w / 2, y1, size, since, left, tint1);
            drawFigure(ctx, l, r, { clip: { x: card1.x + e, y: card1.y + e, w: card1.w - e * 2, h: card1.h - e * 2 }, ax: r.x, ay: r.y, cut: card1, out: 0 }, 1, ONE);
            return;
          }
          if (leap) drawFigure(ctx, l, r, { ...leap, clip: unclosed(leap, closed!, card1) }, 1 + 0.085 * came, ONE, Math.min(1, came * 1.4), 0, kk1);
        });
        else if (act && mo!.kind === 'bruit') onPage(ctx, () => {
          const { L: l, r, f, since } = act, b = f!.box, q = noiseTime(since), cx = r.x + (b.x + b.w / 2) * r.w, cy = r.y + (b.y + b.h / 2) * r.h;
          ctx.translate(cx, cy); ctx.rotate(q.rot); ctx.scale(q.s, q.s); ctx.translate(-cx, -cy);
          ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10; ctx.imageSmoothingQuality = SMOOTH;
          ctx.drawImage(l.fg, r.x, r.y, r.w, r.h);
        });
        // held under glass: a little less light, a little less colour, on everything
        const held = mo?.still ? stillness(shot, local) : 0;
        if (held > 0) { ctx.save(); if (!bare) { ctx.globalCompositeOperation = 'saturation'; ctx.globalAlpha = 0.55 * held; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); } ctx.globalCompositeOperation = bare ? 'source-atop' : 'source-over'; ctx.globalAlpha = 0.16 * held; ctx.fillStyle = '#07070a'; ctx.fillRect(0, 0, W, H); ctx.restore(); }
        // the hand that shows what the voice points at, over the panel and its edge
        const marks = override ? undefined : onTheWords(project).marks.get(shot.id);
        // « Tu l'as vu ? »: the picture stops, then a glass finds the detail (what a hand would have circled)
        if (mo?.kind === 'loupe' && mo.spots?.length) {
          const { from, found } = stopOf(mo, shot.duration), k = clamp((now - from) / (found - from), 0, 1), q = mo.spots[0];
          drawQuestion(ctx, W, H, tr(project, 'seenIt').toUpperCase(), k, hues.base, '#ffffff');
          if (now >= found) {
            const e = EASE.enter(clamp((now - found) / 0.5, 0, 1)), { x: tx, y: ty, R, m } = glassOver(q, view, W, H);
            const x = lerp(W + R * 1.4, tx, e), y = lerp(H * 0.86, ty, e), drift = { x: Math.sin((now - found) * 1.3) * q.r * 0.05 * e, y: Math.cos((now - found) * 1.1) * q.r * 0.05 * e };
            // on its way it shows what it passes over
            const px = lerp(view.cx + (x - W / 2) / kk1, q.x, e) + drift.x, py = lerp(view.cy + (y - H / 2) / kk1, q.y, e) + drift.y, as = pg0 && getImage(pg0.mediaId);
            ctx.save(); ctx.globalAlpha = 0.38 * e; ctx.fillStyle = '#02050d'; ctx.fillRect(0, 0, W, H); ctx.restore();
            if (as) drawGlass(ctx, x, y, R, hues.light, (c) => {
              c.save(); c.fillStyle = '#04070f'; c.fillRect(x - R, y - R, R * 2, R * 2); c.translate(x, y); c.scale(m, m); c.translate(-px, -py); c.imageSmoothingQuality = SMOOTH;
              if (pg0.tone) c.filter = toneFilter(pg0.tone);
              c.drawImage(sharpest(pg0, as).img, 0, 0, as.width, as.height); c.filter = 'none';
              if (pg0.hide?.length) { c.fillStyle = '#04070f'; for (const h of pg0.hide) c.fillRect(h.x, h.y, h.w, h.h); }
              c.restore();
            });
          }
        } else if (marks) { const k = W / view.vw; ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(k, k); ctx.translate(-view.cx, -view.cy); for (const m of marks) { ctx.globalAlpha = m.out ? clamp((m.out - local) / 0.16, 0, 1) : 1; drawMark(ctx, m, local - m.at, m.pen, project.accent || '#FFE500'); } ctx.restore(); }
        break;
      }
      case 'pip': {
        const view = cameraAt(shot, p, W / H, rtl);
        drawPanelIn(ctx, project, shot.pageId!, full, view, shot.rect);
        const r = Math.min(W, H) * (vertical ? 0.2 : 0.17);
        const cx = vertical ? W * 0.27 : W * 0.86, cy = vertical ? H * 0.62 : H * 0.76;
        const pop = easeOutBack(clamp(local / 0.35, 0, 1));
        const rr = r * pop;
        if (rr > 1) {
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.6)';
          ctx.shadowBlur = r * 0.3;
          ctx.fillStyle = project.accent;
          ctx.beginPath();
          ctx.arc(cx, cy, rr + r * 0.06, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          drawFace(ctx, project, { x: cx - rr, y: cy - rr, w: rr * 2, h: rr * 2 }, face, segs, t, rr);
        }
        break;
      }
      case 'split': {
        const e = easeOutCubic(clamp(local / 0.4, 0, 1));
        const panelBox: Box = vertical ? { x: 0, y: 0, w: W, h: H * 0.56 } : { x: 0, y: 0, w: W * 0.6, h: H };
        const faceBox: Box = vertical ? { x: 0, y: H * 0.56, w: W, h: H * 0.44 } : { x: W * 0.6, y: 0, w: W * 0.4, h: H };
        // panel slides in
        ctx.save();
        if (vertical) ctx.translate(0, -panelBox.h * (1 - e) * 0.25); else ctx.translate(-panelBox.w * (1 - e) * 0.15, 0);
        ctx.globalAlpha = e;
        const view = cameraAt(shot, p, panelBox.w / panelBox.h, rtl);
        drawPanelIn(ctx, project, shot.pageId!, panelBox, view, shot.rect);
        ctx.restore();
        drawFace(ctx, project, faceBox, face, segs, t);
        ctx.fillStyle = project.accent;
        if (vertical) ctx.fillRect(0, panelBox.h - H * 0.003, W, H * 0.006);
        else ctx.fillRect(panelBox.w - W * 0.002, 0, W * 0.004, H);
        break;
      }
      case 'grid': {
        const onPaper = project.background === 'paper' || (project.diagramStyle ?? 'encre') === 'encre';
        if (onPaper) paperBackground(ctx, W, H, project.accent, Math.min(W, H) * 0.035, 0);
        else ctx.drawImage(halftone(W, H, project.accent), 0, 0);
        const items = [{ pageId: shot.pageId!, rect: shot.rect }, ...(shot.group ?? [])].slice(0, 4);
        const m = Math.min(W, H) * 0.05, gap = Math.min(W, H) * 0.03;
        // a little comic page: rows of panels justified to the full width, the best grouping wins
        const boxes = justifiedBoxes(items.map((it) => it.rect.w / it.rect.h), { x: m, y: m, w: W - 2 * m, h: H - 2 * m }, gap);
        const z = 1 + 0.035 * easeInOutSine(clamp(p, 0, 1));
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.scale(z, z);
        ctx.translate(-W / 2, -H / 2);
        items.forEach((it, k) => {
          const a = clamp((local - k * 0.16) / 0.45, 0, 1);
          if (a <= 0) return;
          const e = spring(a * 0.45, 260, 18);
          const b0 = boxes[k];
          const box: Box = { x: b0.x, y: b0.y + (1 - e) * b0.h * 0.18, w: b0.w, h: b0.h };
          ctx.save();
          ctx.globalAlpha = Math.min(1, a * 2.5);
          const bd = Math.max(3, Math.min(W, H) * 0.006);
          if (onPaper) {
            // printed: hard ink shadow and ink border
            ctx.fillStyle = INK;
            ctx.fillRect(box.x + bd * 2.2, box.y + bd * 2.2, box.w, box.h);
          } else {
            ctx.shadowColor = 'rgba(0,0,0,0.6)';
            ctx.shadowBlur = gap;
            ctx.shadowOffsetY = gap * 0.3;
            ctx.fillStyle = '#fff';
            ctx.fillRect(box.x - bd, box.y - bd, box.w + bd * 2, box.h + bd * 2);
            ctx.shadowColor = 'transparent';
          }
          drawPanelIn(ctx, project, it.pageId, box, { cx: it.rect.x + it.rect.w / 2, cy: it.rect.y + it.rect.h / 2, vw: it.rect.w }, it.rect, { bg: false });
          if (onPaper) { ctx.strokeStyle = INK; ctx.lineWidth = bd * 1.2; ctx.strokeRect(box.x, box.y, box.w, box.h); }
          ctx.restore();
        });
        ctx.restore();
        break;
      }
      case 'page': {
        const page = project.pages.find((x) => x.id === shot.pageId)!;
        ctx.drawImage(halftone(W, H, project.accent), 0, 0);
        const whole: View = baseView({ x: 0, y: 0, w: page.width, h: page.height }, W / H, 'fit', 1.12);
        const tight: View = baseView(shot.rect, W / H, 'fit', 1.5);
        const e = easeInOutCubic(clamp((p - 0.05) / 0.75, 0, 1));
        let view: View;
        if (shot.zone === 'zones') {
          // zone tour: frame the zone, gentle push-in, neighbours stay visible but dimmed
          // guided view: tighter than "fit" so text stays readable, travelling along the band
          const A = W / H, r = shot.rect;
          const fit = baseView(r, A, 'fit', 1.06), fill = baseView(r, A, 'fill');
          const vw = Math.max(fill.vw, Math.sqrt(fit.vw * fill.vw));
          const ep = easeInOutSine(clamp(p, 0, 1));
          if (vw < r.w * 0.98) {
            const x0 = r.x + vw / 2, x1 = r.x + r.w - vw / 2;
            const rtl = project.readingOrder === 'rtl';
            view = { cx: lerp(rtl ? x1 : x0, rtl ? x0 : x1, ep), cy: fit.cy, vw };
          } else {
            const vh = vw / A;
            const y0 = r.y + Math.min(vh, r.h) / 2, y1 = r.y + r.h - Math.min(vh, r.h) / 2;
            view = { cx: fit.cx, cy: vh < r.h ? lerp(y0, y1, ep) : fit.cy, vw: vw * lerp(1.06, 1, ep) };
          }
        } else {
          const target = { cx: lerp(whole.cx, tight.cx, 0.55), cy: lerp(whole.cy, tight.cy, 0.55), vw: lerp(whole.vw, Math.max(tight.vw, whole.vw * 0.55), 1) };
          view = { cx: lerp(whole.cx, target.cx, e), cy: lerp(whole.cy, target.cy, e), vw: lerp(whole.vw, target.vw, e) };
        }
        const dim = shot.zone === 'zones' ? 0.5 : lerp(0.15, 0.68, clamp(local / 0.6, 0, 1));
        drawPanelIn(ctx, project, page.id, full, view, shot.rect, { bg: false, dimPage: dim, border: Math.min(W, H) * 0.006 });
        break;
      }
    }
    ctx.restore();
    // (panels alone on nothing: the paper is laid once they are over their ground, or it would show as a grey veil)
    if (layoutKind !== 'title' && !bare) drawPaper(ctx, W, H, project.look?.paper ?? 0);
    if (shot.shake > 0 && project.look?.speedLines !== false && layoutKind !== 'title' && sinceHit(shot, local) >= 0) speedLines(ctx, W, H, sinceHit(shot, local), shot.shake);
    if (shot.pageId == null) {
      // the art direction's title typography goes with its title staging
      if (!['brand', 'intro', 'outro'].includes(shot.titleBg ?? '')) drawCaption(ctx, W, H, project.titleStyle && !shot.titleBg && TITLE_PRESET[project.titleStyle] ? { ...shot.caption, preset: TITLE_PRESET[project.titleStyle] } : shot.caption, local, shot.duration, true, undefined, project.accent);
    } else {
      drawCaption(ctx, W, H, shot.caption, local, shot.duration, false, undefined, project.accent);
      if (shot.nameTag) drawNameTag(ctx, W, H, shot.nameTag, local, shot.duration, project.accent);
    }
  }

  function renderState(ctx: Ctx, project: Project, st: State, t: number, face: FaceSource, segs: Seg[]) {
    if (st.kind === 'shot') renderShot(ctx, project, st.ts, t, face, segs);
    else if (st.kind === 'face') drawFaceWithFx(ctx, project, W, H, face, segs, t, (project.fx ?? []).filter((f) => t >= f.start && t < f.start + f.duration));
    else pageBlur(ctx, project, { x: 0, y: 0, w: W, h: H });
  }

  function overlays(ctx: Ctx, project: Project, t: number, total: number, st: State) {
    // comic art is often an upscaled scan: restore the ink lines before text goes on top
    const sh = project.look?.sharpen ?? 0.45;
    if (sh > 0 && st.kind === 'shot' && st.ts.shot.pageId && !st.ts.shot.diagram && lastMag > 1.05) sharpenFrame(ctx, sh, clamp(lastMag * 0.7, 1, 3.5));
    lastMag = 0;
    if (project.look?.chroma !== false && st.kind === 'shot' && st.ts.shot.shake > 0) {
      const local = sinceHit(st.ts.shot, t - st.ts.start);
      const amt = local < 0 ? 0 : Math.exp(-local * 9) * Math.min(1, st.ts.shot.shake);
      if (amt > 0.02) {
        actx.setTransform(1, 0, 0, 1, 0, 0);
        actx.globalAlpha = 1;
        actx.drawImage(ctx.canvas, 0, 0, W, H);
        chroma(ctx, W, H, A, amt);
      }
    }
    // overlay tracks (B-roll) above the main track, under the look and the subtitles
    if (project.overlays?.length) drawOverlays(ctx, project, t, W, H, curOverlayVideo);
    // the darkest moments: red and black over the picture (a filter; the drawing itself is untouched)
    for (const f of project.fx ?? []) if (f.kind === 'duo' && t >= f.start && t < f.start + f.duration) {
      const a = Math.min(clamp((t - f.start) / 0.15, 0, 1), clamp((f.start + f.duration - t) / 0.2, 0, 1));
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = a;
      ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H);
      // two inks, as printed: the hue of the red on the picture's own lightness (ink stays black, paper stays light),
      // then a light multiply so the highlights are warm paper, never a flat red screen
      ctx.globalCompositeOperation = 'color'; ctx.fillStyle = '#c8161d'; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = '#f4d6c8'; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // the balloon the voice quotes: it stays lit, the rest of the frame dims a little (a view effect)
    let spotBox: Rect | null = null;
    for (const f of project.fx ?? []) if (f.kind === 'spot' && f.rect && t >= f.start && t < f.start + f.duration && st.kind === 'shot' && lastFull && lastFull.id === st.ts.shot.id && (!f.anchor || f.anchor === st.ts.shot.id)) {
      const v = lastFull.view, k = W / v.vw, r = f.rect, pad = 10;
      const x = W / 2 + (r.x - v.cx) * k - pad, y = H / 2 + (r.y - v.cy) * k - pad, w = r.w * k + pad * 2, h = r.h * k + pad * 2;
      if (w < 40 || x + w < 0 || y + h < 0 || x > W || y > H) continue;
      spotBox = { x, y, w, h };
      const a = Math.min(clamp((t - f.start) / 0.2, 0, 1), clamp((f.start + f.duration - t) / 0.25, 0, 1));
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = a;
      ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.18);
      ctx.fillStyle = 'rgba(10,10,12,0.42)'; ctx.fill('evenodd');
      ctx.lineWidth = Math.max(3, W / 300); ctx.strokeStyle = project.accent || '#FFE500';
      ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(w, h) * 0.18); ctx.stroke();
      ctx.restore();
    }
    // a shock word of the voice: the picture punches in, with a short flash
    for (const f of project.fx ?? []) if (f.kind === 'punch' && t >= f.start && t < f.start + f.duration) {
      const k = (t - f.start) / f.duration, sc = 1 + 0.045 * Math.sin(Math.PI * Math.min(1, k * 1.6)) * (1 - k);
      actx.setTransform(1, 0, 0, 1, 0, 0); actx.clearRect(0, 0, W, H); actx.drawImage(ctx.canvas, 0, 0);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(W / 2, H / 2); ctx.scale(sc, sc); ctx.drawImage(A, -W / 2, -H / 2);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 0.32 * Math.max(0, 1 - k * 3); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    for (const f of project.fx ?? []) if (f.kind === 'cine' && t >= f.start && t < f.start + f.duration) {
      // in a transition or under another layout the figure is not where it was filmed: the cloud then stays in front
      const own = st.kind === 'shot' && lastFigure?.id === st.ts.shot.id && !(project.overlays ?? []).some((o) => t >= o.start && t < o.start + o.duration) && !(project.fx ?? []).some((q) => q.kind === 'duo' && t >= q.start && t < q.start + q.duration) ? lastFigure : null;
      drawCine(ctx, W, H, f, t - f.start, own ? () => own.draw(ctx) : undefined);
    }
    drawGrading(ctx, project.look?.color);
    drawLook(ctx, project, W, H, t);
    const bars = st.kind === 'shot' ? st.ts.shot.stage?.bars : undefined;
    if (bars && st.kind === 'shot') {
      const local = t - st.ts.start, d = st.ts.shot.duration, c = tones ?? shadesOf(project.accent);
      drawLife(ctx, W, H, { names: bars.names, left: bars.left, right: bars.right, since: local - (bars.at ?? 0.1), on: Math.min(bars.first ? clamp(local / 0.32, 0, 1) : 1, bars.last ? clamp((d - local) / 0.28, 0, 1) : 1) }, { tint: c.base, deep: c.deep, ink: '#ffffff' });
    }
    if (project.sourceTag && !bars && st.kind === 'shot' && st.ts.shot.pageId) {
      const pg = project.pages.find((x) => x.id === st.ts.shot.pageId);
      if (pg) drawSourceTag(ctx, W, H, sourceLabel(project, pg), t - st.ts.start, project);
    }
    for (const n of signsOf(project, W, H)) if (t >= n.n.s && t < n.n.e) drawNotice(ctx, n.n, n.l, n.at, t, W, H, { ink: project.brand?.ink ?? project.accent, bg: project.brand?.bg ?? '#0B0B0B' });
    for (const f of project.fx ?? []) {
      if (f.kind === 'callout' && t >= f.start && t < f.start + f.duration) bigText(ctx, W, H, f, t - f.start, project.accent, false);
      if (f.kind === 'hook' && t >= f.start && t < f.start + f.duration) drawHookTitle(ctx, W, H, f, t - f.start, project);
      if (f.kind === 'chapter') { const s0 = f.anchor ? laidOut(project).find((x) => x.shot.id === f.anchor)?.start ?? f.start : f.start; if (t >= s0 && t < s0 + f.duration) drawChapterCard(ctx, W, H, f, t - s0, project); }
    }
    // subtitles from the transcript
    if (project.subtitleStyle.on && project.subtitles.length && project.subtitleStyle.mode === 'lettreur') {
      const ts = st.kind === 'shot' ? st.ts : null;
      if (!(ts && ts.shot.caption.text.trim())) drawLettreur(ctx, project, t, ts, spotBox);
    } else if (project.subtitleStyle.on && project.subtitles.length) {
      const living = project.subtitleStyle.mode === 'vivant' ? groupAt(livingOf(project), t) : null;
      const simple = project.subtitleStyle.mode === 'simple';
      // TikTok: the words alone, without punctuation, when the style asks for it
      const subs = project.subtitleStyle.noPunct ? bareSubtitles(project.subtitles) : project.subtitles;
      const sc = simple ? chunkAt(chunksOf(subs), t) : null;
      const sub: Subtitle | undefined = project.subtitleStyle.mode === 'vivant' ? (living ? { s: living.g.s, e: living.g.e, text: living.g.words.map((w) => w.w).join(' '), words: living.g.words } : undefined) : simple
        ? (sc ? { s: sc.c.s, e: sc.c.e, text: sc.c.words.map((w) => w.w).join(' '), words: sc.c.words } : undefined)
        : subs.find((s) => t >= s.s && t < s.e);
      if (sub) {
        const hasShotCaption = st.kind === 'shot' && st.ts.shot.caption.text.trim();
        if (!hasShotCaption) {
          // vertical videos: never under the TikTok / Shorts buttons and description
          // and never over the lettering or a face: the place comes from the whole edit (captionPlaces)
          const spot: Omit<CapSpot, 'subject'> & { h?: number } = captionPlaces(project).at(t) ?? { x: 0.5, y: project.subtitleStyle.y, side: 'center' as const, scale: 1, text: 0, face: 0 };
          let y = spot.y;
          const under = secondFor(secondLines(project), sub.s, sub.e), room = under ? Math.min(W, H) * SECOND.room * wordSize(project) * spot.scale : 0;
          // never over the lit balloon: the subtitle moves just above it, or below when there is no room
          if (spotBox && y * H > spotBox.y - H * 0.07 && y * H < spotBox.y + spotBox.h + H * 0.07) {
            const above = (spotBox.y - H * 0.06) / H, below = (spotBox.y + spotBox.h + H * 0.06) / H;
            y = above > 0.14 ? above : Math.min(0.78, below);
          }
          if (under) { const { w: FW } = FORMATS[project.format]; drawSecond(ctx, W, H, under, spot.x, y * H + ((spot.h ?? 0) * (W / FW) * spot.scale) / 2 - room / 2, wordSize(project) * spot.scale, t - sub.s); y -= room / 2 / H; }
          const cap: Caption = { ...project.subtitleStyle, size: wordSize(project) * spot.scale, text: sub.text, y };
          if (living) {
            const type = project.subtitleStyle.type ?? 'affiche', key = `${type}${type === 'main' ? HAND_TURN.n : ''}|${wordSize(project)}|${W}`;
            let mine = blockMemo.get(living.g);
            if (!mine || mine.key !== key || !mine.ready) { mine = { key, ready: typeReady(), b: layGroup(living.g, (font, text) => { ctx.font = font; return ctx.measureText(text).width; }, W, H, wordSize(project), type) }; blockMemo.set(living.g, mine); }
            drawLiving(ctx, W, H, living.g, mine.b, { ...spot, y }, t, living.t1, type, project.subtitleStyle.keywords === false ? null : project.accent, project.subtitleStyle.keywords === false ? undefined : (w) => shadeAtName(project, w.s, w.e));
          } else if (sc) drawSimple(ctx, W, H, sc.c, t, y, wordSize(project) * spot.scale, FONT_STACK.inter, project.subtitleStyle.keywords === false ? null : (w) => shadeAtName(project, w.s, w.e) ?? project.accent);
          else if (project.subtitleStyle.tier) drawTierCaption(ctx, W, H, sub, t, y, project, subtitleKeys(project));
          else drawCaption(ctx, W, H, cap, t - sub.s, sub.e - sub.s, false, sub.words.map((w) => w.s - sub.s), project.accent, project.subtitleStyle.keywords === false ? undefined : subtitleKeys(project));
        }
      }
    }
    if (project.progressBar && total > 0) {
      const h = Math.max(4, Math.min(W, H) * 0.007);
      const y = vertical ? 0 : H - h;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(0, y, W, h);
      ctx.fillStyle = project.accent;
      ctx.fillRect(0, y, W * clamp(t / total, 0, 1), h);
    }
    drawWatermark(ctx, W, H, project.watermark);
  }

  const R: Renderer = {
    W, H,
    fast(project, t) {
      for (const ts of laidOut(project)) {
        const local = t - ts.start;
        if (local < 0 || local > ts.shot.duration) continue;
        const td = Math.min(ts.shot.transitionDur, ts.shot.duration * 0.9);
        if (TRANSITION[ts.shot.transition]?.moves && local < td) return true;
        if (ts.shot.shake > 0 && sinceHit(ts.shot, local) >= 0 && sinceHit(ts.shot, local) < 0.35) return true;
        // cards coming in, the dive from the wall of panels
        const mix = ts.shot.stage?.mix?.kind;
        if (mix && mix !== 'plein' && mix !== 'rafale' && local < (mix === 'mur' ? WALL_TIME : mix === 'detail' ? 1.05 : mix === 'suite' ? TRAVEL : mix === 'mosaique' ? MOSAIC.out + 0.2 : arrivesAt(ts.shot) || 0.55)) return true;
        if (mix === 'diagonale') { const q = splitTime(ts.shot.duration); if (local >= q.hold && local < q.hold + q.go) return true; }
        // the picture itself moves
        const mo = ts.shot.stage?.moment;
        if (mo?.kind === 'loupe') { const q = stopOf(mo, ts.shot.duration); return local >= q.found && local < q.found + 0.5; }
        if (mo && (((mo.kind === 'numero' || mo.kind === 'saga') && local < (mo.kind === 'saga' ? SAGA_TIME : COMIC_TIME)) || (mo.kind === 'popup' && local < 1.3) || (mo.kind && mo.kind !== 'titre' && local >= (mo.at ?? 0) && local < (mo.at ?? 0) + 0.5) || (mo.kind === 'titre' && local > TITLE_TIME.read && local < TITLE_TIME.read + TITLE_TIME.through) || (mo.ink !== undefined && local >= mo.ink && local < mo.ink + 0.3) || (mo.ramp !== undefined && local >= mo.ramp && local < mo.ramp + 0.2))) return true;
      }
      return false;
    },
    draw(ctx, project, t, face = noFace, overlayVideo) {
      curOverlayVideo = overlayVideo;
      clock = heldAt(project, t);
      tones = project.brand?.shades ? shadesOf(project.accent) : null;
      inkFor(tones?.ice, tones?.paper, tones?.card);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      const segs = segmentsOf(project.aroll);
      const overlay = overlayMode(project);
      const timed = laidOut(project);
      const total = Math.max(timed.reduce((m, x) => Math.max(m, x.end), 0), segs.reduce((a, g) => a + g.e - g.s, 0));
      const stateAt = (tt: number): State => {
        const ts = shotAt(timed, tt, overlay);
        if (ts) return { kind: 'shot', ts };
        return overlay && segs.length ? { kind: 'face' } : { kind: 'empty' };
      };
      const cur = stateAt(t);
      // split screen: a half overlay sends the main track into the other half, framed for it
      const split = splitDepth === 0 ? splitAt(project, t) : null;
      const half = split && otherHalf(split.place, W, H);
      if (half) {
        const bw = Math.round(half.w), bh = Math.round(half.h);
        const key = `${bw}x${bh}`;
        let sub = splitBufs.get(key);
        if (!sub) { const c = makeBuf(bw, bh); sub = { r: createRenderer(bw, bh), c, ctx: c.getContext('2d')! }; splitBufs.set(key, sub); }
        // drawn once on the whole frame afterwards: overlays, subtitles, look, callouts, progress bar
        const inner: Project = { ...project, sourceTag: false, reply: undefined, spoiler: undefined, overlays: [], fx: (project.fx ?? []).filter((f) => f.kind !== 'cine' && f.kind !== 'callout' && f.kind !== 'chapter' && f.kind !== 'hook'), subtitleStyle: { ...project.subtitleStyle, on: false }, progressBar: false, watermark: '', look: { ...project.look, vignette: 0, grain: 0 } };
        splitDepth++;
        try { sub.r.draw(sub.ctx, inner, t, face, overlayVideo); } finally { splitDepth--; }
        ctx.fillStyle = '#0B0B0D'; ctx.fillRect(0, 0, W, H);
        ctx.drawImage(sub.c, half.x, half.y);
        overlays(ctx, project, t, total, cur);
        return;
      }
      if (cur.kind !== 'shot') {
        renderState(ctx, project, cur, t, face, segs);
        overlays(ctx, project, t, total, cur);
        return;
      }
      const shot = cur.ts.shot;
      const local = t - cur.ts.start;
      const td = Math.min(shot.transitionDur, shot.duration * 0.9);
      const prev = stateAt(cur.ts.start - 1e-4);
      const sameShot = prev.kind === 'shot' && prev.ts.shot.id === shot.id;
      // a camera gliding over the page would show the panels in between: a plain cut instead
      const noGlide = shot.transition === 'glide' && isAlone(project, shot);
      // the ink that has swallowed the shot before goes down over this one: nothing else joins them
      const at0 = timed.indexOf(cur.ts), tide = at0 >= 0 ? tideAt(timed, at0, t) : null, drowned = at0 > 0 && timed[at0 - 1].shot.stage?.moment?.kind === 'maree';
      const inTrans = shot.transition !== 'cut' && !noGlide && !drowned && local < td && !sameShot && prev.kind !== 'empty';
      const rtl = project.readingOrder === 'rtl';
      const prevShot = prev.kind === 'shot' ? prev.ts.shot : null;
      const glideOk = shot.transition === 'glide' && !noGlide && prevShot?.pageId && prevShot.pageId === shot.pageId
        && effectiveLayout(shot, !!project.aroll) === 'full' && effectiveLayout(prevShot, !!project.aroll) === 'full';

      if (!inTrans) {
        renderShot(ctx, project, cur.ts, t, face, segs, glideOk && !drowned ? td : 0);
        remember(ctx, project, cur.ts, t, face, segs);
        if (tide) drawTide(ctx, W, H, tide.k, t, tones?.light ?? groundOf(project).tint, (tide.down ? timed[at0 - 1] : cur.ts).shot.id, tide.down);
        overlays(ctx, project, t, total, cur);
        return;
      }
      const a = clamp(local / td, 0, 1);
      if (glideOk && prev.kind === 'shot') {
        const e = easeInOutCubic(a);
        const v0 = fullView(project, prev.ts.shot, 1, W / H), v1 = fullView(project, shot, 0, W / H);
        const view = { cx: lerp(v0.cx, v1.cx, e), cy: lerp(v0.cy, v1.cy, e), vw: lerp(v0.vw, v1.vw, e) };
        const r0 = prev.ts.shot.rect, r1 = shot.rect;
        // both filmed inside the page: the camera travels over the page itself (no shrinking window between two panel shapes)
        const pgT = shot.inPage ? project.pages.find((q) => q.id === shot.pageId) : undefined;
        const clip = pgT ? { x: 0, y: 0, w: pgT.width, h: pgT.height } : prev.ts.shot.shared && shot.shared ? undefined : { x: lerp(r0.x, r1.x, e), y: lerp(r0.y, r1.y, e), w: lerp(r0.w, r1.w, e), h: lerp(r0.h, r1.h, e) };
        renderShot(ctx, project, { ...cur.ts, shot: { ...shot, caption: { ...shot.caption, text: a > 0.5 ? shot.caption.text : '' }, shake: 0, nameTag: undefined } }, t, face, segs, 0, { view, clip });
        // leaving a panel shown alone: its page appears around it as the camera sets off
        if (a < 0.25 && isAlone(project, prev.ts.shot)) {
          // same camera for both pictures, so the drawing never doubles
          renderShot(actx, project, { ...prev.ts, shot: { ...prev.ts.shot, caption: { ...prev.ts.shot.caption, text: '' }, shake: 0, nameTag: undefined } }, t, face, segs, 0, { view, clip: aloneRect(project, prev.ts.shot) });
          ctx.globalAlpha = 1 - a / 0.25; ctx.drawImage(A, 0, 0); ctx.globalAlpha = 1;
        }
        overlays(ctx, project, t, total, cur);
        return;
      }
      // on the channel's ground, a panel cut out is pushed by the next one; the ground does not move with them
      const pushed = (shot.transition === 'slide' || shot.transition === 'glide') && panelOnly(project, shot) && panelOnly(project, prevShot);
      const breaks = isBreaking(shot.transition) && shot.transition !== 'tourne' && shot.transition !== 'oeil', apart = breaks && panelOnly(project, shot) && panelOnly(project, prevShot);
      const laid = project.background === 'chaine' && pushed;
      bare = laid || apart;
      if (apart) for (const c of [actx, bctx]) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H); }
      try {
        renderState(actx, project, prev, t, face, segs);
        renderShot(bctx, project, cur.ts, t, face, segs);
      } finally { bare = false; }
      if (apart && project.background !== 'chaine') drawBackground(ctx, project.background === 'color' || project.background === 'halftone' ? project : { ...project, background: 'color', bgColor: PLAIN }, { x: 0, y: 0, w: W, h: H }, shot.pageId!, shot.rect);
      else pageBlur(ctx, project, { x: 0, y: 0, w: W, h: H }, shot.pageId, shot.pageId ? shot.rect : null);
      const kind = shot.transition === 'glide' ? 'slide' : shot.transition, U0 = Math.min(W, H);
      const onScreen = (p: Project, s: Shot, q: number): Rect => { const { view: v, card } = cardAt(p, s, q, W, H), k = W / v.w; return { x: (card.x - v.x) * k, y: (card.y - v.y) * k, w: card.w * k, h: card.h * k }; };
      const def = TRANSITION[shot.transition];
      const e = EASE.standard(a);
      const amt = tp(shot, 'amount');
      if (def?.gl) {
        ctx.drawImage(A, 0, 0);
        if (!drawGlTransition(ctx, def.gl, A, B, a, shot.tp ?? {})) {
          ctx.globalAlpha = EASE.soft(a);
          ctx.drawImage(B, 0, 0);
        }
        ctx.globalAlpha = 1;
        overlays(ctx, project, t, total, cur);
        return;
      }
      switch (kind) {
        case 'eclats': {
          const { x, y } = blowOf(project, prevShot, W, H);
          ctx.drawImage(B, 0, 0);
          drawShards(ctx, A, a, { x, y }, shot.id);
          if (apart) drawPaper(ctx, W, H, project.look?.paper ?? 0);
          break;
        }
        case 'tombe': {
          const [jx, jy] = jolt(local - td * DROP_HIT, Math.min(W, H));
          ctx.save(); ctx.translate(jx, jy); drawDrop(ctx, A, B, a, hashSeed(shot.id) % 2 ? 1 : -1); ctx.restore();
          if (apart) drawPaper(ctx, W, H, project.look?.paper ?? 0);
          break;
        }
        case 'dechire': {
          ctx.drawImage(B, 0, 0);
          const c = prevShot?.pageId && prevShot.stage?.plain && !isBoard(prevShot) ? onScreen(project, prevShot, 1) : { x: 0, y: 0, w: W, h: H };
          drawTear(ctx, A, a, c, c.x + c.w * (0.42 + 0.16 * (hashSeed(shot.id) % 2)), shot.id, sheet(0).c, sheet(1).c);
          if (apart) drawPaper(ctx, W, H, project.look?.paper ?? 0);
          break;
        }
        case 'oeil': {
          const f = prevShot ? bigFace(project, prevShot) : null, pg = f && project.pages.find((g) => g.id === prevShot!.pageId), as = pg && getImage(pg.mediaId);
          if (!f || !pg || !as || isBoard(prevShot)) { ctx.drawImage(A, 0, 0); ctx.globalAlpha = EASE.soft(a); ctx.drawImage(B, 0, 0); break; }
          const v = fullView(project, prevShot!, 1, W / H), k = W / v.vw, art = sharpest(pg, as), e = eyeOf(art.img, art.k, f, pg.fine ?? pg.mediaId), c = cardAt(project, prevShot!, 1, W, H).card, m = (U0 * 0.004) / k;
          // the page itself under the zoom, as sharp as it was scanned, where the frame drawn for the screen would blur
          const sharp = (x: Ctx) => { x.translate(W / 2, H / 2); x.scale(k, k); x.translate(-v.cx, -v.cy); x.beginPath(); x.rect(c.x + m, c.y + m, c.w - m * 2, c.h - m * 2); x.clip(); if (pg.tone) x.filter = toneFilter(pg.tone); x.drawImage(art.img, 0, 0, as.width, as.height); x.filter = 'none'; };
          drawThroughEye(ctx, A, B, { x: W / 2 + (e.x - v.cx) * k, y: H / 2 + (e.y - v.cy) * k, r: e.r * k }, a, sharp);
          break;
        }
        case 'visage': {
          const fa = prevShot ? bigFace(project, prevShot) : null, fb = bigFace(project, shot), put = (s: Shot, f: Rect, q: number): Rect => { const v = fullView(project, s, q, W / H), k = W / v.vw; return { x: W / 2 + (f.x - v.cx) * k, y: H / 2 + (f.y - v.cy) * k, w: f.w * k, h: f.h * k }; };
          if (!fa || !fb || isBoard(prevShot) || isBoard(shot)) { ctx.drawImage(A, 0, 0); ctx.globalAlpha = EASE.soft(a); ctx.drawImage(B, 0, 0); }
          else drawSameFace(ctx, A, B, put(prevShot!, fa, 1), put(shot, fb, clamp(local / shot.duration, 0, 1)), a, sheet(0).c);
          if (apart) drawPaper(ctx, W, H, project.look?.paper ?? 0);
          break;
        }
        case 'fade':
          ctx.drawImage(A, 0, 0);
          ctx.globalAlpha = EASE.soft(a);
          ctx.drawImage(B, 0, 0);
          break;
        case 'slide':
          if (pushed && shot.stage?.way) {
            const [x, y] = shot.stage.way, k = EASE.push(a);
            ctx.drawImage(A, -x * k * W, -y * k * H); ctx.drawImage(B, x * (1 - k) * W, y * (1 - k) * H);
            if (laid) drawPaper(ctx, W, H, project.look?.paper ?? 0);
            break;
          }
          // a page turn (tp.dir = 1) always pushes sideways, in the reading direction, even in a tall frame
          if (vertical && shot.tp?.dir !== 1) { ctx.drawImage(A, 0, -e * H); ctx.drawImage(B, 0, (1 - e) * H); }
          else { const s = rtl ? -1 : 1; ctx.drawImage(A, -s * e * W, 0); ctx.drawImage(B, s * (1 - e) * W, 0); }
          if (laid) drawPaper(ctx, W, H, project.look?.paper ?? 0);
          break;
        case 'whip': {
          const n = Math.max(1, Math.round(tp(shot, 'trails')));
          const sp = 0.025 * tp(shot, 'spread');
          for (let i = 0; i < n; i++) {
            const ee = clamp(e + (i - n / 2) * sp, 0, 1);
            ctx.globalAlpha = 1 / (i + 1) + 0.15;
            const off = vertical ? [0, -ee * H, 0, (1 - ee) * H] : [-ee * W, 0, (1 - ee) * W, 0];
            ctx.drawImage(A, off[0], off[1]);
            ctx.drawImage(B, off[2], off[3]);
          }
          ctx.globalAlpha = 1;
          break;
        }
        case 'zoom': {
          const s0 = lerp(1, 1 + 0.6 * amt, e);
          ctx.globalAlpha = 1 - e;
          ctx.drawImage(A, W / 2 - (W * s0) / 2, H / 2 - (H * s0) / 2, W * s0, H * s0);
          const s1 = lerp(1 - 0.2 * amt, 1, e);
          ctx.globalAlpha = e;
          ctx.drawImage(B, W / 2 - (W * s1) / 2, H / 2 - (H * s1) / 2, W * s1, H * s1);
          break;
        }
        case 'slash': {
          // diagonal comic-panel wipe with an accent edge
          ctx.drawImage(A, 0, 0);
          const sk = H * tp(shot, 'angle');
          const k = e * (W + sk * 2) * 1.05 - sk;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(-sk, 0); ctx.lineTo(k, 0); ctx.lineTo(k - sk, H); ctx.lineTo(-sk, H);
          ctx.closePath();
          ctx.clip();
          ctx.drawImage(B, 0, 0);
          ctx.restore();
          ctx.strokeStyle = project.accent;
          ctx.lineWidth = Math.min(W, H) * 0.018 * tp(shot, 'edge');
          if (ctx.lineWidth > 0) { ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k - sk, H); ctx.stroke(); }
          break;
        }
        case 'iris': {
          ctx.drawImage(A, 0, 0);
          const rad = e * Math.hypot(W, H) * 0.55;
          ctx.save();
          ctx.beginPath(); ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2); ctx.clip();
          ctx.drawImage(B, 0, 0);
          ctx.restore();
          if (e < 1 && tp(shot, 'edge') > 0) {
            ctx.strokeStyle = project.accent;
            ctx.lineWidth = Math.min(W, H) * 0.012 * tp(shot, 'edge');
            ctx.beginPath(); ctx.arc(W / 2, H / 2, rad, 0, Math.PI * 2); ctx.stroke();
          }
          break;
        }
        case 'glitch': {
          const src = a < 0.5 ? A : B;
          ctx.drawImage(src, 0, 0);
          const gAmt = (1 - Math.abs(a - 0.5) * 2) * amt;
          const slices = 9;
          for (let i = 0; i < slices; i++) {
            const r1 = Math.abs(Math.sin((i + 1) * 91.7 + Math.floor(a * 12) * 13.1));
            if (r1 < 0.45) continue;
            const y = (i / slices) * H, sh = H / slices * (0.4 + r1 * 0.6);
            const dx = (r1 - 0.7) * W * 0.12 * gAmt;
            ctx.drawImage(a < 0.5 ? B : A, 0, y, W, sh, dx, y, W, sh);
          }
          ctx.globalAlpha = clamp(0.35 * gAmt, 0, 1);
          ctx.globalCompositeOperation = 'screen';
          ctx.drawImage(src, W * 0.012 * gAmt, 0);
          ctx.globalCompositeOperation = 'source-over';
          ctx.globalAlpha = 1;
          break;
        }
        case 'burn': {
          // film burn: a hot light leak sweeps across while the pictures cross
          ctx.drawImage(A, 0, 0);
          ctx.globalAlpha = clamp((a - 0.35) / 0.3, 0, 1);
          ctx.drawImage(B, 0, 0);
          ctx.globalAlpha = 1;
          const k = Math.sin(Math.PI * a) * amt;
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          const cx = lerp(-W * 0.2, W * 1.2, e), cy = H * (0.3 + 0.4 * Math.sin(a * 3));
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.75);
          g.addColorStop(0, `rgba(255,236,190,${Math.min(1, 0.95 * k)})`);
          g.addColorStop(0.25, `rgba(255,140,40,${Math.min(1, 0.75 * k)})`);
          g.addColorStop(0.6, `rgba(200,40,20,${Math.min(1, 0.35 * k)})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
          ctx.restore();
          break;
        }
        case 'dip': {
          ctx.drawImage(a < 0.5 ? A : B, 0, 0);
          ctx.fillStyle = `rgba(0,0,0,${(1 - Math.abs(a - 0.5) * 2) * amt})`;
          ctx.fillRect(0, 0, W, H);
          break;
        }
        case 'blur': {
          const bl = Math.round(Math.min(W, H) * 0.02 * amt * Math.sin(Math.PI * a));
          ctx.filter = bl > 0 ? `blur(${bl}px)` : 'none';
          ctx.drawImage(A, 0, 0);
          ctx.globalAlpha = EASE.soft(a);
          ctx.drawImage(B, 0, 0);
          ctx.filter = 'none';
          break;
        }
        case 'flash':
          ctx.drawImage(a < 0.5 ? A : B, 0, 0);
          ctx.globalAlpha = (1 - Math.abs(a - 0.5) * 2) * clamp(amt, 0, 1);
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, W, H);
          break;
        case 'smear': {
          // cartoon smear: the old image accelerates away stretched with streaks,
          // the new one arrives stretched and lands with a springy overshoot
          const dir = rtl ? -1 : 1, st = 1.8 * amt;
          const draw = (img: HTMLCanvasElement, sx: number, dx: number, al: number) => {
            for (let g = 3; g >= 0; g--) {
              ctx.globalAlpha = al * (g ? 0.22 / g : 1);
              const gx = dx - dir * g * W * 0.07 * (sx - 1) / Math.max(0.01, st);
              ctx.drawImage(img, W / 2 - (W * sx) / 2 + gx, 0, W * sx, H);
            }
          };
          if (a < 0.5) {
            const u = Math.pow(a / 0.5, 2.2);
            draw(A, 1 + st * u, -dir * u * W * 0.95, 1);
          } else {
            const s = spring(((a - 0.5) / 0.5) * 0.6, 260, 16);
            draw(B, 1 + st * Math.max(0, 1 - s) * 1.2, dir * (1 - s) * W * 0.95, 1);
          }
          break;
        }
        case 'impact': {
          // manga impact frames: the next image flashes in hard, inverted black
          // and white with speed lines, then lands with a decaying shake
          if (a < 0.1) { ctx.drawImage(A, 0, 0); ctx.globalAlpha = a / 0.1; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); }
          else if (a < 0.42) {
            const inv = Math.floor((a - 0.1) / 0.08) % 2 === 0;
            ctx.filter = `grayscale(1) contrast(7)${inv ? ' invert(1)' : ''}`;
            ctx.drawImage(B, 0, 0);
            ctx.filter = 'none';
            const r = rng(hashSeed('impact') + Math.floor(a * 30));
            ctx.fillStyle = inv ? '#fff' : '#000';
            const R0 = Math.min(W, H) * 0.32, R1 = Math.hypot(W, H);
            for (let i = 0; i < 70; i++) {
              const ang = r() * Math.PI * 2, r0 = R0 * (0.8 + r() * 0.6), wd = 0.004 + r() * 0.012;
              ctx.beginPath();
              ctx.moveTo(W / 2 + Math.cos(ang) * r0, H / 2 + Math.sin(ang) * r0);
              ctx.lineTo(W / 2 + Math.cos(ang - wd) * R1, H / 2 + Math.sin(ang - wd) * R1);
              ctx.lineTo(W / 2 + Math.cos(ang + wd) * R1, H / 2 + Math.sin(ang + wd) * R1);
              ctx.fill();
            }
          } else {
            const k = 1 - (a - 0.42) / 0.58, f = Math.min(W, H) * 0.03 * amt * k * k;
            const sc = 1 + 0.06 * k * k;
            ctx.drawImage(B, W / 2 - (W * sc) / 2 + Math.sin(a * 97) * f, H / 2 - (H * sc) / 2 + Math.cos(a * 71) * f, W * sc, H * sc);
          }
          break;
        }
        case 'inkframe': {
          // the next panel is inked in on paper, filled, then opens to the full frame
          ctx.drawImage(A, 0, 0);
          const U = Math.min(W, H) * 0.035;
          ctx.save();
          ctx.globalAlpha = clamp(a / 0.25, 0, 1);
          paperBackground(ctx, W, H, project.accent, U, t);
          ctx.restore();
          const open = EASE.cinematic(clamp((a - 0.6) / 0.4, 0, 1));
          const m = lerp(U * 2.2, 0, open), mt = lerp(H * 0.16, 0, open);
          const fr = { x: m, y: mt, w: W - 2 * m, h: H - 2 * mt };
          // the picture fills the frame while the paper comes in: never a blank page on screen
          const fill = clamp((a - 0.1) / 0.25, 0, 1);
          if (fill > 0) {
            ctx.save();
            ctx.beginPath(); ctx.rect(fr.x, fr.y, fr.w, fr.h); ctx.clip();
            ctx.globalAlpha = fill;
            const sc = lerp(1.06, 1, EASE.enter(fill));
            ctx.drawImage(B, W / 2 - (W * sc) / 2, H / 2 - (H * sc) / 2, W * sc, H * sc);
            ctx.restore();
          }
          // the border draws itself clockwise from the top-left corner
          const per = 2 * (fr.w + fr.h), d = clamp(a / 0.4, 0, 1);
          ctx.save();
          ctx.strokeStyle = INK;
          ctx.lineWidth = U * 0.3 * (1 - open * 0.7);
          ctx.lineJoin = 'round';
          ctx.setLineDash([per * d, per]);
          ctx.beginPath(); ctx.rect(fr.x, fr.y, fr.w, fr.h); ctx.stroke();
          ctx.restore();
          break;
        }
        default:
          ctx.drawImage(B, 0, 0);
      }
      ctx.globalAlpha = 1;
      overlays(ctx, project, t, total, cur);
    },
  };
  return withLoop(R, W, H);
}

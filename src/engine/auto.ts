import { visualFor } from './viz/tokens';
import { withoutBanner } from './classify';
import type { CaptionAnim, CaptionPreset, Layout, Motion, Project, Rect, Shot, Subtitle, Transition, Word } from '../types';
import { bestFrame, lookOf } from './attention';
import { FORMATS } from '../types';
import { clamp, uid } from '../lib/util';
import { cachedDetection, comicOrder, cutPageSmart } from './panelAI';
import { directSequences, seqTypeOf, variety, type DirectorOptions } from './director';
import { holdFor, important } from './hold';
import { artProfile, resolveArt, type ArtMix } from './styles';
import { trackBeats } from './beats';
import { ensureMedia, getAudio, getImage } from './media';
import { newShot } from '../store';
import { resolveMotion } from './render';
import { segmentsOf } from './timeline';
import { alignScript } from './align';
import { isFiller, keptShare, toTimeline, segsDuration, type Seg } from './speech';
import { validateProject } from './validate';
import { holdsOn, narration, storySentences } from './narration';
import { atLeast } from './staging';
import { panelsBack } from './directed';
import { allSeen, drawnBetween, jumpedPage, nextPage, outstayed, sameMoment } from './pageStay';
import { planStory, type StoryPlan } from './story';
import { applyCueMontage, cueLook, cueOf } from './sourceHints';
import { applyBoardChoices, boardToPlan, type Board } from './storyboard';
import { applyTwinLooks, pickFor, resolvePick } from './twin';
import { emphasisTimes } from './emphasis';
import { brandOf } from './brand';
import type { FxItem } from '../types';
import { PROFILE, applyProfileLook, direct, type ProfileId } from './direction';
import { BEAT_FR } from './narrative';
import { BLUE } from './shades';
import { faceMult, intensityMult, noteMontage, paceMult, pickLayout, preferredMotion } from './brain';

/**
 * Auto editor. Two modes:
 *  - comics only: pages → paced sequence of camera moves, beat-synced
 *  - face cam + comics: the rough-cut rush is the spine, panels are laid over
 *    it in blocks that start and end on jump cuts / sentence ends, with a mix
 *    of layouts (full, split, bubble, multi-panel, whole page).
 */

export type ProductionModel = 'face' | 'face-comics' | 'graphic' | 'reveal';
export const MODELS: Record<ProductionModel, { label: string; desc: string; profile: ProfileId; uses: string[] }> = {
  face: { label: 'Face caméra', desc: 'Toi avant tout : prise nettoyée, recadrée, sous-titrée, quelques illustrations et mots-clés.', profile: 'editorial', uses: ['titre'] },
  'face-comics': { label: 'Face caméra + comics', desc: 'Analyse de personnages et d’histoires : ton visage et les cases en alternance, zooms et relief.', profile: 'premium', uses: [] },
  graphic: { label: 'Explication graphique', desc: 'Concepts complexes : frises, relations, échelles et lieux tirés du script, avec tes cases.', profile: 'science', uses: ['chronologie', 'reseau', 'echelle', 'carte', 'titre'] },
  reveal: { label: 'Révélation et comparaison', desc: 'Exploits et pouvoirs : preuves en grand, duels, échelles, citations sourcées, conclusion nette.', profile: 'power', uses: ['versus', 'echelle', 'citation', 'titre'] },
};

export type AutoStyle = 'explainer' | 'energetic' | 'dynamic' | 'cinematic' | 'manga';
export type AutoLength = 'auto' | 'voice' | 15 | 30 | 60 | 90 | 120 | 180 | 240 | 300;

export interface AutoOptions {
  style: AutoStyle;
  length: AutoLength;
  hook: string;
  redetect: boolean;
  beatSync: boolean;
  /** take a track from the music library when the project has none (chosen by profile) */
  music?: boolean;
  captionStyle: boolean;
  subtitles: boolean;
  /** panelId → sentence index (from Gemini), optional */
  matches?: Record<string, number>;
  /** follow the narration: each sentence gets the panel that illustrates it */
  story?: 'auto' | 'local' | 'google' | false;
  /** the storyboard the user prepared: followed as written instead of a new match (engine/storyboard) */
  board?: Board;
  /** creative direction profile (engine/direction): rhythm, palette, look, sound, budget */
  profile?: ProfileId;
  /** production model: what the video is made of (see MODELS) */
  model?: ProductionModel;
  /** the panels will be shown one by one, cut out of their page: a page is not left because it lasts (engine/pageStay) */
  cutOut?: boolean;
  /** the diagrams taken from the script when no model is chosen (engine/subject) */
  visuals?: string[];
  /** creative director: which decisions it may take (all on by default) */
  director?: Partial<DirectorOptions>;
  onProgress?: (label: string, p: number) => void;
}

interface StyleDef {
  label: string; desc: string; face: boolean;
  base: number; min: number; max: number;
  intensity: number; glide: number; pageTr: Transition; pageTrDur: number;
  splashTr: Transition; splashShake: number;
  preset: CaptionPreset; anim: CaptionAnim; beatEvery: number; rtl?: boolean;
  /** layouts for comics-only projects */
  soloLayouts: [Layout, number][];
  /** layouts over a face cam */
  faceLayouts: [Layout, number][];
  hook: number; faceDur: [number, number]; block: [number, number];
  enterTr: Transition; punchIn: number; drift: number; maxWords: number;
  /** variety between pages */
  pagePool?: Transition[];
}

export const STYLES: Record<AutoStyle, StyleDef> = {
  explainer: {
    label: 'Explication', desc: 'Format « comics expliqués » : cases plein écran, page entière, visage en ouverture et en relance.',
    face: true, base: 3.6, min: 2.2, max: 8, intensity: 0.5, glide: 0.75, pageTr: 'fade', pageTrDur: 0.5,
    splashTr: 'zoom', splashShake: 0, preset: 'clean', anim: 'words', beatEvery: 4,
    soloLayouts: [['full', 6], ['page', 1.2], ['grid', 0.8]],
    faceLayouts: [['full', 6], ['page', 1.3], ['pip', 1.2], ['grid', 0.8], ['split', 0.3]],
    hook: 3, faceDur: [2.2, 3.5], block: [12, 22], enterTr: 'fade', punchIn: 0.45, drift: 0.4, maxWords: 6, pagePool: ['fade', 'dip', 'blur', 'slide', 'burn'],
  },
  energetic: {
    label: 'Énergique', desc: 'Face caméra très présente, zooms de coupe, écrans partagés, bulles et multi-cases.',
    face: true, base: 2.2, min: 1.2, max: 4.5, intensity: 0.8, glide: 0.4, pageTr: 'whip', pageTrDur: 0.28,
    splashTr: 'flash', splashShake: 0.75, preset: 'tiktok', anim: 'words', beatEvery: 2,
    soloLayouts: [['full', 5], ['grid', 1.5], ['page', 0.6]],
    faceLayouts: [['split', 3], ['pip', 2.2], ['full', 2.4], ['grid', 1.2], ['page', 0.6]],
    hook: 2.2, faceDur: [1.8, 3.6], block: [4, 8], enterTr: 'zoom', punchIn: 0.95, drift: 0.5, maxWords: 3, pagePool: ['whip', 'slash', 'glitch', 'iris'],
  },
  dynamic: {
    label: 'Dynamique', desc: 'TikTok / Shorts sans visage : rythme serré, coupes sur le beat, sous-titres mot à mot.',
    face: false, base: 1.7, min: 0.9, max: 3.4, intensity: 0.8, glide: 0.38, pageTr: 'whip', pageTrDur: 0.32,
    splashTr: 'flash', splashShake: 0.7, preset: 'tiktok', anim: 'words', beatEvery: 2,
    soloLayouts: [['full', 6], ['grid', 1]], faceLayouts: [['full', 1]],
    hook: 2, faceDur: [2, 3], block: [5, 8], enterTr: 'whip', punchIn: 0.8, drift: 0.4, maxWords: 3, pagePool: ['whip', 'slash', 'zoom', 'glitch', 'smear'],
  },
  cinematic: {
    label: 'Cinématique', desc: 'YouTube sans visage : mouvements lents, fondus, place à la lecture et à la narration.',
    face: false, base: 3.4, min: 2, max: 7, intensity: 0.45, glide: 0.8, pageTr: 'fade', pageTrDur: 0.7,
    splashTr: 'zoom', splashShake: 0, preset: 'cinema', anim: 'type', beatEvery: 4,
    soloLayouts: [['full', 6], ['page', 1]], faceLayouts: [['full', 1]],
    hook: 3, faceDur: [2.5, 3.5], block: [12, 20], enterTr: 'fade', punchIn: 0.3, drift: 0.3, maxWords: 7, pagePool: ['fade', 'blur', 'dip', 'burn'],
  },
  manga: {
    label: 'Manga', desc: 'Lecture de droite à gauche, impacts, flashs et cadrages nerveux.',
    face: false, base: 2.1, min: 1, max: 4.2, intensity: 0.7, glide: 0.42, pageTr: 'slide', pageTrDur: 0.4,
    splashTr: 'flash', splashShake: 0.85, preset: 'comic', anim: 'pop', beatEvery: 2, rtl: true,
    soloLayouts: [['full', 5], ['grid', 1.4]], faceLayouts: [['full', 3], ['split', 2], ['pip', 1]],
    hook: 2, faceDur: [2, 3], block: [5, 9], enterTr: 'flash', punchIn: 0.9, drift: 0.4, maxWords: 3, pagePool: ['slash', 'slide', 'flash', 'whip'],
  },
};

/** start of the note that says a model could not be downloaded */
export const HALF_SEEN = 'Un outil de choix des images n’a pas pu se télécharger';
export const BALLOONS_UNREAD = 'Bulles non lues : le lecteur n’a pas pu se télécharger (connexion ?). Les cases suivent ton texte et l’ordre des pages : vérifie-les, ou relance le montage une fois connecté.';

export interface AutoReport {
  shots: number; pages: number; duration: number; bpm: number | null;
  followedVoice: boolean; faceShare: number | null; subtitles: number; notes: string[];
}

/* -------------------------------------------------------------- utils */

function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Point of interest in a panel: the middle of the frame that holds the most of it (engine/attention).
 * `words`: the lettering of the page, better left whole.
 */
export function panelFocus(img: CanvasImageSource, r: Rect, aspect = 9 / 16, words: Rect[] = []): { x: number; y: number } {
  const S = 96, k = S / Math.max(r.w, r.h), w = Math.max(12, Math.round(r.w * k)), h = Math.max(12, Math.round(r.h * k));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, h);
  const inside = words.filter((q) => q.x < r.x + r.w && q.x + q.w > r.x && q.y < r.y + r.h && q.y + q.h > r.y).map((q) => ({ x: (q.x - r.x) / r.w, y: (q.y - r.y) / r.h, w: q.w / r.w, h: q.h / r.h }));
  // a frame a little tighter than the panel: there is a choice in both directions
  const f = bestFrame(lookOf(x.getImageData(0, 0, w, h).data, w, h), aspect, inside);
  if (!f) return { x: 0.5, y: 0.45 };
  return { x: +clamp(f.x + f.w / 2, 0.08, 0.92).toFixed(3), y: +clamp(f.h > 0.98 ? 0.45 : f.y + f.h / 2, 0.08, 0.92).toFixed(3) };
}

/** How much there is to look at / read in a panel: edges + balloon-white area. */
function panelLoad(img: CanvasImageSource, r: Rect): number {
  const S = 96;
  const c = document.createElement('canvas');
  const k = S / Math.max(r.w, r.h);
  c.width = Math.max(8, Math.round(r.w * k));
  c.height = Math.max(8, Math.round(r.h * k));
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const w = c.width, h = c.height;
  let edges = 0, white = 0;
  const L = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  for (let y = 1; y < h - 1; y++) {
    for (let xx = 1; xx < w - 1; xx++) {
      const i = y * w + xx;
      if (Math.abs(L(i + 1) - L(i - 1)) + Math.abs(L(i + w) - L(i - w)) > 60) edges++;
      if (L(i) > 235) white++;
    }
  }
  const n = (w - 2) * (h - 2);
  return clamp((edges / n) * 2.2 + (white / n) * 0.9, 0, 1.5);
}

export function panelThumb(project: Project, pageId: string, r: Rect, size = 384): string {
  const page = project.pages.find((p) => p.id === pageId)!;
  const a = getImage(page.mediaId)!;
  const k = size / Math.max(r.w, r.h);
  const c = document.createElement('canvas');
  c.width = Math.round(r.w * k);
  c.height = Math.round(r.h * k);
  c.getContext('2d')!.drawImage(a.img, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8).split(',')[1];
}

/**
 * The script laid on the kept voice: each word gets a share of the speaking
 * time proportional to its length, through the spoken segments only.
 */
export function scriptOnVoice(script: string, segs: Seg[], pauses: { t: number; d: number }[] = []): Word[] {
  const spans = segs.map((g) => [g.t, g.t + (g.e - g.s)] as [number, number]);
  const total = spans.reduce((a, [s, e]) => a + e - s, 0);
  if (!total) return [];
  // spoken time ↔ timeline time (removed silences are skipped)
  const spoken = (t: number) => {
    let acc = 0;
    for (const [s, e] of spans) { if (t <= s) return acc; if (t <= e) return acc + t - s; acc += e - s; }
    return acc;
  };
  // the script, word by word, with the punctuation that follows each word
  const toks = script.replace(/[«»"“”]/g, ' ').replace(/\s+/g, ' ').split(' ').filter((w) => /[\p{L}\d]/u.test(w));
  if (!toks.length) return [];
  const weight = toks.map((w) => w.replace(/[^\p{L}\d]/gu, '').length + 1);
  const W = weight.reduce((a, b) => a + b, 0);
  const cum: number[] = [];
  weight.reduce((a, w, i) => (cum[i] = a + w), 0);
  // where the voice breathes, in spoken time: inner pauses, plus the joins of removed silences
  const cand: { s: number; d: number }[] = [];
  // micro-breaths (< 0.35 s) happen inside phrases: they would only add noise
  for (const p of pauses) {
    if (p.d < 0.35) continue;
    const g = segs.find((x) => p.t >= x.s && p.t <= x.e);
    if (g) cand.push({ s: spoken(g.t + (p.t - g.s)), d: p.d });
  }
  for (let i = 1; i < segs.length; i++) cand.push({ s: spoken(segs[i].t) - 1e-3, d: Math.max(0.3, segs[i].s - segs[i - 1].e) });
  cand.sort((x, y) => x.s - y.s);
  // every punctuation mark expects a breath: a long one after . ! ? ; : a short one after a comma.
  // A global, order-keeping alignment (dynamic programming) matches marks to real pauses:
  // close to where the text's length puts them, the right kind of pause, never crossing.
  const marks = toks.map((w, i) => ({ i, f: cum[i] / W, strong: /[.!?…;:]$/.test(w), weak: /[,—–-]$/.test(w) })).filter((m) => (m.strong || m.weak) && m.i < toks.length - 1);
  const anchors: { f: number; s: number }[] = [{ f: 0, s: 0 }];
  if (marks.length && cand.length) {
    // nodes: a mark matched to a pause. A path of nodes is scored on
    //  - the breath: long pause after . ! ? ; short after a comma,
    //  - the speaking rate between two anchors: close to the average (people don't double their pace),
    //  - the marks it leaves unmatched (a full stop without a breath is rare).
    const K = marks.length, J = cand.length;
    const breath = (k: number, j: number) => (marks[k].strong ? Math.min(1, cand[j].d / 0.45) * 1.4 - (cand[j].d < 0.2 ? 0.6 : 0) : Math.min(1, cand[j].d / 0.25) * 0.7 - (cand[j].d > 0.8 ? 0.4 : 0));
    const skipCost = (k: number) => (marks[k].strong ? 0.8 : 0.12);
    const pre = [0];
    for (let k = 0; k < K; k++) pre.push(pre[k] + skipCost(k));
    const skipped = (k0: number, k1: number) => pre[k1] - pre[k0 + 1]; // marks strictly between
    const rate = (f0: number, s0: number, f1: number, s1: number) => {
      if (s1 <= s0 || f1 <= f0) return -Infinity;
      const r = Math.log((s1 - s0) / ((f1 - f0) * total));
      return -2.2 * r * r * Math.min(1, (f1 - f0) * 12 + 0.3);
    };
    const dp = Array.from({ length: K }, () => new Float64Array(J).fill(-Infinity));
    const from = Array.from({ length: K }, () => new Int32Array(J * 2).fill(-1));
    for (let k = 0; k < K; k++) for (let j = 0; j < J; j++) {
      const fk = marks[k].f, sj = cand[j].s;
      // straight from the start
      let best = rate(0, 0, fk, sj) - (pre[k] - pre[0]), bk = -1, bj = -1;
      for (let k0 = 0; k0 < k; k0++) for (let j0 = 0; j0 < j; j0++) {
        const prev = dp[k0][j0];
        if (prev === -Infinity) continue;
        const v = prev + rate(marks[k0].f, cand[j0].s, fk, sj) - skipped(k0, k);
        if (v > best) { best = v; bk = k0; bj = j0; }
      }
      dp[k][j] = best + breath(k, j);
      from[k][j * 2] = bk; from[k][j * 2 + 1] = bj;
    }
    // close the path at the end of the voice
    let endBest = rate(0, 0, 1, total) - pre[K], ek = -1, ej = -1;
    for (let k = 0; k < K; k++) for (let j = 0; j < J; j++) {
      if (dp[k][j] === -Infinity) continue;
      const v = dp[k][j] + rate(marks[k].f, cand[j].s, 1, total) - (pre[K] - pre[k + 1]);
      if (v > endBest) { endBest = v; ek = k; ej = j; }
    }
    const chain: { f: number; s: number }[] = [];
    for (let k = ek, j = ej; k >= 0;) { chain.push({ f: marks[k].f, s: cand[j].s }); const nk = from[k][j * 2], nj = from[k][j * 2 + 1]; k = nk; j = nj; }
    anchors.push(...chain.reverse());
  }
  anchors.push({ f: 1, s: total });
  // words between anchors: spread by their length (piecewise linear)
  const at = (f: number) => {
    let i = 0;
    while (i < anchors.length - 2 && anchors[i + 1].f <= f) i++;
    const A = anchors[i], B = anchors[i + 1];
    const s2 = A.s + ((f - A.f) / Math.max(1e-9, B.f - A.f)) * (B.s - A.s);
    return toTL(s2);
  };
  const toTL = (sp: number) => {
    let left = sp;
    for (const [s0, e0] of spans) { if (left <= e0 - s0) return s0 + left; left -= e0 - s0; }
    return spans.length ? spans[spans.length - 1][1] : 0;
  };
  return toks.map((w, i) => {
    const f0 = (cum[i] - weight[i]) / W, f1 = cum[i] / W;
    const s0 = i === 0 ? at(0) : at(f0 + 1e-9);
    return { w, s: s0, e: Math.max(s0 + 0.05, at(f1) - 0.02) };
  });
}

/** Transcript words placed on the edited timeline (cut words removed). */
export function timelineWords(p: Project): Word[] {
  const ar = p.aroll;
  if (!ar) return [];
  const segs = segmentsOf(ar);
  // an unreliable transcript is not shown: the pasted script is laid on the voice instead
  // no usable transcript: the pasted script is laid on the voice, its sentences ending on the breaths
  if ((ar.transcriptCheck && !ar.transcriptCheck.ok) || (!ar.words.length && p.script?.trim())) return p.script?.trim() ? scriptOnVoice(p.script, segs, ar.pauses) : [];
  // with a script: its words (correct spelling, names) on the transcript's timing
  let source = ar.words;
  if (p.script?.trim()) {
    // only what survives the cuts: a removed retake must not catch the script's words
    const al = alignScript(p.script, ar.words.filter((w) => !w.filler && !isFiller(w.w) && keptShare(segs, w.s, w.e) >= 0.4));
    if (al.coverage >= 0.35) source = al.words;
  }
  const out: Word[] = [];
  for (const w of source) {
    if (w.filler || isFiller(w.w)) continue;
    // transcript timestamps are approximate: a word stays if a good part of it survives,
    // or if it only fell into a removed *silence* (then it belongs to the next spoken segment)
    let s = w.s, e = w.e;
    if (keptShare(segs, s, e) < 0.4) {
      const m = (s + e) / 2;
      const by = ar.cuts.find((c) => c.on && m >= c.s && m <= c.e);
      if (!by || by.reason !== 'silence') continue;
      const next = segs.find((g) => g.s >= by.e - 0.05 && g.s - by.e < 0.3);
      if (!next) continue;
      const len = Math.min(e - s, 0.6);
      s = next.s;
      e = next.s + len;
    }
    // clamp the word into the kept audio, then map it
    const seg = segs.find((g) => Math.min(g.e, e) - Math.max(g.s, s) > 0);
    if (seg) { s = Math.max(s, seg.s); e = Math.min(e, seg.e); }
    const ts = toTimeline(segs, s), te = toTimeline(segs, e);
    if (ts == null) continue;
    out.push({ w: w.w, s: Math.max(0, ts), e: Math.max(ts + 0.05, te ?? ts + (e - s)) });
  }
  return out;
}

export function sentencesOf(words: Word[]) {
  const out: { text: string; s: number; e: number }[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) out.push({ text: cur.map((w) => w.w).join(' '), s: cur[0].s, e: cur[cur.length - 1].e });
    cur = [];
  };
  words.forEach((w, i) => {
    cur.push(w);
    const next = words[i + 1];
    // no full stop for a long time: cut all the same, never after a word that calls for the next one, nor a few words before the end
    const goesOn = () => cur.length < 45 && (holdsOn(w.w) || words.slice(i + 1, i + 5).some((x) => /[.!?…]$/.test(x.w)));
    if (/[.!?…]$/.test(w.w) || (next && next.s - w.e > 0.7) || (cur.length > 24 && !goesOn())) flush();
  });
  flush();
  return out;
}

export function buildSubtitles(words: Word[], maxWords: number): Subtitle[] {
  const subs: Subtitle[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (!cur.length) return;
    subs.push({ s: cur[0].s, e: cur[cur.length - 1].e, text: cur.map((w) => w.w).join(' '), words: cur.map((w) => ({ w: w.w, s: w.s, e: w.e })) });
    cur = [];
  };
  words.forEach((w, i) => {
    const prev = words[i - 1];
    // a sentence end always breaks the line; a comma only when the line already says something
    if (cur.length && (cur.length >= maxWords || (prev && w.s - prev.e > 0.4) || /[.!?…]$/.test(prev?.w ?? '') || (/[,;:]$/.test(prev?.w ?? '') && cur.length >= 3))) flush();
    cur.push(w);
  });
  flush();
  // readability: a line too short to be read (< 0.8 s, or more than 20 characters per second) joins the next one of the same sentence
  for (let i = 0; i < subs.length - 1; i++) {
    const a = subs[i], b = subs[i + 1];
    const d = a.e - a.s, cps = a.text.length / Math.max(0.05, d);
    const sameSentence = !/[.!?…]$/.test(a.text) && b.s - a.e < 0.4;
    if (sameSentence && (d < 0.8 || cps > 20) && a.words.length + b.words.length <= maxWords + 3) {
      subs.splice(i, 2, { s: a.s, e: b.e, text: a.text + ' ' + b.text, words: [...a.words, ...b.words] });
      i--;
    }
  }
  // hold each subtitle until the next one (max +0.5 s) so text doesn't flicker
  for (let i = 0; i < subs.length; i++) {
    const next = subs[i + 1];
    subs[i].e = next ? Math.min(next.s, subs[i].e + 0.5) : subs[i].e + 0.5;
  }
  return subs;
}

/* --------------------------------------------------------------- main */

interface Panel { shot: Shot; w: number; area: number; pan: boolean; splash: boolean; cover?: string; /** balloons + captions inside (AI detector), -1 unknown */ bubbles: number }

/** words that end many heroes' names and also mean other things: never enough alone to name someone */
const GENERIC_NAME = new Set(['marvel', 'man', 'woman', 'girl', 'boy', 'america', 'americain', 'american', 'panther', 'lantern', 'king', 'queen', 'lord', 'master', 'doctor', 'docteur', 'captain', 'capitaine', 'black', 'blue', 'red', 'green', 'iron', 'thing', 'universe', 'hulk', 'force', 'squad', 'league', 'men']);

export async function autoMontage(p: Project, o: AutoOptions): Promise<{ project: Project; report: AutoReport }> {
  // an art direction on the project dresses the creative profile (transitions, rhythm, composition, sound)
  const art = p.art ? resolveArt(p.art as ArtMix) : null;
  const prof0 = o.profile ? PROFILE[o.profile] : art ? PROFILE[art.profile] : null;
  const prof = prof0 && art ? artProfile(prof0, art) : prof0;
  const st: StyleDef = prof ? {
    ...STYLES[o.style],
    base: prof.rhythm.base, min: prof.rhythm.min, max: prof.rhythm.max, intensity: prof.rhythm.intensity, maxWords: prof.rhythm.maxWords,
    preset: prof.type.preset, anim: prof.type.anim, splashShake: prof.camera.shake, soloLayouts: prof.layouts,
  } : { ...STYLES[o.style] };
  // the rhythm of a video the user likes replaces the style's own shot lengths
  const model = p.rhythm;
  if (model) Object.assign(st, { base: clamp(model.mid, 0.7, 12), min: clamp(model.short, 0.6, 6), max: clamp(model.long * 1.15, 1.5, 15) });
  if (o.model === 'face') Object.assign(st, { block: [2.5, 4] as [number, number], faceDur: [12, 20] as [number, number] });
  const notes: string[] = [];
  // the forest that applies the learned choices (engine/pro) is ready before the edit ends
  await import('./taste').then((t) => t.tasteReady()).catch(() => null);
  await Promise.all([
    ...p.pages.map((pg) => ensureMedia(pg.mediaId, 'image')),
    ...p.audio.map((a) => ensureMedia(a.mediaId, 'audio')),
  ]);
  const readingOrder = st.rtl ? 'rtl' : p.readingOrder;
  let proj: Project = { ...(o.redetect ? p : panelsBack(p)), readingOrder };
  const given = proj.shots;
  const { w: FW, h: FH } = FORMATS[p.format];
  const aspect = FW / FH;
  const pace = paceMult(o.style);
  const imult = intensityMult();
  const rand = rng(p.shots.length * 7919 + p.pages.length * 31 + o.style.length);

  o.onProgress?.('Lecture des planches et découpe des cases…', 0.05);
  /* 1. panels — keep the user's own cuts unless asked to redo them */
  const titleCards = proj.shots.filter((s) => s.pageId == null && !s.id.startsWith('hook_'));
  const kept = new Map<string, Shot[]>();
  for (const s of proj.shots) if (s.pageId) kept.set(s.pageId, [...(kept.get(s.pageId) ?? []), s]);
  const raw: Shot[] = [];
  for (const pg of proj.pages) {
    if (pg.skip) continue;
    const a = getImage(pg.mediaId);
    if (!a) continue;
    // a locked page keeps the user's own cut, even when re-detection is asked
    let list: Shot[] = o.redetect && !pg.locked ? [] : (kept.get(pg.id) ?? []).map((s) => ({ ...s, group: undefined }));
    if (!list.length) {
      const old = kept.get(pg.id) ?? [];
      const cut = await cutPageSmart(pg.mediaId, a.img, a.width, a.height, readingOrder === 'rtl', pg.strip);
      list = cut.rects.map((rect, i) =>
        newShot(proj, { pageId: pg.id, rect, zone: cut.kind === 'panels' ? undefined : cut.kind, caption: old[i]?.caption ?? { text: '', ...proj.defaultCaption } }));
    }
    if (pg.kind === 'cover' && !pg.locked) list = withoutBanner(list, pg);
    raw.push(...list.map((s) => ({ ...s })));
  }
  const hasFace = !!proj.aroll && segmentsOf(proj.aroll).length > 0;
  if (!raw.length && !titleCards.length && !hasFace) throw new Error('Importe des planches ou un rush face caméra avant de lancer le montage auto.');

  const panels: Panel[] = raw.map((s) => {
    const pg = proj.pages.find((x) => x.id === s.pageId)!;
    const a = getImage(pg.mediaId)!;
    const area = (s.rect.w * s.rect.h) / (pg.width * pg.height);
    const pan = resolveMotion({ ...s, motion: 'auto' }, aspect, readingOrder === 'rtl').motion.startsWith('pan');
    let w = 0.65 + panelLoad(a.img, s.rect) * 0.9 + Math.sqrt(area) * 0.6;
    if (pan) w *= 1.3;
    const isCover = pg.kind === 'cover';
    const sources = new Set(proj.pages.filter((x) => !x.skip).map((x) => x.source)).size;
    const cover = isCover ? (sources > 1 ? prettySource(pg.source ?? pg.name) : '') : undefined;
    if (isCover) w *= 1.5;
    // balloons inside the panel (known from the import's AI reading): text to read = time and weight
    const det = cachedDetection(pg.mediaId);
    const bubbles = det ? det.bubbles.filter((b) => b.s >= 0.35 && b.x + b.w / 2 > s.rect.x && b.x + b.w / 2 < s.rect.x + s.rect.w && b.y + b.h / 2 > s.rect.y && b.y + b.h / 2 < s.rect.y + s.rect.h).length : -1;
    if (bubbles > 0) w *= 1 + Math.min(4, bubbles) * 0.12;
    return { shot: s, w, area, pan, splash: s.zone === 'splash' || (area > 0.42 && s.zone !== 'zones'), cover, bubbles };
  });
  /** long videos breathe: shots get longer as the video does (1 min = ×1, 5 min ≈ ×1.6) */
  let breathe = 1;
  /** shortest time a panel can stay on screen and still be read */
  const readFloor = (x: Panel) => breathe * (x.bubbles > 0 ? 1.15 + Math.min(4, x.bubbles) * 0.4 : x.bubbles === 0 ? 1.0 : Math.max(0.9, st.min)) * (x.shot.group ? 1 + x.shot.group.length * 0.4 : 1);

  const minRead = (s: Shot) => {
    const n = s.caption.text.trim().split(/\s+/).filter(Boolean).length;
    return n ? 0.6 + n * 0.32 : 0;
  };

  /** camera + style for one panel shot */
  const dress = (pn: Panel, layout: Layout, flip: boolean): Shot => {
    const s = pn.shot;
    // unreliable panels: travel the page zone by zone with the spotlight, always readable
    if (s.zone === 'zones' && layout !== 'split' && layout !== 'pip') layout = 'page';
    // covers: the whole cover, slow reveal, the issue name when several issues are edited together
    if (pn.cover !== undefined) {
      return { ...s, layout: layout === 'pip' ? 'pip' : 'full', motion: 'zoom-out', framing: 'fit', intensity: 0.55, shake: 0, nameTag: p.brand?.nameTags ? pn.cover || s.nameTag : s.nameTag,
        caption: o.captionStyle ? { ...s.caption, preset: st.preset, anim: st.anim } : s.caption };
    }
    let motion: Motion = 'auto';
    if (!pn.pan) motion = pn.splash ? 'zoom-out' : flip ? 'zoom-out' : 'zoom-in';
    motion = preferredMotion(motion);
    const pg = proj.pages.find((x) => x.id === s.pageId);
    const a = pg && getImage(pg.mediaId);
    const focus = s.focus ?? (a ? panelFocus(a.img, s.rect, aspect, proj.pages.find((g) => g.id === s.pageId)?.letters) : undefined);
    return {
      ...s,
      focus,
      layout,
      motion,
      framing: 'fit',
      intensity: clamp((pn.splash ? st.intensity + 0.15 : st.intensity) * imult, 0, 1),
      shake: pn.splash ? st.splashShake : 0,
      caption: o.captionStyle ? { ...s.caption, preset: st.preset, anim: st.anim } : s.caption,
    };
  };

  /** merge consecutive panels of the same page into multi-panel shots */
  const groupPanels = (list: Panel[], maxGroups: number): Panel[] => {
    const out: Panel[] = [];
    let merged = 0;
    for (let i = 0; i < list.length; i++) {
      const a = list[i], b = list[i + 1], c = list[i + 2];
      if (merged < maxGroups && b && a.shot.pageId === b.shot.pageId && !a.splash && !b.splash && !a.shot.zone && !b.shot.zone && a.cover === undefined && b.cover === undefined) {
        const take = c && c.shot.pageId === a.shot.pageId && !c.splash && rand() < 0.4 ? [b, c] : [b];
        out.push({
          ...a,
          w: a.w + take.reduce((x, y) => x + y.w * 0.6, 0),
          shot: { ...a.shot, group: take.map((x) => ({ pageId: x.shot.pageId!, rect: x.shot.rect })) },
        });
        i += take.length;
        merged++;
      } else out.push(a);
    }
    return out;
  };

  let shots: Shot[] = [];
  let followedVoice = false;
  let faceShare: number | null = null;
  let total = 0;

  const narr = o.story ? narration(proj) : { sentences: [], source: 'none' as const };
  if (o.story && narr.sentences.length && panels.length) {
    /* ============================ story mode: follow the narration ============================ */
    // one picture per idea, not per sentence; a storyboard, a twin video or the cues of a script count by sentence
    const sents = storySentences(proj, !!o.board);
    const fromBoard = o.board ? boardToPlan(o.board, sents) : null;
    if (o.board && !fromBoard) notes.push('Le script a changé depuis le storyboard : nouvelle association phrase → case. Refais le storyboard pour garder tes choix.');
    else if (fromBoard) notes.push('Montage fait d’après ton storyboard');
    // the same video in the other language: each sentence keeps the picture of the original's sentence (engine/twin)
    let fromTwin: StoryPlan | null = null;
    if (!fromBoard && proj.twin?.picks.length) {
      const pool = panels.map((x) => x.shot);
      const assign = sents.map((_, i) => { const id = resolvePick(pickFor(proj.twin!.picks, i, sents.length), pool); return { sentence: i, shotId: id, conf: id ? 0.9 : 0, alts: [], more: [] }; });
      if (assign.some((a) => a.shotId)) {
        fromTwin = { engine: 'local', schemas: [], assign };
        notes.push(proj.twin.picks.length === sents.length ? `Mêmes images que « ${proj.twin.fromName} », phrase par phrase` : `Images de « ${proj.twin.fromName} » reprises dans l’ordre (${sents.length} phrases ici, ${proj.twin.picks.length} dans l’original)`);
      }
    }
    const plan = fromBoard ?? fromTwin ?? await planStory(proj, panels.map((x) => x.shot), sents, o.story, o.onProgress);
    const byId = new Map(panels.map((x) => [x.shot.id, x]));
    const used = new Set<string>();
    const named = new Set<string>();
    const out: Shot[] = [];
    let flip = false, prevPage: string | null = null, lastLayout: Layout | null = null;
    const order = panels.map((x) => x.shot.id);
    const T = hasFace ? segsDuration(segmentsOf(proj.aroll!)) : Math.max(sents[sents.length - 1].e + 0.8, 1);
    let reviewN = 0, swapped = 0, repeated = 0, turned = 0, found = 0;
    // on-screen words sent by the Encyclopédie with a passage: shown once, on the first shot of that passage
    const screenShown = new Set<string>();
    sents.forEach((se, i) => {
      const a = plan.assign.find((x) => x.sentence === i);
      const ws = se.s, we = i + 1 < sents.length ? sents[i + 1].s : Math.min(T, se.e + 0.8);
      const len = we - ws;
      if (len < 0.3) return;
      // uncertain over a face cam: show the speaker rather than a wrong panel —
      // unless the story's order vouches for it: it sits between the sure panels
      // of the sentences around it (a narration moves through the comic in order)
      if (!a?.shotId) return;
      if (hasFace && a.conf < 0.35) {
        const sure = (j: number) => { const b = plan.assign.find((x) => x.sentence === j); return b?.shotId && b.conf >= 0.35 ? order.indexOf(b.shotId) : null; };
        let lo = -1, hi = order.length;
        for (let j = i - 1; j >= 0; j--) { const v = sure(j); if (v != null) { lo = v; break; } }
        for (let j = i + 1; j < sents.length; j++) { const v = sure(j); if (v != null) { hi = v; break; } }
        const k = order.indexOf(a.shotId);
        if (a.conf < 0.2 || k < lo || k > hi) return;
      }
      // a sentence of an Encyclopédie script stays on the page that proves it (its cue): its panels are never
      // swapped for another page's, even to avoid a repeat (the cue's own plan decides what that page shows)
      const cuePage = (() => {
        const c = cueOf(se.text, proj.scriptCues ?? []);
        return c ? proj.pages.find((pg) => pg.name.replace(/\.jpe?g$/i, '') === c.page.replace(/\.jpe?g$/i, ''))?.id : undefined;
      })();
      const onCue = (id: string) => !cuePage || byId.get(id)?.shot.pageId === cuePage;
      // a panel already shown gives way to one not seen yet OF THE SAME PAGE (the one that answers best): the
      // moment told is there. Never another page's: a picture that does not show what is said is worse than one
      // seen twice, which the staging frames differently.
      const samePage = (id: string) => byId.get(id)?.shot.pageId === byId.get(a.shotId!)?.shot.pageId;
      let firstId = a.shotId;
      // the same picture asked again right away: the idea goes on, the picture stays (3 s at most: beyond, another panel of the page keeps it alive)
      const now = out[out.length - 1];
      const goesOn = now?.id === firstId && Math.abs((now.start ?? 0) + now.duration - ws) < 0.05 && now.duration + len <= 3;
      const holds = ('fixed' in a && a.fixed) || ('quote' in a && a.quote); // the panel the user picked, or whose balloon the voice repeats, is shown again if it was already
      if (used.has(firstId) && !goesOn && !holds) {
        const base = (s: Shot) => order.find((id) => s.id === id || s.id.startsWith(`${id}_`)) ?? s.id; // shown again, a panel has its own ending
        let secs = len;
        for (let k = out.length - 1; k >= 0 && base(out[k]) === firstId; k--) secs += out[k].duration;
        const alt = sameMoment(i, firstId, order, (id) => byId.get(id)?.shot.pageId, (id) => !used.has(id) && onCue(id), plan.fit, now && base(now) === firstId ? { secs, last: out.slice(-2).map(base) } : undefined);
        if (alt) { firstId = alt; swapped++; } else if (!cuePage) repeated++;
      }
      // a page held for long gives way to another one (engine/pageStay); a picture chosen by the user never moves
      if (!cuePage && !fromBoard && !fromTwin && !hasFace && !holds) {
        const pageOf = (id: string) => (byId.get(id)?.cover === undefined ? byId.get(id)?.shot.pageId : null);
        // how long the next sentences stay on this page; a page never seen just before it takes the first idea
        let till = i + 1;
        while (till < sents.length && pageOf(plan.assign.find((x) => x.sentence === till)?.shotId ?? '') === pageOf(firstId)) till++;
        const stays = (till < sents.length ? sents[till].s : Math.min(T, sents[sents.length - 1].e + 0.8)) - ws;
        const before = order.findLast((id) => pageOf(id) === out[out.length - 1]?.pageId) ?? null;
        const jumped = drawnBetween(i, firstId, before, a.conf, plan.assign, order, pageOf, used, plan.fit) ?? jumpedPage(i, firstId, before, stays, a.conf, plan.assign, order, pageOf, (id) => { const r = byId.get(id)!.shot.rect; return r.w * r.h; }, used);
        if (jumped) { firstId = jumped; a.conf = Math.min(a.conf, 0.45); found++; }
        const pageNow = byId.get(firstId)?.shot.pageId;
        let since = ws;
        for (let k = out.length - 1; k >= 0 && out[k].pageId === pageNow; k--) since = out[k].start ?? since;
        const stay = we - since;
        // the same, for this very panel (nothing when it was not just on screen)
        const it = (s?: Shot) => !!s && (s.id === firstId || s.id.startsWith(`${firstId}_`)); // shown again, a panel has its own ending
        let shown = it(out[out.length - 1]) ? ws : we;
        for (let k = out.length - 1; k >= 0 && it(out[k]); k--) shown = out[k].start ?? shown;
        const other = stay > len + 0.1 && outstayed(stay, a.conf, o.cutOut ? we - shown : undefined) && allSeen(firstId, order, pageOf, used)
          ? nextPage(i, firstId, a.alts, plan.assign, order, pageOf, used, plan.fit) : null;
        if (other) { firstId = other; a.conf = Math.min(a.conf, 0.45); turned++; }
      }
      const exact = 'exact' in a && !!a.exact;
      let ids = [firstId, ...a.more].filter((id) => byId.has(id) && (exact || id === firstId || (!used.has(id) && onCue(id))));
      // long sentence: an important image (revelation, splash, many details) is kept and
      // explored in stages; an ordinary one hands over to the next panels of the story
      const main = byId.get(ids[0])!;
      const hold = holdFor({ ...main.shot, balloons: Array.from({ length: Math.max(0, main.bubbles) }, () => ({ x: 0, y: 0, w: 1, h: 1 })) },
        { seq: seqTypeOf(se.text, i, sents.length), density: clamp((main.w - 0.65) / 0.9, 0, 1.5), ranges: proj.holds, pace: 0.6, narrated: true });
      const keepOne = important(hold) && len <= hold.max * 1.3;
      const want = exact ? clamp(ids.length, 1, Math.max(1, Math.floor(len / 0.8))) : keepOne ? 1 : Math.max(1, model ? Math.min(6, Math.round(len / ((ws < 10 ? Math.max(0.7, model.open) : st.base) * pace))) : Math.min(3, Math.round(len / (st.base * pace * 1.1))));
      for (let k = order.indexOf(ids[ids.length - 1]) + 1; ids.length < want && k < order.length; k++) if (!used.has(order[k]) && samePage(order[k]) && onCue(order[k])) ids.push(order[k]);
      ids = ids.slice(0, want);
      // several panels chosen for this sentence: each begins on a word, where the sentence turns
      const turns = exact && ids.length > 1 ? atLeast([{ words: se.words, text: se.text }], ids.length).map((q, k) => (k ? q.words[0].s : ws)) : [];
      if (turns.length) ids = ids.slice(0, turns.length);
      ids.forEach((id, k) => {
        const pn = byId.get(id)!;
        used.add(id);
        const start = turns[k] ?? ws + (k * len) / ids.length, per = (turns.length ? turns[k + 1] ?? we : ws + ((k + 1) * len) / ids.length) - start;
        const prev = out[out.length - 1];
        // the same panel again: one shot while it stays short, then a new framing of it (never one still picture for long)
        if (prev && prev.id === id && prev.duration + per <= 4 && Math.abs((prev.start ?? 0) + prev.duration - start) < 0.05) { prev.duration += per; return; }
        let layout: Layout = pn.shot.group?.length ? 'grid' : pickLayout((hasFace ? st.faceLayouts : st.soloLayouts).filter(([l]) => l !== 'grid' && !(l === lastLayout && l === 'page')), rand());
        if (pn.splash && (layout === 'split' || layout === 'page')) layout = 'full';
        lastLayout = layout;
        const shot = dress(pn, layout, flip);
        flip = !flip;
        let tr: Transition, td: number;
        if (!prev) { tr = hasFace ? st.enterTr : 'cut'; td = 0.3; }
        else if (pn.splash) { tr = st.splashTr; td = 0.3; }
        else if (prevPage === pn.shot.pageId && layout === 'full' && prev.layout === 'full') { tr = 'glide'; td = st.glide; }
        else { tr = st.pagePool ? st.pagePool[Math.floor(rand() * st.pagePool.length)] : st.pageTr; td = st.pageTrDur; }
        // character name on screen at its first mention
        let nameTag = shot.nameTag;
        for (const c of pn.shot.chars ?? []) {
          const key = c.toLowerCase();
          // the full name, or its last word when that word is distinctive (« Marvel » also says « Marvel universe »)
          const last = key.split(' ').pop() ?? key;
          const said = new RegExp(`\\b${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(se.text.toLowerCase()) || (!GENERIC_NAME.has(last) && last.length >= 4 && new RegExp(`\\b${last.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(se.text.toLowerCase()));
          // name banners only when the channel asks for them (off: the user's videos have none)
          if (proj.brand?.nameTags && !named.has(key) && said) { nameTag = c; named.add(key); break; }
        }
        const conf = k === 0 ? a.conf : Math.max(0.3, a.conf - 0.15);
        const cue = k === 0 ? cueOf(se.text, proj.scriptCues ?? []) : null;
        const screen = cue?.screen?.trim() && !screenShown.has(cue.text) ? cue.screen.trim() : '';
        if (screen) screenShown.add(cue!.text);
        if (conf < 0.5) reviewN++;
        out.push({
          ...shot, id: shot.id + (out.some((x) => x.id === shot.id) ? uid('_') : ''), start: +start.toFixed(3), duration: +per.toFixed(3),
          ...(keepOne && per > 3.6 && layout === 'full' ? { motion: 'tour' as const, why: `image importante (${hold.why}) gardée ${per.toFixed(1)} s et explorée en étapes` } : {}),
          transition: tr, transitionDur: Math.min(td, per * 0.45), nameTag,
          ...(screen ? { caption: { ...shot.caption, text: screen, preset: 'impact' as CaptionPreset, anim: 'pop' as CaptionAnim, y: 0.2 } } : {}),
          match: {
            sentence: se.text, conf, alts: k === 0 ? a.alts : [], source: 'seen' in a && a.seen ? 'google' : 'by' in plan && plan.by ? 'local' : plan.engine,
            // judged at the export: a panel put there by the repeat rule or by the user is nobody's choice
            ...(k === 0 && id === a.shotId && !('fixed' in a && a.fixed) && !fromBoard && !fromTwin ? { first: { pageId: shot.pageId!, rect: shot.rect } } : {}),
            ...(k === 0 && id === a.shotId && 'quote' in a && a.quote ? { quote: true as const, ...('heard' in a && a.heard ? { heard: a.heard } : {}) } : {}),
            // what the AI saw goes with the panel it chose, not with the one that replaced it
            ...('seen' in a && a.seen && (exact || id === a.shotId) ? { by: a.seen.by, why: a.seen.why, move: a.seen.move } : {}),
            // what the user may want instead: the matcher's runners-up, then the panels just before / after in the story
            altPanels: [
              ...(k === 0 ? a.alts : []).map((aid) => byId.get(aid)).filter((x): x is Panel => !!x && !!x.shot.pageId).map((x) => ({ pageId: x.shot.pageId!, rect: x.shot.rect, why: 'autre candidate' })),
              ...[-1, 1].map((d) => byId.get(order[order.indexOf(id) + d])).filter((x): x is Panel => !!x && !!x.shot.pageId).map((x) => ({ pageId: x.shot.pageId!, rect: x.shot.rect, why: 'case voisine dans l’histoire' })),
            ].filter((x, i, arr) => arr.findIndex((y) => y.pageId === x.pageId && y.rect.x === x.rect.x && y.rect.y === x.rect.y) === i).slice(0, 5),
          },
          auto: { duration: per, layout, motion: keepOne && per > 3.6 && layout === 'full' ? 'tour' : shot.motion, style: o.style },
        });
        prevPage = pn.shot.pageId;
      });
    });
    if (plan.fixed) notes.push(`${plan.fixed} phrase${plan.fixed > 1 ? 's' : ''} : la case que tu avais choisie est gardée`);
    if (plan.directed) notes.push(`${plan.directed} phrase${plan.directed > 1 ? 's' : ''} : la case choisie par Claude`);
    if (swapped) notes.push(`${swapped} phrase${swapped > 1 ? 's' : ''} : case déjà montrée remplacée par une autre case de la même page`);
    if (found) notes.push(`${found} page${found > 1 ? 's' : ''} que le récit sautait, montrée${found > 1 ? 's' : ''} au moment où elle${found > 1 ? 's' : ''} se passe${found > 1 ? 'nt' : ''}.`);
    if (turned) notes.push(`${turned} page${turned > 1 ? 's' : ''} qui durai${turned > 1 ? 'en' : ''}t trop : l’histoire avance sur une autre case.`);
    if (repeated) notes.push(`${repeated} case${repeated > 1 ? 's' : ''} montrée${repeated > 1 ? 's' : ''} à nouveau : c’est elle qui montre ce que tu dis à ce moment-là.`);
    // schemas proposed by Google replace the panels of their sentence
    for (const sc of plan.schemas) {
      const se = sents[sc.sentence];
      if (!se || sc.items.length < 2) continue;
      const ws = se.s, we = sc.sentence + 1 < sents.length ? sents[sc.sentence + 1].s : se.e + 0.8;
      const items = sc.items.map((it) => { const pn = byId.get(it.panel); return pn ? { id: uid('di_'), label: it.label, sub: it.sub ?? '', pageId: pn.shot.pageId!, rect: pn.shot.rect } : null; }).filter((x): x is NonNullable<typeof x> => !!x);
      if (items.length < 2) continue;
      for (let k = out.length - 1; k >= 0; k--) if ((out[k].start ?? 0) >= ws - 0.01 && (out[k].start ?? 0) < we - 0.01) out.splice(k, 1);
      out.push({ ...newShot(proj, { pageId: null }), start: ws, duration: Math.max(3, we - ws), transition: 'fade', transitionDur: 0.35, layout: 'full', diagram: { kind: sc.kind, title: sc.title, items, links: [], visual: visualFor(proj), reveal: 'cascade' } });
    }
    out.sort((x, y) => (x.start ?? 0) - (y.start ?? 0));
    if (hasFace) {
      shots = out;
      proj = { ...proj, aroll: { ...proj.aroll!, punchIn: st.punchIn, drift: st.drift } };
      faceShare = T > 0 ? 1 - out.reduce((a2, x) => a2 + x.duration, 0) / T : 1;
    } else {
      // comics only: the sequence is continuous; a lead-in cover fills the time before the first sentence
      const first = out[0]?.start ?? 0;
      shots = out.map((x, k) => ({ ...x, start: undefined, duration: +(((out[k + 1]?.start ?? T) - (x.start ?? 0))).toFixed(3) })).filter((x) => x.duration >= 0.3);
      if (first > 0.4 && shots[0]) {
        const cover = panels.find((x) => x.cover !== undefined) ?? panels[0];
        shots.unshift({ ...dress(cover, 'full', false), id: cover.shot.id + uid('_'), duration: +first.toFixed(3), transition: 'cut', transitionDur: 0 });
      }
    }
    total = T;
    const words = narr.sentences.flatMap((x) => x.words);
    if (o.subtitles && words.length) proj = { ...proj, subtitles: buildSubtitles(words, st.maxWords), subtitleStyle: { ...proj.subtitleStyle, on: true, preset: st.preset, anim: 'words', maxWords: st.maxWords } };
    if ('unread' in plan && plan.unread) notes.push(BALLOONS_UNREAD);
    if ('missing' in plan && plan.missing?.length) notes.push(`${HALF_SEEN} (${plan.missing.join(', ')}). Les cases sont moins bien choisies : relance le montage dans quelques minutes.`);
    notes.push(`Narration suivie (${narr.source === 'script' ? 'script, durées estimées' : 'voix'}) · associations ${'by' in plan && plan.by ? `choisies en regardant les pages : ${plan.by}` : plan.engine === 'google' ? 'Google' : 'locales'}${'fallback' in plan && plan.fallback ? ` (${'by' in plan && plan.by ? 'arrêt en route' : 'IA en ligne non utilisée'} : ${plan.fallback})` : ''} · ${used.size} cases retenues sur ${panels.length}${reviewN ? ` · ${reviewN} à vérifier` : ''}.`);
  } else if (hasFace) {
    /* ============================ face cam + comics ============================ */
    const ar = proj.aroll!;
    const segs: Seg[] = segmentsOf(ar);
    const T = segsDuration(segs);
    const words = timelineWords(proj);
    const sentences = sentencesOf(words);
    // natural places to switch visuals: jump cuts and sentence ends
    const points = [...new Set([...segs.map((g) => +g.t.toFixed(3)), ...sentences.map((s) => +s.e.toFixed(3))])].filter((x) => x > 0.5 && x < T - 0.5).sort((a, b) => a - b);
    const snap = (t: number, win = 0.9) => {
      let best = t, bd = win;
      for (const x of points) { const d = Math.abs(x - t); if (d < bd) { bd = d; best = x; } }
      return best;
    };

    // blocks: face hook → [comics, face] …
    const fm = faceMult();
    const blocks: { s: number; e: number }[] = [];
    let t = snap(Math.min(T * 0.25, st.hook * fm), 0.8);
    if (!panels.length) t = T;
    while (t < T - 0.8) {
      const len = st.block[0] + rand() * (st.block[1] - st.block[0]);
      let e = Math.min(T, snap(t + len / fm));
      if (T - e < st.faceDur[0] + 0.5) e = T; // no tiny face tail
      if (e - t > 0.8) blocks.push({ s: t, e });
      const face = (st.faceDur[0] + rand() * (st.faceDur[1] - st.faceDur[0])) * fm;
      t = e >= T ? T : snap(e + face, 0.7);
    }
    const B = blocks.reduce((a, b) => a + b.e - b.s, 0);
    faceShare = T > 0 ? 1 - B / T : 1;

    // enough time per panel? otherwise show several at once, then skip
    let list = panels;
    if (o.matches) {
      const sTime = (pn: Panel) => {
        const k = o.matches![pn.shot.id];
        return k != null && sentences[k] ? sentences[k].s : Infinity;
      };
      const order = new Map(list.map((x, i) => [x, i]));
      list = [...list].sort((a, b) => (sTime(a) - sTime(b)) || (order.get(a)! - order.get(b)!));
    }
    const minPer = st.min * pace;
    if (list.length && B / list.length < minPer) list = groupPanels(list, Math.ceil(list.length / 2));
    if (list.length && B / list.length < minPer * 0.75) {
      const keep = Math.max(1, Math.floor(B / (minPer * 0.9)));
      const step = list.length / keep;
      list = Array.from({ length: keep }, (_, i) => list[Math.floor(i * step)]);
      notes.push(`Rush court pour autant de cases : ${keep} cases montrées sur ${panels.length}.`);
    }

    // distribute panels across blocks, proportionally to block length
    let idx = 0, cum = 0, flip = false, lastLayout: Layout | null = null, streak = 0;
    for (const [bi, blk] of blocks.entries()) {
      cum += blk.e - blk.s;
      let upto = Math.round((cum / B) * list.length);
      if (bi === blocks.length - 1) upto = list.length;
      if (upto <= idx && idx < list.length) upto = idx + 1;
      const these = list.slice(idx, upto);
      idx = upto;
      if (!these.length) continue;
      const wsum = these.reduce((a, x) => a + x.w, 0);
      let tt = blk.s;
      these.forEach((pn, k) => {
        let d = ((blk.e - blk.s) * pn.w) / wsum;
        let end = k === these.length - 1 ? blk.e : snap(tt + d, Math.min(0.5, d * 0.25));
        d = end - tt;
        if (d < 0.4) { end = tt + 0.4; d = 0.4; }
        let layout: Layout;
        if (pn.shot.group?.length) layout = 'grid';
        else {
          const opts = st.faceLayouts.filter(([l]) => l !== 'grid' && !(streak >= 2 && l === lastLayout));
          layout = pickLayout(opts, rand());
          if (pn.splash && layout === 'split') layout = 'full';
        }
        streak = layout === lastLayout ? streak + 1 : 1;
        lastLayout = layout;
        const prev = shots[shots.length - 1];
        const contiguous = prev && Math.abs((prev.start ?? 0) + prev.duration - tt) < 0.01;
        let tr: Transition, td: number;
        if (!contiguous) { tr = st.enterTr; td = st.enterTr === 'fade' ? 0.35 : 0.28; }
        else if (pn.splash) { tr = st.splashTr; td = 0.3; }
        else if (prev.pageId === pn.shot.pageId && layout === 'full' && prev.layout === 'full') { tr = 'glide'; td = st.glide; }
        else { tr = st.pagePool ? st.pagePool[Math.floor(rand() * st.pagePool.length)] : st.pageTr; td = st.pageTrDur; }
        const shot = dress(pn, layout, flip);
        flip = !flip;
        shots.push({
          ...shot, id: shot.id + (shots.some((x) => x.id === shot.id) ? uid('_') : ''), start: +tt.toFixed(3), duration: +d.toFixed(3),
          transition: tr, transitionDur: Math.min(td, d * 0.45),
          auto: { duration: d, layout, motion: shot.motion, style: o.style },
        });
        tt = end;
      });
    }
    // remaining title cards (user-made) are kept at their place
    for (const tc of titleCards) shots.push(tc);

    // face-cam effects made by the editor: hook written behind the speaker, panel teasers behind them
    const fx: FxItem[] = (proj.fx ?? []).filter((f) => !f.id.startsWith('auto_'));
    const cutout = proj.look?.cutout !== false;
    const gaps: { s: number; e: number }[] = [];
    let prevEnd = 0;
    for (const b of blocks) { if (b.s - prevEnd > 0.8) gaps.push({ s: prevEnd, e: b.s }); prevEnd = b.e; }
    if (T - prevEnd > 0.8) gaps.push({ s: prevEnd, e: T });
    if (cutout && o.hook.trim() && gaps[0]?.s === 0) {
      fx.push({ id: 'auto_' + uid(), kind: 'textBehind', start: 0, duration: Math.min(gaps[0].e, 3), text: o.hook.trim() });
    }
    if (cutout && o.style === 'energetic') {
      gaps.slice(1).forEach((g, k) => {
        const next = shots.find((x) => (x.start ?? 0) >= g.e - 0.01 && x.pageId);
        if (k % 2 === 0 && next && g.e - g.s > 1.6) {
          fx.push({ id: 'auto_' + uid(), kind: 'panelBehind', start: g.s, duration: g.e - g.s, pageId: next.pageId!, rect: next.rect });
        }
      });
    }
    proj = { ...proj, fx };

    if (o.hook.trim() && !cutout) {
      shots.push({
        ...newShot(proj, { pageId: null }), id: 'hook_' + uid(), start: 0, duration: Math.min(st.hook, 2.2), layout: 'full',
        transition: 'cut', transitionDur: 0, titleBg: 'face',
        caption: { text: o.hook.trim(), preset: o.style === 'explainer' ? 'neon' : 'impact', anim: 'pop', y: 0.5, size: 1 },
      });
    }
    shots.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
    proj = { ...proj, aroll: { ...ar, punchIn: st.punchIn, drift: st.drift } };
    total = T;
    if (o.subtitles && words.length) {
      proj = { ...proj, subtitles: buildSubtitles(words, st.maxWords), subtitleStyle: { ...proj.subtitleStyle, on: true, preset: st.preset === 'clean' ? 'clean' : st.preset, anim: 'words', maxWords: st.maxWords } };
    } else if (o.subtitles && !words.length) {
      notes.push('Transcris le rush pour obtenir les sous-titres automatiques.');
    }
  } else {
    /* =============================== comics only =============================== */
    const voices = proj.audio.filter((c) => c.kind === 'voice');
    const voiceEnd = voices.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const hookDur = o.hook.trim() ? (o.style === 'cinematic' || o.style === 'explainer' ? 2.6 : 1.6) : 0;
    const titleDur = titleCards.reduce((a, s) => a + s.duration, 0);
    let list = panels;
    let target: number | null = null;
    if ((o.length === 'voice' || o.length === 'auto') && voiceEnd > 0) {
      target = voiceEnd + 0.8;
      followedVoice = true;
    } else if (typeof o.length === 'number') target = o.length;
    if (target && list.length && (target - hookDur - titleDur) / list.length < st.min * 0.85) {
      list = groupPanels(list, Math.ceil(list.length / 3));
    }
    if (target && !followedVoice) breathe = clamp(1 + (target - 75) / 225 * 0.6, 1, 1.6);
    // still too many panels to READ in the asked length: keep the strongest ones
    // (covers and splashes first, then by weight: art density, size, dialogue),
    // spread over the whole story, in reading order — never a slideshow of flashes
    const room0 = target ? target - hookDur - titleDur : 0;
    const need = list.reduce((a, x) => a + readFloor(x), 0);
    if (target && !followedVoice && list.length && need > room0) {
      const must = list.filter((x) => x.cover !== undefined || x.splash);
      const pick = new Set<Panel>();
      let used = 0;
      for (const x of must) { if (used + readFloor(x) <= room0 || !pick.size) { pick.add(x); used += readFloor(x); } }
      // best panel of each stretch of the story first, so no part is skipped entirely
      const rest = list.filter((x) => !pick.has(x));
      const chunks = Math.max(1, Math.round(room0 / 6));
      const byChunk = Array.from({ length: chunks }, (_, c) => rest.slice(Math.floor((c * rest.length) / chunks), Math.floor(((c + 1) * rest.length) / chunks)).sort((a, b) => b.w - a.w));
      for (let round = 0; byChunk.some((c) => c.length); round++) {
        for (const c of byChunk) {
          const x = c.shift();
          if (x && used + readFloor(x) <= room0) { pick.add(x); used += readFloor(x); }
        }
        if (round > 40) break;
      }
      const before = list.length;
      list = list.filter((x) => pick.has(x));
      notes.push(`${list.length} cases choisies sur ${before} (les plus fortes, réparties sur toute l’histoire) pour avoir le temps de les lire en ${target} s.`);
    }
    if (followedVoice) {
      const floor = list.length * st.min * 0.85 + hookDur + titleDur;
      if (target! < floor) {
        target = floor;
        notes.push('Voix off courte pour autant de cases : la vidéo dure plus longtemps que la narration.');
      }
    }
    if (o.length === 'voice' && !voiceEnd) notes.push('Pas de voix off : durée calculée automatiquement.');

    // a long video from too few panels: no shot may outstay attention (about 6 s
    // a panel, 9 s a grid or a talky panel); the video gets shorter and says why
    if (target && !followedVoice && list.length) {
      const cap = (x: Panel) => Math.max(readFloor(x) * 1.6, x.shot.group ? 9 : 6);
      const most = list.reduce((a, x) => a + cap(x), 0) + hookDur + titleDur;
      if (most < target * 0.92) {
        const perPanel = 3.2;
        const missing = Math.ceil((target - most) / perPanel);
        notes.push(`Pas assez de cases pour ${Math.round(target / 60 * 10) / 10} min sans voix off : la vidéo dure ${Math.round(most)} s pour garder du rythme. Ajoute environ ${missing} cases (${Math.max(1, Math.round(missing / 6))} numéro(s) de plus) ou une voix off pour atteindre la durée.`);
        target = Math.round(most);
      }
    }

    let durs = list.map((x) => st.base * x.w * pace * (x.shot.group ? 1 + x.shot.group.length * 0.5 : 1));
    if (target) {
      const avail = Math.max(list.length * 0.6, target - hookDur - titleDur);
      const k = avail / durs.reduce((a, b) => a + b, 0);
      durs = durs.map((d) => d * k);
      const lo = Math.min(st.min, avail / list.length), hi = Math.max(st.max, (avail / list.length) * 1.6);
      durs = durs.map((d, i) => clamp(Math.max(d, minRead(list[i].shot), readFloor(list[i])), Math.max(0.85, lo * 0.75), Math.max(hi, readFloor(list[i]))));
      const s2 = durs.reduce((a, b) => a + b, 0);
      // rescale to the target but never under the reading time of the panel
      durs = durs.map((d, i) => Math.max(followedVoice ? 0.8 : Math.min(readFloor(list[i]), 0.8 + readFloor(list[i]) * 0.5), d * (avail / s2)));
    } else {
      durs = durs.map((d, i) => clamp(Math.max(d, minRead(list[i].shot)), st.min, st.max * (list[i].shot.group ? 1.6 : 1)));
    }

    let flip = false, lastLayout: Layout | null = null;
    shots = list.map((pn, i) => {
      const prev = list[i - 1];
      let layout: Layout = pn.shot.group?.length ? 'grid' : pickLayout(st.soloLayouts.filter(([l]) => l !== 'grid' && !(l === 'page' && lastLayout === 'page')), rand());
      if (pn.splash && layout === 'page') layout = 'full';
      lastLayout = layout;
      let tr: Transition, td: number;
      if (i === 0 && !hookDur && !titleCards.length) { tr = 'cut'; td = 0; }
      else if (pn.splash) { tr = st.splashTr; td = st.splashTr === 'flash' ? 0.3 : 0.5; }
      else if (prev && prev.shot.pageId === pn.shot.pageId && layout === 'full') { tr = 'glide'; td = st.glide; }
      else { tr = st.pagePool ? st.pagePool[Math.floor(rand() * st.pagePool.length)] : st.pageTr; td = tr === 'iris' || tr === 'blur' ? Math.max(st.pageTrDur, 0.45) : st.pageTrDur; }
      const s = dress(pn, layout, flip);
      flip = !flip;
      return { ...s, start: undefined, duration: +durs[i].toFixed(3), transition: tr, transitionDur: Math.min(td, durs[i] * 0.45), auto: { duration: durs[i], layout, motion: s.motion, style: o.style } };
    });

    const lead: Shot[] = [...titleCards];
    if (hookDur) {
      lead.unshift({
        ...newShot(proj, { pageId: null }), id: 'hook_' + uid(), duration: hookDur, transition: 'cut', transitionDur: 0, layout: 'full',
        caption: { text: o.hook.trim(), preset: o.style === 'cinematic' ? 'cinema' : 'impact', anim: 'pop', y: 0.5, size: 1 },
        titleBg: '#0B0B0D', shake: o.style === 'cinematic' ? 0 : 0.4,
      });
    }
    if (lead.length && shots[0]) shots[0] = { ...shots[0], transition: o.style === 'cinematic' ? 'fade' : 'zoom', transitionDur: 0.45 };
    shots = [...lead, ...shots];

    // beat sync on the first music clip
    const music = proj.audio.find((c) => c.kind === 'music');
    const musicBuf = music && getAudio(music.mediaId);
    if (o.beatSync && music && musicBuf && !followedVoice) {
      const grid = await trackBeats(musicBuf, music.offset, Math.min(musicBuf.duration, music.offset + 600));
      if (grid && grid.confidence > 1.15) {
        let step = 60 / grid.bpm;
        while (step < 0.3) step *= 2;
        const minLen = step * st.beatEvery;
        const first = grid.offset - music.offset;
        let tt = 0;
        shots = shots.map((s) => {
          const end = tt + s.duration;
          // the real beat when one was heard there (a live tempo drifts), else the regular grid
          const near = (x: number) => { const b = grid.beats.reduce((a, q) => (Math.abs(q - music.offset - x) < Math.abs(a - x) ? q - music.offset : a), Infinity); return Math.abs(b - x) < step * 0.35 ? b : x; };
          const k = Math.max(1, Math.round((end - first) / step));
          let on = first + k * step, snapped = near(on);
          while (snapped - tt < minLen * 0.9) { on += step; snapped = near(on); }
          const d = snapped - tt;
          tt = snapped;
          return { ...s, duration: +d.toFixed(3), transitionDur: Math.min(s.transitionDur, d * 0.45), auto: s.auto ? { ...s.auto, duration: d } : undefined };
        });
        notes.push(`Coupes calées sur ${Math.round(grid.bpm)} BPM.`);
      } else notes.push('Tempo de la musique peu marqué : pas de calage sur le beat.');
    }
    total = shots.reduce((a, s) => a + s.duration, 0);
  }

  proj = { ...proj, shots };

  // balloons already read at import: the director needs them to choose a reading camera
  proj = { ...proj, shots: proj.shots.map((s) => {
    if (s.balloons || !s.pageId) return s;
    const pg = proj.pages.find((x) => x.id === s.pageId);
    const det = pg && cachedDetection(pg.mediaId);
    if (!det) return s;
    const inside = det.bubbles.filter((b) => b.s >= 0.35 && b.x + b.w / 2 > s.rect.x && b.x + b.w / 2 < s.rect.x + s.rect.w && b.y + b.h / 2 > s.rect.y && b.y + b.h / 2 < s.rect.y + s.rect.h)
      .map(({ x, y, w, h }) => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }));
    return inside.length ? { ...s, balloons: comicOrder(inside, readingOrder === 'rtl').slice(0, 6) } : s;
  }) };

  o.onProgress?.('Direction créative : transitions selon le récit…', 0.8);
  if (model) notes.push(`Rythme de « ${model.name} » : environ ${model.mid.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s par plan.`);

  /* creative direction: transitions from the narration, under the effects budget */
  if (prof) {
    const d = direct(proj.shots, prof);
    proj = applyProfileLook({ ...proj, shots: d.shots }, prof);
    const beats = Object.entries(d.report.beats).filter(([b]) => b !== 'plain' && b !== 'hook').sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([b, n]) => `${n} ${BEAT_FR[b as keyof typeof BEAT_FR]}`).join(', ');
    notes.push(`Direction « ${prof.label} » : ${d.report.strong} effet(s) fort(s), ${d.report.accents} accent(s)${d.report.scenes ? `, ${d.report.scenes} scène(s) 3D` : ''}, le reste en coupes franches.${beats ? ' Temps forts repérés : ' + beats + '.' : ''}`);
  }

  /* creative director: sequences, treatments, camera grammar, transition diversity */
  {
    const dopt: DirectorOptions = { transitions: true, camera: true, sequences: true, ...o.director };
    if (dopt.transitions || dopt.camera) {
      let acc = 0;
      const timed = proj.shots.map((s, i) => { const t = s.start ?? acc; acc = t + s.duration; return { s, i, t }; }).sort((a, b) => a.t - b.t || a.i - b.i);
      const before = variety(timed.map((x) => x.s));
      // what the comic camera engine knows of each page: size, panels and balloons in reading order, lock
      const pinfo = new Map(proj.pages.map((pg) => {
        const det = cachedDetection(pg.mediaId);
        const panels = p.shots.filter((s) => s.pageId === pg.id).map((s) => s.rect);
        const balloons = det ? comicOrder(det.bubbles.filter((b) => b.s >= 0.35).map(({ x, y, w, h }) => ({ x, y, w, h })), readingOrder === 'rtl') : [];
        return [pg.id, { w: pg.width, h: pg.height, kind: pg.kind, panels, balloons, locked: pg.locked }];
      }));
      // where the narration turns: sentence starts and breaths, on the edit's timeline
      const nar = (await import('./narration')).narration(proj).sentences;
      const breaths = proj.aroll?.pauses ? proj.aroll.pauses.map((q) => { const g = segmentsOf(proj.aroll!).find((x) => q.t >= x.s && q.t <= x.e); return g ? g.t + (q.t - g.s) : -1; }).filter((t) => t >= 0) : [];
      const events = [...nar.map((se) => se.s), ...breaths].sort((a, b) => a - b);
      const d = directSequences(timed.map((x) => x.s), aspect, dopt, readingOrder === 'rtl', pinfo, events);
      const byId = new Map(d.shots.map((s) => [s.id, s]));
      proj = { ...proj, shots: proj.shots.map((s) => byId.get(s.id) ?? s), direction: { ...(proj.direction ?? { profile: o.profile ?? 'premium' }), sequences: d.report.sequences } };
      const after = variety(timed.map((x) => byId.get(x.s.id)!));
      notes.push(...d.report.notes);
      if (before.maxMotionRun > after.maxMotionRun || before.closeRepeats > after.closeRepeats) notes.push(`Variété : plus longue suite de mouvements identiques ${before.maxMotionRun} → ${after.maxMotionRun}, transitions répétées de près ${before.closeRepeats} → ${after.closeRepeats}.`);
    }
  }

  /* production model: visuals the script calls for, built from the user's panels */
  const wanted = o.model ? MODELS[o.model].uses : o.visuals ?? [];
  if (wanted.length) {
    const { analyseScript } = await import('./scriptIntel');
    const { suggestionElement } = await import('./suggest'), { visualFor } = await import('./viz/tokens');
    const sgs = analyseScript(proj).suggestions.filter((g) => wanted.includes(g.kind));
    let last = -1e9, added = 0;
    let shotsNow = proj.shots;
    const fx: FxItem[] = [...(proj.fx ?? [])];
    for (const g of sgs) {
      if (g.at - last < 15 || added >= Math.max(2, Math.round(total / 25))) continue;
      const el = suggestionElement({ ...proj, shots: shotsNow }, g);
      if (el.fx) { fx.push({ id: uid('fx_'), kind: 'callout', start: g.at, duration: 1.4, ...el.fx } as FxItem); last = g.at; added++; continue; }
      const sh = el.shot!;
      if (sh.diagram && sh.diagram.kind !== 'map') sh.diagram.visual ??= visualFor(proj);
      if (proj.aroll) { shotsNow = [...shotsNow, sh]; }
      else {
        // comics only: the visual replaces the shots it covers, so the voice stays in sync
        let t = 0, i = 0;
        while (i < shotsNow.length && t + shotsNow[i].duration <= g.at) { t += shotsNow[i].duration; i++; }
        if (i >= shotsNow.length) continue;
        let j = i, d = 0;
        while (j < shotsNow.length && d < sh.duration * 0.7) { d += shotsNow[j].duration; j++; }
        sh.duration = +d.toFixed(3);
        sh.transition = shotsNow[i].transition === 'cut' ? 'fade' : shotsNow[i].transition;
        sh.auto = { duration: d, layout: 'full', motion: 'auto', style: o.style };
        shotsNow = [...shotsNow.slice(0, i), sh, ...shotsNow.slice(j)];
      }
      last = g.at; added++;
    }
    proj = { ...proj, shots: shotsNow, fx };
    const { fixRepeats } = await import('./suggest');
    proj = { ...proj, shots: fixRepeats(proj) };
    if (added) notes.push(`${o.model ? `Modèle « ${MODELS[o.model].label} »` : 'Sujet expliqué'} : ${added} visuel(s) tiré(s) du script (frise, relations, échelle, citation…), à vérifier.`);
  }

  o.onProgress?.('Musique et mixage…', 0.9);
  /* music from the library when the project has none */
  let libMusic = false;
  if (o.music !== false && !proj.audio.some((c) => c.kind === 'music') && total > 3) {
    try {
      const lib = await import('./library');
      const t = lib.pickTrack(await lib.listTracks(), o.profile, total, lib.storyMood(lib.storyText(proj)), (await import('../lib/identity')).recentMusic(proj));
      if (t) {
        await ensureMedia(t.mediaId, 'audio');
        proj = lib.withMusic(proj, t, total);
        libMusic = true;
        notes.push(`Musique « ${t.name} » (${lib.MOOD_FR[t.mood].toLowerCase()}${t.bpm ? `, ${t.bpm} BPM` : ''}) choisie dans ta bibliothèque et mixée sous la voix.`);
      }
    } catch { /* no library */ }
  }

  /* mix: music fitted to the edit, ducked under the voice */
  const music = proj.audio.find((c) => c.kind === 'music');
  proj = {
    ...proj,
    ducking: hasFace || proj.audio.some((c) => c.kind === 'voice') ? true : proj.ducking,
    audio: proj.audio.map((c) =>
      c.kind === 'music' && !libMusic ? { ...c, start: 0, duration: Math.min(c.sourceDuration - c.offset, total), fadeIn: 0.3, fadeOut: Math.min(2, total * 0.1) } : c),
  };
  if (music && !libMusic && music.sourceDuration - music.offset < total - 0.5) notes.push('La musique est plus courte que la vidéo : passe par la bibliothèque musicale pour la faire boucler sur les mesures.');
  if (st.rtl && p.readingOrder !== 'rtl') notes.push('Sens de lecture passé en manga (droite → gauche).');
  // channel identity: intro sting, a chapter card before each issue, YouTube end screen
  const asked = brandOf(proj);
  // an opening with neither a logo nor a name would be an empty card
  const br = { ...asked, intro: asked.intro && !!(asked.logo || asked.name) };
  const card = (titleBg: string, text: string, duration: number, start?: number): Shot => ({
    ...newShot(proj, { pageId: null }), id: 'brand_' + uid(), titleBg, duration, start, layout: 'full', transition: 'cut', transitionDur: 0,
    caption: { ...proj.defaultCaption, text },
  });
  const overlay = !!proj.aroll;
  let sh = proj.shots.filter((x) => !x.id.startsWith('brand_'));
  if (!overlay) {
    const out: Shot[] = [];
    for (const x of sh) {
      // a title card before each named cover: only when the channel asks for chapters (off: the user's videos have no titles)
      if (proj.brand?.chapters && x.nameTag && proj.pages.find((pg) => pg.id === x.pageId)?.kind === 'cover') out.push(card('brand', x.nameTag, 1.6));
      out.push(x);
    }
    sh = out;
    if (br.intro) sh = [card('intro', '', 1.2), ...sh];
    if (br.outro && proj.format === '16:9') sh = [...sh, { ...card('outro', '', 10), transition: 'fade', transitionDur: 0.5 }];
    if (sh[1] && br.intro) sh[1] = { ...sh[1], transition: 'zoom', transitionDur: 0.35 };
  } else {
    if (br.intro) sh = [card('intro', '', 1.2, 0), ...sh];
    const end = Math.max(segsDuration(segmentsOf(proj.aroll!)), ...sh.map((x) => (x.start ?? 0) + x.duration));
    if (br.outro && proj.format === '16:9') sh = [...sh, { ...card('outro', '', 10, end), transition: 'fade', transitionDur: 0.5 }];
  }
  // the accent colours the key words of the subtitles: it must stand out on the dark frame. The channel's colour
  // when it is bright (blue by default); a black channel background never: then the project's own bright accent
  // (the Encyclopédie's violet) stays, else the channel's ink (a blue-on-night channel: its blue)
  const lum = (c?: string) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(c ?? '');
    if (!m) return -1;
    const n = parseInt(m[1], 16);
    return 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255);
  };
  const accent = lum(br.bg) >= 90 ? br.bg : lum(proj.accent) >= 90 ? proj.accent : lum(br.ink) >= 90 ? br.ink : BLUE.accent;
  proj = { ...proj, shots: sh, accent };

  // punch-ins on the stressed moments of the voice
  try { proj = { ...proj, emphasis: await emphasisTimes(proj) }; } catch { /* no audio */ }
  // the narration matched no panel with confidence (other comics, very short script…): never leave the edit empty
  if (o.story && panels.length && !proj.shots.some((x) => x.pageId)) {
    const again = await autoMontage(p, { ...o, story: false });
    again.report.notes.unshift('Aucune case ne correspond clairement à la narration : alternance visage / cases classique à la place. Ajoute les bonnes planches ou corrige dans « À vérifier ».');
    return again;
  }
  // the finished auto edit is the reference of « untouched »: later steps (voice timing, director)
  // changed durations and moves after the first stamp; without this every shot looked edited by hand,
  // so the pro finish skipped them and Forge Brain learned corrections the user never made
  proj = { ...proj, shots: proj.shots.map((s) => (s.auto ? { ...s, auto: { ...s.auto, duration: s.duration, layout: s.layout, motion: s.motion } } : s)),
    // every panel of each page, in reading order (the finish cuts between neighbours of a long shot)
    pages: proj.pages.map((pg) => { const panels = given.filter((s) => s.pageId === pg.id && !s.diagram).map((s) => s.rect); return panels.length ? { ...pg, panels } : pg; }) };
  // the edit the Encyclopédie decided for each passage wins over the director; the storyboard (the user's) wins over both
  if (proj.scriptCues?.length) proj = { ...proj, shots: applyCueMontage(proj.shots, proj.scriptCues, proj.pages) };
  // the copy in the other language: the same cut-out panels and framing as the original, sentence by sentence
  else if (proj.twin?.picks.length && narr.sentences.length) proj = { ...proj, shots: applyTwinLooks(proj.shots, narr.sentences, proj.twin.picks) };
  // and the look of the series (grade, grain, speed lines…) over the profile's
  if (proj.scriptLook) proj = { ...proj, look: { ...proj.look, ...cueLook(proj.scriptLook) } };
  // camera and sound chosen in the storyboard win over the director's choice (stamped after: they are the user's)
  if (o.board) proj = { ...proj, shots: applyBoardChoices(proj.shots, o.board) };
  o.onProgress?.('Contrôle final…', 0.97);
  noteMontage();
  const checked = validateProject(proj);
  proj = checked.project;

  return {
    project: proj,
    report: {
      shots: shots.filter((s) => s.pageId).length, pages: proj.pages.length, duration: total,
      bpm: null, followedVoice, faceShare, subtitles: proj.subtitles.length, notes,
    },
  };
}

/** "Before_Watchmen_Dr._Manhattan_Issue_3" → "Before Watchmen Dr. Manhattan #3" */
function prettySource(src: string) {
  return src
    .replace(/^[0-9a-f]{6,}-/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s*(issue|num(é|e)ro|no\.?|#)\s*0*(\d+)/i, ' #$3')
    .replace(/\s+/g, ' ')
    .trim();
}

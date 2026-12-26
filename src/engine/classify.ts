import type { PageKind, Rect } from '../types';
import type { PageCut } from './detect';

/**
 * What is this page? Story page, cover, variant cover, splash, double page,
 * text (credits, recap, letters), ad or blank — the way comic servers
 * (Komga, Kavita, ComicRack's ComicInfo.xml) categorise pages.
 */
export interface PageCtx {
  srcIndex: number;
  srcCount: number;
  /** median width/height of the pages of the same file */
  medianAspect: number;
  /** ComicInfo.xml page type, when the archive has one */
  hint?: string;
  /** cut from a long vertical strip (engine/strip): its format says nothing */
  strip?: true;
  /** kind of the previous page of the same file (covers come in a row) */
  prevKind?: PageKind;
  /** speech balloons + captions found by the AI detector (-1 or undefined = unknown) */
  bubbles?: number;
}

const HINTS: Record<string, PageKind> = {
  FrontCover: 'cover', InnerCover: 'variant', BackCover: 'variant', Story: 'story',
  Advertisement: 'ad', Editorial: 'text', Letters: 'text', Roundup: 'text', Preview: 'ad', Other: 'text', Deleted: 'ad',
};

export interface PageStats { blank: boolean; text: boolean; sat: number; flat: number; edges: number; transitions: number; blankRows: number }

export function pageStats(img: CanvasImageSource, width: number, height: number): PageStats {
  const w = 160, h = Math.max(8, Math.round((160 * height) / width));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const n = w * h;
  const L = new Float32Array(n);
  let sat = 0, mean = 0, flat = 0;
  for (let i = 0; i < n; i++) {
    const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    sat += mx ? (mx - mn) / mx : 0;
    L[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    mean += L[i];
    if (L[i] > 228 || L[i] < 22) flat++;
  }
  mean /= n;
  let v = 0, edges = 0;
  for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2;
  for (let y = 1; y < h - 1; y++) for (let xx = 1; xx < w - 1; xx++) {
    const i = y * w + xx;
    if (Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + w] - L[i - w]) > 90) edges++;
  }
  const std = Math.sqrt(v / n);
  // text lines: ink rows alternate with blank rows (line spacing), many times down the page
  const bgL = mean > 128 ? 255 : 0;
  let transitions = 0, blankRows = 0, prevBlank = true;
  for (let y = 0; y < h; y++) {
    let ink = 0;
    for (let xx = 0; xx < w; xx++) if (Math.abs(L[y * w + xx] - bgL) > 90) ink++;
    const blank = ink < w * 0.02;
    if (blank) blankRows++;
    if (blank !== prevBlank) transitions++;
    prevBlank = blank;
  }
  const lineLike = transitions >= 24 && blankRows / h > 0.3 && blankRows / h < 0.75;
  const s = sat / n, f = flat / n, e = edges / n;
  return {
    sat: s, flat: f, edges: e, transitions, blankRows: blankRows / h,
    blank: std < 7,
    // lots of paper, lots of small sharp marks, little colour: prose, credits, letters page
    text: f > 0.5 && e > 0.05 && s < 0.25 && lineLike,
  };
}

export function classifyPage(img: CanvasImageSource, width: number, height: number, cut: PageCut, ctx: PageCtx): { kind: PageKind; why: string } {
  if (ctx.hint && HINTS[ctx.hint]) return { kind: HINTS[ctx.hint], why: 'ComicInfo.xml' };
  const st = pageStats(img, width, height);
  if (st.blank) return { kind: 'blank', why: 'page unie' };
  if (ctx.strip) return { kind: 'story', why: 'bande verticale' };
  const aspect = width / height;
  if (aspect > 1.2) {
    // a real double page is about twice a single page of the same issue
    const expected = 2 * ctx.medianAspect;
    const tol = ctx.srcIndex === ctx.srcCount - 1 ? 0.04 : 0.08;
    if (ctx.srcCount < 5 || Math.abs(aspect - expected) / expected < tol) return { kind: 'spread', why: 'format double page' };
    return { kind: 'ad', why: 'format paysage différent du numéro' };
  }
  // scanner credits, ads inserted in a scan: a different page format than the issue
  if (ctx.srcCount >= 5 && Math.abs(aspect - ctx.medianAspect) / ctx.medianAspect > 0.1) {
    return { kind: 'ad', why: 'format différent du reste du numéro' };
  }
  if (st.text && cut.kind !== 'panels') return { kind: 'text', why: 'surtout du texte' };
  const n = cut.kind === 'panels' ? cut.rects.length : (cut.diag?.n ?? cut.rects.length);
  const biggest = cut.diag?.biggest ?? 0;
  const b = ctx.bubbles ?? -1;
  const last = ctx.srcCount >= 8 && ctx.srcIndex >= ctx.srcCount - 3;
  if (b >= 0) {
    // Balloons are the surest sign of a story page: covers, title pages, pin-ups
    // and ads have none (a caption or two at most).
    if (b >= 3) return { kind: n <= 1 ? 'splash' : 'story', why: `${b} bulles${n > 1 ? `, ${n} cases` : ''}` };
    const silent = b === 0;
    if (ctx.srcIndex === 0 && silent && n <= 3) return { kind: 'cover', why: 'première page, sans bulles' };
    if ((ctx.prevKind === 'cover' || ctx.prevKind === 'variant') && silent && n <= 3) return { kind: 'variant', why: 'suit la couverture, sans bulles' };
    if (last && silent) return biggest > 0.6 || n <= 1
      ? { kind: 'variant', why: 'fin du numéro, une image sans bulles' }
      : { kind: 'ad', why: 'fin du numéro, sans bulles ni récit' };
    // lots of paper around one picture and the credits: the chapter title page
    if (silent && ctx.srcIndex <= 6 && st.flat > 0.3 && n <= 2) return { kind: 'title', why: 'page de titre (image + crédits)' };
    if (n <= 1 || biggest > 0.8) return { kind: 'splash', why: silent ? 'une seule image' : 'pleine page' };
    return { kind: 'story', why: `${n} cases` };
  }
  // no AI reading: geometry only
  const coverLike = n <= 3 && (biggest > 0.45 || cut.kind !== 'panels');
  if (ctx.srcIndex === 0 && coverLike) return { kind: 'cover', why: 'première page du fichier' };
  if ((ctx.prevKind === 'cover' || ctx.prevKind === 'variant') && coverLike) return { kind: 'variant', why: 'suit la couverture' };
  if (last && coverLike && biggest > 0.6) return { kind: 'variant', why: 'fin du numéro, une seule image' };
  const single = cut.kind === 'splash' || (n <= 1) || biggest > 0.8;
  if (single) return { kind: 'splash', why: 'une seule image' };
  return { kind: 'story', why: cut.kind === 'panels' ? 'cases détectées' : 'planche (bandes)' };
}

/**
 * 64-bit difference hash: two scans of the same page (or the same cover
 * printed twice) differ by a few bits only.
 */
export function pageHash(img: CanvasImageSource, width: number, height: number): string {
  const c = document.createElement('canvas');
  c.width = 9; c.height = 8;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, width, height, 0, 0, 9, 8);
  const d = x.getImageData(0, 0, 9, 8).data;
  const L = (i: number) => d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114;
  let bits = '';
  for (let y = 0; y < 8; y++) for (let xx = 0; xx < 8; xx++) bits += L(y * 9 + xx) > L(y * 9 + xx + 1) ? '1' : '0';
  return bits;
}
export const hashDistance = (a: string, b: string) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };

export function medianAspect(list: { width: number; height: number }[]) {
  const a = list.map((p) => p.width / p.height).filter((x) => x < 1.2).sort((x, y) => x - y);
  return a.length ? a[a.length >> 1] : 0.65;
}

/* ------------------------------------------------- what the page SAYS */

/** credit roles in the languages comics are printed in (EN, FR, ES, IT, DE) */
const CREDIT_ROLES: [string, RegExp][] = [
  ['script', /\b(script|scripts?|writer|written|story|scénario|scenario|guion|sceneggiatura|szenario|texte?s?)\b/i],
  ['art', /\b(art|artist|artiste|pencil(?:s|ler|er)?|penciled|dessins?|dibujos?|disegni|zeichnungen?)\b/i],
  ['inks', /\b(inks?|inker|inked|encrage|encreur|tintas?|chine)\b/i],
  ['colors', /\b(colou?rs?|colou?rist|couleurs?|coloriste|color(?:es)?|colori)\b/i],
  ['letters', /\b(letter(?:s|er|ing)|lettrage|rotulación|lettering)\b/i],
  ['editor', /\b(editor|edits|edited|éditeur|editeur|direction éditoriale|redactor|redazione)\b/i],
  ['cover', /\b(cover|variant|couverture|portada|copertina)\b/i],
  ['created', /\b(created by|créé par|cree par|based on|d'après|creado por)\b/i],
  ['translation', /\b(translat(?:ion|ed|or)|traduction|traducteur|traducción)\b/i],
];
const AD_WORDS = /\b(subscribe|available|on sale|in stores|order now|pre-?order|buy|shop|download|www\.|\.com|abonnez|disponible|en vente|chez votre libraire|commandez|offre|prix|€|\$\d|app store|google play)\b/i;
const LEGAL = /(©|®|™|all rights reserved|tous droits réservés|printed in|imprimé en|published by|publié par)/i;

export interface PageText { roles: string[]; ad: number; legal: boolean; words: number; /** where the credits are printed (page px), when known */ creditsBox?: { x: number; y: number; w: number; h: number }; /** every line of credits read on the page (roles, « NAME & NAME », legal), page px */ creditLines?: { x: number; y: number; w: number; h: number }[]; /** only lines that can be nothing but credits (and the short capital lines stacked against them): safe to mask on any page */ strictCredits?: { x: number; y: number; w: number; h: number }[] }

/** read the OCR text of a page: which credit roles, how much advertising, how much prose */
export function readPageText(text: string, boxes?: { t: string; x: number; y: number; w: number; h: number }[]): PageText {
  const t = text.replace(/\s+/g, ' ');
  const roles = CREDIT_ROLES.filter(([, re]) => re.test(t)).map(([k]) => k);
  const ad = (t.match(new RegExp(AD_WORDS.source, 'gi')) ?? []).length;
  const words = t.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length;
  let creditsBox: PageText['creditsBox'];
  if (boxes?.length && roles.length) {
    // the credits block: the lines holding role words, plus the big title right above them
    const hits = boxes.filter((b) => CREDIT_ROLES.some(([k, re]) => k !== 'cover' && k !== 'script' && re.test(b.t)) || /^(script|scénario|scenario|writer)$/i.test(b.t));
    if (hits.length >= 2) {
      const lh = hits.reduce((a, b) => a + b.h, 0) / hits.length;
      let y0 = Math.min(...hits.map((b) => b.y)), y1 = Math.max(...hits.map((b) => b.y + b.h));
      // the chapter title: real capital words, much taller than the credit lines, just above them
      const title = boxes.filter((b) => b.y + b.h <= y0 && b.y + b.h > y0 - lh * 8 && b.h > lh * 1.8 && /^[\p{Lu}][\p{Lu}'’-]{2,}[.!?]?$/u.test(b.t));
      if (title.length) y0 = Math.min(y0, ...title.map((b) => b.y));
      const inBlock = boxes.filter((b) => b.y >= y0 - lh && b.y + b.h <= y1 + lh);
      const x0 = Math.min(...inBlock.map((b) => b.x)), x1 = Math.max(...inBlock.map((b) => b.x + b.w));
      y1 = Math.max(y1, ...inBlock.map((b) => b.y + b.h));
      creditsBox = { x: x0 - lh, y: y0 - lh * 0.5, w: x1 - x0 + lh * 2, h: y1 - y0 + lh * 1.5 };
    }
  }
  // each line that reads as credits, wherever it is printed (a column of cover artists, a legal line)
  const creditLines = (boxes ?? []).filter((b) => CREDIT_ROLES.some(([, re]) => re.test(b.t)) || LEGAL.test(b.t) || /^[\p{Lu}][\p{Lu}.'’-]+(\s+[\p{Lu}][\p{Lu}.'’-]+)*\s*&\s*[\p{Lu}][\p{Lu}.'’-]+/u.test(b.t.trim()))
    .map((b) => ({ x: b.x - b.h * 0.4, y: b.y - b.h * 0.3, w: b.w + b.h * 0.8, h: b.h * 1.6 }));
  const strictCredits = strictCreditLines(boxes ?? []).map((b) => ({ x: b.x - b.h * 0.4, y: b.y - b.h * 0.3, w: b.w + b.h * 0.8, h: b.h * 1.6 }));
  return { roles, ad, legal: LEGAL.test(t), words, creditsBox, creditLines: roles.length ? creditLines : [], strictCredits };
}

const NAME = String.raw`[\p{Lu}][\p{Lu}\p{Ll}.'’-]+(?:\s+[\p{Lu}][\p{Lu}\p{Ll}.'’-]+)+`;
const ROLE = String.raw`(?:script|writer|written by|story|art|artist|pencils?|penciler|inks?|inker|colou?rs?|colou?rist|letters?|letterer|lettering|editor|cover|variant cover|cover artist)`;
const STRICT = [
  new RegExp(String.raw`^${NAME}\s*&\s*[\p{Lu}]`, 'u'), // MIKE DEODATO & TERRY DODSON
  new RegExp(String.raw`^${ROLE}\s*[:\-–—]\s*${NAME}`, 'iu'), // SCRIPT: AL EWING
  new RegExp(String.raw`^${NAME}\s*[:\-–—]\s*${ROLE}$`, 'iu'), // AL EWING — WRITER
];

type TBox = { t: string; x: number; y: number; w: number; h: number };

export interface PageLine { text: string; conf: number; x: number; y: number; w: number; h: number }

/**
 * Is this page something else than comics? Read from where its lines of text are, whatever the panel detector believed
 * it saw (columns look like panels, blocks of text like balloons):
 * - a letters page, a catalogue, an editorial: type covers a third of the page or more, or runs in long regular columns
 *   (the most talkative story page stays under 15 %, and its balloons never stack more than a few lines);
 * - a logo or title card: a few huge letters on an empty background, no real balloon.
 * `flat` = share of the page that is plain black or white (pageStats).
 */
export function notComics(lines: PageLine[], width: number, height: number, flat: number, bubbles: number): { kind: PageKind; why: string } | null {
  const ok = lines.filter((l) => l.conf >= 0.5 && /\p{L}/u.test(l.text)).sort((a, b) => a.y - b.y);
  const words = ok.reduce((n, l) => n + l.text.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length, 0);
  const cover = ok.reduce((n, l) => n + l.w * l.h, 0) / (width * height);
  // the longest run of lines that start at the same left edge, one right under the other
  let column = 0;
  for (let i = 0; i < ok.length; i++) {
    let run = 1, c = ok[i];
    for (let j = i + 1; j < ok.length; j++) if (Math.abs(ok[j].x - ok[i].x) < ok[i].h * 1.2 && ok[j].y > c.y && ok[j].y - c.y < c.h * 2.6) { run++; c = ok[j]; }
    column = Math.max(column, run);
  }
  if (words >= 150 && (cover >= 0.3 || (cover >= 0.2 && column >= 16))) return { kind: 'text', why: `courrier, catalogue ou texte : ${words} mots sur ${Math.round(cover * 100)} % de la page` };
  const big = ok.filter((l) => l.h > height * 0.045 && l.w > width * 0.4);
  // the detector may take the title itself for a balloon
  if (bubbles <= Math.min(2, ok.length) && flat >= 0.8 && words >= 1 && words <= 12 && big.length) return { kind: 'title', why: `page-titre : « ${big.map((l) => l.text).join(' ').slice(0, 40)} » sur fond uni` };
  return null;
}

/** OCR words joined into printed lines: same baseline band, small gaps */
export function wordsToLines(words: TBox[]): TBox[] {
  const ws = words.filter((w) => w.t.trim() && w.h > 0).sort((a, b) => a.y - b.y || a.x - b.x);
  const lines: TBox[][] = [];
  for (const w of ws) {
    const line = lines.find((l) => {
      const last = l[l.length - 1];
      const ov = Math.min(w.y + w.h, last.y + last.h) - Math.max(w.y, last.y);
      return ov > Math.min(w.h, last.h) * 0.5 && w.x >= last.x && w.x - (last.x + last.w) < Math.max(w.h, last.h) * 1.6 && Math.abs(w.h - last.h) < Math.max(w.h, last.h) * 0.6;
    });
    if (line) line.push(w); else lines.push([w]);
  }
  return lines.map((l) => {
    const x0 = Math.min(...l.map((b) => b.x)), y0 = Math.min(...l.map((b) => b.y));
    const x1 = Math.max(...l.map((b) => b.x + b.w)), y1 = Math.max(...l.map((b) => b.y + b.h));
    return { t: l.map((b) => b.t).join(' '), x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });
}

/**
 * A cover is one drawing. The publisher's banner printed across its foot or its head (logo, address, © line) is cut
 * apart like a panel: it is not one, and would be shown while the story is told. Pure.
 */
export function withoutBanner<T extends { rect: Rect }>(parts: T[], pg: { width: number; height: number }): T[] {
  const area = (r: Rect) => (r.w * r.h) / (pg.width * pg.height);
  if (!parts.some((x) => area(x.rect) > 0.5)) return parts;
  return parts.filter(({ rect: r }) => !(r.w > pg.width * 0.8 && r.h < pg.height * 0.16 && (r.y < pg.height * 0.04 || r.y + r.h > pg.height * 0.96)));
}

/**
 * Lines that are credits beyond doubt (« MIKE DEODATO & TERRY DODSON »,
 * « SCRIPT: AL EWING », a © line of several words), plus the short capital
 * lines stacked right against them in the same column (« COVER ARTISTS »,
 * « KENNETH ROCAFORT »). A balloon that merely holds « story » or « art »,
 * or a stray mark read in the drawing, is never taken. Takes OCR words.
 */
export function strictCreditLines(words: TBox[]): TBox[] {
  const lines = wordsToLines(words);
  const nWords = (b: TBox) => b.t.trim().split(/\s+/).length;
  const sure = lines.filter((b) => (LEGAL.test(b.t) && nWords(b) >= 3) || STRICT.some((re) => re.test(b.t.trim())));
  const out = new Set(sure);
  let grew = true;
  while (grew) {
    grew = false;
    for (const b of lines) {
      if (out.has(b)) continue;
      const short = nWords(b) >= 1 && nWords(b) <= 4 && /^[\p{Lu}0-9 .,'’&:;-]+$/u.test(b.t.trim()) && /[\p{Lu}]{2,}/u.test(b.t);
      if (!short) continue;
      const near = [...out].some((o) => Math.abs(b.h - o.h) < o.h * 0.6 && Math.min(b.x + b.w, o.x + o.w) - Math.max(b.x, o.x) > 0 && (Math.abs(b.y - (o.y + o.h)) < o.h * 1.2 || Math.abs(o.y - (b.y + b.h)) < o.h * 1.2));
      if (near) { out.add(b); grew = true; }
    }
  }
  return lines.filter((b) => out.has(b));
}


/**
 * The text decides when it is unambiguous: a page that names its script
 * writer, artist, colourist… is a title/credits page, whatever its picture;
 * a page that sells something is an ad; a page of prose is a text page.
 * Returns null when the text says nothing decisive (the picture decides).
 */
export function kindFromText(pt: PageText, bubbles: number, biggest: number, panels = 0): { kind: PageKind; why: string; dropCredits?: boolean } | null {
  const credits = pt.roles.filter((r) => r !== 'cover').length;
  if (credits >= 2 || (credits >= 1 && pt.legal)) {
    const what = pt.roles.slice(0, 4).join(', ');
    // story panels AND a credits block on the same page (a chapter opening):
    // still a story page, the credits block itself is never shown
    // (Marvel openings are often one big image full of balloons, with the credits printed on it)
    if ((panels >= 2 && bubbles >= 1) || bubbles >= 3) return { kind: 'story', why: `planche d’ouverture : récit + bloc titre/crédits (${what}), crédits non montrés`, dropCredits: true };
    return biggest > 0.35 || bubbles <= 0
      ? { kind: 'title', why: `page de titre et crédits (${what})` }
      : { kind: 'text', why: `crédits (${what})` };
  }
  if (pt.ad >= 2 && bubbles <= 1) return { kind: 'ad', why: 'texte publicitaire' };
  // prose (letters page, recap, afterword): lots of words and no panel structure
  if (pt.words >= 140 && bubbles <= 2 && panels <= 1) return { kind: 'text', why: `${pt.words} mots de texte suivi, sans cases` };
  // a letters page or a list of titles laid out in columns looks like panels: far more words than its few « balloons »
  // could hold tells it apart (a talkative story page has a balloon for every 15 to 30 words)
  if (pt.words >= 220 && bubbles >= 0 && pt.words / Math.max(1, bubbles) > 45) return { kind: 'text', why: `${pt.words} mots pour ${bubbles} bulle${bubbles > 1 ? 's' : ''} : courrier, catalogue ou texte` };
  return null;
}

/**
 * Raise the bottom of a panel box to where the art really ends: rows that are
 * mostly bare page paper (margin, a printed title or credits on the paper)
 * are not part of the panel. The paper colour is read from the page border.
 */
export function trimBottomToArt(img: CanvasImageSource, width: number, height: number, r: { x: number; y: number; w: number; h: number }) {
  const S = Math.min(1, 500 / Math.max(width, height));
  const w = Math.max(8, Math.round(width * S)), h = Math.max(8, Math.round(height * S));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  // paper = median colour of the page's left and right borders
  const border: number[][] = [];
  for (let yy = 0; yy < h; yy += 2) for (const xx of [1, w - 2]) { const i = (yy * w + xx) * 4; border.push([d[i], d[i + 1], d[i + 2]]); }
  const med = [0, 1, 2].map((k) => border.map((p) => p[k]).sort((a, b) => a - b)[border.length >> 1]);
  const paper = (i: number) => Math.abs(d[i] - med[0]) + Math.abs(d[i + 1] - med[1]) + Math.abs(d[i + 2] - med[2]) < 60;
  const x0 = Math.max(0, Math.floor(r.x * S)), x1 = Math.min(w, Math.ceil((r.x + r.w) * S));
  const yTop = Math.max(0, Math.floor(r.y * S));
  let yb = Math.min(h - 1, Math.ceil((r.y + r.h) * S) - 1);
  let art = 0;
  for (; yb > yTop + (yb - yTop) * 0.3; yb--) {
    let p = 0;
    for (let xx = x0; xx < x1; xx++) if (paper((yb * w + xx) * 4)) p++;
    // three art rows in a row: this is the panel
    if (p / Math.max(1, x1 - x0) < 0.45) { if (++art >= 3) { yb += 2; break; } } else art = 0;
  }
  const bottom = Math.min(r.y + r.h, Math.round((yb + 1) / S));
  return { ...r, h: Math.max(8, bottom - r.y) };
}

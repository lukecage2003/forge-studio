/**
 * « VIVANT » SUBTITLES — the words are staged, not just printed. Each short group of words gets a tone from
 * what is said (a shock, a quote, a whisper, a figure, a name, a question) and is set as a small poster: the
 * word that matters big, the others around it. The strong word arrives when the voice says it, the small ones
 * line by line, in the manner of its tone. The words are the transcript's, never changed. Legibility first: solid type, dark edge, soft
 * shade behind, never more than three lines. Pure function of time; the place comes from engine/capPlace.
 */
import type { Subtitle } from '../types';
import { clamp, lerp } from '../lib/util';
import { chunksOf, leaves, type Chunk } from './simpleSubs';
import { stressWords } from './lettering';
import { keyToken } from './scriptIntel';
import type { Side } from './capPlace';

export type Tone = 'choc' | 'citation' | 'murmure' | 'chiffre' | 'nom' | 'question' | 'recit';
export type TypeVoice = 'affiche' | 'encre' | 'roman' | 'main';
export const TYPE_VOICES: { id: TypeVoice; label: string; desc: string }[] = [
  { id: 'affiche', label: 'Affiche', desc: 'Capitales étroites et massives : bande-annonce' },
  { id: 'encre', label: 'Encre', desc: 'Lettrage de comics : action, combats' },
  { id: 'roman', label: 'Roman', desc: 'Italique à empattements : drame, mystère, tragédie' },
];
/** the user's own (engine/myHand): offered once it exists, never chosen by Forge */
export const HAND_FONT = 'Forge Main', HAND_KEY = 'forge.main';
/** how many times the font was loaded in this window: the words are measured again when it changes */
export const HAND_TURN = { n: 0 };
export const hasHand = () => { try { return !!localStorage.getItem(HAND_KEY); } catch { return false; } };
export const HAND_VOICE: { id: TypeVoice; label: string } = { id: 'main', label: 'Mon écriture' };

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9? ]+/g, ' ').replace(/\s+/g, ' ')} `;
const SHOCK = / (meur[ts]?|meurent|mourir|mort[es]?|tu(e|er|ee?s?)|detrui\w*|destruction|explos\w*|abat\w*|assassin\w*|massacr\w*|ecras\w*|percut\w*|collision|disparait\w*|disparaissent|sacrifi\w*|guerre|fin|jamais|impossible|die[sd]?|dead|death|kill\w*|destroy\w*|explode\w*|crash\w*|murder\w*|war|never|end) /;
/** words that carry no picture: never set in big */
const SOFT = new Set('tout tous toute toutes seul seule premier derniere premiere dernier tellement vraiment simplement maintenant pourtant toujours aussi alors depuis encore pendant plusieurs quelque quelques certains certaines beaucoup comme parce ensuite avant apres contre entre leurs autre autres meme memes etait etaient avait avaient avoir seront serait faire always only first last every everyone really because before after while about there their would could should other another'.split(' '));
const HUSH = / (secret\w*|silence|murmur\w*|chuchot\w*|seule?s?|peur|cach\w*|ombre|tait|tais|pleur\w*|priere|supplie|adieu|whisper\w*|alone|afraid|fear|hidden|shadow|quiet|tears) /;

export interface Group extends Chunk { tone: Tone; hero: number[]; quoted: boolean }
export interface Line { words: { i: number; x: number; w: number; text: string }[]; hero: boolean; fs: number; y: number; w: number }
export interface Block { lines: Line[]; w: number; h: number; fs: number }

const digits = (w: string) => /\d/.test(w);
const cap = (w: string) => /^["“«(]?[A-ZÀ-Ý]/.test(w);

const memo = new WeakMap<Subtitle[], { keys: Set<string>; out: Group[] }>();
/** the groups of words with their tone and the word (or name) that carries each one */
export function groupsOf(subs: Subtitle[], keys: Set<string>, stress?: Record<string, string[]>): Group[] {
  const hit = memo.get(subs);
  if (hit && hit.keys === keys && !stress) return hit.out;
  let open = false, starts = true;
  const all = chunksOf(subs), says = (i: number) => all[i].words.map((w) => w.w).join(' ');
  // the « ? » is only on the last piece of a question: the whole sentence takes its tone
  const asks = all.map((_, i) => { for (let j = i; j < all.length && j < i + 6; j++) { const t = says(j); if (/[.!?…]/.test(t)) return /\?/.test(t); } return false; });
  const out = all.map((c, at): Group => {
    const text = c.words.map((w) => w.w).join(' '), p = plain(text);
    const was = open;
    for (const w of c.words) { if (/[«“]/.test(w.w)) open = true; if (/[»”]/.test(w.w)) open = false; }
    const quoted = was || /[«“]/.test(text);
    const forced = stress?.[String(Math.round(c.s * 1000))];
    const em = stressWords(text, keys, forced);
    const soft = (i: number) => SOFT.has(plain(c.words[i].w).trim());
    let hero = em.map((w, i) => (w.em && (forced || !soft(i)) ? i : -1)).filter((i) => i >= 0);
    // one run of words only: the first stressed name or word
    hero = hero.filter((v, i) => i === 0 || (v === hero[i - 1] + 1 && v - hero[0] === i));
    const num = c.words.findIndex((w) => digits(w.w));
    const loud = c.words.findIndex((w) => SHOCK.test(plain(w.w)));
    const named = hero.length > 0 && hero.every((i) => cap(c.words[i].w) && (i > 0 || !starts || keys.has(keyToken(c.words[i].w))));
    if (!forced) { if (loud >= 0) hero = [loud]; else if (num >= 0) hero = c.words[num + 1] && !/[.,;:!?]$/.test(c.words[num].w) ? [num, num + 1] : [num]; }
    const tone: Tone = loud >= 0 ? 'choc' : quoted ? 'citation' : HUSH.test(p) ? 'murmure' : num >= 0 ? 'chiffre' : named ? 'nom' : asks[at] ? 'question' : 'recit';
    // without any strong word, the longest real word carries the group; a hush stays level
    if (!hero.length && tone !== 'murmure' && c.words.length > 1) {
      const size = (i: number) => soft(i) ? 0 : c.words[i].w.replace(/[^\p{L}]/gu, '').length, l = c.words.reduce((b, _, i) => (size(i) > size(b) ? i : b), 0);
      if (size(l) >= 6) hero = [l];
    }
    starts = /[.!?…]["”’)»]?$/.test(text);
    return { ...c, tone, hero, quoted };
  });
  if (!stress) memo.set(subs, { keys, out });
  return out;
}

const BASE = '"Inter Variable", Inter, system-ui, sans-serif';
const HERO: Record<TypeVoice, { font: string; weight: string; k: number; upper: boolean; lh: number }> = {
  affiche: { font: '"Anton", Impact, sans-serif', weight: '400', k: 1, upper: true, lh: 1.06 },
  encre: { font: '"Bangers", "Comic Sans MS", cursive', weight: '400', k: 1.08, upper: true, lh: 0.98 },
  roman: { font: '"Newsreader Variable", Newsreader, Georgia, serif', weight: 'italic 600', k: 1.02, upper: false, lh: 0.98 },
  // (a letter the user left empty is drawn with the comics lettering)
  main: { font: '"Forge Main", "Comic Neue", cursive', weight: '400', k: 1.14, upper: false, lh: 1.04 },
};
export const heroFont = (v: TypeVoice, fs: number) => `${HERO[v].weight} ${fs}px ${HERO[v].font}`;
export const baseFont = (tone: Tone, fs: number) => (tone === 'citation' ? `italic 700 ${fs}px "Comic Neue", ${BASE}` : tone === 'murmure' ? `600 ${fs}px ${BASE}` : `800 ${fs}px ${BASE}`);

/** « MEURT. » → MEURT: the signs that speak (? !) and the inner apostrophes stay */
const bare = (w: string) => w.replace(/^[«»“”"(\s]+|[«»“”".,;:…)\s]+$/g, '').replace(/\s+([?!])/g, '$1');

/** the words set in lines around the strong one, for the real widths of the type */
export function layGroup(g: Group, measure: (font: string, text: string) => number, W: number, H: number, size: number, voice: TypeVoice): Block {
  const tall = H > W, U = Math.min(W, H), maxW = W * (tall ? 0.76 : 0.7), hv = HERO[voice];
  const fs = U * 0.058 * size * (g.tone === 'murmure' ? 0.92 : 1), font = baseFont(g.tone, fs), space = measure(font, ' ') || fs * 0.28;
  const words = g.words.map((w, i) => ({ i, text: bare(w.w) })).filter((w) => /[\p{L}\p{N}]/u.test(w.text));
  const isHero = (i: number) => g.hero.includes(i);
  const lines: Line[] = [];
  const small = (list: typeof words) => {
    if (!list.length) return;
    // a comma inside the line stays: without it two people read as one
    const ws = list.map((w, j) => (j < list.length - 1 && /,$/.test(g.words[w.i].w) ? { ...w, text: `${w.text},` } : w));
    const wd = ws.map((w) => measure(font, w.text)), total = (a: number, b: number) => wd.slice(a, b).reduce((n, x) => n + x, 0) + space * (b - a - 1);
    let cuts = [0, ws.length];
    if (total(0, ws.length) > maxW && ws.length > 1) {
      let k = 1, bd = Infinity;
      for (let j = 1; j < ws.length; j++) { const d = Math.abs(total(0, j) - total(j, ws.length)); if (d < bd) { bd = d; k = j; } }
      cuts = [0, k, ws.length];
    }
    for (let c = 0; c + 1 < cuts.length; c++) {
      const a = cuts[c], b = cuts[c + 1], lw = total(a, b), q = Math.min(1, maxW / lw);
      let x = 0;
      lines.push({ hero: false, fs: fs * q, y: 0, w: lw * q, words: ws.slice(a, b).map((w, j) => { const o = { ...w, x, w: wd[a + j] * q }; x += (wd[a + j] + space) * q; return o; }) });
    }
  };
  const first = words.findIndex((w) => isHero(w.i));
  if (first < 0) small(words);
  else {
    let last = first; while (last + 1 < words.length && isHero(words[last + 1].i)) last++;
    small(words.slice(0, first));
    const big = words.slice(first, last + 1).map((w) => ({ ...w, text: hv.upper ? w.text.toUpperCase() : w.text }));
    const probe = U * 0.1, sp = measure(heroFont(voice, probe), ' '), wd = big.map((w) => measure(heroFont(voice, probe), w.text)), tw = wd.reduce((n, x) => n + x, 0) + sp * (big.length - 1);
    // as big as the word allows: a short word does not become a wall, a long one stays in the frame
    const top = U * (g.tone === 'choc' ? 0.165 : g.tone === 'chiffre' ? 0.15 : g.tone === 'nom' ? 0.128 : 0.112) * hv.k * size;
    const hs = Math.min(top, (probe * maxW) / Math.max(1, tw)), q = hs / probe;
    let x = 0;
    lines.push({ hero: true, fs: hs, y: 0, w: tw * q, words: big.map((w, j) => { const o = { ...w, x, w: wd[j] * q }; x += (wd[j] + sp) * q; return o; }) });
    small(words.slice(last + 1));
  }
  let y = 0;
  lines.forEach((l, i) => {
    // an accent on a tall capital (« SYSTÈME ») needs its own room under the line above, and so does the tail of
    // a letter over a big word: its black outline would cut it off (« qui » read « aui »)
    const over = l.hero && i > 0 ? lines[i - 1] : null, tails = !!over && over.words.some((w) => /[gjpqyçQJ,;]/.test(w.text));
    const up = over ? Math.max(l.words.some((w) => /[ÀÂÄÉÈÊËÎÏÔÖÙÛÜ]/.test(w.text)) ? l.fs * 0.16 : 0, tails ? over.fs * 0.14 + l.fs * 0.05 : over.fs * 0.06) : 0, h = l.fs * (l.hero ? hv.lh : 1.16);
    l.y = y + up + h / 2; y += h + up;
  });
  return { lines, w: Math.max(1, ...lines.map((l) => l.w)), h: Math.max(1, y), fs };
}

/** the group on screen: it comes with its first word and holds until the next one, or until it is read */
export function groupAt(gs: Group[], t: number): { g: Group; i: number; t0: number; t1: number } | null {
  let lo = 0, hi = gs.length - 1, i = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (gs[m].s - 0.05 <= t) { i = m; lo = m + 1; } else hi = m - 1; }
  if (i < 0) return null;
  const t1 = leaves(gs[i], gs[i + 1], 0.45);
  return t < t1 ? { g: gs[i], i, t0: gs[i].s - 0.05, t1 } : null;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const out3 = (x: number) => 1 - (1 - clamp(x, 0, 1)) ** 3;
const back = (x: number) => { const k = clamp(x, 0, 1) - 1; return 1 + 2.4 * k * k * k + 1.4 * k * k; };
const PAPER = '#FFFAF0', INK = '#0A0A0C';

export function drawLiving(ctx: Ctx, W: number, H: number, g: Group, b: Block, at: { x: number; y: number; side: Side; scale: number }, t: number, t1: number, voice: TypeVoice, accent: string | null, named?: (w: { s: number; e: number }) => string | null) {
  const U = Math.min(W, H), hue = accent ?? PAPER, shock = g.tone === 'choc';
  ctx.save();
  ctx.translate(at.x * W, at.y * H);
  ctx.scale(at.scale, at.scale);
  // it leaves as it came: fast, only when a silence follows
  const bye = clamp((t1 - t) / 0.09, 0, 1);
  ctx.globalAlpha *= bye;
  // the hit shakes the word, not the picture
  const hitAt = g.hero.length ? g.words[g.hero[0]].s : g.s, dt = t - hitAt;
  if (shock && dt > 0.1 && dt < 0.45) { const a = Math.exp(-(dt - 0.1) * 13) * U * 0.011; ctx.translate(Math.sin(dt * 97) * a, Math.cos(dt * 83) * a * 0.7); }
  ctx.translate(-b.w / 2, -b.h / 2);
  const lx = (l: Line) => (at.side === 'left' ? 0 : at.side === 'right' ? b.w - l.w : (b.w - l.w) / 2);
  // soft shade behind the words already there: the art stays visible, the type stays readable
  const seen = out3((t - g.s + 0.05) / 0.18);
  ctx.save();
  ctx.globalAlpha *= 0.42 * seen;
  ctx.translate(b.w / 2, b.h / 2); ctx.scale(1, clamp((b.h * 1.5) / (b.w * 1.25), 0.2, 1.4));
  const R = b.w * 0.66, sh = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
  sh.addColorStop(0, 'rgba(0,0,0,0.85)'); sh.addColorStop(0.55, 'rgba(0,0,0,0.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sh; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  for (const l of b.lines) {
    const x0 = lx(l), font = l.hero ? heroFont(voice, l.fs) : baseFont(g.tone, l.fs);
    // a name is signed with a stroke of ink, drawn as it is said
    if (l.hero && g.tone === 'nom') {
      const last = g.words[l.words[l.words.length - 1].i], p = out3((t - g.words[l.words[0].i].s - 0.05) / Math.max(0.22, Math.min(0.5, last.e - g.words[l.words[0].i].s)));
      if (p > 0) {
        const y = l.y + l.fs * 0.5, th = l.fs * 0.09, xe = x0 + l.w * p;
        const bar = (g2: number) => { ctx.beginPath(); ctx.moveTo(x0 - g2, y - th * 0.25 - g2); ctx.quadraticCurveTo(x0 + l.w * 0.5 * p, y - th * 0.9 - g2, xe + g2, y - th * 0.35 - g2); ctx.lineTo(xe + g2, y + th * 0.2 + g2); ctx.quadraticCurveTo(x0 + l.w * 0.5 * p, y + th * 0.35 + g2, x0 - g2, y + th * 0.75 + g2); ctx.closePath(); };
        bar(l.fs * 0.035); ctx.fillStyle = INK; ctx.fill(); bar(0); ctx.fillStyle = named?.(g.words[l.words[0].i]) ?? hue; ctx.fill();
      }
    }
    for (const w of l.words) {
      // the strong word lands when it is said; a line of small words comes whole with its first one (« dans » alone reads as a mistake)
      const said = g.words[l.hero ? w.i : l.words[0].i].s - 0.02;
      if (t < said) continue;
      const u = t - said, cx = x0 + w.x + w.w / 2, big = l.hero;
      let sx = 1, sy = 1, dx = 0, dy = 0, rot = 0, a = 1;
      if (big && shock) { const k = out3(u / 0.13); sx = sy = lerp(1.75, 1, k) * (1 + 0.03 * Math.exp(-u * 3)); a = clamp(u / 0.05, 0, 1); }
      else if (big) { const k = back(u / 0.24); sx = sy = lerp(0.72, 1, k); dy = (1 - out3(u / 0.2)) * l.fs * 0.3; a = clamp(u / 0.07, 0, 1); }
      else if (g.tone === 'murmure') { const k = out3(u / 0.4); a = k; dy = (1 - k) * l.fs * 0.12; }
      else if (g.tone === 'citation') { const k = out3(u / 0.2); a = k; dx = (1 - k) * -l.fs * 0.35; rot = (1 - k) * -0.05; }
      else if (g.tone === 'question') { const k = back(u / 0.26); dy = (1 - k) * l.fs * 0.55; a = clamp(u / 0.08, 0, 1); }
      else { const k = out3(u / 0.17); dy = (1 - k) * l.fs * 0.42; a = clamp(u / 0.08, 0, 1); }
      ctx.save();
      ctx.globalAlpha *= a;
      ctx.translate(cx + dx, l.y + dy); ctx.rotate(rot); ctx.scale(sx, sy);
      ctx.font = font;
      const edge = l.fs * (big ? 0.095 : 0.17);
      ctx.strokeStyle = INK; ctx.lineWidth = edge;
      ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = l.fs * 0.22; ctx.shadowOffsetY = l.fs * 0.045;
      ctx.strokeText(w.text, 0, 0);
      ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      if (big && voice === 'encre') { ctx.fillStyle = INK; ctx.fillText(w.text, l.fs * 0.045, l.fs * 0.05); ctx.strokeText(w.text, l.fs * 0.03, l.fs * 0.035); }
      // a character's name keeps its shade wherever it stands, in the small words too
      const colour = named?.(g.words[w.i]) ?? (big && g.tone !== 'recit' && g.tone !== 'question' ? hue : PAPER);
      ctx.fillStyle = colour; ctx.fillText(w.text, 0, 0);
      // the flash of the hit: white first, then the colour
      if (big && shock && u < 0.16) { ctx.globalAlpha *= 1 - u / 0.16; ctx.fillStyle = '#fff'; ctx.fillText(w.text, 0, 0); }
      ctx.restore();
    }
  }
  ctx.restore();
}

/** the type that suits a story: a trailer poster by default, comic ink for fights, a serif for the quiet and the tense */
export function voiceFor(mood: string | null, seed: number): TypeVoice {
  if (mood === 'calme') return 'roman';
  if (mood === 'tension') return seed % 2 ? 'roman' : 'affiche';
  if (mood === 'energique') return seed % 3 ? 'encre' : 'affiche';
  return 'affiche';
}

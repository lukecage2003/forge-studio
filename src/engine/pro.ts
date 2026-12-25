import { withTaste } from './taste';
import { withPanelsAlone } from './alone';
import { withStoryReveals, withStoryTravels } from './pageMoves';
import type { FxItem, Motion, Page, Project, Rect, Shot, Transition } from '../types';
import { layoutShots } from './timeline';
import { comicNames } from './lexicon';
import { narrationWords } from './narration';
import { cachedLines } from './paddleOcr';
import { withReading } from './readAlong';
import type { Issue } from './qc';
import { CHAPTER, langOf } from './lang';
import { evalPath, type CamKey } from './camerapath';
import { faceFocus, heroFocus } from './pageFaces';
import { cameraAt, fullView } from './render';
import { phrasesOf } from './lettering';

/**
 * PRO FINISH — the touches of a professional edit, on top of the auto edit:
 * impacts on onomatopoeias, rhythm by emotion, a name banner when a character is
 * first named, black and yellow chapter cards, varied framing, music following
 * the story, a looping ending, the TikTok cover chosen, the first second checked.
 * Pure and deterministic. Only shots the auto edit made and the user never
 * touched change (each says why); the drawing is never altered (views only).
 */

/** a shot the user never edited: the auto edit's own choices are still there */
export const untouched = (s: Shot) => !!s.auto && s.auto.motion === s.motion && s.auto.layout === s.layout && Math.abs(s.auto.duration - s.duration) < 0.05;
const why = (s: Shot, w: string) => (s.why?.includes(w) ? s.why : `${s.why ? s.why + ' · ' : ''}${w}`);
const said = (p: Project, s: Shot, a: number, b: number, words = narrationWords(p)) =>
  `${s.match?.sentence ?? ''} ${words.filter((w) => w.s >= a && w.s < b).map((w) => w.w).join(' ')}`;

/* ---------------------------------------------------------------- 1. onomatopoeias */
const ONOMATO = /\b(KA-?BOOM|BOOM|BLAM|BAM|POW|KRA+K|CRACK|CRASH|KRASH|SMASH|WHAM|ZAP|THWIP|SNIKT|BANG|THOOM|WHOOSH|SPLASH|THUD|CHOOM|BZZT|FWOOSH|KRUNCH|SKRE+|BLAST|SPLAT|THWACK|KLANG|CLANG|BRAKA|RATATA|BUDDA)\b/i;

/** shots whose panel shows a sound effect, with where the word is (page px) when the lettering was read */
export function onomatopoeias(p: Project): { shotId: string; word: string; at?: { x: number; y: number } }[] {
  const out: { shotId: string; word: string; at?: { x: number; y: number } }[] = [];
  for (const s of p.shots) {
    if (!s.pageId || s.diagram) continue;
    const pg = p.pages.find((x) => x.id === s.pageId);
    const r = s.rect;
    const lines = ((pg && cachedLines(pg.mediaId)) ?? []).filter((l) => l.x + l.w / 2 > r.x && l.x + l.w / 2 < r.x + r.w && l.y + l.h / 2 > r.y && l.y + l.h / 2 < r.y + r.h);
    const hit = lines.find((l) => ONOMATO.test(l.text));
    const m = hit?.text.match(ONOMATO) ?? s.text?.match(ONOMATO);
    if (m) out.push({ shotId: s.id, word: m[1].toUpperCase(), at: hit ? { x: hit.x + hit.w / 2, y: hit.y + hit.h / 2 } : undefined });
  }
  return out;
}
function withImpacts(p: Project): Project {
  const hits = new Map(onomatopoeias(p).map((h) => [h.shotId, h]));
  return { ...p, shots: p.shots.map((s) => {
    const h = hits.get(s.id);
    if (!h || !untouched(s) || s.path?.length) return s;
    const focus = h.at ? { x: Math.min(1, Math.max(0, (h.at.x - s.rect.x) / s.rect.w)), y: Math.min(1, Math.max(0, (h.at.y - s.rect.y) / s.rect.h)) } : s.focus;
    return { ...s, motion: 'zoom-in', intensity: Math.max(s.intensity, 0.75), shake: Math.max(s.shake, 0.6), sfx: s.sfx && s.sfx !== 'auto' ? s.sfx : 'impact', focus, auto: { ...s.auto!, motion: 'zoom-in' }, why: why(s, `impact sur « ${h.word} »`) };
  }) };
}

/* ---------------------------------------------------------------- 2. rhythm by emotion */
const ACTION = /\b(combat\w*|bat(?:tent|aille)\w*|frappe\w*|explos\w*|attaqu\w*|fonce\w*|poursui\w*|tir(?:e|ent)\b|guerre|affront\w*|cogne\w*|écrase\w*|détrui\w*|fuit|course|fights?|battle|punch\w*|explod\w*|attack\w*|smash\w*|destroy\w*|chase\w*|war|kill\w*)\b/i;
const EMOTION = /\b(mort|meurt|mourir|deuil|triste\w*|larmes?|pleur\w*|perd\w*|adieu|souvenir\w*|regret\w*|silence|amour|aime|dies|died|death|dead|grief|tears|cries|cried|lost|alone|memor\w*|regret|love|loves|loved|goodbye)\b/i;
export type Mood = 'action' | 'emotion' | null;
export const moodOf = (text: string): Mood => (ACTION.test(text) ? 'action' : EMOTION.test(text) ? 'emotion' : null);
function withEmotionRhythm(p: Project): Project {
  const words = narrationWords(p);
  const timed = layoutShots(p);
  const mood = new Map(timed.map((t) => [t.shot.id, moodOf(said(p, t.shot, t.start, t.end, words))]));
  return { ...p, shots: p.shots.map((s, i) => {
    const m = mood.get(s.id);
    if (!m || !untouched(s) || i === 0) return s;
    if (m === 'action') {
      const tr: Transition = s.transition === 'cut' || s.transition === 'whip' ? s.transition : i % 2 ? 'whip' : 'cut';
      return { ...s, transition: tr, transitionDur: Math.min(s.transitionDur, 0.2), intensity: Math.max(s.intensity, 0.7), why: why(s, 'action : coupes sèches') };
    }
    return { ...s, transition: s.transition === 'cut' ? 'fade' : s.transition, transitionDur: Math.min(s.duration * 0.4, Math.max(s.transitionDur, 0.6)), intensity: Math.min(s.intensity, 0.35), why: why(s, 'émotion : on ralentit') };
  }) };
}

/* ---------------------------------------------------------------- 3. name banner */
function withNameBanners(p: Project): Project {
  // longest first: « The Comedian » is tried before « Comedian »
  const names = comicNames(p).filter((n) => n.strong).sort((a, b) => b.name.length - a.name.length);
  if (!names.length) return p;
  const words = narrationWords(p);
  const done = new Set(p.shots.map((s) => s.nameTag?.toLowerCase()).filter(Boolean) as string[]);
  // one character, one banner: « The Comedian » and « Comedian », « Dr Manhattan » and « Manhattan » are the same person
  const bare = (x: string) => x.toLowerCase().replace(/^(the|le|la|les|l')\s*/, '').trim();
  const seen = (x: string) => [...done].some((d) => bare(d).includes(bare(x)) || bare(x).includes(bare(d)));
  const re = (a: string) => new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  const tags = new Map<string, string>();
  for (const t of layoutShots(p)) {
    const s = t.shot;
    if (s.nameTag || !s.pageId || !untouched(s)) continue;
    const text = said(p, s, t.start, t.end, words);
    const n = names.find((x) => !seen(x.name) && [x.name, ...x.aliases].some((a) => re(a).test(text)));
    if (n) { tags.set(s.id, n.name); done.add(n.name.toLowerCase()); }
  }
  return tags.size ? { ...p, shots: p.shots.map((s) => (tags.has(s.id) ? { ...s, nameTag: tags.get(s.id), why: why(s, 'bandeau : première apparition') } : s)) } : p;
}

/* ---------------------------------------------------------------- 4. chapter cards */
export function chapterCards(p: Project): FxItem[] {
  const timed = layoutShots(p);
  const total = timed.reduce((m, t) => Math.max(m, t.end), 0);
  // on the cut where the sequence really starts; not in the first 3 s, at least 8 s apart, never in the last 4 s
  const all = (p.direction?.sequences ?? []).filter((q, i, a) => i > 0 && q.type !== a[i - 1].type)
    // snapped to the first cut at or after the sequence start (a card never lands in the middle of a shot)
    // the director's indices count its own shots: the close-ups added by the quick cuts are not among them
    .map((q) => { const id = p.shots.filter((x) => !/_(cu\d*|open)$/.test(x.id))[q.from]?.id; const at = timed.find((t) => t.shot.id === id); return { ...q, id, start: at?.start ?? q.start }; });
  const seq: typeof all = [];
  for (const q of all) if (q.start >= 3 && q.start <= total - 4 && (!seq.length || q.start - seq[seq.length - 1].start >= 8)) seq.push(q);
  return seq.slice(0, 5).map((q, i) => ({ id: `chap_${i}`, kind: 'chapter' as const, start: q.start, anchor: q.id, duration: 1.6, text: `${i + 2}. ${(CHAPTER[langOf(p)][q.type] ?? q.type).toUpperCase()}` }));
}

/* ---------------------------------------------------------------- 7. framing variety */
const CYCLE: Motion[] = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left'];
export function withFramingVariety(p: Project): Project {
  const shots = [...p.shots];
  for (let i = 2; i < shots.length; i++) {
    const [a, b, c] = [shots[i - 2], shots[i - 1], shots[i]];
    if (!c.pageId || !untouched(c) || c.path?.length || c.diagram) continue;
    if (a.motion === b.motion && b.motion === c.motion) {
      const m = CYCLE.find((x, k) => x !== b.motion && k >= i % CYCLE.length) ?? CYCLE.find((x) => x !== b.motion)!;
      shots[i] = { ...c, motion: m, auto: { ...c.auto!, motion: m }, why: why(c, 'variété : pas trois fois le même mouvement') };
    }
  }
  return { ...p, shots };
}

/* ---------------------------------------------------------------- camera continuity */
/**
 * panels that follow each other on the same page are one camera journey, not a series of
 * separate shots: the first panel of the page may open wide (the page, then the panel);
 * every next one GLIDES from the previous panel, in reading order, and the camera drifts
 * gently toward where it goes next. No « zoom in, back out to the page, zoom in again ».
 * A new page arrives as a page turn (sideways push in the reading direction).
 */
type Dir = 'pan-left' | 'pan-right' | 'pan-up' | 'pan-down';
const centre = (s: Shot) => ({ x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 });
function towards(a: Shot, b: Shot): Dir {
  const ca = centre(a), cb = centre(b), dx = cb.x - ca.x, dy = cb.y - ca.y;
  return Math.abs(dx) >= Math.abs(dy) ? (dx >= 0 ? 'pan-right' : 'pan-left') : dy >= 0 ? 'pan-down' : 'pan-up';
}
const SOFT: Transition[] = ['fade', 'dip', 'flash'];
export function withContinuity(p: Project): Project {
  const order = layoutShots(p).map((t) => t.shot.id);
  const byId = new Map(p.shots.map((s) => [s.id, s]));
  const seq = order.map((id) => byId.get(id)!).filter(Boolean);
  const free = (s: Shot) => !!s.pageId && !s.diagram && s.layout === 'full' && untouched(s);
  const next = new Map<string, Shot>();
  for (let i = 0; i < seq.length; i++) {
    const s = seq[i], pv = seq[i - 1], nx = seq[i + 1];
    if (!free(s)) continue;
    const samePrev = pv && free(pv) && pv.pageId === s.pageId;
    const sameNext = nx && free(nx) && nx.pageId === s.pageId;
    const impact = s.sfx === 'impact' || s.shake >= 0.6;
    let x: Shot = s;
    if (samePrev) {
      // inside the page: glide from the previous panel; no wide opening of its own
      const dur = +Math.min(0.8, Math.max(0.45, s.duration * 0.3)).toFixed(2);
      const fromWide = !!s.path?.length && !(s.why ?? '').includes('panoramique');
      x = { ...x, transition: 'glide', transitionDur: dur, path: fromWide ? undefined : x.path, shared: true, why: why(x, 'case suivante de la page : la caméra glisse') };
    } else if (pv && pv.pageId && s.pageId !== pv.pageId && !SOFT.includes(s.transition) && !impact) {
      // a new page: a page turn
      x = { ...x, transition: 'slide', transitionDur: Math.max(0.35, Math.min(0.55, s.duration * 0.25)), tp: { ...(x.tp ?? {}), dir: 1 }, why: why(x, 'nouvelle page : on tourne la page') };
    }
    if ((samePrev || sameNext) && !x.path?.length && !impact) {
      // a gentle drift toward the next panel (or on along the way it came), never a zoom pump
      const m: Dir = sameNext ? towards(s, nx!) : towards(pv!, s);
      x = { ...x, motion: m, intensity: Math.min(x.intensity, 0.2), framing: 'fit', auto: { ...x.auto!, motion: m } };
    }
    if (x !== s) next.set(s.id, x);
  }
  return next.size ? { ...p, shots: p.shots.map((s) => next.get(s.id) ?? s) } : p;
}

/* ---------------------------------------------------------------- wide panels in a vertical video */
/**
 * a long horizontal panel in 9:16 is a thin strip lost in the blurred background; filled
 * whole it would be blown up and soft. Middle way: about half its width, panned across
 * in reading order: twice bigger on screen, never enlarged past ~1.3× its own pixels.
 */
function withWidePans(p: Project): Project {
  if (p.format !== '9:16' && p.format !== '4:5') return p;
  const W = p.format === '9:16' ? 1080 : 1080;
  const rtl = p.readingOrder === 'rtl';
  return { ...p, shots: p.shots.map((s) => {
    // the auto edit's own camera path on a strip is replaced too (it shows the strip whole, thin); a user's path never
    if (!s.pageId || s.diagram || !untouched(s) || s.layout !== 'full' || s.rect.w / s.rect.h < 2.2) return s;
    const vw = Math.max(s.rect.w * 0.5, W / 1.8, s.rect.h * 1.2); // comic line art stays clean up to ~1.8x
    if (vw >= s.rect.w * 0.9) return s;
    const cy = s.rect.y + s.rect.h / 2, a = s.rect.x + vw / 2, b = s.rect.x + s.rect.w - vw / 2;
    return { ...s, path: [{ t: 0, cx: rtl ? b : a, cy, vw, ease: 'smooth' as const }, { t: 1, cx: rtl ? a : b, cy, vw, ease: 'smooth' as const }], why: why(s, 'case large : panoramique pour la lire en grand') };
  }) };
}

/* ---------------------------------------------------------------- 8. music by sequence */
const LEVEL: Record<string, number> = { revelation: 1.3, confrontation: 1.2, demonstration: 1.05, personnage: 1, introduction: 1, comparaison: 1, contexte: 0.85, explication: 0.8, conclusion: 1.1 };
/** music gain keyframes [time, gain]: louder on revelations and fights, quieter while explaining */
export function musicCurve(p: Project): [number, number][] {
  const seq = p.direction?.sequences ?? [];
  if (seq.length < 2) return [];
  const k: [number, number][] = [];
  for (const q of seq) {
    const g = LEVEL[q.type] ?? 1;
    const prev = k.length ? k[k.length - 1][1] : g;
    k.push([Math.max(0, q.start - 0.6), prev], [q.start, g]);
  }
  // the music holds its breath just before a revelation (down to 15 % for half a second), then comes back
  const out: [number, number][] = [...k];
  for (const q of seq.filter((x) => x.type === 'revelation' && x.start > 1)) {
    const at = (t: number) => { let v = 1; for (const [kt, kv] of out) if (kt <= t) v = kv; return v; };
    const g = at(q.start + 0.05);
    out.push([q.start - 0.65, at(q.start - 0.65)], [q.start - 0.5, 0.15], [q.start - 0.02, 0.15], [q.start + 0.08, g]);
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/* ---------------------------------------------------------------- 9. TikTok cover */
/** the panels that make the strongest cover: big, characters, a splash; few balloons (text covers faces) */
export function coverPicks(p: Project, n = 2): Shot[] {
  const names = comicNames(p).filter((x) => x.strong).map((x) => x.name.toLowerCase());
  const pool = p.shots.filter((s) => s.pageId && !s.diagram && p.pages.find((x) => x.id === s.pageId)?.kind !== 'cover');
  if (!pool.length) return [];
  const maxA = Math.max(...pool.map((s) => s.rect.w * s.rect.h));
  const score = (s: Shot) => (s.rect.w * s.rect.h) / maxA + 0.35 * Math.min(2, s.chars?.length ?? 0) + (s.chars?.some((c) => names.includes(c.toLowerCase())) ? 0.4 : 0)
    + (s.zone === 'splash' || p.pages.find((x) => x.id === s.pageId)?.kind === 'splash' ? 0.5 : 0) - 0.12 * Math.min(4, s.balloons?.length ?? 0);
  const out: Shot[] = [];
  for (const s of [...pool].sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id))) {
    // two different panels (not the same one shown twice)
    if (out.some((o) => o.pageId === s.pageId && Math.abs(o.rect.x - s.rect.x) < 20 && Math.abs(o.rect.y - s.rect.y) < 20)) continue;
    out.push(s);
    if (out.length >= n) break;
  }
  return out;
}

/* ---------------------------------------------------------------- 10. the first second */
export function firstSecondIssues(p: Project): Issue[] {
  const timed = layoutShots(p);
  if (!timed.length) return [];
  const out: Issue[] = [];
  const first = timed[0].shot;
  const pg = first.pageId ? p.pages.find((x) => x.id === first.pageId) : null;
  if (!p.aroll && (!first.pageId || pg?.kind === 'cover') && timed.length > 2) {
    const k = timed.findIndex((t) => t.shot.pageId && p.pages.find((x) => x.id === t.shot.pageId)?.kind !== 'cover');
    out.push({ level: 'warn', at: 0, text: 'Première seconde : la vidéo s’ouvre sur un carton ou une couverture ; sur TikTok, une case forte retient mieux.',
      fix: k > 0 ? { label: 'Ouvrir sur la première case', apply: (x) => { const s = [...x.shots]; const i = s.findIndex((y) => y.id === timed[k].shot.id); const [m] = s.splice(i, 1); s.unshift({ ...m, transition: 'cut' }); return { ...x, shots: s }; } } : undefined });
  }
  if (first.transition !== 'cut' && !p.aroll) out.push({ level: 'warn', at: 0, text: 'Première seconde : la première image arrive en transition (noir au départ).', fix: { label: 'Couper net au début', apply: (x) => ({ ...x, shots: x.shots.map((s) => (s.id === first.id ? { ...s, transition: 'cut' } : s)) }) } });
  if (first.motion === 'static' && first.pageId) out.push({ level: 'warn', at: 0, text: 'Première seconde : image fixe ; un léger mouvement accroche l’œil.', fix: { label: 'Zoom avant léger', apply: (x) => ({ ...x, shots: x.shots.map((s) => (s.id === first.id && s.motion === 'static' ? { ...s, motion: 'zoom-in', intensity: Math.max(0.4, s.intensity) } : s)) }) } });
  const voice = narrationWords(p)[0];
  if (voice && voice.s > 1.2) out.push({ level: 'warn', at: 0, text: `Première seconde : la voix ne commence qu’à ${voice.s.toFixed(1)} s ; coupe le silence du début.` });
  return out;
}

/* ---------------------------------------------------------------- all at once */
/* ---------------------------------------------------------------- immersion (the reference edits) */
/**
 * the picture fills the screen: every panel filmed inside its page (the neighbours stay
 * around it), the user's own background beyond the page; subtitles bigger and higher,
 * where the eye is (TikTok's buttons cover the bottom)
 */
function withImmersion(p: Project): Project {
  const vertical = p.format === '9:16' || p.format === '4:5';
  return {
    // the background stays the user's own (never forced to black: the user's choice)
    ...p,
    subtitleStyle: vertical ? { ...p.subtitleStyle, size: Math.max(p.subtitleStyle.size ?? 1, 1.3), y: Math.min(p.subtitleStyle.y ?? 0.78, 0.62), tier: p.subtitleStyle.tier ?? true } : p.subtitleStyle,
    shots: p.shots.map((s) => (s.pageId && !s.diagram && untouched(s) && s.layout === 'full' && !s.shared ? { ...s, shared: true } : s)),
  };
}

/**
 * a faster rhythm: a long shot (over 3.4 s) becomes the panel, then a close-up inside the
 * same panel on its point of interest (a hard cut), the total length unchanged — the voice
 * stays in sync; about one picture every 1.5–2.5 s, as in the edits that hold
 */
/**
 * pure: where to cut a shot [a, b) in n pieces — on the voice's breaths (gaps between words),
 * near the even split, never under 0.8 s; the even split when the voice gives nothing near
 */
export function cutPoints(a: number, b: number, n: number, words: { s: number; e: number }[], weights?: number[]): number[] {
  const gaps = [] as number[];
  for (let i = 1; i < words.length; i++) if (words[i].s - words[i - 1].e >= 0.08) gaps.push((words[i].s + words[i - 1].e) / 2);
  const out: number[] = [];
  for (let k = 1; k < n; k++) {
    // even pieces, or the given shares (an accelerating build-up: 0.5, 0.3, 0.2)
    const share = weights ? weights.slice(0, k).reduce((x, y) => x + y, 0) / weights.reduce((x, y) => x + y, 0) : k / n;
    const target = a + (b - a) * share;
    const lo = (out[out.length - 1] ?? a) + 0.8, hi = b - 0.8 * (n - k);
    const near = (c: number[]) => c.filter((t) => t >= lo && t <= hi && Math.abs(t - target) <= 0.7).sort((x, y) => Math.abs(x - target) - Math.abs(y - target))[0];
    // a breath first, else the end of a word (never in the middle of one), else the even split
    const g = near(gaps) ?? near(words.map((w) => w.e));
    out.push(+(g ?? Math.min(hi, Math.max(lo, target))).toFixed(3));
  }
  return out;
}

/**
 * close-ups inside one panel, on what matters: the drawn faces first, then the point of interest,
 * then the balloons; never three crops of empty corners. Each crop keeps 55 % of the panel and stays inside it.
 */
export function interestCrops(s: Shot, faces?: Page['faces']): Rect[] {
  const r = s.rect, w = r.w * 0.55, h = r.h * 0.55;
  const inR = (x: number, y: number) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
  const pts: { x: number; y: number }[] = [
    ...(faces ?? []).filter((q) => inR(q.x + q.w / 2, q.y + q.h / 2)).sort((a, b) => b.w * b.h - a.w * a.h).map((q) => ({ x: q.x + q.w / 2, y: q.y + q.h * 0.55 })),
    ...(s.focus ? [{ x: r.x + s.focus.x * r.w, y: r.y + s.focus.y * r.h }] : []),
    ...(s.balloons ?? []).filter((b) => inR(b.x + b.w / 2, b.y + b.h / 2)).map((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 })),
  ];
  const out: Rect[] = [];
  for (const q of pts) {
    const c = { x: Math.min(r.x + r.w - w, Math.max(r.x, q.x - w / 2)), y: Math.min(r.y + r.h - h, Math.max(r.y, q.y - h / 2)), w, h };
    // two crops showing nearly the same thing are one
    if (out.every((o) => Math.abs(o.x - c.x) > w * 0.35 || Math.abs(o.y - c.y) > h * 0.35)) out.push(c);
  }
  // nothing known in the panel: the old thirds (left, right, top)
  for (const c of [{ x: r.x, y: r.y + (r.h - h) / 2, w, h }, { x: r.x + r.w - w, y: r.y + (r.h - h) / 2, w, h }, { x: r.x + (r.w - w) / 2, y: r.y, w, h }])
    if (out.length < 3 && out.every((o) => Math.abs(o.x - c.x) > w * 0.35 || Math.abs(o.y - c.y) > h * 0.35)) out.push(c);
  return out;
}

export function withQuickCuts(p: Project): Project {
  const shots: Shot[] = [];
  const startOf = new Map(layoutShots(p).map((t) => [t.shot.id, t.start]));
  const words = spokenWords(p);
  // 3. the moments a revelation lands: cuts speed up in the seconds before it
  const reveals = [...(p.direction?.sequences ?? []).filter((q) => q.type === 'revelation').map((q) => q.start), ...darkMoments(p).map((f) => f.start)];
  const beforeReveal = (s: Shot) => { const e = (startOf.get(s.id) ?? 0) + s.duration; return reveals.some((r) => r - e >= -0.2 && r - e < 2.5); };
  // the thresholds are those of a video at 2.3 s per picture; a rhythm taken from another video stretches or tightens them
  const K = p.rhythm ? Math.max(0.4, Math.min(4, p.rhythm.mid / 2.3)) : 1;
  const page = (s: Shot) => p.pages.find((x) => x.id === s.pageId);
  for (const s of p.shots) {
    // a long camera journey (page glide, pan): cut in the middle of the move, the camera goes on after the cut
    if (s.pageId && !s.diagram && s.path && s.path.length >= 2 && untouched(s) && s.duration > 4.5 * K) {
      const k = 0.5, mid = evalPath(s.path as CamKey[], k);
      const a = [...s.path.filter((q) => q.t < k).map((q) => ({ ...q, t: q.t / k })), { t: 1, cx: mid.cx, cy: mid.cy, vw: mid.vw, ease: 'linear' as const }];
      const b = [{ t: 0, cx: mid.cx, cy: mid.cy, vw: mid.vw, ease: 'linear' as const }, ...s.path.filter((q) => q.t > k).map((q) => ({ ...q, t: (q.t - k) / (1 - k) }))];
      const d1 = +(s.duration * k).toFixed(3), d2 = +(s.duration - d1).toFixed(3);
      shots.push({ ...s, path: a, duration: d1, auto: { ...s.auto!, duration: d1 } });
      shots.push({ ...s, id: s.id + '_cu', path: b, duration: d2, transition: 'cut', transitionDur: 0, shake: 0, nameTag: undefined, sfx: 'none', auto: { ...s.auto!, duration: d2 }, why: why(s, 'rythme : coupe dans le mouvement') });
      continue;
    }
    // 4. a full page or a double page breathes: a slow pull-back, held (up to 6 s), not cut up
    const big = page(s)?.kind === 'splash' || page(s)?.kind === 'spread' || s.zone === 'splash';
    if (big && untouched(s) && !s.path?.length && s.duration <= 6) { shots.push({ ...s, motion: 'zoom-out', intensity: Math.min(s.intensity, 0.25), auto: { ...s.auto!, motion: 'zoom-out' }, why: why(s, 'pleine page : on la laisse respirer') }); continue; }
    if (!s.pageId || s.diagram || s.path?.length || !untouched(s) || s.layout !== 'full' || s.duration <= 3.4 * K) { shots.push(s); continue; }
    // the neighbours on the same page, in reading order: a long shot becomes several pictures (2–2.5 s each)
    const pg = p.pages.find((x) => x.id === s.pageId);
    const all = pg?.panels ?? [];
    const at = all.findIndex((r) => Math.abs(r.x - s.rect.x) < 6 && Math.abs(r.y - s.rect.y) < 6);
    // a neighbour that has its own shot elsewhere in the video is not borrowed (it would be shown twice)
    const shown = (r: Rect) => p.shots.some((o) => o.id !== s.id && o.pageId === s.pageId && Math.abs(o.rect.x - r.x) < 6 && Math.abs(o.rect.y - r.y) < 6);
    const near = at >= 0 ? [...all.slice(at + 1), ...all.slice(0, at).reverse()].filter((r) => r.w * r.h > 0.02 * (pg!.width * pg!.height) && !shown(r)) : [];
    const tense = beforeReveal(s);
    const n = tense ? 3 : Math.min(4, Math.max(2, Math.round(s.duration / (2.3 * K))));
    // not enough neighbours on the page: close-ups on other parts of the same panel fill in (left, right, top)
    if (near.length < n - 1 && s.duration > 4.6 * K) {
      const crops = interestCrops(s, pg?.faces);
      while (near.length < n - 1 && crops.length) near.push(crops.shift()!);
    }
    if (near.length >= n - 1) {
      // the cuts fall where the voice breathes (between words), not in the middle of a word
      const t0 = startOf.get(s.id) ?? 0;
      const cuts = [t0, ...cutPoints(t0, t0 + s.duration, n, words, tense ? [0.5, 0.3, 0.2] : undefined), t0 + s.duration];
      const dur = (k: number) => +(cuts[k + 1] - cuts[k]).toFixed(3);
      const d = dur(0);
      shots.push({ ...s, duration: d, auto: { ...s.auto!, duration: d } });
      for (let k = 1; k < n; k++) {
        const dk = dur(k);
        const ff = faceFocus(near[k - 1], pg?.faces);
        shots.push({ ...s, id: `${s.id}_cu${k > 1 ? k : ''}`, rect: near[k - 1], focus: ff ? { x: ff.x, y: ff.y } : undefined, balloons: undefined, path: undefined, shape: undefined, duration: dk, transition: 'cut', transitionDur: 0, motion: k % 2 ? 'zoom-in' : 'pan-right', intensity: 0.35, shake: 0, nameTag: undefined, sfx: 'none', auto: { ...s.auto!, duration: dk, motion: k % 2 ? 'zoom-in' : 'pan-right' }, why: why(s, 'rythme : case voisine de la même page') });
      }
      continue;
    }
    if (s.motion === 'tour') { shots.push(s); continue; }
    const face = heroFocus(s.rect, p.pages.find((x) => x.id === s.pageId));
    const f = face ? { x: face.x, y: face.y } : s.focus ?? { x: 0.5, y: 0.42 };
    const w = s.rect.w * 0.6, h = s.rect.h * 0.6;
    const x = Math.min(s.rect.x + s.rect.w - w, Math.max(s.rect.x, s.rect.x + f.x * s.rect.w - w / 2));
    const y = Math.min(s.rect.y + s.rect.h - h, Math.max(s.rect.y, s.rect.y + f.y * s.rect.h - h / 2));
    const d1 = +(s.duration * 0.55).toFixed(3), d2 = +(s.duration - d1).toFixed(3);
    shots.push({ ...s, duration: d1, auto: { ...s.auto!, duration: d1 } });
    shots.push({ ...s, id: s.id + '_cu', rect: { x, y, w, h }, focus: undefined, balloons: undefined, duration: d2, transition: 'cut', transitionDur: 0, motion: 'zoom-in', intensity: Math.min(s.intensity, 0.4), shake: 0, nameTag: undefined, sfx: 'none', auto: { ...s.auto!, duration: d2, motion: 'zoom-in' }, why: why(s, 'rythme : gros plan dans la même case') });
  }
  return { ...p, shots };
}

/** the words said, on the timeline: the voice's, else the subtitles' (a script laid on an estimated timing) */
const spokenWords = (p: Project) => { const w = narrationWords(p); return w.length ? w : p.subtitles.flatMap((x) => x.words); };
const SHOCK = /^(killed|kill|kills|dead|died|dies|death|destroyed|destroy|never|nobody|forever|everything|exploded|murdered|tué|tue|mort|morte|meurt|détruit|détruite|jamais|personne|toujours|explosé|assassiné)$/i;
export const DARK = /\b(die|died|dies|death|dead|killed|murdered|truth|secret|betray\w*|cancer|mort|meurt|tué|vérité|secret|trahi\w*)\b/i;
/**
 * the shock words of the voice (« killed », « never »…): a short punch of the picture with a
 * flash, at most one every 6 s, never in the first second; impact sound with it (engine/sfx)
 */
function punches(p: Project): FxItem[] {
  const out: FxItem[] = [];
  for (const w of spokenWords(p)) {
    const word = w.w.replace(/[^\p{L}']/gu, '');
    if (!SHOCK.test(word) || w.s < 1 || (out.length && w.s - out[out.length - 1].start < 6)) continue;
    out.push({ id: `punch_${out.length}`, kind: 'punch', start: +w.s.toFixed(3), duration: 0.35 });
  }
  return out;
}
/**
 * the darkest moments (a death, a betrayal, the truth): the picture turns red and black for the
 * sentence — a filter over the frame, the drawing itself untouched; at most one every 20 s
 */
export function darkMoments(p: Project): FxItem[] {
  const words = spokenWords(p);
  const out: FxItem[] = [];
  let s0 = 0, text = '';
  words.forEach((w, i) => {
    if (!text) s0 = w.s;
    text += ' ' + w.w;
    if (/[.!?…]$/.test(w.w) || i === words.length - 1) {
      const e = w.e;
      if (DARK.test(text) && s0 > 2 && (!out.length || s0 - out[out.length - 1].start > 20)) out.push({ id: `duo_${out.length}`, kind: 'duo', start: +s0.toFixed(3), duration: +Math.min(2.2, Math.max(1, e - s0)).toFixed(3) });
      text = '';
    }
  });
  return out;
}
/**
 * cold open: the strongest image of the edit (a splash, the biggest panel) for the first 1.4 s,
 * then the first shot as planned — the voice is not touched (the first shot is split)
 */
export function withColdOpen(p: Project, rank = 0): Project {
  const first = layoutShots(p)[0]?.shot;
  if (!first?.pageId || !untouched(first) || first.duration < 2.6) return p;
  // only story art: never a cover, a title / credits page, nor a page whose credits are masked
  const pool = p.shots.filter((s) => { const pg = p.pages.find((x) => x.id === s.pageId); return s.pageId && !s.diagram && !s.inPage && s.id !== first.id && !!pg && !pg.skip && (pg.kind === 'story' || pg.kind === 'splash' || pg.kind === 'spread') && !pg.hide?.length; });
  const area = (s: Shot) => s.rect.w * s.rect.h;
  const splash = pool.filter((s) => s.zone === 'splash' || p.pages.find((x) => x.id === s.pageId)?.kind === 'splash');
  const ranked = [...splash, ...[...pool].filter((s) => !splash.includes(s)).sort((a, b) => area(b) - area(a))];
  // rank 1, 2…: the next strongest images (the hook variants B, C of an A/B test)
  const best = ranked.filter((s, i) => ranked.findIndex((x) => x.pageId === s.pageId) === i || rank === 0)[rank];
  if (!best || area(best) < 1.4 * area(first)) return p;
  const d = 1.4;
  const open: Shot = { ...first, id: first.id + '_open', pageId: best.pageId, rect: best.rect, shape: best.shape, focus: best.focus, balloons: undefined, path: undefined, duration: d, motion: 'zoom-out', intensity: 0.5, shake: 0.35, transition: 'cut', transitionDur: 0, auto: { ...first.auto!, duration: d, motion: 'zoom-out' }, why: rank ? `ouverture variante ${String.fromCharCode(65 + rank)} : autre image forte d’abord (1,4 s)` : 'ouverture : l’image la plus forte d’abord (1,4 s)' };
  const rest: Shot = { ...first, duration: +(first.duration - d).toFixed(3), transition: 'cut', transitionDur: 0, auto: { ...first.auto!, duration: +(first.duration - d).toFixed(3) } };
  const i = p.shots.findIndex((s) => s.id === first.id);
  return { ...p, shots: [...p.shots.slice(0, i), open, rest, ...p.shots.slice(i + 1)] };
}

/**
 * eye trace (the editors' rule): across a hard cut, the next panel's point of interest lands where
 * the eye already is (the previous panel's point of interest), so the eye does not jump across
 * the screen; the camera then settles on the panel — views only, the drawing is untouched
 */
export function withEyeTrace(p: Project): Project {
  const timed = layoutShots(p).map((t) => t.shot);
  const next = new Map<string, Shot>();
  for (let i = 1; i < timed.length; i++) {
    const a = timed[i - 1], b = timed[i];
    if (!a.pageId || !b.pageId || !a.focus || !b.focus || b.path?.length || !untouched(b) || b.transition !== 'cut' || b.layout !== 'full') continue;
    if (Math.abs(a.focus.x - b.focus.x) < 0.22) continue;
    const vw = b.rect.w, cy = b.rect.y + b.rect.h / 2;
    const fx = b.rect.x + b.focus.x * b.rect.w;
    const cx0 = Math.min(b.rect.x + b.rect.w * 0.75, Math.max(b.rect.x + b.rect.w * 0.25, fx - (a.focus.x - 0.5) * vw));
    next.set(b.id, { ...b, path: [{ t: 0, cx: cx0, cy, vw: vw * 0.92, ease: 'out' as const }, { t: 1, cx: b.rect.x + b.rect.w / 2, cy, vw: vw * 1.02, ease: 'smooth' as const }], why: why(b, 'raccord de regard : le point d’intérêt reste où l’œil était') });
  }
  return next.size ? { ...p, shots: p.shots.map((s) => next.get(s.id) ?? s) } : p;
}

/** the opening title over the first picture (the hook written big, as on the covers of the best channels) */
function hookTitle(p: Project): FxItem | null {
  const name = (p.name ?? '').trim();
  if (!name || /^(nouveau projet|sans titre)/i.test(name)) return null;
  return { id: 'hook_auto', kind: 'hook', start: 0, duration: 2.4, text: name.replace(/\s*\((?:EN|version courte|Short \d+)\)$/i, '').toUpperCase() };
}


/* ---------------------------------------------------------------- faces, page reveal, quoted balloon */
/**
 * the camera aims at the drawn faces (engine/pageFaces, found locally on the pages): zooms and
 * close-ups land on the eyes instead of the panel's centre — the aim only, the drawing is untouched
 */
export function withFaceAim(p: Project): Project {
  let n = 0;
  const shots = p.shots.map((s) => {
    const pg = s.pageId ? p.pages.find((x) => x.id === s.pageId) : undefined;
    if ((!pg?.faces?.length && !pg?.bodies?.length) || s.diagram || s.path?.length || !untouched(s)) return s;
    const f = heroFocus(s.rect, pg);
    if (!f) return s;
    n++;
    return { ...s, focus: { x: f.x, y: f.y }, why: why(s, f.face ? 'la caméra vise le visage' : 'la caméra vise le personnage') };
  });
  return n ? { ...p, shots } : p;
}

const aspectOf = (f: Project['format']) => { const [a, b] = f.split(':').map(Number); return a / b; };
/**
 * page reveal: when the story moves to a new page, the whole page shows for a moment, then the
 * camera dives into the panel (one camera path, then the shot as planned; the voice is untouched);
 * at most one every 20 s, never on the first shot, only on story pages of 3 panels or more
 */
export function withPageReveal(p: Project, every = 20, only?: Set<string>): Project {
  const timed = layoutShots(p);
  const A = aspectOf(p.format), add = new Map<string, Shot[]>();
  let last = -1e9, prevPage: string | undefined;
  for (const [i, ts] of timed.entries()) {
    const s = ts.shot, pg = s.pageId ? p.pages.find((x) => x.id === s.pageId) : undefined;
    const fresh = !!s.pageId && s.pageId !== prevPage;
    prevPage = s.pageId ?? prevPage;
    if (only && !only.has(s.id)) continue;
    if (!fresh || i === 0 || !pg || pg.kind !== 'story' || (pg.panels?.length ?? 0) < 3 || pg.hide?.length) continue;
    if (!untouched(s) || s.layout !== 'full' || s.duration < 3 || s.diagram || ts.start - last < every || /_(cu\d*|open)$/.test(s.id)) continue;
    const d = 1.3;
    const page = { x: 0, y: 0, w: pg.width, h: pg.height };
    const rest: Shot = { ...s, duration: +(s.duration - d).toFixed(3), transition: 'cut', transitionDur: 0, auto: { ...s.auto!, duration: +(s.duration - d).toFixed(3) } };
    // the dive lands exactly where the shot's own camera starts: no jump at the cut
    const v0 = Math.max(pg.width, pg.height * A) * 1.02, v1 = p.alone ? fullView(p, rest, 0, A) : cameraAt(rest, 0, A, p.readingOrder === 'rtl');
    // the panel is nearly the whole view of the page: nothing to dive into (a full-width strip still dives down to its place)
    if (v1.vw > v0 * 0.92 && Math.abs(v1.cy - pg.height / 2) < pg.height * 0.12) continue;
    const reveal: Shot = { ...s, id: s.id + '_page', rect: page, shape: undefined, shared: true, inPage: 'reveal', balloons: undefined, focus: undefined, duration: d, motion: 'zoom-in', transition: s.transition, transitionDur: s.transitionDur, auto: { ...s.auto!, duration: d },
      path: [{ t: 0, cx: pg.width / 2, cy: pg.height / 2, vw: v0, hold: 0.35, ease: 'smooth' }, { t: 1, cx: v1.cx, cy: v1.cy, vw: v1.vw, ease: 'in' }],
      why: 'nouvelle page : la planche entière, puis plongée dans la case' };
    add.set(s.id, [reveal, rest]);
    last = ts.start;
  }
  return add.size ? { ...p, shots: p.shots.flatMap((s) => add.get(s.id) ?? [s]) } : p;
}

const tokens = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9']+/).filter((w) => w.length >= 3);
/**
 * the balloon the voice is quoting: when the narration says the words of a balloon of the panel on
 * screen, that balloon is lit and the rest of the frame dims a little while it is said (a view
 * effect, the drawing is untouched); at most one every 4 s
 */
export function spotlights(p: Project): FxItem[] {
  const words = spokenWords(p), out: FxItem[] = [];
  for (const ts of layoutShots(p)) {
    const s = ts.shot, pg = s.pageId ? p.pages.find((x) => x.id === s.pageId) : undefined;
    if (!pg || s.diagram || s.layout !== 'full') continue;
    const lines = cachedLines(pg.mediaId) ?? [];
    const groups = (s.balloons?.length ? s.balloons : []).map((b) => ({ rect: b, text: lines.filter((l) => l.x + l.w / 2 > b.x && l.x + l.w / 2 < b.x + b.w && l.y + l.h / 2 > b.y && l.y + l.h / 2 < b.y + b.h).map((l) => l.text).join(' ') }));
    const said = words.filter((w) => w.s >= ts.start && w.s < ts.end);
    let best: { rect: Rect; a: number; b: number; n: number } | null = null;
    for (const g of groups) {
      const set = new Set(tokens(g.text));
      if (set.size < 3) continue;
      const hit = said.filter((w) => tokens(w.w).some((x) => set.has(x)));
      if (hit.length < Math.max(3, set.size * 0.5)) continue;
      if (!best || hit.length > best.n) best = { rect: g.rect, a: hit[0].s, b: hit[hit.length - 1].e, n: hit.length };
    }
    if (!best || (out.length && best.a - out[out.length - 1].start < 4)) continue;
    out.push({ id: `spot_${out.length}`, kind: 'spot', start: +Math.max(ts.start, best.a - 0.1).toFixed(3), duration: +Math.min(ts.end - Math.max(ts.start, best.a - 0.1), best.b - best.a + 0.4).toFixed(3), pageId: pg.id, rect: best.rect, anchor: s.id });
  }
  return out;
}

/**
 * hook A/B: the same edit with another opening image (the next strongest one); the cold open
 * already there is undone first (its 1.4 s go back to the first shot); null when no other image fits
 */
export function withHookVariant(p: Project, rank: number): Project | null {
  const open = p.shots.find((s) => s.id.endsWith('_open'));
  let base = p;
  if (open) {
    const id = open.id.slice(0, -5);
    base = { ...p, shots: p.shots.filter((s) => s !== open).map((s) => (s.id === id ? { ...s, duration: +(s.duration + open.duration).toFixed(3), transition: open.transition, transitionDur: open.transitionDur, auto: s.auto && { ...s.auto, duration: +(s.auto.duration + open.duration).toFixed(3) } } : s)) };
  }
  const v = withColdOpen(base, rank);
  return v === base ? null : v;
}

/**
 * the camera goes to the quoted balloon while it is said (the shot was filming another part of the
 * panel): a smooth move from the shot's own start to the balloon, held while it is lit
 */
export function withSpotCamera(p: Project, spots: FxItem[]): Project {
  const timed = layoutShots(p), A = aspectOf(p.format), next = new Map<string, Shot>();
  for (const f of spots) {
    const ts = timed.find((x) => x.shot.id === f.anchor), b = f.rect;
    if (!ts || !b || !untouched(ts.shot) || next.has(ts.shot.id)) continue;
    const s = ts.shot, d = ts.end - ts.start, r = s.rect;
    const v0 = cameraAt(s, 0, A, p.readingOrder === 'rtl');
    // close enough to read the balloon, with air around it, never past the panel nor « sharp »
    const vw = Math.min(Math.max(r.w, r.h * A), Math.max(b.w * 1.7, b.h * 1.7 * A, (A < 1 ? 1080 : 1920) / 1.8));
    const vh = vw / A;
    const cx = Math.min(Math.max(b.x + b.w / 2, r.x + Math.min(vw, r.w) / 2), r.x + r.w - Math.min(vw, r.w) / 2);
    const cy = Math.min(Math.max(b.y + b.h / 2, r.y + Math.min(vh, r.h) / 2), r.y + r.h - Math.min(vh, r.h) / 2);
    const a = Math.min(0.8, Math.max(0.12, (f.start - ts.start) / d));
    next.set(s.id, { ...s, path: [{ t: 0, cx: v0.cx, cy: v0.cy, vw: v0.vw, ease: 'smooth' }, { t: a, cx, cy, vw, ease: 'smooth' }, { t: 1, cx, cy, vw: vw * 0.97, ease: 'linear' }], why: why(s, 'la caméra va vers la bulle citée par la voix') });
  }
  return next.size ? { ...p, shots: p.shots.map((s) => next.get(s.id) ?? s) } : p;
}

export interface ProOptions { impacts: boolean; emotion: boolean; names: boolean; chapters: boolean; variety: boolean; music: boolean; loop: boolean; immersion?: boolean; quickCuts?: boolean; hook?: boolean; punches?: boolean; dark?: boolean; coldOpen?: boolean; faces?: boolean; pageReveal?: boolean; spotlight?: boolean; hookVariant?: number }
// no chapter cards and no opening title: the channel's videos have none (the user's choice); both stay available as options
export const PRO_ALL: ProOptions = { impacts: true, emotion: true, names: false, chapters: false, variety: true, music: true, loop: true, immersion: true, quickCuts: true, hook: false, punches: true, dark: true, coldOpen: true, faces: true, pageReveal: true, spotlight: true };

/**
 * Cuts on the lettering: with « Lettreur » captions, a cut between two
 * automatic shots moves onto the nearest phrase change (within 0.3 s), so the
 * picture and the caption box change together, as an editor cuts on the
 * sentence. Shots the user edited, and a face-cam edit (timed shots), stay.
 */
export function withPhraseCuts(p: Project): Project {
  if ((p.subtitleStyle.mode !== 'lettreur' && p.subtitleStyle.mode !== 'simple' && p.subtitleStyle.mode !== 'vivant') || !p.subtitles.length || p.aroll || p.shots.some((s) => s.start != null)) return p;
  const marks = phrasesOf(p.subtitles).map((ph) => ph.s - 0.04).filter((t) => t > 0.5);
  // second choice: just before a word the voice pushes (engine/emphasis), so the new picture lands on it
  const words = p.subtitles.flatMap((x) => x.words);
  const stressed = (p.emphasis ?? []).map((e) => {
    const w = words.find((x) => e >= x.s - 0.05 && e <= x.e) ?? [...words].reverse().find((x) => x.s <= e && e - x.s < 0.35);
    return w ? w.s - 0.04 : null;
  }).filter((t): t is number => t != null && t > 0.5);
  if (!marks.length && !stressed.length) return p;
  const near = (list: number[], c: number) => (list.length ? list.reduce((best, x) => (Math.abs(x - c) < Math.abs(best - c) ? x : best), list[0]) : Infinity);
  const shots = p.shots.map((s) => ({ ...s }));
  let t = 0, moved = 0;
  for (let i = 0; i < shots.length - 1; i++) {
    const a = shots[i], b = shots[i + 1];
    const cut = t + a.duration;
    const m0 = near(marks, cut), m1 = near(stressed, cut);
    const m = Math.abs(m0 - cut) <= 0.3 ? m0 : Math.abs(m1 - cut) <= 0.25 ? m1 : m0;
    const d = m - cut;
    if (Number.isFinite(d) && Math.abs(d) > 0.02 && Math.abs(d) <= 0.3 && untouched(a) && untouched(b) && a.duration + d >= 0.8 && b.duration - d >= 0.8) {
      a.duration = +(a.duration + d).toFixed(3); a.auto = { ...a.auto!, duration: a.duration };
      b.duration = +(b.duration - d).toFixed(3); b.auto = { ...b.auto!, duration: b.duration };
      moved++;
    }
    t += a.duration;
  }
  return moved ? { ...p, shots } : p;
}

export function withProFinish(p: Project, o: ProOptions = PRO_ALL): Project {
  // the choices the user keeps changing, made ahead (engine/taste, only once it has proved better)
  p = withTaste(p).project;
  let x = p.alone ? withPanelsAlone(p) : p;
  if (o.impacts) x = withImpacts(x);
  if (o.emotion) x = withEmotionRhythm(x);
  if (o.variety) x = withFramingVariety(x);
  x = withContinuity(x);
  x = withWidePans(x);
  if (o.names) x = withNameBanners(x);
  // chapters read the director's shot indices: before the quick cuts split shots (anchored by id, kept by the first half)
  const chapters = o.chapters ? chapterCards(x) : [];
  if (o.faces !== false) x = withFaceAim(x);
  if (o.pageReveal && x.alone !== 'always') x = x.alone ? withStoryReveals(x) : withPageReveal(x);
  if (o.coldOpen) x = withColdOpen(x, o.hookVariant ?? 0);
  if (o.quickCuts) x = withQuickCuts(x);
  x = withEyeTrace(x);
  if (o.immersion) x = withImmersion(x);
  x = withPhraseCuts(x);
  const fx = (x.fx ?? []).filter((f) => !f.id.startsWith('chap_') && f.id !== 'hook_auto' && !/^(punch|duo|spot)_/.test(f.id));
  const hook = o.hook ? hookTitle(x) : null;
  const spots = o.spotlight ? spotlights(x) : [];
  if (spots.length) x = withSpotCamera(x, spots);
  x = { ...x, fx: [...fx, ...chapters, ...(hook ? [hook] : []), ...(o.punches ? punches(x) : []), ...(o.dark ? darkMoments(x) : []), ...spots] };
  if (o.music) { const c = musicCurve(x); x = { ...x, musicCurve: c.length ? c : undefined }; }
  // a short vertical video loops on itself: its last frame melts into the first
  // the page moves come last: they need the final cuts and the strong moments (punches, dark, quoted balloons)
  if (x.alone === true) x = withStoryTravels(x);
  if (o.loop && x.format !== '16:9') x = { ...x, loopEnd: true };
  return withReading(x);
}

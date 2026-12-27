/**
 * Tightening: long blanks and hesitations (« euh… », a pause while looking for the next word) slow a
 * voice-over down. Here they are shortened, never removed outright, and a recognised word is never cut:
 * the cut stays `MARGIN` away from the words around it. The recording is not changed: the voice clip is
 * split (offset / duration, as engine/breaths does the other way) and everything after moves earlier.
 * Music does not move. Comics-only edits (a face-cam rush has its own rough cut, engine/speech).
 */
import type { AudioClip, Project, Shot, Word } from '../types';
import { isFiller } from './speech';
import { ownWords } from './takes';

export interface Tight { t: number; d: number; before: string; after: string; why: string; kind?: 'blanc' | 'hésitation' | 'répétition' }

/** what a pause keeps: a breath inside a sentence, a beat between sentences */
const KEEP_IN = 0.28, KEEP_COMMA = 0.35, KEEP_END = 0.45;
/** a pause shorter than this is the speaker's rhythm: left alone */
const MIN_IN = 0.6, MIN_COMMA = 0.75, MIN_END = 0.85;
/** distance kept from a recognised word (word timings are approximate) */
const MARGIN = 0.1;
const SENT_END = /[.!?…]["”’)]?$/;

/** the voice's words on the timeline (fillers kept: they mark where a hesitation is) */
function voiceWords(p: Project): (Word & { filler?: boolean })[] {
  const out: Word[] = [];
  for (const c of p.audio) {
    if (c.kind !== 'voice' || !c.words?.length) continue;
    for (const w of c.words) {
      if (w.s < c.offset - 1e-3 || w.e > c.offset + c.duration + 1e-3) continue;
      out.push({ ...w, s: c.start + (w.s - c.offset), e: c.start + (w.e - c.offset), filler: w.filler || isFiller(w.w) });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/** a span heard in the sound (engine/voiceClean): a real silence, a held « euuuh », a filler word, a restart */
export interface HeardCut { s: number; e: number; reason: string; label?: string }

/**
 * What to take out, in time order. With `heard` (the sound measured), blanks are the real silences and
 * hesitations and restarts are heard, not guessed from the transcription; without it, word timings are used.
 * `level`: loudness (dB) of the voice at a moment of the timeline, to cut where it is quiet.
 */
export function tightPoints(p: Project, heard?: HeardCut[], level?: (t: number) => number): Tight[] {
  const pts = pointsOf(p, heard);
  if (!level) return pts;
  const real = voiceWords(p).filter((w) => !w.filler);
  return pts.map((q) => onQuiet(q, level, real));
}

/**
 * Word times are right to a tenth of a second: a cut placed on them clips the end of a word or lets the first
 * instant of the lost take through. Both edges go to the quietest moment around, the nearest one when several are.
 */
function onQuiet(q: Tight, level: (t: number) => number, real: Word[]): Tight {
  if (q.kind !== 'répétition') return q;
  const calm = (t: number, before: number, after: number) => {
    let best = t, low = level(t);
    for (let x = t - before; x <= t + after + 1e-6; x += 0.01) { const v = level(x) + Math.abs(x - t) * 100; if (v < low - 0.5) { low = v; best = x; } }
    return best;
  };
  // never back into the last word kept: a « k » or a « p » is a silence too, in the middle of it
  const kept = [...real].reverse().find((w) => w.s < q.t - 0.05 && w.e <= q.t + 0.06), t = calm(q.t, kept ? Math.max(0, Math.min(0.2, q.t - kept.e + 0.05)) : 0.2, 0.2);
  let e = calm(q.t + q.d, 0.15, 0.05);
  // a click of the tongue just before the take that is kept (a peak that falls back at once) goes with the lost one
  let peak = -200, at = e;
  for (let x = e; x <= e + 0.05; x += 0.01) if (level(x) > peak) { peak = level(x); at = x; }
  for (let x = at; x <= at + 0.08; x += 0.01) if (level(x) < peak - 30) { e = x; peak = level(x) + 30; }
  return e - t < 0.1 ? q : { ...q, t: +t.toFixed(3), d: +(e - t).toFixed(3) };
}

function pointsOf(p: Project, heard?: HeardCut[]): Tight[] {
  if (p.aroll || !p.audio.some((a) => a.kind === 'voice')) return [];
  const words = voiceWords(p);
  const last = lastBreath(p, words.filter((w) => !w.filler)), real = words.filter((w) => !w.filler && !(last && w.s > last.t));
  if (heard) {
    const far = [...draftPoints(real, p.script).map((q) => toTheSilence(q, heard, real)), ...(last ? [last] : [])], rest = fromHeard(heard, real);
    return far.length ? mergeSpans([...far, ...rest.filter((b) => !far.some((q) => b.t < q.t + q.d + 0.05 && b.t + b.d > q.t - 0.05))]) : rest;
  }
  const out: Tight[] = [];
  for (let i = 0; i < real.length - 1; i++) {
    const a = real[i], b = real[i + 1];
    const gap = b.s - a.e;
    const end = SENT_END.test(a.w.trim());
    // a comma is a pause the speaker meant: shortened only when long, and it keeps more
    const comma = !end && /[,;:]["”’)]?$/.test(a.w.trim());
    if (gap < (end ? MIN_END : comma ? MIN_COMMA : MIN_IN)) continue;
    const hes = words.some((w) => w.filler && w.s >= a.e - 0.05 && w.e <= b.s + 0.05);
    const keep = end ? KEEP_END : comma ? KEEP_COMMA : KEEP_IN;
    const d = +(gap - keep).toFixed(3);
    if (d < 0.2) continue;
    // the cut sits in the middle of the blank, MARGIN away from both words
    const t = +(a.e + Math.max(MARGIN, (gap - d) / 2)).toFixed(3);
    if (t + d > b.s - MARGIN + 1e-3) continue;
    const ctx = (k: number, dir: -1 | 1) => real.slice(dir < 0 ? Math.max(0, k - 3) : k, dir < 0 ? k + 1 : k + 4).map((w) => w.w).join(' ');
    out.push({ t, d, before: ctx(i, -1), after: ctx(i + 1, 1), kind: hes ? 'hésitation' : 'blanc', why: hes ? `hésitation de ${gap.toFixed(1)} s` : end ? `blanc de ${gap.toFixed(1)} s entre deux phrases` : `blanc de ${gap.toFixed(1)} s au milieu d’une phrase` });
  }
  // repetitions: the first take of a repeated group goes, the blanks inside it with it
  const reps = [...draftPoints(real, p.script), ...retakePoints(real), ...(last ? [last] : [])].filter((q, i, a) => !a.slice(0, i).some((b) => q.t < b.t + b.d && q.t + q.d > b.t));
  return mergeSpans([...reps, ...out.filter((b) => !reps.some((r) => b.t < r.t + r.d + 0.05 && b.t + b.d > r.t - 0.05))]);
}

/** the « ouh ! » of relief once the take is over, written nowhere in the pasted script: the voice stops on its last sentence */
const RELIEF = new Set(['ouh', 'ouf', 'oh', 'ah', 'pfou', 'pfiou', 'pff', 'hop']);
function lastBreath(p: Project, real: Word[]): Tight | undefined {
  const w = real[real.length - 1], b = real[real.length - 2];
  if (!w || !b || !p.script?.trim() || !RELIEF.has(tokN(w.w)) || !SENT_END.test(b.w.trim()) || w.s - b.e < 0.5) return;
  if (tokN(p.script.trim().split(/\s+/).filter((x) => tokN(x)).pop() ?? '') === tokN(w.w)) return;
  const end = Math.max(...p.audio.filter((a) => a.kind === 'voice').map((a) => a.start + a.duration)), t = +(b.e + KEEP_END).toFixed(3);
  return { t, d: +(end - t).toFixed(3), kind: 'hésitation', before: b.w, after: '', why: `« ${w.w} » après la fin, absent du script` };
}

/**
 * The kept take starts after a silence, but the transcription put its first word before it, on the end of the lost
 * one (« cette mont- | il … a cette montagne »): the cut goes on to the end of that silence, or a bit of the lost word is heard.
 */
function toTheSilence(q: Tight, heard: HeardCut[], real: Word[]): Tight {
  const end = q.t + q.d, h = heard.find((x) => x.reason === 'silence' && x.s > end - 0.05 && x.s < end + 0.45), i = real.findIndex((w) => w.s >= end - 0.05);
  if (!h || i < 0 || real[i].s > h.s || (real[i + 1] && real[i + 1].s < h.e - 0.1)) return q;
  return { ...q, d: +(h.e - q.t).toFixed(3) };
}

const tokN = (w: string) => w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
/** a short word said twice by accident (« le le », « de de »); a word said twice on purpose (« très très », « non, non ») stays */
const STUTTER = new Set(['le', 'la', 'les', 'l', 'de', 'du', 'des', 'd', 'un', 'une', 'et', 'il', 'elle', 'ils', 'on', 'je', 'j', 'tu', 'que', 'qu', 'qui', 'en', 'a', 'au', 'aux', 'ce', 'c', 'se', 's', 'ne', 'n', 'y', 'mais', 'alors', 'donc', 'puis', 'pour', 'dans', 'sur', 'par', 'the', 'an', 'and', 'to', 'of', 'i', 'he', 'she', 'it', 'they', 'we', 'you', 'in', 'on', 'is', 'was', 'that', 'but']);

/**
 * A group of words said again right away (« les gardiens les gardiens les plus patients »): the speaker
 * restarted. The first take is removed, from just before its first word to just before the second take,
 * so the kept take is whole. A group that ends a sentence is never a restart (« Tout meurt. Tout meurt. »).
 */
function retakePoints(real: Word[]): Tight[] {
  const out: Tight[] = [];
  const n0 = real.map((w) => tokN(w.w));
  for (let i = 0; i < real.length; i++) {
    for (let n = Math.min(6, Math.floor((real.length - i) / 2)); n >= 1; n--) {
      // « il y a cette mont… il y a cette montagne »: the first take stopped inside its last word
      const broken = n >= 2 && !!n0[i + n] && n0[i + n].length >= 2 && !!n0[i + 2 * n + 1] && n0[i + n] !== n0[i + 2 * n + 1] && n0[i + 2 * n + 1].startsWith(n0[i + n]);
      const j = i + n + (broken && n0.slice(i, i + n).join(' ') === n0.slice(i + n + 1, i + 2 * n + 1).join(' ') ? 1 : 0);
      let same = true;
      for (let k = 0; k < n && same; k++) same = !!n0[i + k] && n0[i + k] === n0[j + k];
      if (!same) continue;
      if (n === 1 && !STUTTER.has(n0[i])) continue;
      // the end of a sentence said again after a blank (« on dirait une vieille langue. … une vieille langue. ») is a restart too:
      // it does not begin where a sentence begins, as a sentence repeated on purpose does
      const tail = n >= 3 && i > 0 && !SENT_END.test(real[i - 1].w.trim()) && real[j].s - real[j - 1].e >= 1 && !real.slice(i, j - 1).some((w) => SENT_END.test(w.w.trim()));
      if (!tail && real.slice(i, j).some((w) => SENT_END.test(w.w.trim()))) continue;
      // three words or more said again the same: a restart, even after a longer hesitation
      if (real[j].s - real[j - 1].e > (n >= 3 ? 4 : 2)) continue;
      const t = Math.max(real[i].s - 0.03, i > 0 ? real[i - 1].e + 0.02 : 0);
      const d = +(real[j].s - 0.03 - t).toFixed(3);
      if (d < 0.1) continue;
      const said = real.slice(i, j).map((w) => w.w.replace(/[,;:]$/, '')).join(' ');
      out.push({ t: +t.toFixed(3), d, kind: 'répétition', before: real.slice(Math.max(0, i - 3), i).map((w) => w.w).join(' '), after: real.slice(j, j + 4).map((w) => w.w).join(' '), why: `répétition : « ${said} » dit deux fois, la 2e prise est gardée` });
      i = j - 1;
      break;
    }
  }
  return out;
}

/**
 * A sentence started, lost, then said again from its beginning, up to 20 s later (« pour que la ville tienne, une
 * porte… quoi… une porte… pour que la ville tienne, une porte entière doit… »): the draft goes, the take that
 * goes through stays. It is a draft only when nearly all its words are in the second take: a refrain, or two
 * sentences that begin alike and say something else, are left alone, and so is a whole sentence said twice, unless
 * the pasted script writes it only once: then the last take is the one the author wanted.
 */
export function draftPoints(real: Word[], script?: string): Tight[] {
  const text = script?.trim() ? ` ${script.split(/\s+/).map(tokN).filter(Boolean).join(' ')} ` : '';
  const once = (a: number, b: number) => { const s = n0.slice(a, b).filter(Boolean).join(' '), k = text.indexOf(` ${s} `); return k >= 0 && text.indexOf(` ${s} `, k + 1) < 0; };
  const out: Tight[] = [], n0 = real.map((w) => tokN(w.w)), START = 5;
  for (let i = 0; i < real.length - START; i++) {
    let found = -1;
    // the last good start wins: several drafts go in one piece
    for (let j = i + START; j < real.length - START + 1 && real[j].s - real[i].s <= 20; j++) {
      let k = 0; while (k < START && n0[i + k] && n0[i + k] === n0[j + k]) k++;
      if (k < START) continue;
      const draft = n0.slice(i, j).filter(Boolean), later = new Set(n0.slice(j, j + draft.length + 8));
      if (draft.filter((w) => later.has(w)).length < draft.length * 0.7) continue;
      const end = (a: number) => { let q = a; while (q < real.length - 1 && !SENT_END.test(real[q].w.trim())) q++; return q; };
      if (n0.slice(i, end(i) + 1).join(' ') === n0.slice(j, end(j) + 1).join(' ') && !once(j, end(j) + 1)) continue;
      found = j;
    }
    if (found < 0) continue;
    const t = Math.max(real[i].s - 0.03, i > 0 ? real[i - 1].e + 0.02 : 0), d = +(real[found].s - 0.03 - t).toFixed(3);
    out.push({ t: +t.toFixed(3), d, kind: 'répétition', before: real.slice(Math.max(0, i - 3), i).map((w) => w.w).join(' '), after: real.slice(found, found + 4).map((w) => w.w).join(' '), why: `phrase reprise depuis son début : première prise retirée (${d.toFixed(1)} s)` });
    i = found - 1;
  }
  return out;
}

/** shorten the blanks (from the last to the first, so earlier times never move under a later cut) */
export function withTightening(p: Project, pts: Tight[]): Project {
  if (!pts.length || p.aroll) return p;
  let x = p;
  // the take that is kept opens the sentence now: « Sauf un sauf un homme » → « Sauf un homme »
  const said = voiceWords(p).filter((w) => !w.filler), opens = new Set<string>();
  for (const q of pts) if (q.kind === 'répétition') {
    const i = said.findIndex((w) => w.s >= q.t + q.d - 0.05), first = said.find((w) => w.s >= q.t - 0.05);
    if (i > 0 && first && /^[^\p{L}]*\p{Lu}/u.test(first.w) && said[i].w !== first.w && tokN(said[i].w) === tokN(first.w)) opens.add(said[i].s.toFixed(2));
  }
  if (opens.size) x = { ...p, audio: p.audio.map((a) => (a.kind === 'voice' && a.words ? { ...a, words: a.words.map((w) => (opens.has((a.start + w.s - a.offset).toFixed(2)) ? { ...w, w: w.w.replace(/\p{L}/u, (c) => c.toUpperCase()) } : w)) } : a)) };
  for (const b of [...pts].sort((u, v) => v.t - u.t)) x = removeSpan(x, b.t, b.d);
  return x;
}

/**
 * The opposite: an edit made on the cleaned voice, given back the voice as recorded (`audio`: its clips before the
 * cuts `pts` were made). Every picture, word and sound moves later by what comes back before it; the picture on
 * screen where a span comes back lasts through it, and the words said again are written again.
 */
export function withSpansBack(p: Project, audio: AudioClip[], pts: Tight[]): Project {
  const list = [...pts].sort((a, b) => a.t - b.t);
  if (!list.length || p.aroll) return p;
  let gone = 0; const at = list.map((q) => { const x = { t: q.t - gone, d: q.d }; gone += q.d; return x; });
  // what begins on a cut begins after what comes back there; what ends on it ends before
  const from = (v: number) => +(v + at.reduce((n, q) => n + (v >= q.t - 1e-3 ? q.d : 0), 0)).toFixed(3), to = (v: number) => +(v + at.reduce((n, q) => n + (v > q.t + 1e-3 ? q.d : 0), 0)).toFixed(3);
  let acc = 0;
  const shots = p.shots.map((s): Shot => {
    const a = s.start ?? acc, b = a + s.duration; if (s.start == null) acc = b;
    const start = s.start != null ? from(a) : a <= 1e-3 ? 0 : from(a), next = s.start != null ? to(b) : from(b), duration = +(next - start).toFixed(3);
    return { ...s, ...(s.start != null ? { start } : {}), duration, ...(s.auto && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration } } : {}) };
  });
  const again = voiceWords({ ...p, audio }).filter((w) => !w.filler && list.some((q) => q.kind === 'répétition' && (w.s + w.e) / 2 > q.t && (w.s + w.e) / 2 < q.t + q.d));
  const lines: Project['subtitles'] = [];
  for (const w of again) {
    const l = lines[lines.length - 1], word = { w: w.w, s: +w.s.toFixed(3), e: +w.e.toFixed(3) };
    if (l && l.words.length < 4 && w.s - l.e < 0.6) { l.words.push(word); l.text += ' ' + w.w; l.e = word.e; } else lines.push({ s: word.s, e: word.e, text: w.w, words: [word] });
  }
  const subtitles = [...p.subtitles.map((s) => ({ ...s, s: from(s.s), e: Math.max(to(s.e), from(s.s) + 0.05), words: s.words.map((w) => ({ ...w, s: from(w.s), e: Math.max(from(w.s), to(w.e)) })) })), ...lines].sort((a, b) => a.s - b.s);
  const stress = p.subtitleStyle.stress ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Math.round(from(Number(k) / 1000) * 1000)), v])) : undefined;
  return {
    ...p, shots, subtitles, audio: [...audio.filter((a) => a.kind === 'voice'), ...p.audio.filter((a) => a.kind !== 'voice')],
    fx: (p.fx ?? []).map((f) => ({ ...f, start: from(f.start) })), emphasis: p.emphasis?.map(from),
    ...(p.overlays ? { overlays: p.overlays.map((o) => ({ ...o, start: from(o.start), duration: +(to(o.start + o.duration) - from(o.start)).toFixed(3) })) } : {}),
    ...(p.musicCurve ? { musicCurve: p.musicCurve.map(([x, g]): [number, number] => [from(x), g]) } : {}),
    subtitleStyle: stress ? { ...p.subtitleStyle, stress } : p.subtitleStyle,
  };
}

/** a picture shorter than this, left by a cut, is seen as a blink (s) */
const FLASH = 0.7;

/** take [t, t + d] out of the voice timeline: the clip is split around it, everything after moves earlier by d */
export function removeSpan(p: Project, t: number, d: number): Project {
  const t1 = t + d;
  const r = (v: number) => +v.toFixed(3);
  const shift = (v: number) => (v >= t1 ? r(v - d) : v > t ? t : v);
  const audio: AudioClip[] = [];
  for (const a of p.audio) {
    if (a.kind === 'music') { audio.push(a); continue; }
    const end = a.start + a.duration;
    if (end <= t) { audio.push(a); continue; }
    if (a.start >= t1) { audio.push({ ...a, start: r(a.start - d) }); continue; }
    // the clip overlaps the span: keep what is before it and what is after it, back to back
    // a word the transcription stretched over the removed span ends where the span begins (it still belongs to a piece)
    const f0 = a.offset + (t - a.start), f1 = a.offset + (t1 - a.start);
    const words = a.words?.map((w) => (w.s < f0 && w.e > f0 ? { ...w, e: +f0.toFixed(3) } : w.s >= f0 && w.s < f1 && w.e > f1 ? { ...w, s: +f1.toFixed(3) } : w));
    const b = words ? { ...a, words } : a;
    if (a.start < t) audio.push(ownWords({ ...b, duration: r(t - a.start), fadeOut: 0 }));
    if (end > t1) {
      const k = t1 - a.start;
      audio.push(ownWords({ ...b, id: a.start < t ? a.id + '_t' + Math.round(t * 1000) : a.id, start: r(t), offset: r(a.offset + k), duration: r(a.duration - k), fadeIn: 0 }));
    }
  }
  const subtitles = p.subtitles.flatMap((s) => {
    if (s.e <= t) return [s];
    // words said inside the removed span (a first take) leave the subtitles with it
    const gone = (w: Word) => w.s >= t - 0.02 && w.e <= t1 + 0.06 && (w.s + w.e) / 2 < t1;
    const kept = s.words.filter((w) => !gone(w));
    if (s.words.length && !kept.length) return [];
    // a removed first take that opened the sentence hands its capital to the kept take
    const k0 = s.words.findIndex(gone);
    const cap = k0 >= 0 && /^\p{Lu}/u.test(s.words[k0].w) ? s.words.slice(k0).find((w) => !gone(w)) : undefined;
    const words = kept.map((w) => ({ ...w, w: w === cap ? w.w.charAt(0).toUpperCase() + w.w.slice(1) : w.w, s: shift(w.s), e: Math.max(shift(w.s), shift(w.e)) }));
    const text = kept.length !== s.words.length ? words.map((w) => w.w).join(' ') : s.text;
    return [{ ...s, text, words, s: words.length ? Math.min(...words.map((w) => w.s)) : shift(s.s), e: Math.max((words.length ? Math.max(...words.map((w) => w.e)) : shift(s.e)), shift(s.s) + 0.05) }];
  });
  const fx = (p.fx ?? []).map((f) => (f.start >= t ? { ...f, start: shift(f.start) } : f));
  // what sits over the picture follows the voice too: moved earlier, or shortened by what is taken out under it
  const overlays = p.overlays?.flatMap((o) => { const s = shift(o.start), e = shift(o.start + o.duration); return e - s < 0.1 && o.duration >= 0.1 ? [] : [{ ...o, start: s, duration: r(e - s) }]; });
  const musicCurve = p.musicCurve?.map(([x, g]): [number, number] => [shift(x), g]);
  const stress = p.subtitleStyle.stress ? Object.fromEntries(Object.entries(p.subtitleStyle.stress).map(([k, v]) => [String(Math.round(shift(Number(k) / 1000) * 1000)), v])) : undefined;
  let shots: Shot[];
  if (p.shots.some((s) => s.start != null)) shots = p.shots.map((s) => {
    if (s.start == null) return s;
    if (s.start > t) return { ...s, start: shift(s.start) };
    // the shot on screen during the blank ends where its picture would have ended, d earlier
    const e = s.start + s.duration;
    if (e <= t) return s;
    const dur = r(Math.max(0.4, shift(e) - s.start));
    return { ...s, duration: dur, ...(s.auto && Math.abs(s.auto.duration - s.duration) < 0.05 ? { auto: { ...s.auto, duration: dur } } : {}) };
  });
  else {
    // sequential shots: the time comes out of the shots it falls in, exactly, so every later picture stays on its
    // words. A shot whose sentence is gone would be a flash: it leaves, and what is left of it goes to its neighbour.
    let acc = 0;
    const lasting = (x: Shot, dur: number): Shot => ({ ...x, duration: r(dur), ...(x.auto && Math.abs(x.auto.duration - x.duration) < 0.05 ? { auto: { ...x.auto, duration: r(dur) } } : {}) });
    const left: Shot[] = [];
    let owed = 0;
    for (const x of p.shots) {
      const s0 = acc; acc += x.duration;
      const cut = Math.max(0, Math.min(acc, t1) - Math.max(s0, t)), dur = x.duration - cut;
      if (cut > 0.001 && dur < FLASH && p.shots.length > 1) {
        const prev = left[left.length - 1];
        if (prev) left[left.length - 1] = lasting(prev, prev.duration + dur); else owed += dur;
        continue;
      }
      left.push(cut > 0.001 || owed ? lasting(x, dur + owed) : x);
      owed = 0;
    }
    shots = left.length || !p.shots.length ? left : [lasting(p.shots[0], Math.max(0.4, owed))];
  }
  return { ...p, audio, subtitles, fx, shots, ...(overlays ? { overlays } : {}), ...(musicCurve ? { musicCurve } : {}), emphasis: p.emphasis?.map(shift), subtitleStyle: stress ? { ...p.subtitleStyle, stress } : p.subtitleStyle };
}

/** the measured spans as cuts: a silence keeps a breath (more after a sentence), the rest goes whole */
function fromHeard(heard: HeardCut[], real: Word[]): Tight[] {
  const out: Tight[] = [];
  const ctx = (t: number, dir: -1 | 1) => (dir < 0 ? real.filter((w) => w.s < t).slice(-3) : real.filter((w) => w.s >= t).slice(0, 4)).map((w) => w.w).join(' ');
  for (const h of heard) {
    if (h.reason === 'silence') {
      // the silence left after the rough cut's padding (≈ 0.18 s) grows to the breath this place needs
      const last = [...real].reverse().find((w) => w.s < h.s + 0.05);
      const first = !last;
      const end = !last || SENT_END.test(last.w.trim());
      const comma = !!last && !end && /[,;:]["”’)]?$/.test(last.w.trim());
      const keep = first ? 0.12 : end ? KEEP_END : comma ? KEEP_COMMA : KEEP_IN;
      const grow = Math.max(0, (keep - 0.18) / 2);
      const t = h.s + (first ? 0 : grow), d = h.e - grow - t;
      if (d < 0.2) continue;
      const gap = h.e - h.s + 0.18;
      out.push({ t: +t.toFixed(3), d: +d.toFixed(3), kind: 'blanc', before: ctx(h.s, -1), after: ctx(h.e, 1), why: first ? `blanc de ${gap.toFixed(1)} s avant ta première phrase` : `blanc de ${gap.toFixed(1)} s ${end ? 'entre deux phrases' : 'au milieu d’une phrase'}` });
    } else {
      const rep = h.reason === 'retake';
      const x: Tight = { t: +h.s.toFixed(3), d: +(h.e - h.s).toFixed(3), kind: rep ? 'répétition' : 'hésitation', before: ctx(h.s, -1), after: ctx(h.e, 1), why: rep ? (h.label ?? 'reprise').replace(/^reprise/, 'reprise (la 2e prise est gardée)') : `hésitation : ${h.label ?? 'son tenu'}` };
      out.push(rep ? toTheSilence(x, heard, real) : x);
    }
  }
  // the stutters the rough cut leaves (« le le »): from the words
  const reps = retakePoints(real).map((r) => toTheSilence(r, heard, real)).filter((r) => !out.some((o) => o.kind !== 'blanc' && r.t < o.t + o.d && r.t + r.d > o.t));
  return mergeSpans([...out, ...reps]);
}

/** overlapping or touching spans become one (two cuts over the same time would eat the speech after them) */
export function mergeSpans(list: Tight[]): Tight[] {
  const out: Tight[] = [];
  for (const q of [...list].sort((a, b) => a.t - b.t)) {
    const last = out[out.length - 1];
    if (last && q.t <= last.t + last.d + 0.05) {
      const e = Math.max(last.t + last.d, q.t + q.d);
      const kind = last.kind === 'répétition' || q.kind === 'répétition' ? 'répétition' : last.kind === 'hésitation' || q.kind === 'hésitation' ? 'hésitation' : 'blanc';
      out[out.length - 1] = { ...last, d: +(e - last.t).toFixed(3), kind, after: q.after, why: `${last.why} + ${q.why}` };
    } else out.push({ ...q });
  }
  return out;
}

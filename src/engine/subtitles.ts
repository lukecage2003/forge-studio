// Words of the video: the script laid on the voice, timeline words, sentences and subtitle cards (used by the auto edit).
import type { Project, Subtitle, Word } from '../types';
import { segmentsOf } from './timeline';
import { alignScript } from './align';
import { isFiller, keptShare, toTimeline, type Seg } from './speech';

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
    if (/[.!?…]$/.test(w.w) || (next && next.s - w.e > 0.7) || cur.length > 24) flush();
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

import type { Project, Reaction, ReactionMoment } from '../types';
import { getImage } from './media';
import { keyToken } from './scriptIntel';
import { layoutShots, videoDuration } from './timeline';
import { uid } from '../lib/util';

/**
 * THE REACTION CHARACTER — the mascot of the comics videos on TikTok: it stands in a
 * corner for a second or two when the voice says something funny or provocative.
 * Measured frame by frame on such a video (30 fps): it comes in on the cut, a little
 * too big (about 110 %) and settles in 0.1 s, standing full length on one side, feet at
 * the bottom, about half the frame high; it sways a hair while it stays; it leaves with
 * the next cut, no animation. The picture is the user's own (a cut-out PNG): Forge
 * never makes one. No halo or glow behind it (the house style draws none).
 */

type Kind = 'familier' | 'ironie' | 'appel';
/** spoken cues, compared without accents nor « l' », « d' », « s' »… (keyToken); a phrase is the next words joined by spaces */
const CUES: [RegExp, number, Kind][] = [
  // crude or familiar: the mascot's best moments
  [/^(couilles?|bordel|putain|merde|wtf|conneries?|foutre|fout|chier|enfoire|bat les couilles|rien a foutre|importe quoi)\b/, 3, 'familier'],
  // exaggeration, irony, judgement
  [/^(carrement|litteralement|serieusement|serieux|franchement|abuse|abusee|dingue|ouf|fou|folle|ridicule|honteux|honteuse|pathetique|humilie|humiliee|humiliation|massacre|defonce|eclate|bousille|pete|mdr|lol|oups|bref|genre)\b/, 2, 'ironie'],
  [/^(literally|seriously|insane|ridiculous|bro|lmao|damn|hell|no way|what the)\b/, 2, 'ironie'],
  // talking to the viewer: the « arms crossed » pose when there is one
  [/^(commentaires?|dites-le|dites-moi|dites le|dites moi|abonnez|abonne|abonnement|comment below|let me know|subscribe)\b/, 3, 'appel'],
];
const WHY: Record<Kind, string> = { familier: 'mot familier', ironie: 'exagération ou ironie', appel: 'appel aux spectateurs' };

/** pure: the moments where the character reacts, from the subtitles' words and the cuts; the user's own moments stay */
export function planReactions(p: Project): ReactionMoment[] {
  const r = p.reaction;
  const own = (r?.moments ?? []).filter((m) => !m.auto);
  if (!r?.poses.length) return own;
  const total = videoDuration(p);
  const cuts = layoutShots(p).map((ts) => ts.start).filter((x) => x > 0.05);
  type Cand = { t: number; score: number; kind: Kind; word: string };
  const cands: Cand[] = [];
  for (const sub of p.subtitles) {
    const ws = sub.words.length ? sub.words : sub.text.split(/\s+/).map((w, i, a) => ({ w, s: sub.s + ((sub.e - sub.s) * i) / a.length, e: sub.e }));
    const tok = ws.map((w) => keyToken(w.w));
    ws.forEach((w, i) => {
      const phrase = tok.slice(i, i + 4).join(' ');
      const hit = CUES.find(([re]) => re.test(phrase));
      if (!hit) return;
      // the words of the cue as they were said (« bat les couilles », not « bat »)
      const n = (phrase.match(hit[0])?.[0] ?? '').split(' ').length;
      const bang = /[!?]!|!$/.test(w.w) || /!/.test(ws[i + 1]?.w ?? '') ? 1 : 0;
      cands.push({ t: w.s, score: hit[1] + bang, kind: hit[2], word: ws.slice(i, i + n).map((x) => x.w).join(' ').replace(/[^\p{L}\p{N}'’ -]/gu, '') });
    });
  }
  // the strongest first, then by time; never in the first two seconds (the hook stays clean),
  // one every 8 s at most and about one per 12 s of video, so it stays a surprise
  cands.sort((a, b) => b.score - a.score || a.t - b.t);
  const max = Math.max(1, Math.round(total / 12));
  const busy = (t: number) => own.some((m) => t > m.start - 8 && t < m.start + m.duration + 8);
  const picked: Cand[] = [];
  for (const c of cands) {
    if (picked.length >= max) break;
    if (c.t < 2 || c.t > total - 0.6) continue;
    if (picked.some((x) => Math.abs(x.t - c.t) < 8) || busy(c.t)) continue;
    picked.push(c);
  }
  const armsPose = r.poses.length > 1 ? Math.max(1, r.poses.findIndex((x, i) => i > 0 && /bras|crois|comment|fin|appel/i.test(x.label))) : 0;
  const auto = picked.sort((a, b) => a.t - b.t).map((c): ReactionMoment => {
    // it comes in on the cut when one is close (as measured), else just before the word
    const cut = cuts.find((x) => x >= c.t - 0.9 && x <= c.t + 0.25);
    const start = +Math.max(0, cut ?? c.t - 0.05).toFixed(3);
    // and leaves with the next cut when it comes in time, else after 1.7 s
    const next = cuts.find((x) => x >= start + 1.1 && x <= start + 2.6);
    const end = Math.min(total, next ?? start + 1.7);
    return { id: uid('rx_'), start, duration: +(end - start).toFixed(3), pose: c.kind === 'appel' ? armsPose : 0, auto: true, why: `« ${c.word} » : ${WHY[c.kind]}` };
  });
  return [...own, ...auto].sort((a, b) => a.start - b.start);
}

/** the moment on screen at t */
export function reactionAt(r: Reaction | undefined, t: number): ReactionMoment | undefined {
  if (!r?.poses.length) return undefined;
  return r.moments.find((m) => t >= m.start && t < m.start + m.duration);
}

/** pure: where the character stands at `local` seconds into its moment (pixels; anchor = feet) */
export function reactionBox(aspect: number, W: number, H: number, r: Pick<Reaction, 'side' | 'size'>, local: number) {
  let h = H * Math.min(0.8, Math.max(0.3, r.size || 0.5));
  let w = h * aspect;
  // never more than 45 % of the width (a wide picture is made smaller, not cut)
  if (w > W * 0.45) { w = W * 0.45; h = w / aspect; }
  const cx = r.side === 'left' ? Math.max(w / 2 + W * 0.02, W * 0.22) : Math.min(W - w / 2 - W * 0.02, W * 0.78);
  const feet = H * 0.995;
  // in: 110 % to 100 % in 0.1 s (no fade); then a slow sway, under 1.5 degrees
  const k = Math.min(1, Math.max(0, local / 0.1));
  const scale = 1.1 - 0.1 * (1 - Math.pow(1 - k, 3));
  const angle = (1.2 * Math.PI / 180) * Math.sin(2 * Math.PI * 0.8 * Math.max(0, local - 0.1));
  return { cx, feet, w, h, scale, angle };
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** draw the character if one of its moments is on at t */
export function drawReaction(ctx: Ctx, p: Project, t: number, W: number, H: number) {
  const m = reactionAt(p.reaction, t);
  if (!m) return;
  const r = p.reaction!;
  const pose = r.poses[m.pose ?? 0] ?? r.poses[0];
  const a = getImage(pose.mediaId);
  if (!a) return;
  const b = reactionBox(a.width / Math.max(1, a.height), W, H, r, t - m.start);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(b.cx, b.feet);
  ctx.rotate(b.angle);
  ctx.scale(b.scale, b.scale);
  ctx.drawImage(a.img, -b.w / 2, -b.h, b.w, b.h);
  ctx.restore();
}

/** the subtitles step aside while the character is on screen (towards the free side), in pixels */
export function subtitleShift(p: Project, t: number, W: number): number {
  return reactionAt(p.reaction, t) ? (p.reaction!.side === 'left' ? 1 : -1) * W * 0.12 : 0;
}

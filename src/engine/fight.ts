/**
 * THE LIFE BARS — a fight told like a fighting game: two names, two bars that go down at each blow the voice tells.
 * Who is hit is read in the sentence (« A frappe B », « B est touché par A »); when it does not say, both lose a little
 * and nothing is invented. Laid on the shots by the plan or by hand, drawn over the picture (engine/spectacle).
 */
import type { Project, Shot } from '../types';
import { heroesSaid, type Heard } from './heroes';
import type { Said } from './moments';
import type { TimedShot } from './timeline';

/** what one shot shows of the fight: the life left before and after its blow (0..1), when it lands (s in the shot) */
export interface Bars { names: [string, string]; left: [number, number]; right: [number, number]; at?: number; /** they come in on this shot, or leave at its end */ first?: true; last?: true; own?: true }

const plain = (t: string) => ` ${t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/[’']/g, ' ').replace(/[^a-z0-9? ]+/g, ' ').replace(/\s+/g, ' ')} `;
const BLOW = / (frapp\w*|cogn\w*|coups?|poings?|attaqu\w*|ripost\w*|ecras\w*|projett?\w*|encaiss\w*|tabass\w*|assomm\w*|bless\w*|touch(e|es|ent|er|ee?s?)|transperc\w*|poignard\w*|etrangl\w*|envoie|balance\w*|jette\w*|foudroi\w*|massacr\w*|hits?|punch\w*|strikes?|struck|slams?|kicks?|smash\w*|stabs?|blasts?|crush\w*|wounds?|wounded) /;
const PASSIVE = / ((est|etait|sont|se fait|is|was|gets?) (\w+ )?(frapp\w*|cogn\w*|projet\w*|ecras\w*|assomm\w*|bless\w*|touch\w*|transperc\w*|tabass\w*|battu\w*|vaincu\w*|foudroy\w*|hit|punched|struck|slammed|kicked|wounded|crushed|beaten|defeated)|se prend|encaiss\w*|recoit|subit|takes? (a|the) (hit|blow|punch)) /;
const FALLS = / (meurt|meurent|mort|vaincu\w*|battu\w*|k ?o|s effondr\w*|s ecroul\w*|perd|perdu|tombe|dies|dead|defeated|beaten|loses?|lost|collaps\w*|falls?) /, WINS = / (gagne\w*|remport\w*|triomph\w*|l emport\w*|tue|acheve\w*|elimin\w*|bat|wins?|won|kills?|finishes|beats?|defeats?) /;
const r2 = (v: number) => Math.round(v * 100) / 100;

/** who takes the blow of a sentence: 0, 1, or null when it does not say */
export function hitIn(words: Said[], heard: Heard[], names: [string, string]): 0 | 1 | null {
  const verb = words.findIndex((w) => { const q = plain(w.w); return BLOW.test(q) || WINS.test(q) || FALLS.test(q); });
  if (verb < 0) return null;
  const at = words[verb].s, before = heard.filter((h) => h.s < at).pop(), after = heard.find((h) => h.s >= at), id = (h?: Heard) => (h ? (h.name === names[0] ? 0 : 1) : null) as 0 | 1 | null;
  // what the first verb says of the one before it: « Nova s'effondre, Atlas gagne » is about Nova
  const first = plain(words[verb].w), flip = (v: 0 | 1 | null) => (v === null ? null : ((1 - v) as 0 | 1)), loses = PASSIVE.test(plain(words.slice(0, verb + 1).map((w) => w.w).join(' '))) || (!BLOW.test(first) && !WINS.test(first));
  if (before && after && before.name !== after.name) return loses ? id(before) : id(after);
  return loses ? id(before ?? after) : before ? flip(id(before)) : after ? id(after) : null;
}

interface Run { from: number; to: number; names: [string, string] }
/** the shots with their life bars; `only`: the fight around this shot, by hand (null: no fight is told there) */
export function planFights(p: Project, timed: TimedShot[], said: Said[], shots: Shot[] = p.shots, only?: string): Shot[] | null {
  const clean = shots.map((s): Shot => { if (!s.stage?.bars || (s.stage.bars.own && !only)) return s; const { bars: _b, ...stage } = s.stage; return { ...s, stage }; });
  const heard = heroesSaid(p, said), T = timed.length;
  if (!T || new Set(heard.map((h) => h.name)).size < 2) return only ? null : clean;
  let w = 0;
  const words = timed.map((t) => { while (w < said.length && said[w].s < t.start - 0.06) w++; const from = w; let e = w; while (e < said.length && said[e].s < t.end - 0.06) e++; return said.slice(from, e); });
  const who = timed.map((t) => heard.filter((h) => h.s >= t.start - 0.06 && h.s < t.end - 0.06)), blow = words.map((l) => { const x = plain(l.map((q) => q.w).join(' ')); return BLOW.test(x) || (/ (duel|combat\w*|affront\w*|se bat\w*|fight\w*|battle) /.test(x) && FALLS.test(x)); });
  const runs: Run[] = [];
  for (let i = 0; i < T; i++) {
    if (!blow[i]) continue;
    let to = i; for (let k = i + 1; k < T && k <= to + 2 && timed[k].start - timed[to].end < 5; k++) if (blow[k]) to = k;
    // who fights: the two most named from just before to just after
    const near = heard.filter((h) => h.s >= timed[i].start - 6 && h.s < timed[to].end + 1.5), count = new Map<string, number>(); near.forEach((h) => count.set(h.name, (count.get(h.name) ?? 0) + 1));
    const names = [...count].sort((a, b) => b[1] - a[1]).slice(0, 2).map((q) => q[0]), hits = blow.slice(i, to + 1).filter(Boolean).length;
    if (names.length === 2 && (only ? timed.slice(i, to + 1).some((t) => t.shot.id === only) : hits >= 2 && to - i >= 2 && timed[to].end - timed[i].start <= 40)) {
      // the first one named is on the left
      const [a, b] = near.find((h) => names.includes(h.name))!.name === names[0] ? names : [names[1], names[0]];
      runs.push({ from: i, to, names: [a, b] });
    }
    i = to;
  }
  if (only && !runs.length) return null;
  let last = -99;
  for (const r of runs) {
    if (!only && timed[r.from].start - last < 45) continue;
    // a shot of another nature in the middle would lose them: the fight is shown whole or not at all
    if (!clean.slice(r.from, r.to + 1).every((s) => !!s.pageId && !!s.stage?.plain && !s.diagram && !s.stage.bars?.own)) { if (only) return null; continue; }
    last = timed[r.to].end;
    const life: [number, number] = [1, 1], text = (k: number) => plain(words[k].map((q) => q.w).join(' '));
    for (let k = r.from; k <= r.to; k++) {
      const was: [number, number] = [...life], who2 = blow[k] ? hitIn(words[k], who[k].filter((h) => r.names.includes(h.name)), r.names) : null, end = k === r.to && (FALLS.test(text(k)) || WINS.test(text(k)));
      if (blow[k]) { if (who2 === null) { life[0] = Math.max(0.12, life[0] - 0.07); life[1] = Math.max(0.12, life[1] - 0.07); } else life[who2] = end ? 0 : Math.max(0.1, life[who2] - (shots[k].sfx === 'impact' ? 0.3 : 0.2)); }
      const verb = words[k].find((q) => { const x = plain(q.w); return BLOW.test(x) || WINS.test(x) || FALLS.test(x); });
      const bars: Bars = { names: r.names, left: [r2(was[0]), r2(life[0])], right: [r2(was[1]), r2(life[1])], ...(verb ? { at: r2(Math.max(0.05, verb.s - timed[k].start)) } : {}), ...(k === r.from ? { first: true as const } : {}), ...(k === r.to ? { last: true as const } : {}), ...(only ? { own: true as const } : {}) };
      const s = clean[k], t = who2 === null ? 'barres de vie : le combat' : `barres de vie : ${r.names[who2]} prend le coup`;
      clean[k] = { ...s, stage: { ...s.stage!, bars }, ...(only ? {} : { why: s.why && !s.why.includes('barres de vie') ? `${s.why} · ${t}` : s.why ?? t }) };
    }
  }
  return clean;
}
/** the bars around a shot taken away */
export function withoutBars(p: Project, id: string): Project {
  const n = p.shots.findIndex((s) => s.id === id); if (n < 0) return p;
  let a = n, b = n; while (a > 0 && p.shots[a].stage?.bars && !p.shots[a].stage!.bars!.first) a--; while (b < p.shots.length - 1 && p.shots[b].stage?.bars && !p.shots[b].stage!.bars!.last) b++;
  return { ...p, shots: p.shots.map((s, i) => { if (i < a || i > b || !s.stage?.bars) return s; const { bars: _b, ...stage } = s.stage; return { ...s, stage }; }) };
}

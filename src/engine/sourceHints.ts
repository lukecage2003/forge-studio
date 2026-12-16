import type { Project, Shot } from '../types';
import type { StoryPlan } from './story';

/**
 * SOURCE HINTS — a script from the Encyclopédie Comics says, for each passage, which page of which issue proves
 * it. The matcher guesses from words; here the page is known. For every sentence that belongs to a cued passage,
 * the picture is taken from that page (the panel the matcher preferred if it is on it, else the panels of the
 * page in reading order, one after the other). Pure module, applied after `planStory`.
 */
/** screen: 2 to 5 words shown on the picture while the passage starts (optional) */
export interface ScriptCue { text: string; page: string; screen?: string }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const words = (s: string) => new Set(norm(s).split(' ').filter((w) => w.length > 2));

/** the cue a sentence comes from: contained in it, or sharing most of its words */
export function cueOf(sentence: string, cues: ScriptCue[]): ScriptCue | null {
  const n = norm(sentence);
  if (!n) return null;
  let best: ScriptCue | null = null, bestScore = 0;
  for (const c of cues) {
    const cn = norm(c.text);
    if (cn.includes(n) || (n.length > 20 && n.includes(cn))) return c;
    const a = words(sentence), b = words(c.text);
    if (!a.size) continue;
    const shared = [...a].filter((w) => b.has(w)).length / a.size;
    if (shared > bestScore) { bestScore = shared; best = c; }
  }
  return bestScore >= 0.7 ? best : null;
}

export function applySourceHints(plan: StoryPlan, p: Project, panels: Shot[], sentences: { text: string }[]): StoryPlan {
  const cues = p.scriptCues ?? [];
  if (!cues.length) return plan;
  const pageByName = new Map(p.pages.map((pg) => [pg.name.replace(/\.jpe?g$/i, ''), pg.id]));
  const onPage = (pageId: string) => panels.filter((s) => s.pageId === pageId);
  const used = new Map<string, number>(); // next panel to use on each page, so a passage moves through its page
  const assign = plan.assign.map((a) => ({ ...a }));
  for (let i = 0; i < sentences.length; i++) {
    const cue = cueOf(sentences[i].text, cues);
    const pageId = cue ? pageByName.get(cue.page.replace(/\.jpe?g$/i, '')) : undefined;
    if (!pageId) continue;
    const list = onPage(pageId);
    if (!list.length) continue;
    let a = assign.find((x) => x.sentence === i);
    if (!a) { a = { sentence: i, shotId: null, conf: 0, alts: [], more: [] }; assign.push(a); }
    const current = list.find((s) => s.id === a!.shotId) ?? list.find((s) => a!.alts.includes(s.id));
    const k = used.get(pageId) ?? 0;
    const pick = current ?? list[k % list.length];
    if (!current) used.set(pageId, k + 1);
    if (a.shotId && a.shotId !== pick.id && !a.alts.includes(a.shotId)) a.alts = [a.shotId, ...a.alts];
    a.shotId = pick.id;
    a.conf = Math.max(a.conf, 0.9); // the page is the proof the script cites: certain
    a.alts = a.alts.filter((x) => x !== pick.id);
  }
  return { ...plan, assign: assign.sort((x, y) => x.sentence - y.sentence) };
}

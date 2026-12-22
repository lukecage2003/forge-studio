import { PLACE_FR } from '../engine/overlays';
import { LAYOUT_FR } from '../engine/brain';
import { TRANSITION } from '../engine/effects';
import { addFx, addOverlay, addTitleCard, acceptSuggestion } from '../actions';
import { addManualCut } from '../rush';
import { getState, setUI, update, updateTogether } from '../store';
import { layoutShots, videoDuration } from '../engine/timeline';
import { setVoiceSpeed } from './voiceSpeed';
import { aiAssistant, type Proposal } from '../ai/tasks';
import { brain, lost, matchCommands, type CatalogEntry, type Fix, type Found } from '../ai/brain';
import { plan } from '../ai/orchestrator';
import { INFO } from '../ai/providers';
import { readiness } from '../engine/readiness';
import { parsePrecise, splitRequest } from '../engine/precise';
import { commands } from './commands';
import { noteVerdict } from './verdicts';
import type { Transition } from '../types';

/**
 * THE CONVERSATION with the assistant. An exact request and everything Forge
 * can read in the project are answered here, at once and for free (ai/brain);
 * the rest goes to the AI the user turned on, with the last exchanges. Every
 * change stays a proposal until the user applies it, or answers « oui ».
 */
const MOTION_FR: Record<string, string> = { 'zoom-in': 'zoom avant', 'zoom-out': 'zoom arrière', 'pan-left': 'vers la gauche', 'pan-right': 'vers la droite', 'pan-up': 'vers le haut', 'pan-down': 'vers le bas', static: 'fixe', read: 'lecture des bulles', tour: 'exploration' };

/** what a proposal changes, said plainly */
export function describe(p: Proposal): string {
  const shot = 'shotId' in p ? getState().project.shots.find((s) => s.id === p.shotId) : null;
  const where = shot ? `le plan ${getState().project.shots.indexOf(shot) + 1}` : '';
  switch (p.type) {
    case 'shot.duration': return `Mettre ${where} à ${p.seconds.toFixed(1)} s (au lieu de ${shot?.duration.toFixed(1)} s)`;
    case 'shot.transition': return `Transition ${where.replace(/^le /, 'du ')} : ${TRANSITION[p.transition as Transition]?.label ?? p.transition}`;
    case 'title.add': return `Mot-clé « ${p.text} » à ${p.at.toFixed(1)} s`;
    case 'visual.suggest': return `${p.kind === 'chronologie' ? 'Frise' : p.kind === 'reseau' ? 'Carte des relations' : p.kind === 'versus' ? 'Duel' : p.kind === 'echelle' ? 'Échelle' : 'Citation'} « ${p.title} » à ${p.at.toFixed(1)} s (${p.items.map((i) => i.label).join(', ')})`;
    case 'rush.cut': return `Couper le rush de ${p.s.toFixed(2)} à ${p.e.toFixed(2)} s`;
    case 'note': return p.text;
    case 'command': return commands().find((c) => c.id === p.id)?.label ?? p.id;
    case 'shot.delete': return `Supprimer ${where}`;
    case 'shot.layout': return `${where} en ${LAYOUT_FR[p.layout].toLowerCase()}`;
    case 'shot.motion': return `Mouvement ${where.replace(/^le /, 'du ')} : ${MOTION_FR[p.motion] ?? p.motion}`;
    case 'subtitle.replace': return `Sous-titres : « ${p.from} » → « ${p.to} » (${p.count} fois)`;
    case 'music.volume': return `Musique ${p.factor > 1 ? 'plus forte' : 'moins forte'} (×${p.factor})`;
    case 'voice.speed': return p.speed === 1 ? 'Voix à sa vitesse d’origine' : `Voix à ×${p.speed.toLocaleString('fr-FR')}, même timbre`;
    case 'subs.size': return `Sous-titres ${p.factor > 1 ? 'plus gros' : 'plus petits'} (×${p.factor})`;
    case 'overlay.add': return `Calque ${PLACE_FR[p.place].toLowerCase()} à ${p.at.toFixed(1)} s pendant ${p.duration.toFixed(1)} s`;
  }
}

/** apply one accepted proposal (each one is a single undo step) */
export function applyProposal(p: Proposal) {
  switch (p.type) {
    case 'shot.duration': update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === p.shotId ? { ...s, duration: p.seconds, transitionDur: Math.min(s.transitionDur, p.seconds * 0.45) } : s)) })); break;
    case 'shot.transition': update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === p.shotId ? { ...s, transition: p.transition as Transition, transitionDur: p.transition === 'cut' ? 0 : Math.max(s.transitionDur, 0.4), tp: undefined } : s)) })); break;
    case 'title.add': if (getState().project.aroll) addFx('callout', { start: p.at, duration: 1.4, text: p.text.toUpperCase() }); else { setUI({ playhead: p.at }); addTitleCard(p.text.toUpperCase()); } break;
    case 'visual.suggest': acceptSuggestion({ id: 'as' + Date.now(), kind: p.kind as 'chronologie', passages: [], title: p.title, detail: p.raison ?? '', items: p.items, at: p.at }); break;
    case 'rush.cut': addManualCut(p.s, p.e, 'assistant'); break;
    case 'note': break;
    case 'command': commands().find((c) => c.id === p.id)?.run(); break;
    case 'shot.delete': update((x) => ({ ...x, shots: x.shots.filter((s) => s.id !== p.shotId) })); break;
    case 'shot.layout': update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === p.shotId ? { ...s, layout: p.layout } : s)) })); break;
    case 'shot.motion': update((x) => ({ ...x, shots: x.shots.map((s) => (s.id === p.shotId ? { ...s, motion: p.motion, path: undefined } : s)) })); break;
    case 'subtitle.replace': update((x) => ({ ...x, subtitles: x.subtitles.map((s) => ({ ...s, text: s.text.split(p.from).join(p.to), words: s.words.map((w) => ({ ...w, w: w.w.split(p.from).join(p.to) })) })) })); break;
    case 'music.volume': update((x) => ({ ...x, audio: x.audio.map((a) => (a.kind === 'music' ? { ...a, volume: Math.min(1.5, Math.max(0.05, a.volume * p.factor)) } : a)) })); break;
    case 'voice.speed': void setVoiceSpeed(p.speed); break;
    case 'subs.size': update((x) => ({ ...x, subtitleStyle: { ...x.subtitleStyle, size: Math.min(2, Math.max(0.5, (x.subtitleStyle.size ?? 1) * p.factor)) } })); break;
    case 'overlay.add': addOverlay({ kind: 'panel', pageId: p.pageId, rect: p.rect }, { start: p.at, duration: p.duration, place: p.place, enter: p.place === 'pip' ? 'pop' : 'slide', fade: 0.35 }); break;
  }
}


export interface ChatMsg {
  id: number; from: 'user' | 'forge'; text: string;
  proposals: Proposal[]; fixes: Fix[]; found: Found[];
  /** what was applied or refused, by « p0 », « f1 »… */
  done: Record<string, 'ok' | 'no'>;
  by?: string; sent?: string;
}

let n = 0;
export const message = (from: ChatMsg['from'], text: string, extra: Partial<ChatMsg> = {}): ChatMsg => ({ id: ++n, from, text, proposals: [], fixes: [], found: [], done: {}, ...extra });

/** commands usable now (the conversation never offers itself) */
export const catalog = (): CatalogEntry[] => commands().filter((c) => c.id !== 'ai-assist' && (!c.when || c.when())).map(({ id, label, group }) => ({ id, label, group }));
/** is an AI model turned on for the conversation, beyond Forge's own reading? */
export const aiReady = () => plan({ kind: 'assistant', needs: ['text', 'json'], data: ['texte'] }).some((x) => !x.skip && x.provider !== 'local');

/** where a proposal acts, to show it before it is applied (seconds, or nothing for the whole video) */
export function placeOf(p: Proposal): number | undefined {
  if ('at' in p) return p.at;
  if ('shotId' in p) { const t = layoutShots(getState().project).find((x) => x.shot.id === p.shotId); return t && t.start + Math.min(0.3, t.shot.duration / 3); }
  if (p.type === 'subtitle.replace') return getState().project.subtitles.find((l) => l.text.includes(p.from))?.s;
  return undefined;
}

/** what the changes did to the video: its length, and any problem that was not there before */
export function checkAfter(before: import('../types').Project): string {
  const now = getState().project, was = new Set(readiness(before).filter((c) => c.level !== 'ok').map((c) => c.text.replace(/[\d.,:]+/g, '#')));
  const fresh = readiness(now).filter((c) => c.level !== 'ok' && !was.has(c.text.replace(/[\d.,:]+/g, '#')));
  const s = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const a = videoDuration(before), b = videoDuration(now);
  return `${Math.abs(a - b) > 0.05 ? `La vidéo passe de ${s(a)} à ${s(b)} s. ` : ''}${fresh.length ? `À vérifier : ${fresh.slice(0, 3).map((c) => c.text.replace(/\.$/, '')).join(' ; ')}.` : 'Contrôle fait : aucun nouveau problème.'}`;
}

/** apply everything still waiting in a message, as ONE undo step; commands that open a window are left to the user */
export function applyAll(m: ChatMsg): { done: ChatMsg['done']; count: number; check: string } {
  const before = getState().project;
  let r = { done: m.done, count: 0 };
  updateTogether(() => { r = applyEach(m); });
  return { ...r, check: r.count && getState().project !== before ? checkAfter(before) : '' };
}

function applyEach(m: ChatMsg): { done: ChatMsg['done']; count: number } {
  const done = { ...m.done };
  let count = 0;
  m.proposals.forEach((p, i) => { if (!done['p' + i] && p.type !== 'note' && p.type !== 'command') { noteVerdict(getState().project, p, true); applyProposal(p); done['p' + i] = 'ok'; count++; } });
  m.fixes.forEach((f, i) => { if (!done['f' + i]) { update(f.apply); done['f' + i] = 'ok'; count++; } });
  // a single tool offered: « oui » opens it
  const cmds = m.proposals.map((p, i) => ({ p, i })).filter((x) => x.p.type === 'command' && !done['p' + x.i]);
  if (!count && cmds.length === 1) { applyProposal(cmds[0].p); done['p' + cmds[0].i] = 'ok'; count++; }
  return { done, count };
}

const cmdProposals = (ids: string[] = [], list: CatalogEntry[]): Proposal[] => ids.filter((id) => list.some((c) => c.id === id)).map((id) => ({ type: 'command', id }));

/** the answer to one request, given the conversation so far */
export async function reply(text: string, history: ChatMsg[]): Promise<{ msg: ChatMsg; last?: { id: number; done: ChatMsg['done'] } }> {
  const p = getState().project, list = catalog();
  const sel = getState().ui.selection, selected = sel?.kind === 'shot' ? sel.id : null;
  const by = 'Forge, sans IA';
  const overlays = /calque|superpos|incrust/i.test(text);
  const b = overlays || parsePrecise(text, p, selected)?.length ? null : brain(text, p, list);
  if (b?.applyLast) {
    const last = [...history].reverse().find((m) => m.from === 'forge' && (m.proposals.some((x, i) => x.type !== 'note' && !m.done['p' + i]) || m.fixes.some((_, i) => !m.done['f' + i])));
    const r = last && applyAll(last);
    if (last && r?.count) return { msg: message('forge', r.count > 1 ? `C’est fait : ${r.count} changements appliqués. ${r.check} Ctrl+Z annule le tout.` : `C’est fait. ${r.check}`.trim(), { by }), last: { id: last.id, done: r.done } };
    // nothing waiting: with an AI, « oui » may answer its question
    if (!aiReady()) return { msg: message('forge', 'Il n’y a rien en attente à appliquer. Que veux-tu changer ?', { by }) };
  } else if (b) return { msg: message('forge', b.text, { by, proposals: cmdProposals(b.commands, list), fixes: b.fixes ?? [], found: b.found ?? [] }) };
  // several requests in one message: what is exact becomes a change, what names a tool offers it, the rest is said
  const parts = splitRequest(text);
  if (!overlays && parts.length > 1) {
    const exact = parsePrecise(text, p, selected) ?? [];
    const alone = parts.filter((x) => !parsePrecise(`${x} plan 1`, p, selected)?.length);
    const tools = alone.map((x) => ({ x, id: matchCommands(x, list)[0] }));
    const known = tools.filter((q) => (q.id?.score ?? 0) >= 0.6), unknown = tools.filter((q) => (q.id?.score ?? 0) < 0.6);
    if (exact.length + known.length > 1 && !(unknown.length && aiReady())) return { msg: message('forge',
      `Voici le plan, en ${exact.length + known.length} étapes.${unknown.length ? ` Je n’ai pas compris : ${unknown.map((q) => `« ${q.x.trim()} »`).join(', ')}.` : ''}`,
      { by, proposals: [...exact, ...cmdProposals([...new Set(known.map((q) => q.id.id))], list)] }) };
  }
  const near = matchCommands(text, list).slice(0, 12).map((x) => list.find((c) => c.id === x.id)!);
  const r = await aiAssistant(text, p, selected, {
    history: history.map((m) => ({ from: m.from, text: m.text })),
    problems: readiness(p).filter((c) => c.level !== 'ok').slice(0, 8).map((c) => c.text),
    commands: near,
  });
  const local = r.via.provider === 'local';
  // Forge alone and only its « here is what I understand » note: say it properly
  if (local && !overlays && r.via.model !== 'forge-precise' && !r.proposals.some((x) => x.type !== 'note') && !/accroche|intro|sous-titre|début/i.test(text)) {
    const l = lost(text, list);
    return { msg: message('forge', l.text, { by, proposals: cmdProposals(l.commands, list) }) };
  }
  return { msg: message('forge', r.resume || `${r.proposals.length} proposition${r.proposals.length > 1 ? 's' : ''}`, {
    proposals: r.proposals, by: local ? by : `${INFO[r.via.provider].label} · ${r.via.model}`,
    sent: local ? undefined : `Envoyé à l’IA : ta demande, ${r.context.kept.join(', ') || 'durée et format'} (${r.context.chars.toLocaleString('fr-FR')} caractères)${history.length ? ' et le début de la conversation' : ''}.`,
  }) };
}

/**
 * WHAT CLAUDE CAN DO IN FORGE — the other end of claude/tools.mjs: each tool is answered here with words and pictures.
 * Claude looks at the pages and chooses; Forge edits. Every change goes through the project like the user's own
 * (undoable), and what the user corrected by hand always wins (engine/directed, engine/corrections).
 */
import { amend, getState, redo, undo, update } from '../store';
import { directEdit, directState, missing, cleanVoice, STEPS } from '../lib/direct';
import { CLAUDE, panelsOf, timesSaid, withDirected, type CamMove, type Directed, type Show } from '../engine/directed';
import { overlap, panelOf, plain } from '../engine/corrections';
import { storySentences, type Sentence } from '../engine/narration';
import { isBreaking, MOMENT_FR, type Air, type Breaking, type Edge, type MomentKind, type Place } from '../engine/moments';
import { MIX_FR, type MixKind } from '../engine/mix';
import { withFight, withMomentAt, withPanel, withStyle } from '../engine/staging';
import { videoDuration } from '../engine/timeline';
import { PAGE_KINDS, type PageKind, type Project, type Rect, type Shot } from '../types';

type Part = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string };
export interface Answer { content: Part[]; isError?: boolean; /** still at work: the extension asks again before it answers Claude */ encore?: boolean }
type Args = Record<string, unknown>;
const say = (text: string, isError = false): Answer => ({ content: [{ type: 'text', text }], ...(isError ? { isError: true } : {}) });
/** the tools that only look: several at a time */
export const LOOKS = new Set(['forge_etat', 'forge_voir_pages', 'forge_voir_montage']);
/** what Claude's app takes in one answer (its limit is one million characters, pictures included) */
const ROOM = 900_000;

const MOVES: Record<string, CamMove> = { glisser: 'travel', approcher: 'push', reculer: 'open', descendre: 'tilt', tenir: 'card' };
const MOVE_FR: Record<string, string> = { travel: 'glisse', push: 'approche', open: 'recule', tilt: 'glisse', page: 'recule', card: 'tenu' };
const STYLES: string[] = Object.keys(MIX_FR);
const EDGES = ['casse', 'tremble', 'doux'], AIRS = ['pluie', 'neige', 'braises'], PLACES = ['grotte', 'radio'];
const kindOf = (k?: PageKind) => (k ? PAGE_KINDS[k].label.toLowerCase() : 'hors récit');
const strong = (s: Shot) => { const k = s.stage?.moment?.kind ?? (isBreaking(s.transition) ? s.transition : null); return k ? MOMENT_FR[k].toLowerCase() : ''; };
const sec = (t: number) => t.toFixed(1).replace('.', ',');

/* ---------------------------------------------------------------- names */
interface Named { name: string; page: number; pageId: string; rect: Rect; text: string }
/** every panel of the comic with the name Claude uses: P3.2 = page 3, panel 2, pages counted as they are in the list */
export function namedPanels(p: Project): Named[] {
  return p.pages.flatMap((g, i) => {
    const list = panelsOf(p, g.id), all = list.length ? list : [{ x: 0, y: 0, w: g.width, h: g.height }];
    return all.map((rect, k) => ({ name: `P${i + 1}.${k + 1}`, page: i + 1, pageId: g.id, rect, text: p.shots.find((s) => s.pageId === g.id && s.text && overlap(panelOf(s), rect) >= 0.7)?.text?.replace(/\s+/g, ' ').trim() ?? '' }));
  });
}
const nameOf = (list: Named[], pageId: string | null | undefined, r: Rect) => { const b = list.filter((n) => n.pageId === pageId).map((n) => ({ n, v: overlap(n.rect, r) })).sort((a, c) => c.v - a.v)[0]; return b && b.v >= 0.4 ? b.n.name : '?'; };
const find = (list: Named[], name: unknown) => { const m = /^\s*P?\s*(\d+)[.\-_](\d+)\s*$/i.exec(String(name)); return m ? list.find((n) => n.name === `P${+m[1]}.${+m[2]}`) : undefined; };

/** the sentences as the edit will count them: on the voice without its repetitions */
let heard: { of: unknown; script: unknown; list: Sentence[] } | null = null;
async function sentencesOf(p: Project): Promise<Sentence[]> {
  if (heard?.of === p.audio && heard.script === p.script) return heard.list;
  const list = storySentences({ ...p, audio: (await cleanVoice(p)).audio });
  heard = { of: p.audio, script: p.script, list };
  return list;
}
const chosenFor = (p: Project, list: Sentence[]) => { const n = timesSaid(list.map((s) => s.text)); return list.map((s, i) => p.directed?.find((d) => (d.n ?? 0) === n[i] && plain(d.said) === plain(s.text))); };
const edited = (p: Project) => p.shots.some((s) => s.auto && s.match);

/* ---------------------------------------------------------------- where the video is */
async function state(): Promise<Answer> {
  const p = getState().project, d = directState(), m = missing(), out: string[] = [];
  if (!p.pages.length && !p.audio.length && !p.shots.length) return say('Forge est ouvert et vide. Demande à la personne de déposer dans Forge sa voix (fichier audio) et les pages de son comics (PDF, CBZ, CBR ou images), puis rappelle forge_etat.');
  out.push(`Projet « ${p.name} » · format ${p.format}${edited(p) ? ` · montage fait : ${p.shots.length} plans, ${sec(videoDuration(p))} s` : ''}`);
  if (m.voice) out.push('IL MANQUE LA VOIX : la personne doit déposer son fichier audio dans Forge.');
  if (m.pages) out.push('IL MANQUE LES PAGES : la personne doit déposer son comics (PDF, CBZ, CBR ou images) dans Forge.');
  if (d.running) return { ...say(`${out.join('\n')}\nTRAVAIL EN COURS : ${STEPS.find((s) => s.id === d.step)?.label ?? ''}${d.detail ? ` — ${d.detail}` : ''}\nRappelle forge_etat avec « attendre » jusqu’à la fin.`), encore: !d.waitPages };
  if (d.error) out.push(`LE DERNIER TRAVAIL S’EST ARRÊTÉ : ${d.error}`);
  if (m.voice || m.pages) return say(out.join('\n'));
  const spoken = !p.audio.some((a) => a.kind === 'voice' && !a.words?.length) || !!p.script?.trim();
  if (!spoken || p.pages.some((g) => g.analysing)) return say(`${out.join('\n')}\nLA VOIX N’EST PAS ENCORE TRANSCRITE OU LES PAGES PAS ENCORE LUES : appelle forge_preparer.`);
  const panels = namedPanels(p), list = await sentencesOf(p), done = chosenFor(p, list);
  out.push(`\nPAGES (${p.pages.length}) :`);
  p.pages.forEach((g, i) => { const n = panels.filter((x) => x.page === i + 1).length; out.push(`${i + 1}. ${n} case${n > 1 ? 's' : ''}${g.kind && g.kind !== 'story' ? ` · ${PAGE_KINDS[g.kind].label.toLowerCase()}` : ''}${g.skip ? ' · ÉCARTÉE du montage' : ''}`); });
  out.push(`\nPHRASES (${list.length}) : numéro · début · durée · texte → case choisie`);
  list.forEach((s, i) => { const c = done[i]; out.push(`${i + 1} · ${sec(s.s)} s · ${sec(s.e - s.s)} s · ${s.text}${c ? ` → ${c.spots.map((q) => nameOf(panels, q.pageId, q.rect)).join(', ')} (sûr à ${Math.round(c.sure * 100)} %)` : ''}`); });
  const left = done.filter((x) => !x).length;
  out.push('', left === list.length ? 'SUITE : regarde toutes les pages avec forge_voir_pages, puis choisis avec forge_choisir.' : left ? `SUITE : il manque une case pour ${left} phrase${left > 1 ? 's' : ''}.` : edited(p) && p.shots.some((s) => s.match?.by === CLAUDE) ? 'SUITE : regarde le montage avec forge_voir_montage et corrige ce qui ne va pas.' : 'SUITE : toutes les phrases ont leur case, appelle forge_monter.');
  return say(out.join('\n'));
}

/** starts a long job and answers at once; the extension then asks for the state until it is over */
async function start(prepareOnly: boolean): Promise<Answer> {
  const m = missing();
  if (m.voice || m.pages) return state();
  if (!directState().running) { void directEdit({ prepareOnly }); await Promise.resolve(); }
  return { ...(await state()), encore: directState().running };
}

/* ---------------------------------------------------------------- looking */
const bare = (url: string): Part => ({ type: 'image', mimeType: url.slice(5, url.indexOf(';')), data: url.slice(url.indexOf(',') + 1) });
/** pictures that fit in one answer: a little lighter, then a little smaller, never cut */
async function fitting(draw: (size: number, quality: number) => Promise<string[]>): Promise<Part[]> {
  let all: string[] = [];
  for (const [size, quality] of [[1, 0.8], [1, 0.65], [0.88, 0.62], [0.76, 0.58], [0.64, 0.55]]) { all = await draw(size, quality); if (all.reduce((n, u) => n + u.length, 0) <= ROOM) break; }
  return all.map(bare);
}
async function seePages(a: Args): Promise<Answer> {
  const p = getState().project, panels = namedPanels(p), { drawnPage, drawnPanel } = await import('../engine/eyePictures');
  if (Array.isArray(a.cases) && a.cases.length) {
    const list = a.cases.map((c) => find(panels, c)).filter((x): x is Named => !!x).slice(0, 6);
    if (!list.length) return say('Aucune de ces cases n’existe. Les noms sont ceux des étiquettes jaunes, ex. P3.2.', true);
    const pics = await fitting((k, q) => Promise.all(list.map((n) => drawnPanel(p, n, 0, { name: n.name, size: Math.round(1000 * k), quality: q }))));
    return { content: [{ type: 'text', text: list.map((n) => `${n.name}${n.text ? ` · bulles : « ${n.text.slice(0, 400)} »` : ''}`).join('\n') }, ...pics] };
  }
  const asked = (Array.isArray(a.pages) && a.pages.length ? a.pages : [1, 2, 3, 4]).map(Number).filter((n) => p.pages[n - 1]).slice(0, 4);
  if (!asked.length) return say(`Ces pages n’existent pas : le projet a ${p.pages.length} page${p.pages.length > 1 ? 's' : ''}.`, true);
  const of = (n: number) => panels.filter((x) => x.page === n);
  const pics = await fitting((k, q) => Promise.all(asked.map((n) => drawnPage(p, p.pages[n - 1].id, of(n).map((x) => ({ rect: x.rect, i: 0, name: x.name })), asked.length, { size: Math.round(1400 * k), quality: q }))));
  const words = asked.map((n) => { const g = p.pages[n - 1]; return `PAGE ${n}${g.skip ? ' (écartée du montage)' : ''} · ${of(n).length} case${of(n).length > 1 ? 's' : ''}\n${of(n).filter((x) => x.text).map((x) => `${x.name} : « ${x.text.slice(0, 220)} »`).join('\n')}`; });
  return { content: [{ type: 'text', text: `Texte des bulles lu par une machine, parfois fautif : regarde l’image.\n\n${words.join('\n\n')}` }, ...pics] };
}

async function seeEdit(a: Args): Promise<Answer> {
  const p = getState().project;
  if (!edited(p)) return say('Il n’y a pas encore de montage : choisis les cases avec forge_choisir, puis forge_monter.', true);
  const { sheetShots, sheetPictures, framesAt } = await import('../lib/contactSheet'), shots = sheetShots(p), panels = namedPanels(p);
  if (Array.isArray(a.heures) && a.heures.length) {
    const at = a.heures.map(Number).filter((t) => t >= 0 && t < videoDuration(p)).slice(0, 6);
    if (!at.length) return say(`La vidéo dure ${sec(videoDuration(p))} s.`, true);
    return { content: [{ type: 'text', text: at.map((t) => `${sec(t)} s : plan ${shots.findLast((s) => s.start <= t + 1e-3)?.n ?? '?'}`).join(' · ') }, ...(await fitting((k, q) => framesAt(p, at, Math.round(1100 * k), q)))] };
  }
  const want = new Set((Array.isArray(a.plans) && a.plans.length ? a.plans : shots.slice(0, 8).map((s) => s.n)).map(Number)), list = shots.filter((s) => want.has(s.n)).slice(0, 16);
  if (!list.length) return say(`Le montage a ${shots.length} plans.`, true);
  const pics = await fitting((k, q) => sheetPictures(p, list, k, q)), by = new Map(p.shots.map((s) => [s.id, s]));
  const rows = list.map((s) => { const x = by.get(s.id)!, mix = x.stage?.mix?.kind; return `Plan ${s.n} · ${sec(s.start)}–${sec(s.end)} s · ${x.pageId ? nameOf(panels, x.pageId, panelOf(x)) : 'sans case'}${x.stage ? ` · ${MOVE_FR[x.stage.treat] ?? x.stage.treat}` : ''}${mix ? ` · style ${MIX_FR[mix].toLowerCase()}` : ''}${strong(x) ? ` · moment fort : ${strong(x)}` : ''} · « ${s.said || 'sans voix'} »`; });
  return { content: [{ type: 'text', text: `${shots.length} plans en tout. Chaque image est prise au milieu du plan.\n${rows.join('\n')}` }, ...pics] };
}

/* ---------------------------------------------------------------- choosing */
/** a detail to draw on: Claude gives it in shares of the panel, the page keeps it in its own pixels */
export function showOf(v: unknown, r: Rect): Show | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const a = v as Args, z = (Array.isArray(a.zone) ? a.zone : []).map(Number), thing = String(a.objet ?? '').replace(/[^\p{L}\p{N}' -]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).toLowerCase(), words = String(a.mots ?? '').replace(/\s+/g, ' ').trim().slice(0, 120), form = (['cercle', 'fleche', 'trait'] as const).find((f) => f === a.forme);
  if (z.length !== 4 || z.some((n) => !Number.isFinite(n) || n < 0 || n > 100) || z[2] < 0.5 || z[3] < 0.5) return undefined;
  const x = r.x + (r.w * z[0]) / 100, y = r.y + (r.h * z[1]) / 100;
  return { ...(thing && form !== 'trait' ? { thing } : {}), box: { x: Math.round(x), y: Math.round(y), w: Math.round(Math.min(r.x + r.w - x, (r.w * z[2]) / 100)), h: Math.round(Math.min(r.y + r.h - y, (r.h * z[3]) / 100)) }, ...(form ? { form } : {}), ...(words ? { words } : {}) };
}
async function choose(a: Args): Promise<Answer> {
  const p = getState().project, panels = namedPanels(p), list = await sentencesOf(p), n = timesSaid(list.map((s) => s.text)), bad: string[] = [], kept: Directed[] = [];
  if (!list.length) return say('Il n’y a pas encore de phrases : appelle forge_preparer.', true);
  for (const c of (Array.isArray(a.choix) ? a.choix : []) as Args[]) {
    const i = Number(c.phrase) - 1, s = list[i];
    if (!s) { bad.push(`phrase ${c.phrase} : elle n’existe pas (1 à ${list.length})`); continue; }
    const names = Array.isArray(c.cases) ? c.cases : [c.cases], found = names.map((x) => ({ x, n: find(panels, x) }));
    for (const f of found) if (!f.n) bad.push(`phrase ${i + 1} : la case ${String(f.x)} n’existe pas`); else if (p.pages[f.n.page - 1].skip) bad.push(`phrase ${i + 1} : la page ${f.n.page} est écartée du montage (${kindOf(p.pages[f.n.page - 1].kind)})`);
    const good = found.map((f) => f.n).filter((x): x is Named => !!x && !p.pages[x.page - 1].skip);
    if (!good.length) continue;
    const move = MOVES[String(c.mouvement)], style = c.style === 'seule' || STYLES.includes(String(c.style)) ? (c.style as MixKind | 'seule') : undefined, why = String(c.raison ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const line = String(c.bulle ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), spoken = String(c.mots ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    const show = showOf(c.montrer, good[0].rect);
    kept.push({ said: s.text, ...(show ? { show } : {}), ...(n[i] ? { n: n[i] } : {}), spots: good.map((x) => ({ pageId: x.pageId, rect: { ...x.rect } })), sure: Math.max(0, Math.min(1, Number(c.sur) || 0)), ...(why ? { why } : {}), ...(move ? { move } : {}), ...(style ? { style } : {}), ...(c.citation === true || line ? { quote: true as const } : {}), ...(line ? { balloon: line } : {}), ...(line && spoken ? { words: spoken } : {}) });
  }
  if (kept.length) amend((x) => withDirected(x, kept));
  return say([`${kept.length} choix enregistré${kept.length > 1 ? 's' : ''}.`, ...(bad.length ? ['', 'À REFAIRE :', ...bad.map((b) => `- ${b}`)] : []), ...review(getState().project, list, panels)].join('\n'), !kept.length);
}
/** what is worth a second look, said plainly: Claude decides */
export function review(p: Project, list: Sentence[], panels: Named[]): string[] {
  const got = chosenFor(p, list).map((d) => (d ? d.spots.map((q) => panels.find((n) => n.pageId === q.pageId && overlap(n.rect, q.rect) >= 0.5)).filter((x): x is Named => !!x) : [])), out: string[] = [];
  const none = got.flatMap((g, i) => (g.length ? [] : [i + 1]));
  got.forEach((g, i) => {
    const b = got[i - 1], c = got[i + 1];
    if (!g[0]) return;
    if (b?.length && b[b.length - 1].name === g[0].name) out.push(`phrases ${i} et ${i + 1} : la même case (${g[0].name}) deux fois de suite`);
    if (b?.[0] && c?.[0] && b[0].page <= c[0].page && (g[0].page < b[0].page - 1 || g[0].page > c[0].page + 1)) out.push(`phrase ${i + 1} : page ${g[0].page}, alors que ses voisines sont page ${b[0].page} et page ${c[0].page} (voulu ?)`);
  });
  const times = new Map<string, number[]>(); got.forEach((g, i) => g.forEach((x) => times.set(x.name, [...(times.get(x.name) ?? []), i + 1])));
  for (const [name, at] of times) if (at.length > 2) out.push(`${name} revient ${at.length} fois (phrases ${at.join(', ')})`);
  const styled = chosenFor(p, list).filter((d) => d?.style && d.style !== 'seule').length;
  if (styled > list.length / 2) out.push(`${styled} styles spéciaux pour ${list.length} phrases : c’est beaucoup, la case seule doit rester la base`);
  return [...(out.length ? ['', 'À VÉRIFIER :', ...out.map((x) => `- ${x}`)] : []), '', none.length ? `Il manque une case pour ${none.length === 1 ? 'la phrase' : 'les phrases'} ${none.join(', ')}.` : 'Toutes les phrases ont leur case : tu peux appeler forge_monter.'];
}

/* ---------------------------------------------------------------- correcting */
async function correct(a: Args): Promise<Answer> {
  const p = getState().project, { sheetShots } = await import('../lib/contactSheet'), shots = sheetShots(p), panels = namedPanels(p), notes: string[] = [], touched: number[] = [];
  if (!edited(p)) return say('Il n’y a pas encore de montage à corriger.', true);
  let x = p;
  for (const c of (Array.isArray(a.corrections) ? a.corrections : []) as Args[]) {
    const no = Number(c.plan), s = shots.find((q) => q.n === no), shot = x.shots.find((q) => q.id === s?.id);
    if (!shot?.pageId) { notes.push(`plan ${c.plan} : ${s ? 'ce plan n’a pas de case' : `il n’existe pas (1 à ${shots.length})`}`); continue; }
    const to = c.case === undefined ? undefined : find(panels, c.case), move = MOVES[String(c.mouvement)], was = x;
    if (c.case !== undefined && !to) { notes.push(`plan ${no} : la case ${String(c.case)} n’existe pas`); continue; }
    const at = to ?? { pageId: shot.pageId, rect: panelOf(shot) }, why = String(c.raison ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (to || move) {
      x = withPanel(x, shot.id, at.pageId, at.rect, { treat: move, auto: true });
      x = { ...x, shots: x.shots.map((q) => (q.id === shot.id && q.match ? { ...q, match: { ...q.match, by: CLAUDE, conf: to ? 0.9 : q.match.conf, ...(why ? { why } : {}), ...(move ? { move } : {}), ...(to ? { quote: undefined } : {}) } } : q)) };
    }
    if (c.style === 'seule' || STYLES.includes(String(c.style))) {
      const y = withStyle(x, shot.id, c.style === 'seule' ? null : (c.style as MixKind));
      if (y) x = y; else notes.push(`plan ${no} : cette case ne se prête pas au style « ${String(c.style)} », il reste comme avant`);
    }
    // before the moment: the glass needs the detail
    const show = showOf(c.montrer, at.rect);
    if (show) {
      const { settleShow } = await import('../engine/findThing'), mark = await settleShow(x, at.pageId, at.rect, show);
      if (mark) x = { ...x, shots: x.shots.map((q) => (q.id === shot.id ? { ...q, point: [mark] } : q)) };
    }
    const asked = String(c.moment ?? '');
    if (asked === 'aucun' || asked in MOMENT_FR) {
      const y = withMomentAt(x, shot.id, asked === 'aucun' ? null : (asked as MomentKind | Breaking));
      if (y) x = y; else notes.push(`plan ${no} : cette case ne se prête pas au moment « ${asked} »${asked === 'loupe' ? ' (il faut « montrer » le détail, et une voix qui s’arrête)' : ''}, elle reste comme avant`);
    }
    if (Array.isArray(c.ambiance)) {
      const { withTouch } = await import('../engine/moments'), l = c.ambiance.map(String);
      x = withTouch(x, shot.id, { edge: (EDGES.find((k) => l.includes(k)) as Edge) ?? null, air: (AIRS.find((k) => l.includes(k)) as Air) ?? null, hush: l.includes('etouffee'), echo: l.includes('echo'), drums: l.includes('sans_batterie'), wet: l.includes('sol_mouille'), place: (PLACES.find((k) => l.includes(k)) as Place) ?? null });
      const fight = l.includes('barres_de_vie'), had = !!x.shots.find((q) => q.id === shot.id)?.stage?.bars;
      if (fight !== had) { const y = withFight(x, shot.id, fight); if (y) x = y; else notes.push(`plan ${no} : la voix n’y raconte pas un combat entre deux personnages nommés, pas de barres de vie`); }
    }
    if (x !== was) touched.push(no);
    // kept for the next edit too: the first shot of a sentence is the one that carries its choice
    const d = shot.match && s && !x.shots.slice(0, x.shots.findIndex((q) => q.id === shot.id)).some((q) => q.match?.sentence === shot.match!.sentence) ? p.directed?.find((q) => plain(q.said) === plain(shot.match!.sentence)) : undefined;
    if (shot.match && (d || to)) x = withDirected(x, [{ ...(d ?? { said: shot.match.sentence, sure: 0.9 }), spots: to && d ? [{ pageId: to.pageId, rect: { ...to.rect } }, ...d.spots.slice(1)] : to ? [{ pageId: to.pageId, rect: { ...to.rect } }] : d!.spots, ...(move ? { move } : {}), ...(show ? { show } : {}), ...(c.style ? { style: c.style as Directed['style'] } : {}), ...(why ? { why } : {}) }]);
  }
  if (touched.length) update(() => x);
  return say([`${touched.length} plan${touched.length > 1 ? 's' : ''} changé${touched.length > 1 ? 's' : ''}${touched.length ? ` (${touched.join(', ')})` : ''}.`, ...notes.map((n) => `- ${n}`), ...(touched.length ? ['Regarde-les avec forge_voir_montage.'] : [])].join('\n'), !touched.length);
}

/** Forge's own commands that act at once, or open a window for the user: nothing that asks for a file or deletes */
const SETTINGS = ['alterner', 'melange', 'f916', 'f45', 'f11', 'f169', 'voice-faster', 'voice-slower', 'voice-normal', 'subs-spell', 'source-tag', 'phrase-review', 'publish-ready', 'export'];
async function setting(a: Args): Promise<Answer> {
  const { commands } = await import('../lib/commands'), list = commands().filter((c) => SETTINGS.includes(c.id) && (c.when?.() ?? true)), id = String(a.action ?? '');
  if (id === 'annuler' || id === 'retablir') { const { past, future } = getState(); if (!(id === 'annuler' ? past : future).length) return say('Il n’y a rien à annuler ou à rétablir.', true); if (id === 'annuler') undo(); else redo(); return say(id === 'annuler' ? 'Dernière étape annulée.' : 'Étape rétablie.'); }
  const c = list.find((x) => x.id === id);
  if (!c) return say(`${id ? `« ${id} » n’est pas dans la liste.\n` : ''}Actions possibles :\n- annuler : annule la dernière étape\n- retablir : la remet\n${list.map((x) => `- ${x.id} : ${x.label}`).join('\n')}`, !!id);
  await c.run();
  return say(`Fait : ${c.label}.`);
}

const TOOLS: Record<string, (a: Args) => Promise<Answer>> = {
  forge_etat: state, forge_preparer: () => start(true), forge_voir_pages: seePages, forge_choisir: choose, forge_monter: () => start(false), forge_voir_montage: seeEdit, forge_corriger: correct, forge_reglage: setting,
};
export const TOOL_NAMES = Object.keys(TOOLS);
export async function runTool(name: string, args: Args): Promise<Answer> {
  const f = TOOLS[name];
  if (!f) return say(`Cette version de Forge ne connaît pas « ${name} » : la personne doit recharger Forge.`, true);
  // two windows open on the same project: the other one is at work
  if ((await import('../lib/oneTab')).tabState() === 'asleep') return say('Cet onglet de Forge est en pause, le projet est ouvert dans un autre onglet : la personne doit fermer celui-ci ou cliquer « Continuer ici ».', true);
  // while the edit is being made, only its progress can be asked
  if (directState().running && name !== 'forge_etat' && name !== 'forge_voir_pages') return { ...(await state()), encore: name === 'forge_monter' || name === 'forge_preparer' };
  return f(args);
}
/** the line shown to the user while Claude works */
export function doing(tool: string, a: Args): string {
  const pages = Array.isArray(a?.pages) ? a.pages.map(Number) : [];
  return ({ forge_etat: 'lit où en est ta vidéo', forge_preparer: 'prépare ta voix et tes pages', forge_voir_pages: pages.length ? `regarde ${pages.length > 1 ? `les pages ${pages[0]} à ${pages[pages.length - 1]}` : `la page ${pages[0]}`}` : 'regarde tes cases de près', forge_choisir: 'choisit les cases de tes phrases', forge_monter: 'lance le montage', forge_voir_montage: 'vérifie le montage, plan par plan', forge_corriger: 'corrige des plans', forge_reglage: 'change un réglage' } as Record<string, string>)[tool] ?? 'travaille dans Forge';
}

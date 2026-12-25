import { cardLabel } from './comicInfo';
import type { Page, Project, Shot } from '../types';
import { shareOf } from './filmed';
import { layoutShots } from './timeline';
import { narrationWords } from './narration';
import type { Issue } from './qc';

/**
 * CHANNEL TOOLS — what makes a comics channel's videos hold and stay safe:
 * script formats that work, dull moments found before export, the « fair use »
 * balance (commentary over the comic itself), scans too small for a sharp
 * vertical video, and the source of each panel shown on screen. Pure, tested.
 */

/* ---------------------------------------------------------------- 1. formats */
export interface Format { id: string; label: string; seconds: string; skeleton: { en: string[]; fr: string[] } }
export const FORMATS: Format[] = [
  { id: 'who', label: 'Who is X? (qui est ce personnage)', seconds: '45–75 s', skeleton: {
    en: ['Most fans think they know [CHARACTER]. They don’t.', '[CHARACTER] first appeared in [COMIC, YEAR].', 'Here is what makes them different: [POWER OR TRAIT].', 'But the real twist is [SURPRISING FACT].', 'And that changes everything about [STORY].', 'So, who is [CHARACTER] really? [ONE-LINE ANSWER]. Follow for part 2.'],
    fr: ['Tout le monde croit connaître [PERSONNAGE]. Pas vraiment.', '[PERSONNAGE] apparaît pour la première fois dans [COMICS, ANNÉE].', 'Ce qui le rend unique : [POUVOIR OU TRAIT].', 'Mais le vrai twist, c’est [FAIT SURPRENANT].', 'Et ça change tout dans [HISTOIRE].', 'Alors, qui est vraiment [PERSONNAGE] ? [RÉPONSE EN UNE PHRASE]. Abonne-toi pour la suite.'] } },
  { id: 'top5', label: 'Top 5 (compte à rebours)', seconds: '50–90 s', skeleton: {
    en: ['These are the 5 [MOST POWERFUL / CRAZIEST] moments of [CHARACTER].', 'Number 5: [MOMENT]. [WHY IT MATTERS].', 'Number 4: [MOMENT]. [WHY].', 'Number 3: [MOMENT]. [WHY].', 'Number 2: [MOMENT]. [WHY].', 'And number 1: [MOMENT]. [THE BIG REVEAL].', 'Which one did you know? Tell me in the comments.'],
    fr: ['Voici les 5 moments les plus [FOUS / PUISSANTS] de [PERSONNAGE].', 'Numéro 5 : [MOMENT]. [POURQUOI].', 'Numéro 4 : [MOMENT]. [POURQUOI].', 'Numéro 3 : [MOMENT]. [POURQUOI].', 'Numéro 2 : [MOMENT]. [POURQUOI].', 'Et numéro 1 : [MOMENT]. [LA RÉVÉLATION].', 'Tu les connaissais ? Dis-le en commentaire.'] } },
  { id: 'explained', label: 'Expliqué en 60 secondes', seconds: '55–60 s', skeleton: {
    en: ['[EVENT / CONCEPT] explained in 60 seconds.', 'It all starts when [SETUP].', 'Then [TURNING POINT].', 'The key thing to understand is [CORE IDEA].', 'Which leads to [CONSEQUENCE].', 'In short: [ONE-SENTENCE SUMMARY].'],
    fr: ['[ÉVÉNEMENT / CONCEPT] expliqué en 60 secondes.', 'Tout commence quand [DÉPART].', 'Puis [TOURNANT].', 'Ce qu’il faut comprendre, c’est [IDÉE CLÉ].', 'Ce qui mène à [CONSÉQUENCE].', 'En bref : [RÉSUMÉ EN UNE PHRASE].'] } },
  { id: 'strongest', label: 'Le moment le plus puissant', seconds: '30–50 s', skeleton: {
    en: ['This is the moment [CHARACTER] became unstoppable.', 'In [COMIC, ISSUE], [CONTEXT].', 'Then [ACTION].', 'Nobody expected [TWIST].', 'That is why [CONCLUSION].'],
    fr: ['Voici le moment où [PERSONNAGE] est devenu inarrêtable.', 'Dans [COMICS, NUMÉRO], [CONTEXTE].', 'Puis [ACTION].', 'Personne ne s’attendait à [TWIST].', 'C’est pour ça que [CONCLUSION].'] } },
];
export const formatScript = (f: Format, lang: 'fr' | 'en') => f.skeleton[lang].join(' ');

/* ---------------------------------------------------------------- 3. dull moments */
/** passages where viewers leave: a still image too long, a long shot with no move, a long silence in the voice */
export function dullMoments(p: Project): Issue[] {
  const out: Issue[] = [];
  for (const t of layoutShots(p)) {
    const s = t.shot;
    if (!s.pageId || s.diagram) continue;
    if (s.motion === 'static' && !s.path?.length && s.duration > 3.5) out.push({ level: 'warn', at: t.start, text: `Image fixe ${s.duration.toFixed(1)} s à ${t.start.toFixed(0)} s : on décroche ; un léger mouvement la fait vivre.`, fix: { label: 'Zoom lent', apply: (x) => ({ ...x, shots: x.shots.map((y) => (y.id === s.id && y.motion === 'static' ? { ...y, motion: 'zoom-in', intensity: Math.max(0.35, y.intensity) } : y)) }) } });
    else if (s.duration > 7 && !s.path?.length && s.motion !== 'tour' && s.layout === 'full') out.push({ level: 'warn', at: t.start, text: `Plan de ${s.duration.toFixed(1)} s sur la même case à ${t.start.toFixed(0)} s : explore-la en plusieurs étapes.`, fix: { label: 'Explorer la case', apply: (x) => ({ ...x, shots: x.shots.map((y) => (y.id === s.id && y.motion === s.motion ? { ...y, motion: 'tour' } : y)) }) } });
  }
  const w = narrationWords(p);
  for (let i = 1; i < w.length; i++) {
    const gap = w[i].s - w[i - 1].e;
    if (gap > 1.6) out.push({ level: 'warn', at: w[i - 1].e, text: `Blanc de ${gap.toFixed(1)} s dans la voix à ${w[i - 1].e.toFixed(0)} s : resserre (coupe dans la piste Voix).` });
  }
  return out.slice(0, 8);
}

/* ---------------------------------------------------------------- 6. source on screen */
/** « Watchmen #3 » from the file the page came from (or its name), the project's comic when known; no page number (the user's choice) */
export function sourceLabel(p: Project, pg: Page): string {
  const card = p.comics?.[pg.source ?? ''];
  if (card?.series) return cardLabel(card);
  const file = pg.source && pg.source !== 'images' ? pg.source.replace(/\.[a-z0-9]{2,4}$/i, '') : '';
  const from = file || pg.name;
  const issue = from.match(/(?:#|\bissue\s*|\bn[°o]\.?\s*|\bvol\.?\s*)(\d{1,4})/i)?.[1] ?? file.match(/\b(\d{1,3})\b(?!.*\b\d{1,3}\b)/)?.[1];
  let series = file ? file.replace(/[_.]/g, ' ').replace(/\(?\b(19|20)\d{2}\b\)?/g, ' ').replace(/(#|\bissue\b|\bn[°o]\.?|\bvol\.?)?\s*\d{1,4}.*$/i, '').replace(/\s+/g, ' ').trim() : '';
  if (!series) series = p.research?.title || p.name.replace(/\s*\(.*\)$/, '');
  // « Watchmen 3 » + issue 3: the number once
  if (issue) series = series.replace(new RegExp(`\\s*#?0*${+issue}$`), '').trim();
  return [series, issue ? `#${+issue}` : ''].filter(Boolean).join(' ').trim();
}

/* ---------------------------------------------------------------- 7. fair use balance */
const isWholePage = (p: Project, s: Shot) => { const pg = p.pages.find((x) => x.id === s.pageId); return !!pg && shareOf(p, s, pg) > 0.6; };
/** a commentary video, not a reading of the comic: voice over the images, pages not shown whole for long, a small share of each issue */
export function fairUseIssues(p: Project): Issue[] {
  const out: Issue[] = [];
  const timed = layoutShots(p).filter((t) => t.shot.pageId);
  const total = layoutShots(p).reduce((m, t) => Math.max(m, t.end), 0);
  if (!timed.length || total < 5) return out;
  const whole = new Map<string, number>();
  for (const t of timed) if (isWholePage(p, t.shot)) whole.set(t.shot.pageId!, (whole.get(t.shot.pageId!) ?? 0) + (t.end - t.start));
  const longWhole = [...whole.entries()].filter(([, s]) => s > 6);
  if (longWhole.length) out.push({ level: 'warn', text: `Usage raisonnable : ${longWhole.length} page(s) montrée(s) en entier plus de 6 s ; montre plutôt les cases que tu commentes.` });
  const words = narrationWords(p);
  if (words.length) {
    let voiced = 0; for (const w of words) voiced += Math.max(0, w.e - w.s);
    const share = Math.min(1, (voiced + words.length * 0.12) / total);
    if (share < 0.55) out.push({ level: 'warn', text: `Usage raisonnable : ta voix couvre ${Math.round(share * 100)} % de la vidéo ; une vidéo de commentaire parle sur ses images (vise plus de 60 %).` });
  } else out.push({ level: 'warn', text: 'Usage raisonnable : pas de voix off ; sans commentaire, la vidéo ressemble à une lecture du comics (risque de réclamation).' });
  // the share of each issue shown
  const bySource = new Map<string, { shown: Set<string>; count: number }>();
  for (const t of timed) {
    const pg = p.pages.find((x) => x.id === t.shot.pageId)!;
    if (!pg.source || pg.source === 'images' || !pg.srcCount) continue;
    const g = bySource.get(pg.source) ?? { shown: new Set(), count: pg.srcCount };
    g.shown.add(pg.id); bySource.set(pg.source, g);
  }
  for (const [src, g] of bySource) if (g.shown.size / g.count > 0.3) out.push({ level: 'warn', text: `Usage raisonnable : ${g.shown.size} pages sur ${g.count} de « ${src.replace(/\.[a-z0-9]{2,4}$/i, '')} » apparaissent ; garde-toi sous 30 % d’un numéro.` });
  return out;
}

/* ---------------------------------------------------------------- 8. scan quality */
/** pages too small for a sharp vertical video (a panel is blown up on a 1080 × 1920 screen) */
export function lowResPages(p: Project, minWidth = 1500): Page[] {
  return p.pages.filter((pg) => !pg.skip && pg.width * (pg.fine ? 2 : 1) < minWidth);
}
export function scanIssues(p: Project): Issue[] {
  const low = lowResPages(p);
  if (!low.length) return [];
  const w = Math.min(...low.map((x) => x.width));
  return [{ level: 'warn', text: `${low.length} page(s) en basse définition (dès ${w} px de large) : en vertical, les cases seront floues. Le mieux : des scans d’au moins 2000 px de large. À défaut, Forge peut les agrandir deux fois en gardant les traits nets.`,
    act: { label: 'Agrandir les pages', run: () => void import('../actions').then((m) => m.enlargePages()) } }];
}


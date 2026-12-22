/**
 * THE ASSISTANT'S OWN HEAD — what it understands without any AI model: free,
 * offline, instant, and always true because it is read from the project.
 *  - questions about the edit (« combien de plans ? », « où je parle de Thor ? »);
 *  - the state of the video and what to do next (readiness), with the fixes to apply;
 *  - Forge's own commands asked in plain French (« enregistre ma voix », « traduis en anglais »);
 *  - the conversation itself (« oui, applique tout », « annule »).
 * What it does not understand goes to the AI the user turned on (tasks.ts).
 */
import type { Project } from '../types';
import { layoutShots, videoDuration } from '../engine/timeline';
import { readiness, type Check } from '../engine/readiness';

export interface CatalogEntry { id: string; label: string; group: string }
export interface Fix { text: string; label: string; at?: number; apply: (p: Project) => Project }
export interface Found { at: number; text: string }
export interface BrainAnswer {
  text: string;
  /** ids of Forge commands to offer as buttons */
  commands?: string[];
  fixes?: Fix[];
  /** passages of the video, to go to */
  found?: Found[];
  /** « oui, applique » : the proposals of the previous answer */
  applyLast?: boolean;
}

export const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/(\d+)\s*[:/]\s*(\d+)/g, '$1x$2');
const STOP = new Set(('le la les l un une des du de d au aux a et ou en dans sur pour par avec sans ce cet cette ces mon ma mes ton ta tes son sa ses je j tu il elle on nous vous me m te t se s moi toi y est es suis ai as qui que qu quoi '
  + 'peux peut pourrais pourrait veux voudrais voudrait faire fais fait faut mets mettre met ajoute ajouter lance lancer ouvre ouvrir aide aider stp plait svp merci bonjour salut forge video ici ca cela tout toute tous bien plus comment aller va vas').split(' '));
/** words that carry meaning, cut to a rough stem so « enregistre » meets « enregistrer » */
export const stems = (s: string) => [...new Set(plain(s).split(/[^a-z0-9]+/).filter((w) => (w.length > 1 || /\d/.test(w)) && !STOP.has(w)).map((w) => (w.length > 5 ? w.slice(0, 5) : w.replace(/s$/, ''))))];

/** other ways people name a command (its own label is always searched) */
const SAID: Record<string, string> = {
  auto: 'monte montage auto automatique tout seul monter ma video', export: 'exporte rendre rendu mp4 telecharger la video finie sortir fichier',
  'record-voice': 'micro parler prompteur enregistrer ma voix voix off', voice: 'importer fichier voix mp3 wav', pages: 'comics bd planches pages cases cbr cbz pdf importer',
  music: 'musique ambiance bibliotheque', 'translate-en': 'traduire anglais english version anglaise', short: 'raccourcir version courte resume 45 secondes',
  thumb: 'miniature vignette youtube couverture', 'publish-ready': 'publier tiktok instagram reels pret', undo: 'annuler retour arriere defaire', redo: 'retablir refaire',
  storyboard: 'storyboard images par phrase', script: 'analyser script', 'script-write': 'ecrire script texte coller', subs: 'refaire recreer generer sous-titres',
  whisper: 'transcrire transcription', roughcut: 'couper silences blancs hesitations euh', f916: 'vertical format tiktok', f169: 'horizontal paysage format youtube', f11: 'carre format',
  'long-169': 'version longue youtube', projects: 'projets', 'next-episode': 'episode suivant suite serie', 'ai-center': 'ia intelligence artificielle cle modele configurer activer brancher', 'pc-app': 'pc ordinateur windows logiciel telecharger installer application',
  'fmt-top5': 'top 5 classement', 'pro-finish': 'finition pro dynamique', qc: 'controle qualite', 'swap-alt': 'changer remplacer case autre image', split: 'couper ici curseur', media: 'mediatheque medias',
};

/** the commands a sentence is about, best first; score 1 = every word of the request is in the command */
export function matchCommands(text: string, catalog: CatalogEntry[]): { id: string; score: number }[] {
  const q = stems(text);
  if (!q.length) return [];
  const docs = catalog.map((c) => ({ id: c.id, label: new Set(stems(c.label)), all: new Set([...stems(c.label), ...stems(SAID[c.id] ?? '')]) }));
  // a rare word (« miniature ») says more than a common one (« case »)
  const weight = new Map(q.map((w) => { const n = docs.filter((d) => d.all.has(w)).length; return [w, n ? Math.log(1 + docs.length / n) : 1.5] as const; }));
  const total = q.reduce((a, w) => a + weight.get(w)!, 0);
  return docs.map((d) => {
    const hit = q.filter((w) => d.all.has(w)).reduce((a, w) => a + weight.get(w)!, 0) / total;
    const own = d.label.size ? q.filter((w) => d.label.has(w)).length / d.label.size : 0;
    return { id: d.id, score: hit ? hit * 0.9 + Math.min(0.1, own * 0.2) : 0 };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}

const s1 = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const many = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** the passages of the voice that talk about something */
export function findPassages(what: string, p: Project): Found[] {
  const q = stems(what);
  if (!q.length) return [];
  return p.subtitles.filter((l) => { const w = new Set(stems(l.text)); return q.every((x) => w.has(x)); }).slice(0, 8).map((l) => ({ at: l.s, text: l.text }));
}

const ACTION: Record<NonNullable<Check['action']>, string> = { record: 'record-voice', edit: 'auto', split: 'publish-ready', measure: 'publish-ready' };

/** the state of the video in a few sentences, with the fixes Forge can make */
export function diagnose(p: Project, onlyNext = false): BrainAnswer {
  const all = readiness(p);
  const bad = [...all.filter((c) => c.level === 'error'), ...all.filter((c) => c.level === 'warn')];
  if (!p.pages.length && !p.shots.some((s) => s.pageId)) return { text: 'Il manque la matière : importe d’abord tes planches (PDF, CBZ, CBR ou images). Ensuite le script, ta voix, puis le montage automatique.', commands: ['pages', 'script-write'] };
  if (!bad.length) return { text: `Tout est bon : ${s1(videoDuration(p))} s, ${many(p.shots.length, 'plan')}, aucun problème trouvé. Tu peux exporter.`, commands: ['export', 'publish-ready'] };
  const list = onlyNext ? bad.slice(0, 1) : bad.slice(0, 8);
  const errors = bad.filter((c) => c.level === 'error').length;
  const text = onlyNext
    ? `Prochaine étape : ${list[0].text}`
    : `${s1(videoDuration(p))} s, ${many(p.shots.length, 'plan')}. ${errors ? `${many(errors, 'point')} à régler avant de publier` : 'Rien de bloquant'}${bad.length > errors ? `, ${many(bad.length - errors, 'amélioration')} possible${bad.length - errors > 1 ? 's' : ''}` : ''} :${list.filter((c) => !c.fix).map((c) => `\n• ${c.text}`).join('')}${bad.length > list.length ? `\n… et ${bad.length - list.length} de plus dans « Prêt à publier ».` : ''}`;
  return {
    text,
    fixes: list.filter((c) => c.fix).map((c) => ({ text: c.text, label: c.fix!.label, apply: c.fix!.apply })),
    commands: [...new Set(list.filter((c) => c.action && !c.fix).map((c) => ACTION[c.action!]))],
  };
}

/** a question whose answer is written in the project */
function facts(c: string, p: Project): BrainAnswer | null {
  const timed = layoutShots(p);
  const D = videoDuration(p);
  if (/(plan|case).*(plus long|plus court)|(plus long|plus court).*(plan|case)/.test(c) && !/rends|raccourci|allonge/.test(c)) {
    if (!timed.length) return { text: 'Il n’y a pas encore de plan.' };
    const up = /plus long/.test(c);
    const t = timed.reduce((a, b) => ((b.shot.duration > a.shot.duration) === up ? b : a));
    return { text: `Le plan ${t.index + 1} : ${s1(t.shot.duration)} s, à ${clock(t.start)}.`, found: [{ at: t.start, text: `Plan ${t.index + 1}` }] };
  }
  if (/combien.*(plan|case)/.test(c)) return { text: timed.length ? `${many(timed.length, 'plan')} pour ${s1(D)} s, soit ${s1(D / timed.length)} s par plan en moyenne.` : 'Il n’y a pas encore de plan.' };
  if (/combien.*(page|planche)/.test(c)) { const used = new Set(p.shots.map((s) => s.pageId).filter(Boolean)); return { text: `${many(p.pages.length, 'planche')} importée${p.pages.length > 1 ? 's' : ''}, dont ${used.size} dans le montage.` }; }
  if (/combien.*sous.?titre/.test(c)) return { text: p.subtitles.length ? `${many(p.subtitles.length, 'ligne')} de sous-titres.` : 'Pas encore de sous-titres : ils arrivent avec ta voix.' };
  if (/(quelle|combien).*(duree|dure|temps|seconde|longue)/.test(c) && !/plan|case/.test(c)) return { text: D ? `${s1(D)} s (${clock(D)})${D > 90 ? '. C’est long pour TikTok et Reels.' : '.'}` : 'La vidéo est encore vide.' };
  if (/combien.*mot/.test(c)) { const n = (p.script ?? '').split(/\s+/).filter(Boolean).length; return { text: n ? `${n} mots, environ ${Math.round(n / 2.6)} s de voix.` : 'Pas encore de script.' }; }
  if (/quel.*format/.test(c)) return { text: `Format ${p.format}.` };
  const about = c.match(/(?:ou|quand|a quel moment)\s+(?:est ce que\s+)?(?:je|on|j|ca)\s+(?:parle|dis|cite|mentionne|evoque|raconte)[a-z]*\s+(?:du |des |de la |de l |de |d )?(.+)/) ?? c.match(/(?:trouve|cherche|montre)(?: moi)?\s+(?:le|les|un)?\s*(?:passages?|moments?|endroits?)\s+(?:ou|sur|de|avec)\s+(?:je |on |ca )?(?:parle[a-z]* |dis )?(?:du |des |de la |de l |de |d )?(.+)/);
  if (about) {
    const what = about[1].replace(/[?!.]+$/, '').trim();
    if (!p.subtitles.length) return { text: 'Je cherche dans ta voix : il faut d’abord les sous-titres.' };
    const f = findPassages(what, p);
    return { text: f.length ? `${many(f.length, 'passage')} sur « ${what} » :` : `Rien sur « ${what} » dans ta voix.`, found: f };
  }
  return null;
}

/** null: not understood without an AI */
export function brain(text: string, p: Project, catalog: CatalogEntry[]): BrainAnswer | null {
  const c = plain(text).replace(/\s+/g, ' ').trim();
  if (/^(oui|ok|d accord|vas y|go|parfait|fais le|applique)\b/.test(c) && c.split(' ').length <= 6 && !/ sauf | mais /.test(c)) return { text: 'C’est fait.', applyLast: true };
  if (/^(annule|defais|reviens en arriere)( ca| tout ca| la derniere| le dernier changement)?$/.test(c)) return { text: 'J’annule le dernier changement ?', commands: ['undo'] };
  if (/^(bonjour|salut|coucou|hello|aide|help)\b|que (peux|sais) tu|tu (peux|sais) faire quoi|comment tu marches|qui es tu/.test(c) && c.length < 60) return { text: 'Je connais ton montage et toutes les commandes de Forge. Demande-moi par exemple :\n• « qu’est-ce qui ne va pas ? » ou « que faire ensuite ? »\n• « plan 3 : 4 s, transition fondu »\n• « où je parle de Thor ? »\n• « traduis la vidéo en anglais »\nRien ne change sans ton accord.' };
  if (/(que|quoi) (dois je |je dois |je )?(faire|fais)( ensuite| maintenant| apres)?$|prochaine etape|par quoi (je )?commence|et (maintenant|ensuite|apres)/.test(c.replace(/ ?\?+$/, ''))) return diagnose(p, true);
  if (/(analyse|verifie|controle|diagnostic|regarde|juge|note)\w* (cette|ma|la|le|mon) (video|montage|projet)|ne va pas|qu est ce qui cloche|(probleme|erreur|defaut)s?\b|(je peux|c est|elle est) (pret|publi)|pret a publier|ameliorer (ma|la|cette) video|(ma|la) video est (bien|bonne|prete)/.test(c)) return diagnose(p);
  const f = facts(c, p);
  if (f) return f;
  // a creative or open request is for the AI; an order that names a command is not
  if (/^(propose|imagine|ecris|redige|pourquoi|explique|trouve|identifie|donne|resume|que penses)/.test(c)) return null;
  const m = matchCommands(text, catalog);
  if (m[0] && m[0].score >= 0.8) {
    const best = m.filter((x) => x.score >= m[0].score - 0.06).slice(0, 3).map((x) => x.id);
    return { text: best.length > 1 ? 'Je peux faire ça de plusieurs façons :' : 'Je peux le faire :', commands: best };
  }
  return null;
}

/** nothing understood, no AI: say so and offer what is closest, never a made-up answer */
export function lost(text: string, catalog: CatalogEntry[]): BrainAnswer {
  const near = matchCommands(text, catalog).filter((x) => x.score >= 0.3).slice(0, 3).map((x) => x.id);
  return { text: near.length ? 'Je ne suis pas sûr d’avoir compris. Tu parles de ça ?' : 'Je n’ai pas compris cette demande sans IA. Dis-la autrement, ou active une IA gratuite : je pourrai alors discuter librement de ton script et de ton montage.', commands: near.length ? near : ['ai-center'] };
}

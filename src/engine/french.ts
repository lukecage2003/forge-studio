/**
 * FRENCH, AS IT IS WRITTEN — what a transcription gets wrong and a reader sees at once: a missing accent
 * (« genies »), a verb left singular after a people (« Les Xais riposte »), a word heard twice (« qu'on qu'on »),
 * a line that ends on a word that means nothing alone (« dans les yeux et lui »). Pure; the words list comes from
 * lib/frenchWords. Ideas and lists: spaCy (tool words), write-good (words doubled by mistake), an-array-of-french-words.
 */
import type { Word } from '../types';

const set = (s: string) => new Set(s.split(' '));
export const bareWord = (w: string) => w.toLowerCase().replace(/[’]/g, "'").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}']+$/gu, '');

/** words that call for the next one: articles, prepositions, small pronouns, link words (French, then English) */
export const TOOLS = set(`le la les un une des de du au aux à a ce cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs l' d' qu'
 et ou où mais donc or ni car que qui dont si quand comme lorsque puisque quoique parce afin ne n' se s' me m' te t' y en
 je j' tu il elle on ils elles lui nous vous qu'il qu'elle qu'on qu'ils qu'elles qu'un qu'une d'un d'une l'on s'il s'ils lorsqu'il jusqu'à
 dans sur sous pour par avec sans chez vers contre entre depuis pendant avant après dès malgré selon sauf devant derrière
 très trop plus moins aussi si tout toute tous toutes chaque quelque quelques plusieurs certains certaines aucun aucune même
 the an of to in on at for and but or his her its their my your our not from with by as into that than who whose which this these those is are was were be been i he she they we it you so very more most`
  .replace(/\n/g, '').split(/\s+/).join(' '));
/** words that lean on the next one a little less: auxiliaries and the adjectives said before the name */
export const LEANING = set(`est sont était étaient sera seront serait c'est c'était n'est n'était n'a n'ont ont avait avaient aura auront ai as avons avez suis es
 va vont allait doit doivent devait peut peuvent pouvait veut veulent voulait fait font faire vient viennent être avoir s'est m'est t'est l'est l'a l'ont
 jeune jeunes grand grande grands grandes petit petite petits petites beau bel belle beaux belles nouveau nouvel nouvelle nouveaux nouvelles vieux vieil vieille
 premier première premiers premières dernier dernière derniers dernières autre autres seul seule seuls seules bon bonne bons bonnes mauvais mauvaise vrai vraie
 deux trois quatre cinq six sept huit neuf dix cent mille douze will would can could should must has have had do does did just`.replace(/\n/g, '').split(/\s+/).join(' '));
const NOT = set("pas plus jamais rien point personne guère");
/** a good word to start a line with: what follows is a new piece of the idea */
const OPENS = set("et mais ou donc car puis alors que qui qu'il qu'elle qu'on qu'ils dont quand lorsque comme pour dans avec sans sur sous vers contre entre depuis pendant avant après sauf and but or then who that when because with without into against between");

/** how bad it is to part two words that follow each other: 0 = nothing holds them together, 1 = never */
export function holdsTo(prev: string, next: string): number {
  const a = bareWord(prev), b = bareWord(next), ends = /[,;:.!?…—–]["”’)»\s]*$/.test(prev);
  // « le Grand | Conseil »: a name stays in one piece
  if (!ends && /^[A-ZÀ-Ý]/.test(next) && /^[«“"(\s]*[A-ZÀ-Ý]/.test(prev) && !TOOLS.has(a)) return 1;
  if (ends) return 0;
  if (/['’]$/.test(prev) || TOOLS.has(a)) return 1;
  if (NOT.has(b) && /^(ne|n')/.test(a)) return 0.9;
  if (b === 'ça' || b === 'cela') return 0.7;
  if (LEANING.has(a)) return 0.65;
  return OPENS.has(b) ? 0 : 0.15;
}

/** « qu'on qu'on pense »: a tool word said (or heard) twice is read once; « nous nous retrouvons » is correct French */
export function doubled(prev: string, next: string): boolean {
  const a = bareWord(prev);
  return a.length > 0 && a === bareWord(next) && TOOLS.has(a) && !/[,.;:!?…]/.test(prev) && !/^(nous|vous|très|si|plus|trop|en|tout|that|so|very)$/.test(a);
}

/* ------------------------------------------------------------- spelling */

export interface FrenchWords { /** « genies » → « génies »: only words that exist in one way */ accents: Map<string, string>; /** verbs whose plural takes « nt » */ verbs: Set<string> }
/** the packed list of public/data/francais.txt (scripts/make-french.mjs) */
export function unpackFrench(text: string): FrenchWords {
  const accents = new Map<string, string>(), verbs = new Set<string>();
  let last = '', second = false;
  // built on Windows, the file has other line ends
  for (const l of text.split(/\r?\n/)) {
    if (l === '#') { second = true; last = ''; continue; }
    if (!l) continue;
    last = last.slice(0, parseInt(l[0], 36)) + l.slice(1);
    if (second) verbs.add(last); else accents.set(last.normalize('NFD').replace(/[\u0300-\u036f]/g, ''), last);
  }
  return { accents, verbs };
}

/** never a verb after a people: « Les Xais contre les autres » */
const NOT_VERB = set('contre entre comme sauf même outre malgré presque ensemble autre encore');
/**
 * accents put back and « Les Xais riposte » made plural. A name (capital inside a sentence, or one of the story)
 * is left alone, and so is a word whose accents could go two ways.
 */
export function spellFrench(words: Word[], fr: FrenchWords, names: string[] = []): { words: Word[]; fixed: string[] } {
  const own = new Set(names.flatMap((n) => n.split(/\s+/)).map(bareWord)), fixed: string[] = [];
  const out = words.map((w, i) => {
    const m = /^([^\p{L}]*(?:\p{L}{1,2}['’])?)(\p{L}{4,})(.*)$/u.exec(w.w);
    if (!m || /\p{L}/u.test(m[3]) || own.has(m[2].toLowerCase()) || own.has(bareWord(w.w))) return w;
    const low = m[2].toLowerCase(), start = i === 0 || /[.!?…]["”’)»\s]*$/.test(words[i - 1].w);
    if (m[2] !== low && !(start && m[2].slice(1) === low.slice(1))) return w;
    let to = fr.accents.get(low) ?? low;
    const people = words[i - 1]?.w ?? '';
    if (/^\p{Lu}[\p{L}'’-]{2,}s$/u.test(people) && /^(les|ces|nos|vos|leurs|des)$/i.test(bareWord(words[i - 2]?.w ?? '')) && !NOT_VERB.has(to) && fr.verbs.has(to)) to += 'nt';
    if (to === low) return w;
    fixed.push(to);
    return { ...w, w: m[1] + (m[2] === low ? to : to[0].toUpperCase() + to.slice(1)) + m[3] };
  });
  return { words: fixed.length ? out : words, fixed };
}

/* ---------------------------------------------------------- typography */

/** the spaces and signs of printed French, for the texts delivered beside the video (subtitle files, description) */
export function setFrench(t: string): string {
  return t
    .replace(/(\p{L})'(?=\p{L})/gu, '$1’')
    .replace(/\s*\.{3}/g, '…')
    .replace(/[ \u00a0\u202f]*([!?;]+)(?=\s|$|[»”)])/g, '\u202f$1')
    .replace(/(\p{L}|\d)[ \u00a0]*:(?=\s|$)/gu, '$1\u00a0:')
    .replace(/«[ \u00a0\u202f]*/g, '«\u00a0').replace(/[ \u00a0\u202f]*»/g, '\u00a0»')
    .replace(/(?<!\d)\d{1,3}(?: \d{3})+(?!\d)/g, (m) => m.replace(/ /g, '\u202f'))
    .replace(/(\d)[ ]?(%|€|\$)/g, '$1\u00a0$2')
    .replace(/^\u202f/gm, '');
}

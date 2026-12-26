import type { Project } from '../types';

/**
 * LANGUAGE OF THE VIDEO — what is said, written and published (subtitles, titles,
 * chapter cards, end screen, publication text, what the AI writes for the video).
 * The app itself stays in French. A project made before this setting is French.
 */
export type VideoLang = 'fr' | 'en';
export const langOf = (p: Pick<Project, 'lang'>): VideoLang => (p.lang === 'en' ? 'en' : 'fr');

const T = {
  subscribe: { fr: 'Abonne-toi', en: 'Subscribe' },
  titleCard: { fr: 'TITRE DE L’ÉPISODE', en: 'EPISODE TITLE' },
  episode: { fr: 'épisode', en: 'episode' },
  timeline: { fr: 'Chronologie', en: 'Timeline' },
  network: { fr: 'Qui est lié à qui', en: 'Who is connected to whom' },
  scale: { fr: 'Échelle', en: 'Scale' },
  versus: { fr: 'contre', en: 'vs' },
  seenIt: { fr: 'Tu l’as vu ?', en: 'Did you see it?' },
  vote: { fr: 'Vote en commentaire', en: 'Vote in the comments' },
  quote: { fr: 'Citation', en: 'Quote' },
  places: { fr: 'Les lieux', en: 'The places' },
  featuring: { fr: 'Noms cités', en: 'Featuring' },
  fallbackTitle: { fr: 'Vidéo comics', en: 'Comic book video' },
} as const;
export type VideoWord = keyof typeof T;
export const tr = (p: Pick<Project, 'lang'>, k: VideoWord) => T[k][langOf(p)];

/** chapter titles a viewer reads (the story role of the sequence) */
export const CHAPTER: Record<VideoLang, Record<string, string>> = {
  fr: { introduction: 'Le début', personnage: 'Les personnages', contexte: 'Le contexte', explication: 'Comment ça marche', demonstration: 'La preuve', comparaison: 'Face à face', confrontation: 'L’affrontement', revelation: 'La révélation', conclusion: 'Ce qu’il faut retenir' },
  en: { introduction: 'The beginning', personnage: 'The characters', contexte: 'The context', explication: 'How it works', demonstration: 'The proof', comparaison: 'Face to face', confrontation: 'The fight', revelation: 'The reveal', conclusion: 'The takeaway' },
};

/** the line added to an AI request whose answer ends up in the video */
export const aiLangLine = (p: Pick<Project, 'lang'>) => (langOf(p) === 'en'
  ? 'Tout texte destiné à la vidéo (titres, légendes, mots-clés, libellés) doit être écrit en ANGLAIS ; les explications pour l’utilisateur restent en français.'
  : '');

/**
 * the language a script is written in, from its most common little words; null when it is too short
 * or too mixed to say (then nothing is changed)
 */
export function detectLang(text: string): VideoLang | null {
  const ws = text.toLowerCase().normalize('NFC').match(/[\p{L}’']+/gu) ?? [];
  if (ws.length < 6) return null;
  const FR = new Set('le la les un une des du de et est sont dans pour pas que qui ce cette ces il elle ils elles nous vous sur avec mais au aux ne se son sa ses leur leurs plus a été était fait tout tous jamais personne rien'.split(' '));
  const EN = new Set('the a an and is are was were in for not that who this these he she they we you on with but to of his her their its more has have been had did never nobody nothing all'.split(' '));
  let fr = 0, en = 0;
  for (const w of ws) { if (FR.has(w)) fr++; if (EN.has(w)) en++; if (/^(l|d|qu|c|n|s|j)[’']/.test(w)) fr++; }
  if (fr + en < 3) return null;
  if (fr > en * 1.5) return 'fr';
  if (en > fr * 1.5) return 'en';
  return null;
}

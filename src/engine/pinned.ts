/**
 * THE COMMENT TO PIN — one question under the video, written from its own story: the question the voice left open, a side to
 * take, what the viewer would have done. Nothing is invented: the names and the facts are those of the script. Pure.
 */
import type { Project } from '../types';
import { langOf } from './lang';
import { comicNames } from './lexicon';
import { narration } from './narration';
import { setFrench } from './french';

export interface Pinned { text: string; /** where it comes from, for the user */ why: string }
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/’/g, "'");
/** « de Rorschach », « d’Atlas » */
const of = (n: string) => (/^[aeiouyàâéèêëîïôùûh]/i.test(n) ? `d’${n}` : `de ${n}`);
const CHOICE = /\b(choisi\w*|choix|decid\w*|sacrifi\w*|trahi\w*|abandonn\w*|epargn\w*|pardonn\w*|refus\w*|tuer|tue|sauver|choose|chose|decid\w+|sacrific\w+|betray\w*|spare[sd]?|forgiv\w+|refus\w+|kill\w*|save[sd]?)\b/;
const FIGHT = /\b(affront\w*|combat\w*|contre|bat|battre|duel|guerre|fight\w*|against|battle\w*|versus|war)\b/;

export function pinnedComments(p: Project): Pinned[] {
  const en = langOf(p) === 'en', S = narration(p).sentences.map((s) => s.text.replace(/\s+/g, ' ').trim()), text = plain(S.join(' ')), out: Pinned[] = []; if (!S.length) return [];
  const names = comicNames(p).filter((n) => n.strong && n.name.length > 2).map((n) => n.name), says = (n: string) => S.filter((s) => plain(s).includes(plain(n))).length, main = [...names].sort((a, b) => says(b) - says(a) || names.indexOf(a) - names.indexOf(b)).filter((n) => says(n));
  // the last question left open; the first sentence is the hook, already answered by the video
  const open = [...S.entries()].reverse().find(([i, s]) => /\?["”»)]?$/.test(s) && i > 0 && i >= S.length * 0.5 && s.split(' ').length >= 4 && s.length <= 140);
  if (open) out.push({ text: en ? `${open[1]} Tell me what you think 👇` : `${open[1]} Dis-moi ce que tu en penses 👇`, why: 'la question que ta voix laisse ouverte' });
  const both = main.length > 1 ? S.find((s) => plain(s).includes(plain(main[0])) && plain(s).includes(plain(main[1])) && FIGHT.test(plain(s))) : undefined;
  if (both) out.push({ text: en ? `${main[0]} or ${main[1]}: whose side are you on? 👇` : `${main[0]} ou ${main[1]} : tu es de quel côté ? 👇`, why: 'les deux qui s’opposent dans ton récit' });
  const chooser = main.find((n) => S.some((s) => plain(s).includes(plain(n)) && CHOICE.test(plain(s))));
  if (chooser) out.push({ text: en ? `In ${chooser}’s place, what would you have done? 👇` : `À la place ${of(chooser)}, tu aurais fait quoi ? 👇`, why: 'un choix raconté dans ta vidéo' });
  if (p.episode || p.part?.n === 1) out.push({ text: en ? 'Next part coming up. What do you think happens? 👇' : 'La suite arrive. À ton avis, il se passe quoi ? 👇', why: p.part ? 'la partie 2 qui suit' : 'ta série continue' });
  if (out.length < 3 && main[0]) out.push({ text: en ? `Which ${main[0]} story should I tell next? 👇` : `Je raconte quelle histoire ${of(main[0])} ensuite ? 👇`, why: 'le personnage le plus cité' });
  if (!out.length) out.push({ text: en ? 'Which panel hit you the hardest? 👇' : 'Quelle case t’a le plus marqué ? 👇', why: /\bcases?\b/.test(text) ? 'tes cases' : 'question simple : aucun nom reconnu dans ta vidéo' });
  return out.slice(0, 3).map((q) => ({ ...q, text: en ? q.text : setFrench(q.text) }));
}

/**
 * EDITING BY VOICE — short orders said while looking at the video: « change cette case », « plus longtemps », « annule ».
 * Two parts, both pure: the phrases cut out of what the microphone gives, and what each one asks. Anything that is not an
 * order Forge is sure of goes to the assistant, which proposes and waits: a misheard word never changes the edit.
 */
import { layoutShots } from './timeline';
import type { Project } from '../types';

export type Order =
  | { do: 'swap' | 'next' | 'prev' | 'play' | 'pause' | 'start' | 'undo' | 'redo' | 'merge' | 'mark' | 'stop' }
  | { do: 'hold'; by: number } | { do: 'music'; factor: number } | { do: 'shot'; n: number } | { do: 'ask'; text: string };

const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’']/g, ' ').replace(/[^a-z0-9, ]+/g, ' ').replace(/\s+/g, ' ').trim();
const PIC = '(?:case|image|dessin|plan|vignette|panel|photo)', THIS = '(?:cette|cet|ce|la|l|le|de|d)';
const NUM: Record<string, number> = { un: 1, une: 1, premier: 1, premiere: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16, vingt: 20, trente: 30, quarante: 40, cinquante: 50 };
const numberOf = (s: string): number | null => { if (/^\d+$/.test(s)) return +s; let n = 0; for (const w of s.split(/[ -]+/)) { if (w === 'et') continue; const v = NUM[w]; if (!v) return null; n += v; } return n || null; };
/** what a transcription writes when nobody speaks */
const NOTHING = /^(?:sous titres?.*|merci(?: d avoir regarde.*| a tous.*)?|amara org.*|abonnez vous.*|musique|applaudissements|euh|hum|ah|oh|bon|ok|oui|non|voila|alors)?$/;

const REQUEST = /^(?:trouve|cherche|montre|affiche|analyse|verifie|ajoute|mets|met|enleve|supprime|retire|fais|coupe|raccourcis|allonge|remplace|change|propose|prepare|corrige|explique|identifie|exporte|baisse|monte|augmente|ralentis|accelere|passe|traduis|est ce que|pourquoi|comment|combien|quel|quelle|quels|quelles|qu est ce|ou est|quand|tu peux|peux tu|je veux|je voudrais|j aimerais|il faut|il faudrait)\b/;

export function orderOf(said: string): Order | null {
  const t = plain(said).replace(/,/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:(?:ok|alors|bon|euh|forge|vas y|s il te plait|et|non|la)\s+)+(?=\S)/, '').replace(/\s+(?:s il te plait|stp|merci|forge)$/, '');
  if (NOTHING.test(t)) return null;
  const is = (r: string) => new RegExp(`^(?:${r})$`).test(t);
  // « ne change pas » is not « change »
  const no = /\b(?:ne|n)\b.*\b(?:pas|rien|plus)\b/.test(t) || /^(?:touche|change) (?:a )?rien/.test(t) || /\bpas (?:cette|celle|ca)\b/.test(t);
  if (no) return null;
  if (is('annule(?:r)?(?: ca| tout ca| le dernier changement)?|(?:reviens|retour) en arriere|remets(?: comme avant| l ancienne| celle d avant)?|enleve ca')) return { do: 'undo' };
  if (is('refais(?:le)?|retablis|retablir|remets ce que j ai annule')) return { do: 'redo' };
  if (is(`(?:change|changer|remplace|essaie|essaye|mets|met|prends|trouve|montre|choisis)(?: moi)? (?:${THIS} ?${PIC}|(?:une |l )?autre(?: ${PIC})?|(?:une )?autre chose|la|ca)(?: ici)?|(?:une )?autre(?: ${PIC})?|${PIC} suivante proposee|change`)) return { do: 'swap' };
  if (is(`(?:${PIC} |plan |au )?suivante?|(?:va |passe )?a (?:la|l) ?${PIC} suivante|(?:va |passe )?au plan suivant|(?:la )?suivante?|apres|avance`)) return { do: 'next' };
  if (is(`(?:${PIC} |plan |au )?precedente?|(?:va |reviens |retourne )?a (?:la|l) ?${PIC} (?:precedente|d avant)|(?:va |reviens |retourne )?au plan (?:precedent|d avant)|(?:la )?precedente?|recule|celle d avant`)) return { do: 'prev' };
  if (is('lecture|lis|joue|lance(?: la video| la lecture)?|play|vas y|continue')) return { do: 'play' };
  if (is('pause|stop|arrete(?: toi| la video| la lecture)?|mets pause|mets en pause')) return { do: 'pause' };
  if (is('(?:reviens |retourne |retour |va )?au (?:debut|depart)|(?:reprends|recommence)(?: au debut| depuis le debut| du debut)?')) return { do: 'start' };
  if (is('(?:arrete|arreter|coupe)(?: de m)?(?: d)? ?(?:ecouter|le micro|micro)|n ecoute plus|micro off')) return { do: 'stop' };
  if (is(`(?:garde|laisse|tiens|montre)(?: ${THIS}| la)?(?: ?${PIC})? (?:un peu )?plus longtemps|(?:un peu |beaucoup )?plus (?:long|longue|longtemps|lent|lente)|(?:allonge|rallonge)(?: un peu)?(?: ${THIS} ?${PIC}| la)?`)) return { do: 'hold', by: /beaucoup/.test(t) ? 1 : 0.4 };
  if (is(`(?:un peu |beaucoup )?(?:plus (?:court|courte|vite|rapide)|moins (?:long|longue|longtemps))|(?:raccourcis|reduis|ecourte)(?: un peu)?(?: ${THIS} ?${PIC}| la)?`)) return { do: 'hold', by: /beaucoup/.test(t) ? -1 : -0.4 };
  if (is(`(?:supprime|enleve|retire|vire|efface)(?: moi)? (?:${THIS} ?${PIC}|la|ca)`)) return { do: 'merge' };
  if (is('(?:baisse|diminue|moins fort)(?: un peu)?(?: la)?(?: musique)|(?:la )?musique moins forte?|moins de musique')) return { do: 'music', factor: 0.75 };
  if (is('(?:monte|augmente|plus fort)(?: un peu)?(?: la)?(?: musique)|(?:la )?musique plus forte?|plus de musique')) return { do: 'music', factor: 1.33 };
  if (is('(?:note|marque)(?: ca| ici| ce moment| cet endroit)?|a revoir(?: ici)?')) return { do: 'mark' };
  const m = new RegExp(`^(?:va |passe )?(?:a la |a l |au |la |le )?${PIC}(?: numero)? ([a-z0-9 -]+)$`).exec(t) ?? /^(?:va |passe )?au? (?:la )?([a-z0-9-]+)(?:e|eme|ieme) (?:case|plan|image)$/.exec(t), n = m && numberOf(m[1].trim());
  if (n) return { do: 'shot', n };
  // a request the assistant can answer; anything else said in the room, or misheard, is left alone
  return t.split(' ').length >= 3 && REQUEST.test(t) ? { do: 'ask', text: said.trim() } : null;
}

/** a shot held longer or less: the next one gives or takes the time, so the rest stays on the voice */
export function heldFor(p: Project, id: string, by: number): { project: Project; by: number } | null {
  const i = p.shots.findIndex((s) => s.id === id), a = p.shots[i], b = p.shots[i + 1], least = 0.6; if (!a) return null;
  if (!b || a.start != null || b.start != null) { const d = Math.max(least, a.duration + by); return Math.abs(d - a.duration) < 0.05 || (!b && by > 0) ? null : { project: { ...p, shots: p.shots.map((s) => (s === a ? { ...s, duration: +d.toFixed(3) } : s)) }, by: d - a.duration }; }
  const k = by > 0 ? Math.min(by, b.duration - least) : Math.max(by, least - a.duration); if (Math.abs(k) < 0.05 || k * by <= 0) return null;
  const cut = (s: typeof a, d: number) => ({ ...s, duration: +d.toFixed(3), transitionDur: Math.min(s.transitionDur, d * 0.45) });
  return { project: { ...p, shots: p.shots.map((s) => (s === a ? cut(a, a.duration + k) : s === b ? cut(b, b.duration - k) : s)) }, by: k };
}
/** the shot « cette case » means: the one on screen */
export const shotNow = (p: Project, t: number) => layoutShots(p).filter((x) => x.shot.pageId && x.start <= t + 0.001).at(-1)?.shot ?? null;

/** the phrases of a microphone, cut out as they are said (16 kHz): over the room's own noise, never over a slammed door */
export class Phrases {
  private floor = 0.004; private said: Float32Array[] = []; private before: Float32Array[] = []; private quiet = 0; private loud = 0; private n = 0;
  private readonly out: (pcm: Float32Array) => void; private readonly onVoice: (on: boolean) => void;
  constructor(out: (pcm: Float32Array) => void, onVoice: (on: boolean) => void = () => {}) { this.out = out; this.onVoice = onVoice; }
  /** a block of about 30 ms */
  push(block: Float32Array) {
    let e = 0; for (const v of block) e += v * v; e = Math.sqrt(e / Math.max(1, block.length));
    const s = block.length / 16000, open = this.said.length > 0, over = e > Math.max(0.006, this.floor * (open ? 2 : 3.2));
    if (!over) this.floor += (e - this.floor) * (e < this.floor ? 0.2 : 0.02);
    if (!open) {
      this.before.push(block); while (this.before.length * s > 0.3) this.before.shift();
      this.loud = over ? this.loud + s : 0;
      if (this.loud >= 0.09) { this.said = this.before; this.before = []; this.quiet = 0; this.n = this.said.length * s; this.onVoice(true); }
      return;
    }
    this.said.push(block); this.n += s; this.quiet = over ? 0 : this.quiet + s; if (over) this.loud += s;
    if (this.quiet >= 0.6 || this.n >= 9) this.end();
  }
  private end() {
    const l = this.said, voice = this.loud; this.said = []; this.loud = 0; this.onVoice(false);
    if (voice < 0.18) return;
    const pcm = new Float32Array(l.reduce((n, b) => n + b.length, 0)); let i = 0; for (const b of l) { pcm.set(b, i); i += b.length; }
    this.out(pcm);
  }
  /** forgets what was being said (the video plays: it is its own voice) */
  drop() { if (this.said.length) this.onVoice(false); this.said = []; this.before = []; this.loud = 0; }
}

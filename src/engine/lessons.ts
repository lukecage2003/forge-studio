/**
 * A RULE DRAWN FROM THE USER'S CORRECTIONS, KEPT ONLY IF IT WORKS. After GEPA (Lakshya A Agrawal and the GEPA
 * contributors, MIT, https://github.com/gepa-ai/gepa): the AI answers questions whose right answer is known, reads its
 * own mistakes and writes a guideline; the guideline is then tried on questions it was not written from. Here the
 * questions are the sentences whose panel the user picked by hand. The loop is rewritten for a handful of calls
 * (their library does hundreds) and the guideline is added to Forge's rules, it never replaces them.
 *
 * Pure logic here (tested); the calls are given to it (engine/story `lessonWork`).
 */
export interface Lesson { text: string; /** points on `n` corrected sentences, before and with the guideline */ before: number; after: number; n: number; by: string; date: string }
/** one corrected sentence: what the AI answered (indexes in the panel list) and the panel the user wants */
export interface Case { sentence: number; panel: number }
export interface Answer { sentence: number; panels: number[]; why?: string }
export interface LessonWork {
  cases: Case[];
  /** the AI looks at the pages for these sentences, with this guideline or none */
  answer: (guideline: string) => Promise<Answer[]>;
  /** same picture for the viewer: the two frames share most of their surface */
  same: (a: number, b: number) => boolean;
  /** the AI writes a guideline from its mistakes; `refused` = the previous one, which did not help */
  reflect: (wrong: { sentence: number; given?: Answer; right: number }[], refused: string) => Promise<string>;
  onProgress?: (label: string, p: number) => void;
}
export type Outcome = { kept: true; text: string; before: number; after: number; n: number } | { kept: false; why: string; before: number; after?: number; n: number };
export const MIN_CASES = 6;

/** a third kept aside, spread over the story: the guideline is never written from them */
export const aside = (i: number) => i % 3 === 2;
/** 1: the right panel first; 0.5: among the others it proposes */
export const points = (a: Answer | undefined, right: number, same: LessonWork['same']): number => (!a?.panels.length ? 0 : same(a.panels[0], right) ? 1 : a.panels.slice(1).some((x) => same(x, right)) ? 0.5 : 0);

/** what is accepted of a guideline: short, general; never the name of a panel (it means nothing in another video) */
export function cleanGuideline(t: string): string {
  const s = t.replace(/```\w*/g, '').replace(/\s+/g, ' ').trim();
  return s.length < 20 || /\bP\d+\b/.test(s) ? '' : s.length > 600 ? s.slice(0, 600).replace(/[^.;!?]*$/, '').trim() : s;
}

/** `now`: the guideline already in place; a new one has to beat it */
export async function learn(w: LessonWork, now = ''): Promise<Outcome> {
  const n = w.cases.length;
  if (n < MIN_CASES) return { kept: false, why: `Il faut au moins ${MIN_CASES} phrases corrigées ou confirmées à la main (ici : ${n}).`, before: 0, n };
  const score = async (guideline: string) => {
    const got = new Map((await w.answer(guideline)).map((a) => [a.sentence, a]));
    // nobody answered: that is a service that stopped, not a bad guideline
    if (got.size < n / 2) throw new Error('L’IA n’a pas répondu à assez de phrases : réessaie plus tard.');
    const each = w.cases.map((c) => points(got.get(c.sentence), c.panel, w.same));
    return { got, each, all: each.reduce((a, b) => a + b, 0), kept: each.filter((_, i) => aside(i)).reduce((a, b) => a + b, 0) };
  };
  w.onProgress?.('L’IA refait tes phrases corrigées, comme aujourd’hui…', 0.1);
  const base = await score(now);
  const wrong = w.cases.flatMap((c, i) => (!aside(i) && base.each[i] < 1 ? [{ sentence: c.sentence, given: base.got.get(c.sentence), right: c.panel }] : []));
  if (!wrong.length) return { kept: false, why: `L’IA retrouve déjà tes choix (${say(base.all)} sur ${n}) : rien à apprendre.`, before: base.all, n };
  let refused = '', after: number | undefined;
  for (let turn = 0; turn < 2; turn++) {
    w.onProgress?.(turn ? 'Cette consigne n’aidait pas : l’IA en écrit une autre…' : 'L’IA relit ses erreurs et écrit une consigne…', 0.35 + turn * 0.3);
    const text = cleanGuideline(await w.reflect(wrong, refused));
    if (!text) { refused = 'La consigne précédente citait des cases ou était vide.'; continue; }
    w.onProgress?.('Essai de la consigne, y compris sur des phrases qu’elle ne connaît pas…', 0.5 + turn * 0.3);
    const next = await score(text);
    after = Math.max(after ?? 0, next.all);
    // a full sentence better, and no worse on the ones kept aside: less than that is chance
    if (next.all >= base.all + 1 && next.kept >= base.kept) return { kept: true, text, before: base.all, after: next.all, n };
    refused = text;
  }
  return { kept: false, why: `Aucune consigne n’a fait mieux (${say(base.all)} sur ${n} aujourd’hui${after === undefined ? '' : `, ${say(after)} avec`}) : rien n’a changé.`, before: base.all, after, n };
}
export const say = (v: number) => String(v).replace('.', ',');

/* ---------------------------------------------------------------- kept in this browser */
const KEY = 'forge.lesson';
export function lesson(): Lesson | null {
  try { const l = JSON.parse(localStorage.getItem(KEY) || 'null'); return l && typeof l.text === 'string' && l.text ? l : null; } catch { return null; }
}
export function keepLesson(l: Lesson) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch { /* storage blocked */ } }
export function forgetLesson() { try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
/** what the AI that looks at the pages is told */
export const asContext = (text: string) => (text ? `CONSIGNES TIRÉES DES CORRECTIONS DU MONTEUR (elles précisent les règles) : ${text}\n\n` : '');

export function reflectPrompt(wrong: { said: string; before: string; after: string; given: string; why: string; right: string }[], refused: string, now: string): string {
  return 'Tu choisis, pour chaque phrase d’une voix off, la case de comics qui la montre. Le monteur a corrigé plusieurs de tes choix. Comprends SON goût à partir de ces corrections.\n' +
    'Pour chaque erreur, les images viennent par deux, dans l’ordre : ce que tu avais choisi, puis ce que le monteur veut (s’il y a moins d’images que d’erreurs, elles concernent les premières).\n\n' +
    wrong.map((x, i) => `ERREUR ${i + 1}\nphrase : « ${x.said} »\navant : ${x.before || '(début)'}\naprès : ${x.after || '(fin)'}\ntu avais pris : ${x.given || 'rien'}${x.why ? ` (ta raison : ${x.why})` : ''}\nle monteur veut : ${x.right}`).join('\n\n') +
    `\n\n${now ? `CONSIGNE DÉJÀ EN PLACE, à garder si elle reste juste : ${now}\n\n` : ''}${refused ? `CONSIGNE ESSAYÉE SANS SUCCÈS, prends une autre piste : ${refused}\n\n` : ''}` +
    'Écris UNE consigne générale (3 phrases au plus, 500 caractères au plus) qui t’aurait évité ces erreurs ET qui servira pour d’autres comics : quel genre d’image préférer, quand, et pourquoi. ' +
    'Ne cite ni numéro de case, ni phrase, ni nom de personnage. Réponds seulement avec ce JSON : {"consigne":"…"}';
}

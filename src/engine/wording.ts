/**
 * WORDING — what weakens a script read aloud, in French: words that say the same thing twice (« monter en haut »),
 * three sentences that start the same way, a run of the same sound that trips the tongue. Advice only, the
 * script is never rewritten. Ideas: write-good (weak wording), retext (repeated words), textstat (long words). Pure.
 */
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'");

/** [what is said, what is enough] */
const TWICE: [RegExp, string][] = [
  [/\bmonte\w* en haut\b/, 'monter'], [/\bdescend\w* en bas\b/, 'descendre'], [/\bsort\w* dehors\b/, 'sortir'], [/\bentre[rz]? (a l'interieur|dedans)\b/, 'entrer'],
  [/\bau jour d'aujourd'hui\b/, 'aujourd’hui'], [/\bprevo\w+ (a l'avance|d'avance)\b/, 'prévoir'], [/\bpuis (ensuite|apres)\b/, 'puis'], [/\bcar en effet\b/, 'car'],
  [/\bmais (pourtant|cependant|toutefois)\b/, 'mais'], [/\bplus (meilleur|pire)\w*\b/, 'meilleur, pire'], [/\btout a fait unique\b/, 'unique'], [/\bcollabor\w+ ensemble\b/, 'collaborer'],
  [/\b(reuni\w*|uni\w*|rassembl\w*) ensemble\b/, 'réunis'], [/\brepet\w+ (encore|de nouveau|a nouveau)\b/, 'répéter'], [/\brecul\w+ en arriere\b/, 'reculer'], [/\bavanc\w+ en avant\b/, 'avancer'],
  [/\bmarche a pied\b/, 'marche'], [/\bvoire meme\b/, 'voire'], [/\bs'averer? vrai\w*\b/, 's’avérer'], [/\bpetit detail\b/, 'détail'], [/\bopposant adverse\b/, 'adversaire'],
  [/\bcomme par exemple\b/, 'par exemple'], [/\bgagn\w+ la victoire\b/, 'gagner'], [/\bfaux pretexte\b/, 'prétexte'], [/\bpremiere? priorite\b/, 'priorité'],
  [/\bdeux jumeaux\b/, 'jumeaux'], [/\bmort\w* (sans vie|decede\w*)\b/, 'mort'], [/\btu\w* mort\w*\b/, 'tué'], [/\bhasard imprevu\b/, 'hasard'], [/\bsecret cache\b/, 'secret'],
];
export function saidTwice(text: string): { said: string; enough: string }[] {
  const p = plain(text);
  return TWICE.flatMap(([re, enough]) => { const m = re.exec(p); return m ? [{ said: text.slice(m.index, m.index + m[0].length), enough }] : []; });
}

/** three sentences in a row that open on the same word: the voice sounds like a list */
export function sameOpening(sentences: string[]): { word: string; at: number } | null {
  const first = sentences.map((s) => plain(s).match(/[a-z']+/)?.[0] ?? '');
  for (let i = 2; i < first.length; i++) if (first[i].length > 1 && first[i] === first[i - 1] && first[i] === first[i - 2]) return { word: sentences[i].trim().split(/\s+/)[0].replace(/[,.]$/, ''), at: i - 2 };
  return null;
}

/** the first sound of a word, enough to hear « ces six serpents sifflent » */
const attack = (w: string) => { const p = plain(w).replace(/^[ldjmtscn]'/, ''); return /^(ch|sh|sch)/.test(p) ? 'ch' : /^(s|c(?=[eiy])|z)/.test(p) ? 's' : /^(ph|f)/.test(p) ? 'f' : /^(qu|k|c(?=[aou]|[lr]))/.test(p) ? 'k' : /^(tr|dr|pr|br|cr|gr|kr|fr|vr|pl|bl)/.exec(p)?.[0] ?? (/^(j|g(?=[eiy]))/.test(p) ? 'ch' : ''); };
/** a run of words that trips the tongue: four attacks alike (« s » and « ch » trip each other) among six words */
export function tongueTwister(sentence: string): string | null {
  const ws = sentence.split(/\s+/).filter((w) => /\p{L}{3,}/u.test(w)), a = ws.map(attack);
  for (let i = 0; i + 4 <= ws.length; i++) {
    const win = a.slice(i, i + 6), k = (s: string) => win.filter((x) => x === s).length;
    if (k('s') + k('ch') >= 4 && k('s') && k('ch')) return ws.slice(i, i + win.length).join(' ');
    const hit = [...new Set(win)].find((s) => s && s !== 'k' && k(s) >= 4);
    if (hit) return ws.slice(i, i + win.length).join(' ');
  }
  return null;
}

/** all of it, in sentences the user can act on */
export function wordingAdvice(sentences: string[]): string[] {
  const tips = sentences.flatMap(saidTwice).slice(0, 3).map((x) => `« ${x.said} » dit deux fois la même chose : « ${x.enough} » suffit.`);
  const o = sameOpening(sentences);
  if (o) tips.push(`Trois phrases de suite commencent par « ${o.word} » : change une des attaques, la voix paraîtra moins récitée.`);
  const t = sentences.map(tongueTwister).find(Boolean);
  if (t) tips.push(`Difficile à dire d’une traite : « ${t} ». Remplace un mot, tu éviteras de reprendre.`);
  return tips;
}

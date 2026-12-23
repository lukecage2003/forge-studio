import type { VideoLang } from './lang';

/**
 * A number as it is said: « 1941 » → « mille neuf cent quarante et un ». The words of a take are laid on the voice
 * letter by letter (./wordAlign): a number written in figures had no letters, so it kept its loose time. The step
 * comes from ctc-forced-aligner (Mahmoud Ashraf, https://github.com/MahmoudAshraf97/ctc-forced-aligner), which
 * writes the text the way it is read before aligning it; the spelling itself is ours.
 */
const FR = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize'];
const FR10 = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
const EN = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN10 = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function fr(n: number): string {
  if (n < 17) return FR[n];
  if (n < 20) return `dix ${FR[n - 10]}`;
  if (n < 70) { const t = Math.floor(n / 10), u = n % 10; return FR10[t] + (u === 1 ? ' et un' : u ? ` ${FR[u]}` : ''); }
  if (n < 80) return n === 71 ? 'soixante et onze' : `soixante ${fr(n - 60)}`;
  if (n < 100) return n === 80 ? 'quatre vingts' : `quatre vingt ${fr(n - 80)}`;
  if (n < 1000) { const c = Math.floor(n / 100), r = n % 100; return `${c > 1 ? `${FR[c]} ` : ''}cent${c > 1 && !r ? 's' : ''}${r ? ` ${fr(r)}` : ''}`; }
  if (n < 1e6) { const m = Math.floor(n / 1000), r = n % 1000; return `${m > 1 ? `${fr(m)} ` : ''}mille${r ? ` ${fr(r)}` : ''}`; }
  for (const [v, w] of [[1e9, 'milliard'], [1e6, 'million']] as const) if (n >= v) { const m = Math.floor(n / v), r = n % v; return `${fr(m)} ${w}${m > 1 ? 's' : ''}${r ? ` ${fr(r)}` : ''}`; }
  return '';
}
function en(n: number): string {
  if (n < 20) return EN[n];
  if (n < 100) return EN10[Math.floor(n / 10)] + (n % 10 ? ` ${EN[n % 10]}` : '');
  if (n < 1000) return `${EN[Math.floor(n / 100)]} hundred${n % 100 ? ` ${en(n % 100)}` : ''}`;
  for (const [v, w] of [[1e9, 'billion'], [1e6, 'million'], [1000, 'thousand']] as const) if (n >= v) return `${en(Math.floor(n / v))} ${w}${n % v ? ` ${en(n % v)}` : ''}`;
  return '';
}
/** a year in English goes by pairs: nineteen forty one */
const enYear = (n: number) => `${en(Math.floor(n / 100))} ${n % 100 === 0 ? 'hundred' : n % 100 < 10 ? `oh ${EN[n % 100]}` : en(n % 100)}`;

const SIGNS: Record<VideoLang, Record<string, string>> = {
  fr: { '%': 'pour cent', '€': 'euros', $: 'dollars', '#': 'numéro' },
  en: { '%': 'percent', '€': 'euros', $: 'dollars', '#': 'number' },
};

/** the word as it is said; null when it holds no number, or one whose reading can't be known (a date, a code) */
export function saidNumber(word: string, lang: VideoLang): string | null {
  const w = word.toLowerCase().replace(/[’`]/g, "'").replace(/^[^\p{L}\d#$€]+|[^\p{L}\d%€$]+$/gu, '');
  const m = /^(?:([ldn]|qu)')?([#$€])?(\d{1,3}(?:[\s.,\u00a0\u202f]\d{3})+|\d{1,12})(?:[.,](\d{1,2}))?(ers?|ère|ères|er|es|e|ème|èmes|eme|nd|nde|st|rd|th|s)?([%€$])?$/u.exec(w);
  if (!m) return null;
  const [, elided, before, figures, decimals, tail, after] = m, raw = figures.replace(/\D/g, ''), n = Number(raw);
  // « 007 » is said figure by figure
  let said = raw.length > 1 && raw[0] === '0' ? [...raw].map((d) => (lang === 'fr' ? FR : EN)[+d]).join(' ')
    : lang === 'fr' ? fr(n) : /^\d{4}$/.test(figures) && !before && !after && !decimals && n >= 1100 && n < 2000 ? enYear(n) : en(n);
  if (tail) {
    if (lang === 'fr') {
      if (n === 1 && /^[eè]r/.test(tail)) said = tail.startsWith('è') ? 'première' : 'premier';
      else if (/^(e|è)/.test(tail) && !/^[eè]r/.test(tail)) said = `${said.replace(/s$/, (x) => (/(vingts|cents|millions|milliards)$/.test(said) ? '' : x)).replace(/e$/, '').replace(/cinq$/, 'cinqu').replace(/neuf$/, 'neuv')}ième`;
      else return null;
    } else if (tail === 's') said = said.replace(/y$/, 'ie') + 's';
    else {
      const odd: Record<string, string> = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }, last = said.split(' ').pop()!;
      said = said.slice(0, said.length - last.length) + (odd[last] ?? `${last.replace(/y$/, 'ie')}th`);
    }
  }
  if (decimals) said += `${lang === 'fr' ? ' virgule ' : ' point '}${lang === 'fr' ? (decimals[0] === '0' && decimals.length > 1 ? `zéro ${fr(+decimals[1])}` : fr(+decimals)) : [...decimals].map((d) => EN[+d]).join(' ')}`;
  const S = SIGNS[lang];
  if (before === '#') said = `${S['#']} ${said}`; else if (before) said += ` ${S[before]}`;
  if (after) said += ` ${S[after]}`;
  return (elided ? `${elided}'` : '') + said;
}

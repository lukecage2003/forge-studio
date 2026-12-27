import type { Project, Word } from '../types';

/**
 * Names of the comic (characters, places, teams) gathered from everything
 * Forge knows: the web research, the panels' characters, the user's script,
 * and words that recur across pages. Used to fix names that speech
 * recognition misspells ("Janie" → "Janey") and to tag panels with characters.
 */
const COMMON = new Set(('about after again against all also always another around because been before being between both came come could does down each even every first from going good great have here into just know like little long look made make many more most much must never only other over said same should since some still such take than that their them then there these they thing think this those through time under very want well were what when where which while will with would your yeah okay right something nothing everything anything people world never really cette leurs alors avant après encore toujours jamais rien tout tous aussi comme quand puis parce quelque chose monde temps').split(' '));

const norm = (w: string) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');

export interface Name { name: string; aliases: string[]; strong: boolean }

/** « C'est », « L'homme », « J'arrive »: a small word joined to another, not a name (« T'Orek » is one) */
const JOINED = /^(l|d|j|m|t|s|n|c|qu)['’](\p{Ll}|[aeiouyhàâéèêëîïôû])/iu;
/** « Suis-moi », « Vient-il »: a verb and its pronoun */
const ORDER = /-(moi|toi|lui|le|la|les|leur|nous|vous|je|tu|il|ils|elle|elles|on|ce|t|y|en)$/i;
const OPENERS = new Set('bonjour bonsoir salut merci voila voici pendant pourtant ensuite soudain enfin aujourd aujourdhui hello thanks'.split(' '));
export function comicNames(p: Project): Name[] {
  const map = new Map<string, Name>();
  const add = (name: string, strong: boolean, aliases: string[] = []) => {
    const k = norm(name);
    if (k.length < 3 || COMMON.has(k)) return;
    const cur = map.get(k);
    if (cur) { cur.strong ||= strong; cur.aliases.push(...aliases); } else map.set(k, { name, aliases, strong });
  };
  for (const c of p.research?.characters ?? []) add(c.name, true, c.aliases ?? []);
  for (const s of p.shots) for (const c of s.chars ?? []) add(c, true);
  // capitalised words of the script (not after a full stop)
  const small = new Set([...(p.script ?? '').matchAll(/(?<![\p{L}'’-])\p{Ll}[\p{L}'’-]{3,}/gu)].map((m) => m[0]));
  for (const m of (p.script ?? '').matchAll(/(?<![.!?]\s)(?<!^)\b(\p{Lu}[\p{L}'’-]{3,})/gu)) {
    // the first word of a line or of a quote has a capital too: a word also written small is not a name
    if ((JOINED.test(m[1]) && !/^[tn]['’]\p{Lu}/iu.test(m[1])) || ORDER.test(m[1]) || OPENERS.has(norm(m[1])) || small.has(m[1].toLowerCase())) continue;
    add(m[1], true);
  }
  // words recurring on several pages of the comic
  const pagesOf = new Map<string, Set<string>>();
  for (const s of p.shots) {
    for (const t of (s.text ?? '').split(/\s+/)) {
      const k = norm(t);
      if (k.length < 5 || COMMON.has(k)) continue;
      (pagesOf.get(k) ?? pagesOf.set(k, new Set()).get(k)!).add(s.pageId ?? '');
    }
  }
  for (const [k, pg] of pagesOf) if (pg.size >= 3 && !map.has(k)) add(k.charAt(0).toUpperCase() + k.slice(1), false);
  return [...map.values()];
}

/**
 * Names written with an apostrophe in the balloons (T'CHALLA, N'KONO, D'KEN): no English word looks like that
 * (I'LL, WE'RE, DON'T do not) and no French elision either (L'HOMME, D'ACCORD: always before a vowel or an H),
 * so once is enough, and the balloon gives the right spelling.
 */
export function balloonNames(texts: string[]): string[] {
  const out = new Map<string, string>();
  for (const t of texts) for (const m of t.matchAll(/(?<![\p{L}'’])(\p{L})['’]((?![aeiouyhàâéèêëîïôû])\p{L}{3,})/giu)) {
    const k = norm(m[1] + m[2]);
    if (k !== 'oclock' && !out.has(k)) out.set(k, `${m[1].toUpperCase()}'${m[2][0].toUpperCase()}${m[2].slice(1).toLowerCase()}`);
  }
  return [...out.values()];
}

const consonants = (s: string) => s.replace(/[aeiouy]/g, '');
/**
 * Those names heard by a speech model: written in lower case, or cut in two (« un balo » for N'Balo, « et zekoran »
 * for Z'Koran). Same consonants in the same order and at most one sound of difference (two when it was cut in two).
 */
export function hearNames(words: Word[], names: string[]): { words: Word[]; fixed: number } {
  const forms = names.map((f) => ({ f, p: phon(norm(f)) })).filter((x) => consonants(x.p).length >= 3);
  const bare = (w: string) => /^([^\p{L}]*)(.*?)([^\p{L}]*)$/u.exec(w)!;
  const near = (s: string, max: number) => {
    const p = phon(s);
    return forms.map((x) => ({ x, d: consonants(p) === consonants(x.p) ? lev(p, x.p) : 9 })).filter((q) => q.d <= max).sort((a, b) => a.d - b.d)[0]?.x.f;
  };
  const out: Word[] = [];
  let fixed = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i], [, pre, core, post] = bare(w.w), k = norm(core);
    if (names.some((n) => norm(n) === k)) { const f = names.find((n) => norm(n) === k)!; if (core !== f) fixed++; out.push({ ...w, w: pre + f + post }); continue; }
    // written as a name but without its first sound (« Koran » for Z'Koran), or with a neighbour of it (« Zporan »)
    const clipped = () => {
      if (k.length < 5 || !/^\p{Lu}\p{Ll}/u.test(core)) return undefined;
      const p = phon(k), vowels = (x: string) => x.replace(/[^aeiouy]/g, '');
      return forms.find((x) => phon(norm(x.f.slice(2))) === p)?.f ?? forms.find((x) => x.p[0] === p[0] && x.p.length === p.length && vowels(x.p) === vowels(p) && lev(x.p, p) === 1)?.f;
    };
    const one = k.length >= 5 ? near(k, 1) ?? clipped() : undefined;
    if (one) { fixed++; out.push({ ...w, w: pre + one + post }); continue; }
    const next = words[i + 1];
    if (next && k.length && k.length <= 3 && !post && next.s - w.e < 0.35) {
      const [, , c2, post2] = bare(next.w), n2 = norm(c2);
      // the next word is the name by itself: this one is a word of its own (« et Zekoran »)
      const two = n2.length >= 4 && !names.some((n) => norm(n) === n2) && !(n2.length >= 5 && near(n2, 1)) ? near(k + n2, 2) : undefined;
      if (two) { fixed++; out.push({ ...next, w: pre + two + post2, s: w.s }); i++; continue; }
    }
    out.push(w);
  }
  return { words: out, fixed };
}

/**
 * Peoples and languages the balloons name and speech recognition swaps for a commoner word (« arcadien » heard for
 * ARKADIAN): only when both sound the same letter for letter, so a French word that merely looks alike stays.
 * A people's name heard without its silent « s » after a plural word gets it back (« les Zorandai » → « Zorandais »).
 */
export function hearPeoples(words: Word[], texts: string[]): { words: Word[]; fixed: number } {
  const sound = (k: string) => k.replace(/ians?$|iens?$/, 'ien').replace(/[ckq]+/g, 'k').replace(/(.)\1+/g, '$1');
  const known = new Map<string, string>();
  for (const t of texts) for (const m of t.matchAll(/\p{L}{4,}ian\b/giu)) { const k = norm(m[0]); known.set(sound(k), k.replace(/ian$/, 'ien')); }
  let fixed = 0;
  const out = words.map((w, i) => {
    if (/^\p{Lu}\p{L}{3,}ai[^\p{L}]*$/u.test(w.w) && /^(les|des|aux|ces|nos|vos|leurs)$/i.test(words[i - 1]?.w ?? '')) { fixed++; return { ...w, w: w.w.replace(/ai([^\p{L}]*)$/u, 'ais$1') }; }
    const m = /^(.*?)(\p{L}{4,}ien)(s?)([^\p{L}]*)$/iu.exec(w.w), to = m && known.get(sound(norm(m[2])));
    if (!m || !to || norm(m[2]) === to) return w;
    fixed++;
    return { ...w, w: m[1] + (/^\p{Lu}/u.test(m[2]) ? to[0].toUpperCase() + to.slice(1) : to) + m[3] + m[4] };
  });
  return { words: out, fixed };
}

function lev(a: string, b: string) {
  const m = a.length, n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

/** rough phonetic key (French + English): how a name sounds, not how it's spelt */
function phon(k: string) {
  return k
    .replace(/ph/g, 'f').replace(/[ckq]+/g, 'k').replace(/z/g, 's').replace(/dt\b|d\b/g, 't')
    .replace(/e?au/g, 'o').replace(/(ey|ie|y|ee|ea)/g, 'i').replace(/(ou|oo|w)/g, 'u')
    .replace(/h/g, '').replace(/(.)\1+/g, '$1').replace(/e\b/g, '');
}

/** fix misspelt names in a transcript; returns the corrected words and how many changed */
export function correctNames(words: Word[], names: Name[]): { words: Word[]; fixed: number } {
  // every part of a multi-word name is a form of its own ("Janey Slater" → Janey, Slater)
  const forms = names.flatMap((n) => [n.name, ...n.aliases].flatMap((f) => [f, ...f.split(/\s+/)]).map((f) => ({ f, k: norm(f), strong: n.strong })))
    .filter((x) => x.k.length >= 4);
  let fixed = 0;
  const out = words.map((w) => {
    const m = /^([^\p{L}]*)([\p{L}'’-]+)([^\p{L}]*)$/u.exec(w.w);
    if (!m || !/^\p{Lu}/u.test(m[2])) return w;
    const k = norm(m[2]);
    if (k.length < 4 || COMMON.has(k)) return w;
    let best: { f: string; sim: number } | null = null;
    for (const x of forms) {
      if (Math.abs(x.k.length - k.length) > 3) continue;
      const a = phon(k), b = phon(x.k);
      const sim = Math.max(1 - lev(k, x.k) / Math.max(k.length, x.k.length), 1 - lev(a, b) / Math.max(a.length, b.length, 1));
      if (sim >= (x.strong ? 0.75 : 0.84) && norm(x.f) !== k && (!best || sim > best.sim)) best = { f: x.f, sim };
    }
    if (!best) return w;
    fixed++;
    return { ...w, w: m[1] + best.f + m[3] };
  });
  return { words: out, fixed };
}

/** add characters to panels whose text mentions them (local, after OCR) */
export function tagCharacters(p: Project): Project {
  const names = comicNames(p).filter((n) => n.strong);
  if (!names.length) return p;
  return {
    ...p,
    shots: p.shots.map((s) => {
      if (!s.text) return s;
      const t = ' ' + norm(s.text.replace(/\s+/g, ' ')).replace(/\s/g, '') + ' ';
      const raw = ' ' + s.text.toLowerCase() + ' ';
      const hits = names.filter((n) => [n.name, ...n.aliases].some((f) => f.length >= 3 && (raw.includes(' ' + f.toLowerCase()) || t.includes(norm(f)))));
      if (!hits.length) return s;
      return { ...s, chars: [...new Set([...(s.chars ?? []), ...hits.map((h) => h.name)])] };
    }),
  };
}

// Builds public/data/francais.txt from the word list « an-array-of-french-words » (MIT, Zeke Sikelianos):
//   node scripts/make-french.mjs <path to its index.json>
// 1. accented words whose letters without accents are not a word themselves, and stand for one word only
// 2. after a line « # », the verbs whose plural is written with « nt » (riposte → ripostent)
// Each line: how many letters are shared with the line above (base 36), then the rest.
import { readFileSync, writeFileSync } from 'node:fs';
const words = JSON.parse(readFileSync(process.argv[2], 'utf8')), all = new Set(words);
const strip = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const by = new Map();
for (const w of words) { const k = strip(w); if (k !== w && !all.has(k)) by.set(k, by.has(k) ? null : w); }
// forms nobody says in a video (« nous mangeâmes », « qu'il mangeât ») only make the file heavier
const rare = /(âmes|âtes|îmes|îtes|ûmes|ûtes|ât|ît|ût|ssions|ssiez|ssent|sses|sse)$/;
const accented = [...by.values()].filter((w) => w && w.length > 3 && w.length < 16 && !rare.test(w) && !w.includes('-')).sort();
const verbs = words.filter((w) => w.endsWith('e') && w.length > 3 && w.length < 14 && all.has(w + 'nt')).sort();
const front = (list) => { let last = ''; return list.map((w) => { let n = 0; while (n < 35 && n < last.length && last[n] === w[n]) n++; last = w; return n.toString(36) + w.slice(n); }).join('\n'); };
writeFileSync('public/data/francais.txt', `${front(accented)}\n#\n${front(verbs)}\n`);
console.log(accented.length, 'mots accentués,', verbs.length, 'verbes');

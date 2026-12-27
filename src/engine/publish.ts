import { creditLine } from './comicInfo';
import { setFrench } from './french';
import type { Project } from '../types';
import { comicNames } from './lexicon';
import { PLATFORMS, type PlatformId } from './delivery';
import { langOf, tr } from './lang';
import { mmss, spoilerSpan } from './notices';

/**
 * PUBLICATION KIT — the text that goes with the video on each platform,
 * written locally from what the project knows (no AI, no invention):
 * the hook of the script, the series named in the imported files, the
 * characters found in the script and in the panels. Each field says where
 * it comes from; everything is a proposal the user edits before posting.
 * Posting itself stays manual: official upload APIs need a developer account
 * per platform, and nothing is sent anywhere from here.
 */

export interface Post {
  platform: PlatformId;
  title: string;
  description: string;
  hashtags: string[];
  /** where each part comes from, shown to the user */
  sources: string[];
}

const words = (s: string) => s.replace(/\s+/g, ' ').trim();
const tag = (s: string) => '#' + s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+(\p{L})?/gu, (_, c: string | undefined) => (c ? c.toUpperCase() : '')).replace(/^\p{L}/u, (c) => c.toUpperCase());

/** series named in the imported files: « The Ultimates (2015) 001.pdf » → The Ultimates */
export function seriesOf(p: Project): string[] {
  const out = new Map<string, number>();
  for (const pg of p.pages) {
    // loose pictures have no series: their « source » is only the word « images »
    if (!pg.source || pg.source === 'images') continue;
    const known = p.comics?.[pg.source]?.series;
    if (known) { out.set(known, (out.get(known) ?? 0) + 1); continue; }
    const src = pg.source.replace(/\.[a-z0-9]{2,4}$/i, '');
    const name = words(src.replace(/[_.]/g, ' ').replace(/\(?\b(19|20)\d{2}\b\)?/g, ' ').replace(/#?\b\d{1,4}\b.*$/, ' ').replace(/\b(vol|v|n°|no|tome|issue)\.?\s*$/i, ''));
    if (name.length >= 3 && /\p{L}{3}/u.test(name)) out.set(name, (out.get(name) ?? 0) + 1);
  }
  return [...out.entries()].sort((a, b) => b[1] - a[1]).map(([n]) => n);
}

/** the first sentence of the script: the hook */
export function hookOf(p: Project): string {
  const s = (p.script ?? '').split(/(?<=[.!?…])\s+/).map(words).find((x) => x.length > 12);
  return s ?? '';
}

export function buildPost(p: Project, id: PlatformId): Post {
  const pf = PLATFORMS[id];
  const sources: string[] = [];
  const series = seriesOf(p);
  const names = comicNames(p).filter((n) => n.strong).map((n) => n.name).slice(0, 6);
  const hook = hookOf(p);
  const en = langOf(p) === 'en';
  const base0 = words(p.name && !/^nouveau projet|sans titre/i.test(p.name) ? p.name : hook || series[0] || tr(p, 'fallbackTitle'));
  // two parts: the number goes in the text (never on screen), once
  const base = p.short?.title ? p.short.title : p.part ? `${base0.replace(/\s*\((partie|part) \d\/2\)$/i, '')} (${en ? 'part' : 'partie'} ${p.part.n}/2)` : base0;
  // series mode: the episode number is in the title (once)
  const title = (p.episode && !/(é|e)pisode\s*\d+/i.test(base) ? `${base} — ${tr(p, 'episode')} ${p.episode}` : base).slice(0, id === 'shorts' ? 100 : 150);
  sources.push(p.short?.title ? 'titre : une phrase de ce passage' : p.name ? 'titre : nom du projet' : hook ? 'titre : première phrase du script' : 'titre : série importée');
  const lines = [hook, series.length ? `📚 ${series.slice(0, 2).join(' · ')}` : '', names.length ? `${tr(p, 'featuring')} : ${names.slice(0, 4).join(', ')}.`.replace(' : ', langOf(p) === 'en' ? ': ' : ' : ') : ''].filter(Boolean);
  if (p.part) lines.push(p.part.n === 1 ? (en ? 'Part 2 is on my profile 👀' : 'La partie 2 est sur mon profil 👀') : (en ? 'Missed part 1? It’s on my profile.' : 'Tu as raté la partie 1 ? Elle est sur mon profil.'));
  if (p.short) lines.push(en ? 'The full video is on my channel.' : 'La vidéo complète est sur ma chaîne.');
  if (p.reply?.text.trim()) { lines.unshift(en ? `Reply${p.reply.who?.trim() ? ` to ${p.reply.who.trim()}` : ''}: “${p.reply.text.trim()}”` : `Réponse${p.reply.who?.trim() ? ` à ${p.reply.who.trim()}` : ''} : « ${p.reply.text.trim()} »`); sources.push('réponse : le commentaire que tu as collé'); }
  const spoil = spoilerSpan(p); if (spoil) { lines.unshift(spoil.end ? (en ? `⚠️ Spoilers from ${mmss(spoil.s)}` : `⚠️ Spoilers à partir de ${mmss(spoil.s)}`) : en ? `⚠️ Spoilers from ${mmss(spoil.s)} to ${mmss(Math.ceil(spoil.e))}` : `⚠️ Spoilers de ${mmss(spoil.s)} à ${mmss(Math.ceil(spoil.e))}`); sources.push('spoilers : le passage que tu as marqué'); }
  if (hook) sources.push('description : accroche du script');
  if (series.length) sources.push(`série : nom des fichiers importés (${series[0]})`);
  if (names.length) sources.push(`noms cités : trouvés dans le script et les cases (${names.slice(0, 3).join(', ')})`);
  // the words the script repeats (names, the event) make the search keywords
  const counts = new Map<string, number>();
  for (const w of (p.script ?? '').match(/\b\p{Lu}[\p{L}'’-]{3,}\b/gu) ?? []) if (!/^(The|This|That|They|But|And|When|What|Who|His|Her|Their|There|Then|Most|Nobody|Number|Which|Here|Les|Des|Une|Mais|Dans|Pour|Quand)$/.test(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  const topics = [...counts.entries()].filter(([w]) => !names.includes(w)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => w);
  const text = `${p.script ?? ''} ${series.join(' ')}`.toLowerCase();
  const pub = /\b(marvel|avengers|x-men|spider|galactus|wakanda|ultimates)\b/.test(text) ? '#marvel' : /\b(dc|batman|superman|watchmen|justice league|gotham)\b/.test(text) ? '#dccomics' : '';
  const pool = [...series.slice(0, 1).map(tag), ...names.slice(0, 3).map(tag), ...topics.map(tag), ...(pub ? [pub] : []), '#comics', id === 'shorts' ? '#shorts' : id === 'tiktok' ? '#comicstok' : langOf(p) === 'en' ? '#comicbooks' : '#bd'];
  if (topics.length) sources.push(`mots-clés : répétés dans le script (${topics.join(', ')})`);
  const hashtags = [...new Set(pool.filter((h) => h.length > 2))].slice(0, pf.hashtagsMax);
  if (p.comicSources?.length) {
    // every fact of an Encyclopédie script is backed by an issue and a page: they go in the description
    lines.push('', 'Sources :', ...p.comicSources.map((s) => `- ${s.label}, p. ${s.pages.join(', ')}`));
    sources.push('sources : numéros et pages envoyés par l’Encyclopédie Comics');
  }
  // who made the comics really shown, read in the archives
  const shown = new Set(p.shots.map((s) => p.pages.find((g) => g.id === s.pageId)?.source)), cards = Object.entries(p.comics ?? {}).filter(([k]) => shown.has(k)).map(([, c]) => creditLine(c, en)).filter(Boolean);
  if (cards.length) {
    lines.push('', en ? 'Comics:' : 'Comics :', ...[...new Set(cards)].slice(0, 6).map((c) => `- ${c}`));
    sources.push('comics et auteurs : fiche ComicInfo.xml des archives importées');
  }
  const description = words(lines.join('\n')) ? lines.join('\n') + `\n\n${hashtags.join(' ')}` : hashtags.join(' ');
  const set = en ? (t: string) => t : setFrench;
  return { platform: id, title: set(title), description: set(description), hashtags, sources };
}

/** the text file of a post, ready to paste */
export function postText(post: Post) {
  return `${PLATFORMS[post.platform].label}\n\nTITRE\n${post.title}\n\nDESCRIPTION\n${post.description}\n\nHASHTAGS\n${post.hashtags.join(' ')}\n\nD’OÙ VIENT CE TEXTE\n- ${post.sources.join('\n- ')}\n\nÀ relire avant de publier : rien n’a été envoyé.\n`;
}

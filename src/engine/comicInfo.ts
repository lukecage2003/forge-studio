/**
 * WHO MADE THE COMIC — ComicInfo.xml, the card many archives carry (Anansi standard, github.com/anansi-project/comicinfo,
 * MIT): series, issue, writers, artists, publisher. Forge credits them in the publication text, and names the source
 * from it rather than from the file name.
 */
export interface ComicCard { series?: string; number?: string; title?: string; writers?: string[]; artists?: string[]; publisher?: string; year?: number }

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => (e[0] === '#' ? String.fromCodePoint(Math.min(0x10ffff, parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10) || 32)) : ENT[e.toLowerCase()] ?? m)).replace(/\s+/g, ' ').trim();
export function comicCard(xml: string): ComicCard | null {
  const get = (tag: string) => { const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i').exec(xml), v = m && plain(m[1]).slice(0, 200); return v || undefined; };
  const people = (...tags: string[]) => { const v = [...new Set(tags.flatMap((t) => (get(t) ?? '').split(/\s*[,;]\s*/)).filter(Boolean))].slice(0, 4); return v.length ? v : undefined; };
  const y = Number(get('Year')), card: ComicCard = { series: get('Series'), number: get('Number'), title: get('Title'), writers: people('Writer'), artists: people('Penciller', 'Inker'), publisher: get('Publisher'), year: y > 1800 && y < 2200 ? y : undefined };
  for (const k of Object.keys(card) as (keyof ComicCard)[]) if (card[k] === undefined) delete card[k];
  return Object.keys(card).length ? card : null;
}
/** « Série #3 » */
export const cardLabel = (c: ComicCard) => (c.series ? `${c.series}${c.number ? ` #${c.number.replace(/^0+(?=\d)/, '')}` : ''}` : '');
/** « Série #3 (Éditeur, 2013), scénario : A, dessin : B » */
export function creditLine(c: ComicCard, en = false): string {
  const who = [c.publisher, c.year].filter(Boolean).join(', '), l = cardLabel(c) || c.title || '';
  const by = [c.writers?.length ? `${en ? 'writer: ' : 'scénario : '}${c.writers.join(', ')}` : '', c.artists?.length ? `${en ? 'art: ' : 'dessin : '}${c.artists.join(', ')}` : ''].filter(Boolean);
  return [`${l}${who ? `${l ? ' ' : ''}(${who})` : ''}`, ...by].filter(Boolean).join(', ');
}

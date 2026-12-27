/**
 * THE WEEK OF POSTS — the videos ready to go, one a day per language: part 2 the day after its part 1,
 * the French and English versions of the same video on the same day (each at its own hour), the hook
 * variants on the next days. Hours are the user's (defaults to adjust from their own statistics).
 * Gives a calendar file (.ics) any phone agenda opens. Pure.
 */
export interface PlanItem { id: string; name: string }
export interface Slot { id: string; name: string; date: string; time: string; lang: 'fr' | 'en'; why: string }

const PART = /\s*\((?:partie|part) (\d)\/2\)/i, LANG = /\s*\((FR|EN)\)$/i, HOOK = /\s*\(accroche ([BC])\)$/i;

export function describe(name: string): { base: string; part: number | null; lang: 'fr' | 'en' | null; hook: string | null } {
  const lang = name.match(LANG)?.[1]?.toLowerCase() as 'fr' | 'en' | undefined;
  const part = name.match(PART)?.[1];
  const hook = name.match(HOOK)?.[1] ?? null;
  const base = name.replace(LANG, '').replace(HOOK, '').replace(PART, '').trim();
  return { base, part: part ? +part : null, lang: lang ?? null, hook };
}

const day = (d: Date, k: number) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + k); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export function weekPlan(items: PlanItem[], start: Date, hours: { fr: string; en: string }, langOf: (i: PlanItem) => 'fr' | 'en', /** days already taken */ taken: { date: string; lang: 'fr' | 'en' }[] = []): Slot[] {
  const info = items.map((i) => ({ i, d: describe(i.name), lang: describe(i.name).lang ?? langOf(i) }));
  // one story = one base name; its posts in the order they must come out
  const stories = new Map<string, typeof info>();
  for (const x of info) stories.set(x.d.base.toLowerCase(), [...(stories.get(x.d.base.toLowerCase()) ?? []), x]);
  const used = new Map<string, Set<string>>();      // date → languages already posted that day
  for (const t of taken) used.set(t.date, new Set([...(used.get(t.date) ?? []), t.lang]));
  const out: Slot[] = [];
  const free = (from: number, lang: string) => { let k = from; while (used.get(day(start, k))?.has(lang)) k++; return k; };
  const take = (k: number, x: (typeof info)[number], why: string) => {
    const d = day(start, k);
    used.set(d, new Set([...(used.get(d) ?? []), x.lang]));
    out.push({ id: x.i.id, name: x.i.name, date: d, time: hours[x.lang], lang: x.lang, why });
  };
  let next = 0;
  for (const posts of stories.values()) {
    const main = posts.filter((x) => !x.d.hook);
    const k0 = Math.min(...(['fr', 'en'] as const).map((l) => free(next, l)));
    let last = k0;
    for (const lang of ['fr', 'en'] as const) {
      const mine = main.filter((x) => x.lang === lang).sort((a, b) => (a.d.part ?? 0) - (b.d.part ?? 0));
      let k = free(k0, lang);
      for (const x of mine) {
        take(k, x, x.d.part === 2 ? 'partie 2, le lendemain de la partie 1' : x.d.part === 1 ? 'partie 1' : lang === 'en' && main.some((y) => y.lang === 'fr') ? 'même jour que la version française' : 'nouvelle vidéo');
        last = Math.max(last, k); k = free(k + 1, lang);
      }
    }
    // the hook variants: the days after (one A/B test = the same video on different days)
    for (const x of posts.filter((p) => p.d.hook)) { const k = free(last + 1, x.lang); take(k, x, `accroche ${x.d.hook} : même vidéo, autre jour`); last = k; }
    next = k0 + 1;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
}

const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** the plan as a calendar (local time, a 15-minute reminder before each post) */
export function toIcs(slots: Slot[], stamp: string): string {
  const ev = slots.map((s, i) => {
    const t = `${s.date.replace(/-/g, '')}T${s.time.replace(':', '')}00`;
    return ['BEGIN:VEVENT', `UID:forge-${s.date}-${i}-${s.id}@forge`, `DTSTAMP:${stamp}`, `DTSTART:${t}`, 'DURATION:PT15M',
      `SUMMARY:${esc(`Publier : ${s.name}`)}`, `DESCRIPTION:${esc(`${s.lang === 'en' ? 'Anglais' : 'Français'} · ${s.why}. Le kit (vidéo et textes) est dans « exports ».`)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT15M', 'ACTION:DISPLAY', `DESCRIPTION:${esc(`Publier ${s.name}`)}`, 'END:VALARM', 'END:VEVENT'].join('\r\n');
  });
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Forge//Planning//FR', 'CALSCALE:GREGORIAN', ...ev, 'END:VCALENDAR', ''].join('\r\n');
}

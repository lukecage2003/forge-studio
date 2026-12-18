/**
 * WHICH HOOK WON — the statistics exported from TikTok or Instagram (CSV) read on this computer, never
 * sent anywhere. Posts of the same video (same caption) are the hook variants of one A/B test, in the
 * order they were published: A (the strongest picture first), then B, then C. The one that holds best
 * wins (average watch time, else full views, else views); the wins add up per channel, so Forge can
 * tell which opening works for this audience.
 */
export interface StatRow { title: string; date: number | null; views: number | null; avg: number | null; full: number | null }
export interface HookTest { title: string; rows: (StatRow & { letter: string })[]; winner: string; by: string; gain: number }
export type HookWins = Record<'A' | 'B' | 'C', number>;

/** CSV with , or ; and quotes (the exports of both apps, any language) */
export function parseCsv(text: string): string[][] {
  const t = text.replace(/^\uFEFF/, '');
  const head = t.split(/\r?\n/, 1)[0] ?? '';
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : head.includes('\t') && !head.includes(',') ? '\t' : ',';
  const out: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; continue; }
    if (c === '"') q = true;
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell.trim()); if (row.some((x) => x)) out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell.trim()); if (row.some((x) => x)) out.push(row);
  return out;
}

/** « 1,234 », « 1 234 », « 12.5k », « 45 % », « 0:12 », « 12,4 s » → a number (seconds for times) */
export function num(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  const mm = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (mm) return mm[3] != null ? +mm[1] * 3600 + +mm[2] * 60 + +mm[3] : +mm[1] * 60 + +mm[2];
  const k = /k$/.test(s) ? 1e3 : /m$/.test(s) ? 1e6 : 1;
  let d = s.replace(/[%a-z\s\u00a0\u202f]/g, '');
  // « 1,234 » (thousands) or « 12,4 » (decimal comma)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(d)) d = d.replace(/,/g, ''); else d = d.replace(',', '.');
  const n = parseFloat(d);
  return Number.isFinite(n) ? n * k : null;
}

const COL: Record<'title' | 'date' | 'views' | 'avg' | 'full', RegExp> = {
  title: /title|titre|description|caption|l[ée]gende|texte/i,
  date: /date|time|heure|publi|posted/i,
  views: /^(total )?(video )?(views|vues|plays|lectures)|vues|views|plays|lectures/i,
  avg: /average watch|avg\.? watch|watch time.*(avg|average)|dur[ée]e moyenne|temps de (visionnage|lecture) moyen|moyenne/i,
  full: /watched full|full video|completion|regard[ée]e? en entier|vid[ée]o compl[èe]te|termin/i,
};

export function readStats(text: string): StatRow[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const h = rows[0];
  const find = (k: keyof typeof COL, not: number[] = []) => h.findIndex((x, i) => !not.includes(i) && COL[k].test(x));
  const ia = find('avg'), ifu = find('full', [ia]);
  const iv = h.findIndex((x, i) => i !== ia && i !== ifu && COL.views.test(x));
  const it = find('title', [ia, ifu, iv]), id = find('date', [ia, ifu, iv, it]);
  if (it < 0 || (iv < 0 && ia < 0 && ifu < 0)) return [];
  return rows.slice(1).map((r) => {
    const dt = id >= 0 ? Date.parse(r[id]) : NaN;
    return { title: r[it] ?? '', date: Number.isFinite(dt) ? dt : null, views: num(r[iv]), avg: num(r[ia]), full: num(r[ifu]) };
  }).filter((r) => r.title);
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/#\S+/g, '').replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 48);

/** the A/B tests in the statistics: posts with the same caption, in publication order */
export function hookTests(rows: StatRow[]): HookTest[] {
  const groups = new Map<string, StatRow[]>();
  rows.forEach((r) => { const k = norm(r.title); if (k.length >= 8) groups.set(k, [...(groups.get(k) ?? []), r]); });
  const out: HookTest[] = [];
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const sorted = g.every((r) => r.date != null) ? [...g].sort((a, b) => a.date! - b.date!) : g;
    const rows3 = sorted.slice(0, 3).map((r, i) => ({ ...r, letter: 'ABC'[i] }));
    const by: keyof StatRow = rows3.every((r) => r.avg != null) ? 'avg' : rows3.every((r) => r.full != null) ? 'full' : 'views';
    const val = (r: StatRow) => (r[by] as number | null) ?? -1;
    const best = rows3.reduce((a, b) => (val(b) > val(a) ? b : a));
    const rest = rows3.filter((r) => r !== best).map(val);
    const second = Math.max(...rest);
    out.push({ title: g[0].title, rows: rows3, winner: best.letter, by: by === 'avg' ? 'durée moyenne regardée' : by === 'full' ? 'vues jusqu’au bout' : 'vues', gain: second > 0 ? val(best) / second - 1 : 0 });
  }
  return out;
}

/** the wins of each opening, added to the ones already counted (a test counts once: by its caption) */
export function addWins(prev: { wins: HookWins; seen: string[] }, tests: HookTest[]): { wins: HookWins; seen: string[] } {
  const wins = { ...prev.wins }, seen = [...prev.seen];
  for (const t of tests) {
    const k = norm(t.title);
    if (seen.includes(k) || t.gain < 0.03) continue;    // a tie teaches nothing
    wins[t.winner as keyof HookWins]++; seen.push(k);
  }
  return { wins, seen: seen.slice(-200) };
}

/** what the channel's tests say: the opening to start with, once there is enough evidence (3 tests, a clear lead) */
export function hookLesson(w: HookWins): { rank: 0 | 1 | 2; text: string } | null {
  const n = w.A + w.B + w.C;
  if (n < 3) return n ? { rank: 0, text: `${n} test${n > 1 ? 's' : ''} lu${n > 1 ? 's' : ''} : encore trop peu pour conclure (3 au moins).` } : null;
  const order = (['A', 'B', 'C'] as const).map((l, i) => ({ l, i: i as 0 | 1 | 2, v: w[l] })).sort((a, b) => b.v - a.v);
  const lead = order[0];
  if (lead.v / n < 0.5) return { rank: 0, text: `Sur ${n} tests, aucune accroche ne gagne nettement (A ${w.A}, B ${w.B}, C ${w.C}).` };
  const what = ['l’image la plus forte', 'la deuxième image forte', 'la troisième image forte'][lead.i];
  return { rank: lead.i, text: `Sur ${n} tests, l’accroche ${lead.l} (${what} en premier) gagne ${lead.v} fois.` };
}

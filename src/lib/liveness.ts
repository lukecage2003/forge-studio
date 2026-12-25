/**
 * DOES FORGE ANSWER AT ONCE? — the time between a click or a key and the picture that follows, as web-vitals (Google,
 * Apache 2.0) measures it: the slowest but one in fifty. Kept in memory only, told in « Copier la mesure de mon PC ».
 */
const slow = new Map<number, { ms: number; on: string }>();
let count = 0, frozen = 0, longest = 0;
const nameOf = (n: Node | null | undefined) => { const e = n instanceof Element ? n.closest('button, input, select, canvas, li, [role]') ?? n : null; return e ? (e.getAttribute('aria-label') || e.classList[0] || e.tagName).slice(0, 40).toLowerCase() : ''; };
type Ev = PerformanceEntry & { interactionId?: number; target?: Node | null };

export function installLiveness() {
  if (typeof PerformanceObserver === 'undefined') return;
  const watch = (type: string, f: (e: Ev) => void, more = {}) => { try { new PerformanceObserver((l) => l.getEntries().forEach((e) => f(e as Ev))).observe({ type, buffered: true, ...more } as PerformanceObserverInit); } catch { /* not measured by this browser */ } };
  watch('event', (e) => {
    if (!e.interactionId) return;
    const had = slow.get(e.interactionId);
    if (!had) count++;
    if (!had || e.duration > had.ms) slow.set(e.interactionId, { ms: e.duration, on: nameOf(e.target) || had?.on || e.name });
    // the slowest hundred are enough to know the worst ones
    if (slow.size > 200) for (const [k] of [...slow].sort((a, b) => a[1].ms - b[1].ms).slice(0, 100)) slow.delete(k);
  }, { durationThreshold: 16 });
  watch('longtask', (e) => { if (e.duration >= 200) { frozen++; longest = Math.max(longest, e.duration); } });
}
/** the slowest answer, one in fifty set aside, and what was touched */
export function answerTime(list = [...slow.values()], n = count): { ms: number; on: string } | null {
  const s = [...list].sort((a, b) => b.ms - a.ms);
  return s.length ? s[Math.min(s.length - 1, Math.floor(n / 50))] : null;
}
export function livenessText(): string {
  const a = answerTime();
  return `${a ? `${Math.round(a.ms)} ms (${a.on}), ${count} gestes` : 'aucun geste mesuré'} · ${frozen ? `${frozen} blocages de plus de 0,2 s, le plus long ${(longest / 1000).toFixed(1).replace('.', ',')} s` : 'aucun blocage'}`;
}

/**
 * TIME LEFT of a long task (idea of node-progress, TJ Holowaychuk, MIT: elapsed × what remains ÷ what is done), but on
 * the last half-minute rather than the whole: an export slows down on 3D scenes and speeds up on still pictures.
 */
export class Eta {
  private seen: { at: number; p: number }[] = [];
  /** seconds left, or null while nothing serious can be said */
  left(p: number, at: number): number | null {
    const last = this.seen[this.seen.length - 1];
    if (last && p < last.p) this.seen = [];
    if (!last || p !== last.p) this.seen.push({ at, p });
    while (this.seen.length > 2 && at - this.seen[1].at > 30_000) this.seen.shift();
    const a = this.seen[0], done = p - a.p, sec = (at - a.at) / 1000;
    return sec < 4 || done < 0.004 || p >= 1 ? null : ((1 - p) * sec) / done;
  }
}
/** « encore 3 min », rounded so that it does not flicker */
export function leftText(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec)) return '';
  if (sec < 8) return 'presque fini';
  if (sec < 55) return `encore ${Math.ceil(sec / 10) * 10} s`;
  const m = Math.round(sec / 60);
  return m < 60 ? `encore ${Math.max(1, m)} min` : `encore ${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

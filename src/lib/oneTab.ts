/**
 * ONE TAB AT A TIME — Forge keeps the open project in this browser; two tabs would each write over the other's work.
 * After broadcast-channel (Daniel Meyer, MIT: tabs that elect one of them), reduced to what Forge needs and written anew:
 * a tab that opens asks who is there; the user picks the one that goes on, the other stops writing. The work changed
 * last is the one kept, and when both tabs changed it, the other work is kept as a version: nothing is lost.
 */
import { flushSave, getState, lastEditAt, stopSaving } from '../store';

export type TabState = 'alone' | 'two' | 'asleep';
type Msg = { from: string; type: 'who' | 'here' | 'take' | 'saving' | 'released' | 'bye'; /** « take »: last change made there; « released »: the work written here is the one to read */ at?: number; newer?: boolean };
let state: TabState = 'alone', chan: BroadcastChannel | null = null, wake: ((newer: boolean) => void) | null = null, wait: (() => void) | null = null;
const me = Math.floor(performance.timeOrigin).toString(36) + '-' + Math.floor(performance.now() * 1000).toString(36);
const others = new Set<string>(), subs = new Set<() => void>();
const set = (s: TabState) => { if (s !== state) { state = s; subs.forEach((f) => f()); } };
export const tabState = () => state;
export const onTab = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export function installOneTab() {
  if (chan || typeof BroadcastChannel === 'undefined') return;
  chan = new BroadcastChannel('forge-tabs');
  const say = (type: Msg['type'], more: Partial<Msg> = {}) => chan?.postMessage({ from: me, type, ...more } satisfies Msg);
  chan.onmessage = (e: MessageEvent<Msg>) => {
    const m = e.data;
    if (!m || m.from === me) return;
    if (m.type === 'bye') { others.delete(m.from); if (!others.size && state === 'two') set('alone'); return; }
    if (m.type === 'saving') { wait?.(); return; }
    if (m.type === 'released') {
      if (wake) wake(!!m.newer);
      // it was too busy to answer in time: its work is read now, as long as nothing was changed here
      else if (m.newer && state !== 'asleep' && !lastEditAt()) { stopSaving(true); location.reload(); }
      return;
    }
    // a tab that already gave way does not count: the one that goes on is not asked again
    if (m.type === 'who' && state === 'asleep') return;
    others.add(m.from);
    if (m.type === 'who') say('here');
    // the other tab goes on: the work changed last is written, then nothing more from here
    if (m.type === 'take') { if (state === 'asleep') return; say('saving'); void release(m.at ?? 0).then((newer) => { set('asleep'); say('released', { newer }); }); return; }
    if (state === 'alone') set('two');
  };
  window.addEventListener('pagehide', () => say('bye'));
  window.addEventListener('pageshow', (e) => { if (e.persisted) say('who'); });
  say('who');
}
/** this tab stops; true when its work is the one to read */
async function release(theirs: number): Promise<boolean> {
  const mine = lastEditAt(), newer = mine > theirs;
  const hasWork = getState().project.pages.length + getState().project.audio.length + getState().project.shots.length > 0;
  // changed in both tabs: the older work stays in the versions of the project
  if (!newer && mine && hasWork) await import('./studio').then((m) => m.takeVersion('Autre onglet')).catch(() => null);
  if (newer) await flushSave().catch(() => {});
  stopSaving(true);
  return newer;
}
/** go on in this tab: the other one stops writing; when its work is the newer one, this page is read again with it */
export async function goOnHere() {
  const asleep = state === 'asleep';
  const newer = await new Promise<boolean>((ok) => {
    // no answer: the other tab is frozen or gone. Its last saved work is read, unless something was changed here
    const gone = () => ok(asleep || !lastEditAt());
    let t = setTimeout(gone, 4000);
    // it is there and writes its work, long for a large project: never take over before it is done
    wait = () => { clearTimeout(t); t = setTimeout(gone, 60000); };
    wake = (n) => { clearTimeout(t); ok(n); };
    chan?.postMessage({ from: me, type: 'take', at: asleep ? -1 : lastEditAt() } satisfies Msg);
  });
  wake = wait = null;
  if (!newer && !asleep) { others.clear(); set('alone'); await flushSave(); return; }
  if (!asleep && lastEditAt()) await import('./studio').then((m) => m.takeVersion('Autre onglet')).catch(() => null);
  stopSaving(true); location.reload();
}

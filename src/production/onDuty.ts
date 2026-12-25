/**
 * WHILE FORGE WORKS — the user can look elsewhere: the screen does not go to sleep (idea of NoSleep.js, Rich Tibbett,
 * MIT, through the browser's own wake lock), the tab says how far it is (idea of tinycon, Tom Moor, MIT) and the
 * computer tells when the video is ready.
 */
import { Eta, leftText } from '../engine/eta';
import type { TaskRecord } from '../engine/queue';
import { queue } from './orchestrator';

const LONG = new Set(['render', 'deliver']);
const eta = new Map<string, Eta>();
/** « encore 3 min » for a task that is running, '' when nothing can be said */
export function timeLeft(t: Pick<TaskRecord, 'id' | 'state' | 'progress'>): string {
  if (t.state !== 'running') { eta.delete(t.id); return ''; }
  let e = eta.get(t.id); if (!e) eta.set(t.id, (e = new Eta()));
  return leftText(e.left(t.progress, Date.now()));
}

type Lock = { release(): Promise<void>; addEventListener(e: 'release', f: () => void): void };
let lock: Lock | null = null, asking = false, wanted = false;
async function stayAwake(on: boolean) {
  wanted = on;
  if (!on) { const l = lock; lock = null; await l?.release().catch(() => {}); return; }
  if (lock || asking || document.visibilityState !== 'visible') return;
  asking = true;
  try {
    const l = await (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Lock> } }).wakeLock?.request('screen') ?? null;
    lock = l; l?.addEventListener('release', () => { if (lock === l) lock = null; });
  } catch { /* low battery, not allowed: the export goes on anyway */ }
  asking = false;
  if (!wanted) void stayAwake(false); // the work ended while the browser was answering
}

const badge = (n?: number) => { const nav = navigator as unknown as { setAppBadge?(n?: number): Promise<void>; clearAppBadge?(): Promise<void> }; void (n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {}); };
/** asked once, on the click that starts a long export: later there is no click to ask on */
export function mayNotify() {
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'default' && !localStorage.getItem('forge.notify')) { localStorage.setItem('forge.notify', '1'); void Notification.requestPermission(); } } catch { /* not offered here */ }
}
function tell(t: TaskRecord) {
  if (document.visibilityState === 'visible') return;
  badge(1);
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  const ok = t.state === 'done', n = new Notification(ok ? 'Ta vidéo est prête' : 'L’export s’est arrêté', { body: ok ? t.label.replace(/^Rendu /, '') : t.error?.message ?? 'Ouvre Forge pour voir pourquoi.', icon: 'icons/icon-192.png', tag: 'forge-export' });
  n.onclick = () => { window.focus(); n.close(); };
}

let base = '', on = false, holds = 0, check = () => {};
/** the screen stays on for a long work that is more than one task (a series of videos); call what it returns once done */
export function keepAwake(): () => void {
  holds++; check();
  let held = true;
  return () => { if (held) { held = false; holds--; check(); } };
}
export function installOnDuty() {
  if (on || typeof document === 'undefined') return;
  on = true;
  const state = new Map<string, string>();
  const look = () => {
    const run = queue.tasks.find((t) => LONG.has(t.kind) && t.state === 'running');
    // reading pages and hearing the voice take minutes too: any task at work keeps the screen on
    void stayAwake(holds > 0 || queue.tasks.some((t) => t.state === 'running'));
    const title = run ? `${Math.floor(run.progress * 100)} % · ` : '';
    if (title) { base ||= document.title; if (document.title !== title + base) document.title = title + base; }
    else if (base) { document.title = base; base = ''; }
    for (const t of queue.tasks) if (LONG.has(t.kind)) {
      const was = state.get(t.id); state.set(t.id, t.state);
      if (was && was !== t.state && (t.state === 'done' || t.state === 'failed')) tell(t);
    }
  };
  check = look;
  queue.subscribe(look);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { badge(); look(); } });
  look();
}

/** room left on this computer for the project's files and the export, in bytes; null when the browser does not say */
export async function roomLeft(): Promise<number | null> {
  try { const e = await navigator.storage.estimate(); return e.quota != null && e.usage != null ? e.quota - e.usage : null; } catch { return null; }
}

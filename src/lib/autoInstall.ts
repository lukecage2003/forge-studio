/**
 * Forge's tools install themselves: a moment after it opens, the files the local models need on this computer are
 * downloaded in the background, one by one, in the order an edit needs them. Only the network works: no model is
 * started, so nothing the user does waits for it. It steps aside while tasks run (they fetch what they need
 * themselves), goes on where it stopped at the next opening, and says plainly why it can't when it can't.
 */
import { useSyncExternalStore } from 'react';
import { detectHardware } from '../engine/hardware';
import { fetchPcBrain, pcBrain, roomyCard } from './pcApp';
import { cacheOf, keyOf, toolPacks, type ToolPack } from './toolFiles';

export type InstallState = 'idle' | 'checking' | 'installing' | 'waiting' | 'done' | 'off' | 'offline' | 'metered' | 'full' | 'private' | 'failed';
export interface Install { state: InstallState; label: string; /** tools ready / all */ ready: number; total: number; /** MB already here / needed */ mb: number; mbTotal: number; failed: string[] }

const KEY = 'forge.autoInstall';
export const autoInstallOn = () => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } };

let now: Install = { state: 'idle', label: '', ready: 0, total: 0, mb: 0, mbTotal: 0, failed: [] };
const subs = new Set<() => void>();
const set = (p: Partial<Install>) => { now = { ...now, ...p }; subs.forEach((f) => f()); };
export const installState = () => now;
export const onInstall = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useInstall = () => useSyncExternalStore(onInstall, installState);

/** pure: what the user reads (tested) */
export function installText(i: Install): string {
  const go = (mb: number) => (mb >= 1000 ? `${(mb / 1000).toFixed(1).replace('.', ',')} Go` : `${Math.round(mb)} Mo`), left = go(Math.max(0, i.mbTotal - i.mb));
  switch (i.state) {
    case 'installing': return `Installation des outils : ${i.label} · ${i.ready}/${i.total} prêts · encore ${left}. Tu peux travailler.`;
    case 'waiting': return `Installation en pause pendant que Forge travaille · ${i.ready}/${i.total} outils prêts.`;
    case 'done': return `Tous les outils sont installés (${i.total}, ${go(i.mbTotal)}). Ils marchent sans connexion.`;
    case 'offline': return `Pas de connexion : ${i.ready}/${i.total} outils prêts, la suite s’installera dès qu’elle revient.`;
    case 'metered': return `Connexion limitée : ${left} à installer. Lance-la ici quand tu veux.`;
    case 'full': return `Plus assez de place sur le disque : il manque ${left} pour les outils.`;
    case 'private': return 'Navigation privée : ce navigateur ne garde pas les outils. Ouvre Forge dans une fenêtre normale.';
    case 'failed': return `${i.ready}/${i.total} outils prêts. Pas réussi : ${i.failed.join(', ')}. Forge réessaiera à la prochaine ouverture.`;
    case 'off': return `Installation automatique arrêtée · ${i.ready}/${i.total} outils prêts.`;
    case 'checking': return 'Vérification des outils…';
    default: return '';
  }
}

const has = async (url: string) => { try { return !!(await (await caches.open(cacheOf(url))).match(keyOf(url), { ignoreVary: true })); } catch { return false; } };
class NoRoom extends Error {}

/** one file straight to the cache its engine reads: written as it arrives, never held whole in memory */
async function fetchInto(url: string, signal: AbortSignal, onMb: (mb: number) => void): Promise<void> {
  if (await has(url)) return;
  const r = await fetch(url, { signal });
  if (!r.ok || !r.body) throw new Refused(r.status, Number(r.headers.get('retry-after')) || 0);
  if (await has(url)) { await r.body.cancel(); return; } // the model cache worker has just kept it
  const total = Number(r.headers.get('content-length')) || 0, zipped = !!r.headers.get('content-encoding');
  let done = 0, told = 0;
  const body = r.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(c, k) { done += c.length; if (done - told > 1e6) { onMb((done - told) / 1e6); told = done; } k.enqueue(c); },
    // a cut connection must not leave half a model behind
    flush() { if (total && !zipped && done !== total) throw new Error('téléchargement incomplet'); },
  }));
  const headers: Record<string, string> = { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream' };
  if (total && !zipped) headers['content-length'] = String(total);
  try { await (await caches.open(cacheOf(url))).put(keyOf(url), new Response(body, { headers })); } catch (e) {
    if (signal.aborted || !navigator.onLine) throw e;
    if (/quota/i.test(`${(e as Error).name} ${(e as Error).message}`)) throw new NoRoom();
    throw e;
  }
}

/** the site of the models said no: for a while (too many requests, a breakdown) or for good */
export class Refused extends Error {
  readonly status: number; readonly after: number;
  constructor(status: number, after = 0) { super(`téléchargement refusé (${status})`); this.name = 'Refused'; this.status = status; this.after = after; }
}
const PAUSES = [3, 15, 40, 90];
/** pure: seconds before trying again, null when it is no use. `n`: how many times it failed already */
export function tryAgainIn(e: unknown, n: number): number | null {
  const x = e as Error;
  if (n > PAUSES.length || x instanceof NoRoom || x?.name === 'UnknownError' || x?.name === 'AbortError') return null;
  if (x instanceof Refused) return x.status === 429 || x.status >= 500 ? Math.min(300, Math.max(x.after, PAUSES[n - 1])) : null;
  return PAUSES[n - 1];
}
/** pure: two downloads stopped at the same megabyte */
export const sameCut = (a: number, b: number) => a > 5 && b > 5 && Math.abs(a - b) < 1.5;
/** a file, whatever it takes: a cut line or a site that asks to wait does not lose the tool */
async function fetchKept(url: string, signal: AbortSignal, onMb: (mb: number) => void): Promise<void> {
  for (let n = 1, before = 0; ; n++) {
    let here = 0;
    try { return await fetchInto(url, signal, (m) => { here += m; onMb(m); }); } catch (e) {
      const s = signal.aborted || !navigator.onLine ? null : tryAgainIn(e, n);
      // cut twice at the very same place: not the line, the disk has no room left (the browser does not say so)
      if (s !== null && sameCut(before, here)) throw new NoRoom();
      if (s === null) throw e;
      before = here;
      onMb(-here);
      await new Promise((r) => setTimeout(r, s * 1000)); signal.throwIfAborted();
    }
  }
}

let ctl: AbortController | null = null;
export const stopInstall = () => { ctl?.abort(); };

/** the tools of this computer, each with whether all its files are here */
export async function installed(): Promise<(ToolPack & { ready: boolean })[]> {
  const h = await detectHardware(), base = new URL((import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/', location.href).href;
  const packs = toolPacks({ gpu: h.webgpu, f16: h.f16, memoryGb: h.memoryGb }, base);
  const out = await Promise.all(packs.map(async (p) => ({ ...p, ready: (await Promise.all(p.files.map(has))).every(Boolean) })));
  // the PC app keeps this one itself, out of the browser's caches
  const b = await pcBrain();
  if (b && (b.ready || (!b.error && roomyCard(b)))) out.push({ id: BRAIN, label: 'IA qui regarde les pages (carte graphique)', mb: Math.round(b.bytes / 1e6), files: [], ready: b.ready });
  return out;
}
const BRAIN = 'brain';
/** its model is there: Forge uses it from now on (the user can still turn it off) */
export async function adoptPcBrain() {
  const [{ setConfig }, { refreshModels }] = await Promise.all([import('../ai/config'), import('../ai/models')]);
  await refreshModels('pc');
  setConfig((c) => ({ ...c, providers: { ...c.providers, pc: { ...c.providers.pc, enabled: true } } }));
}

/** `busy`: Forge is working, the download waits. `asked`: the user pressed the button (limited connection allowed), for one tool or all of them. */
export async function install(busy: () => boolean, asked = false, only?: string): Promise<Install> {
  if (ctl || typeof caches === 'undefined') return now;
  const mine = (ctl = new AbortController());
  const go = async () => {
    set({ state: 'checking', failed: [] });
    const packs = await installed(), todo = packs.filter((p) => !p.ready && (!only || p.id === only)), sum = (l: ToolPack[]) => l.reduce((a, p) => a + p.mb, 0);
    const here = packs.filter((p) => p.ready); let mb = sum(here), ready = here.length;
    set({ ready, total: packs.length, mb, mbTotal: sum(packs) });
    if (!todo.length) return set({ state: 'done' });
    if (!asked && !autoInstallOn()) return set({ state: 'off' });
    if (!navigator.onLine) return set({ state: 'offline' });
    const net = (navigator as Navigator & { connection?: { saveData?: boolean; type?: string } }).connection;
    if (!asked && (net?.saveData || net?.type === 'cellular')) return set({ state: 'metered' });
    const room = await navigator.storage?.estimate?.().catch(() => null);
    // a gigabyte stays free for the projects
    if (room?.quota && (room.quota - (room.usage ?? 0)) / 1e6 < sum(todo) + 1000) return set({ state: 'full' });
    try { await navigator.storage?.persist?.(); } catch { /* not offered */ }
    const failed: string[] = [];
    for (const p of todo) {
      set({ state: 'installing', label: p.label, mb });
      let got = 0;
      try {
        if (p.id === BRAIN) { await fetchPcBrain(mine.signal, (m) => set({ mb: mb + m })); await adoptPcBrain(); }
        for (const f of p.files) {
          while (busy()) { if (now.state !== 'waiting') set({ state: 'waiting' }); await new Promise((r) => setTimeout(r, 2000)); mine.signal.throwIfAborted(); }
          if (now.state !== 'installing') set({ state: 'installing' });
          await fetchKept(f, mine.signal, (m) => { got = Math.min(p.mb, got + m); set({ mb: mb + got }); });
        }
        // nothing kept although nothing failed: a private window
        if (!(await Promise.all(p.files.map(has))).every(Boolean)) throw new Error('non gardé');
        if (p.old) { const c = await caches.open(cacheOf(p.files[p.files.length - 1])); for (const k of await c.keys()) if (p.old.test(k.url)) await c.delete(k); }
        ready++; mb += p.mb; set({ ready, mb });
      } catch (e) {
        if (mine.signal.aborted) return set({ state: 'off' });
        if (!navigator.onLine) return set({ state: 'offline', mb });
        if (e instanceof NoRoom) return set({ state: 'full', mb });
        if ((e as Error).name === 'UnknownError') return set({ state: 'private', mb });
        console.warn(`Outil non installé : ${p.label}`, (e as Error).name, (e as Error).message);
        failed.push(p.label);
      }
    }
    set({ state: failed.length ? 'failed' : ready < packs.length ? 'idle' : 'done', failed, mb });
  };
  try {
    // one window at a time: two open Forges must not download the same thing twice
    if (navigator.locks) await navigator.locks.request('forge-install', { ifAvailable: true }, async (l) => { if (l) await go(); else set({ state: 'idle' }); });
    else await go();
  } catch { set({ state: 'failed' }); } finally { ctl = null; }
  return now;
}

/** at the opening: a little later, never under an automated test (2 GB each time) unless it asks for it */
export function installSoon(busy: () => boolean, say: (text: string) => void) {
  let forced = false; try { forced = localStorage.getItem(KEY) === 'test'; } catch { /* storage off */ }
  if (navigator.webdriver && !forced) return;
  const run = async () => {
    let told = false;
    const off = onInstall(() => { if (!told && now.state === 'installing') { told = true; say(`Forge installe ses outils tout seul (${((now.mbTotal - now.mb) / 1000).toFixed(1).replace('.', ',')} Go, une seule fois). Tu peux travailler pendant ce temps.`); } });
    const r = await install(busy); off();
    if (told && ['done', 'full', 'private', 'failed'].includes(r.state)) say(installText(r));
  };
  setTimeout(() => void run(), forced ? 0 : 12_000);
  window.addEventListener('online', () => { if (now.state === 'offline') void run(); });
}
export function setAutoInstall(on: boolean, busy: () => boolean) {
  try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* storage off */ }
  if (on) void install(busy); else { stopInstall(); set({ state: 'off' }); }
}

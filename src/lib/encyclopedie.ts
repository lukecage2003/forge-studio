import { getState, setUI, update } from '../store';
import { toast } from '../components/Toast';
import { cueLook } from '../engine/sourceHints';
import { inPcApp } from './pcApp';
import type { Background, Project } from '../types';

const BACKGROUNDS: Background[] = ['blur', 'color', 'page', 'halftone', 'paper'];

/**
 * ENCYCLOPÉDIE COMICS — the local comics search engine (http://localhost:8777) writes sourced scripts in its
 * « Studio vidéo ». « Envoyer à Forge » there brings them in: the narration becomes the project script, and the
 * exact pages it cites (issue + page, from the user's own files) are imported. Nothing leaves the computer.
 *
 * Two ways in, because a public page may not reach the computer's own network without the browser's
 * « accès au réseau local » permission:
 *  1. fetch from http://127.0.0.1:8777 (works once the permission is granted, and for the manual button);
 *  2. the Studio window that opened Forge hands over the script and the page images itself (postMessage):
 *     no network, no permission. Only messages from a program of this computer are accepted, whatever its port.
 * The PC app reads it through the program instead (desktop/encyclopedie.cjs): nothing to allow.
 */
export const ENCYCLO = 'http://127.0.0.1:8777';
const KEY = 'forge.encyclo', TAKEN = 'forge.encyclo.pris';
const keep = (k: string, v?: string) => { try { if (v !== undefined) localStorage.setItem(k, v); return localStorage.getItem(k) ?? ''; } catch { return ''; } };

/** « localhost:8790 » → its address, when it is one of this computer (the Encyclopédie is never elsewhere); null otherwise */
export function localAddress(x: string): string | null {
  try {
    const u = new URL(/^[a-z]+:\/\//i.test(x.trim()) ? x.trim() : `http://${x.trim()}`);
    return /^https?:$/.test(u.protocol) && /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/.test(u.hostname) ? u.origin : null;
  } catch { return null; }
}
/** where it is looked for: the address that last answered (or given by the user), then the usual one, under its two names */
export const encycloAddresses = () => [...new Set([localAddress(keep(KEY)), ENCYCLO, 'http://localhost:8777'].filter((x): x is string => !!x))];
export const setEncycloAddress = (x: string) => { const a = localAddress(x); if (a) keep(KEY, a); return a; };

/** in the PC app the program reads it (desktop/encyclopedie.cjs): no permission to ask the browser for */
const ask = (url: string) => (inPcApp() ? fetch(`/__encyclopedie/?u=${encodeURIComponent(url)}`) : fetch(url, { cache: 'no-store' }));

/** why nothing came: nothing sent from the Studio, no answer, refused by the browser, or an address that is not this computer's */
export type EncycloFail = 'rien' | 'absent' | 'refus' | 'adresse' | 'vide';
export class EncycloError extends Error { readonly code: EncycloFail; constructor(code: EncycloFail, message: string) { super(message); this.code = code; } }

export interface EncycloPage { comic_id: number; page: number; label: string; name: string; url: string }
export interface EncycloSource { label: string; pages: number[]; writers?: string[]; artists?: string[] }
export interface EncycloPackage {
  topic: string; title: string; lang?: string; narration: string;
  pages: EncycloPage[]; sources: EncycloSource[]; caption?: string; sent_at?: string;
  /** the page that proves each passage (sentence → page name) */
  cues?: { text: string; page: string }[];
  /** the look of the series (grade, grain, speed lines…), optional */
  look?: Record<string, unknown>;
  /** background behind a panel that does not fill the frame: 'color' (+ bgColor) instead of the blurred page */
  background?: string;
  bgColor?: string;
  /** the project settings chosen for a series part (Forge's own tools): only known keys with valid values are kept */
  project?: Record<string, unknown>;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** the part of `project` Forge understands: name, episode, comic name on screen, progress bar, loop, accent,
 *  key words in colour, automatic sound design, voice clean-up and loudness. Anything else is ignored. */
export function projectSettings(x: unknown): Partial<Project> {
  if (!x || typeof x !== 'object') return {};
  const q = x as Record<string, unknown>, p = getState().project, out: Partial<Project> = {};
  if (typeof q.name === 'string' && q.name.trim()) out.name = q.name.trim().slice(0, 120);
  if (Number.isInteger(q.episode) && (q.episode as number) > 0 && (q.episode as number) < 1000) out.episode = q.episode as number;
  for (const k of ['sourceTag', 'progressBar', 'loopEnd'] as const) if (typeof q[k] === 'boolean') out[k] = q[k] as boolean;
  if (typeof q.accent === 'string' && HEX.test(q.accent)) out.accent = q.accent;
  const st = q.subtitleStyle as Record<string, unknown> | undefined;
  if (st && typeof st === 'object') {
    const s2 = { ...p.subtitleStyle };
    if (typeof st.keywords === 'boolean') s2.keywords = st.keywords;
    if (typeof st.noPunct === 'boolean') s2.noPunct = st.noPunct;
    if (typeof st.keywords === 'boolean' || typeof st.noPunct === 'boolean') out.subtitleStyle = s2;
  }
  const sfx = q.autoSfx as Record<string, unknown> | undefined;
  if (sfx && typeof sfx === 'object' && typeof sfx.on === 'boolean') {
    const v = typeof sfx.volume === 'number' ? Math.max(0, Math.min(1, sfx.volume)) : p.autoSfx?.volume ?? 0.6;
    out.autoSfx = { ...(p.autoSfx ?? { on: true, volume: 0.6 }), on: sfx.on, volume: v };
  }
  const mix = q.mix as Record<string, unknown> | undefined;
  if (mix && typeof mix === 'object' && typeof mix.voiceClean === 'boolean') {
    const t = typeof mix.target === 'number' && mix.target >= -30 && mix.target <= -6 ? mix.target : null;
    out.mix = { ...(p.mix ?? { voiceClean: true, target: -14 }), voiceClean: mix.voiceClean, target: t };
  }
  return out;
}

/** a short French line per source: « Black Panther #27 (1998), p. 12 — scénario Christopher Priest » */
export function sourceLine(s: EncycloSource): string {
  const who = [s.writers?.length ? `scénario ${s.writers.join(', ')}` : '', s.artists?.length ? `dessin ${s.artists.join(', ')}` : ''].filter(Boolean).join(', ');
  return `${s.label}, p. ${s.pages.join(', ')}${who ? ` — ${who}` : ''}`;
}

/** the browser was told never to let Forge reach this computer (its name changed over the versions of Chrome) */
async function refused(): Promise<boolean> {
  if (inPcApp() || typeof navigator === 'undefined' || !navigator.permissions) return false;
  for (const name of ['local-network-access', 'loopback-network', 'local-network'])
    try { if ((await navigator.permissions.query({ name: name as PermissionName })).state === 'denied') return true; } catch { /* unknown to this browser */ }
  return false;
}

export async function fetchEncyclopedie(base?: string): Promise<EncycloPackage> {
  let nothing = false;
  for (const at of base ? [base] : encycloAddresses()) {
    let pkg: EncycloPackage;
    try {
      const r = await ask(`${at}/api/forge/last`);
      if (r.status === 404) { nothing = true; continue; }
      if (!r.ok) continue;
      pkg = (await r.json()) as EncycloPackage;
    } catch { continue; }  // closed, or another program at this address
    if (!pkg?.narration?.trim()) throw new EncycloError('vide', 'Le script reçu est vide.');
    if (!base) setEncycloAddress(at);
    return pkg;
  }
  if (nothing) throw new EncycloError('rien', 'Aucun script reçu : dans l’Encyclopédie, ouvre le Studio vidéo et clique « Envoyer à Forge ».');
  if (await refused()) throw new EncycloError('refus', 'Ton navigateur empêche Forge de parler à l’Encyclopédie.');
  throw new EncycloError('absent', 'Encyclopédie Comics injoignable : ouvre-la, puis clique « Envoyer à Forge » dans son Studio vidéo (ou autorise l’accès au réseau local quand le navigateur le demande).');
}
/** a page of the last script, from the address that gave it */
export async function encycloImage(pg: EncycloPage): Promise<Blob | null> {
  const r = await ask(new URL(pg.url, encycloAddresses()[0]).href);
  return r.ok ? r.blob() : null;
}
/** one « Envoyer à Forge », to know it again */
const stamp = (p: EncycloPackage) => `${p.sent_at ?? ''}|${p.title ?? ''}|${p.narration.length}`;

/** Puts a received script and its pages in the open project (undoable; pages already there are not doubled). */
export async function applyEncyclopedie(pkg: EncycloPackage, getImage: (pg: EncycloPage, i: number) => Promise<Blob | null>, o: { prompter?: boolean } = {}) {
  keep(TAKEN, stamp(pkg));
  // the video speaks the script's language (transcription, subtitles, publication text)
  const { detectLang } = await import('../engine/lang');
  const lang = /^en/i.test(pkg.lang ?? '') ? 'en' : /^fr/i.test(pkg.lang ?? '') ? 'fr' : detectLang(pkg.narration);
  update((p) => ({ ...p, script: pkg.narration, comicSources: pkg.sources ?? [], scriptCues: pkg.cues ?? [], scriptLook: pkg.look ? cueLook(pkg.look) : undefined, ...(lang ? { lang } : {}),
    ...(p.background !== 'chaine' && BACKGROUNDS.includes(pkg.background as Background) ? { background: pkg.background as Background } : {}),
    ...(typeof pkg.bgColor === 'string' && /^#[0-9a-f]{6}$/i.test(pkg.bgColor) ? { bgColor: pkg.bgColor } : {}),
    ...projectSettings(pkg.project) }), 'script');
  const have = new Set(getState().project.pages.map((pg) => pg.name.replace(/\.jpe?g$/i, '')));
  const files: File[] = [];
  let missing = 0;
  for (const [i, pg] of (pkg.pages ?? []).entries()) {
    if (have.has(pg.name)) continue;
    const b = await getImage(pg, i).catch(() => null);
    if (b && b.size) files.push(new File([b], `${pg.name}.jpg`, { type: b.type || 'image/jpeg' }));
    else missing++;
  }
  if (files.length) { const { importPages } = await import('../actions'); await importPages(files); }
  const words = pkg.narration.split(/\s+/).filter(Boolean).length;
  // the script waits in the prompter, with the chosen mic: one click on « Démarrer » records it
  if (o.prompter === false) return { pages: files.length, missing, words };
  setUI({ recordOpen: true });
  toast(`Depuis l’Encyclopédie : script de ${words} mots et ${files.length} page${files.length > 1 ? 's' : ''}${missing ? ` (${missing} illisible${missing > 1 ? 's' : ''})` : ''}. Le prompteur est prêt : clique « Démarrer » pour enregistrer.`);
  return { pages: files.length, missing, words };
}

/** what the user sees meanwhile (components/EncycloPanel): on its way, or why it did not come */
const failed = (e: unknown) => setUI({ encyclo: { step: 'echec', why: e instanceof EncycloError ? e.code : 'absent' } });

/** Manual button / Ctrl+K: reads the last script from the Encyclopédie. */
export async function importFromEncyclopedie(): Promise<boolean> {
  setUI({ encyclo: { step: 'attente' } });
  let pkg: EncycloPackage;
  try { pkg = await fetchEncyclopedie(); } catch (e) { failed(e); return false; }
  setUI({ encyclo: undefined });
  await applyEncyclopedie(pkg, encycloImage);
  return true;
}

type Handed = { pkg: EncycloPackage; images: (Blob | null)[] };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The Studio window that opened Forge hands its script over, whatever its address on this computer. */
function fromOpener(): { got: Promise<Handed | EncycloError>; stop: () => void } | null {
  const opener = window.opener as Window | null;
  if (!opener) return null;
  let stop = () => {};
  const got = new Promise<Handed | EncycloError>((resolve) => {
    // « ready » says nothing about the user: it may go to any address. It is said again to a Studio still getting its pages ready.
    const say = () => { try { opener.postMessage({ type: 'forge:pret' }, '*'); } catch { /* closed */ } };
    const again = [2500, 8000].map((ms) => window.setTimeout(say, ms));
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { type?: string; pkg?: EncycloPackage; images?: (Blob | null)[] };
      if (e.source !== opener || d?.type !== 'encyclopedie:paquet' || !d.pkg?.narration?.trim()) return;
      stop();
      if (!setEncycloAddress(e.origin)) { resolve(new EncycloError('adresse', e.origin)); return; }
      resolve({ pkg: d.pkg, images: d.images ?? [] });
    };
    stop = () => { window.removeEventListener('message', onMsg); again.forEach(clearTimeout); };
    window.addEventListener('message', onMsg);
    say();
  });
  return { got, stop };
}

/** Opened from the Encyclopédie (?depuis=encyclopedie): import once, then clean the address. */
export async function importFromLaunchUrl(): Promise<void> {
  const u = new URL(window.location.href);
  if (u.searchParams.get('depuis') !== 'encyclopedie') return;
  setUI({ encyclo: { step: 'attente' } });
  // 1. the Studio window hands the script over directly (no network permission needed); 2. else this computer's network
  const hand = fromOpener(), never = new Promise<never>(() => {});
  const net = wait(hand ? 6000 : 0).then(() => fetchEncyclopedie()).then((pkg) => ({ pkg }), (e: unknown) => (e instanceof EncycloError ? e : new EncycloError('absent', String(e))));
  let r: Handed | { pkg: EncycloPackage } | EncycloError = await Promise.race([hand?.got ?? never, net]);
  if (r instanceof EncycloError && r.code !== 'adresse' && hand) { const no = r; r = await Promise.race([hand.got, wait(12000).then(() => no)]); }
  hand?.stop();
  if (r instanceof EncycloError) { failed(r); return; }   // the address stays: reloading the page tries again
  forgetLaunch();
  setUI({ encyclo: undefined });
  const images = 'images' in r ? r.images : null;
  await applyEncyclopedie(r.pkg, images ? async (_pg, i) => images[i] ?? null : encycloImage);
}
/** the script came, or the user closed the window that says why it did not */
export function forgetLaunch() {
  const u = new URL(window.location.href);
  if (!u.searchParams.has('depuis')) return;
  u.searchParams.delete('depuis');
  window.history.replaceState(null, '', u.toString());
}

/**
 * The PC app: « Envoyer à Forge » opens the website, not the app. So the app looks by itself when it comes back to the
 * front, and offers the script that was just sent (never one already taken, declined or old).
 */
export function watchEncyclopedie() {
  if (!inPcApp()) return;
  let last = 0;
  const look = async () => {
    if (Date.now() - last < 1000 || getState().ui.encyclo) return;
    last = Date.now();
    const pkg = await fetchEncyclopedie().catch(() => null);
    const age = Date.now() - Date.parse(pkg?.sent_at ?? '');
    if (!pkg || !(age < 3 * 3600e3) || stamp(pkg) === keep(TAKEN) || getState().ui.encyclo) return;
    setUI({ encyclo: { step: 'propose', title: pkg.title || pkg.topic, no: () => keep(TAKEN, stamp(pkg)) } });
  };
  window.addEventListener('focus', () => void look());
  void look();
}

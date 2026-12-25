import { getState, setUI, update } from '../store';
import { toast } from '../components/Toast';
import { cueLook } from '../engine/sourceHints';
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
 *     no network, no permission. Only messages from the Encyclopédie's own address are accepted.
 */
export const ENCYCLO = 'http://127.0.0.1:8777';
const ENCYCLO_ORIGINS = ['http://localhost:8777', 'http://127.0.0.1:8777'];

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

export async function fetchEncyclopedie(base = ENCYCLO): Promise<EncycloPackage> {
  let r: Response;
  try {
    r = await fetch(`${base}/api/forge/last`, { cache: 'no-store' });
  } catch {
    throw new Error('Encyclopédie Comics injoignable : ouvre-la, puis clique « Envoyer à Forge » dans son Studio vidéo (ou autorise l’accès au réseau local quand le navigateur le demande).');
  }
  if (r.status === 404) throw new Error('Aucun script reçu : dans l’Encyclopédie, ouvre le Studio vidéo et clique « Envoyer à Forge ».');
  if (!r.ok) throw new Error(`Encyclopédie Comics : erreur ${r.status}`);
  const pkg = (await r.json()) as EncycloPackage;
  if (!pkg.narration?.trim()) throw new Error('Le script reçu est vide.');
  return pkg;
}

/** Puts a received script and its pages in the open project (undoable; pages already there are not doubled). */
export async function applyEncyclopedie(pkg: EncycloPackage, getImage: (pg: EncycloPage, i: number) => Promise<Blob | null>, o: { prompter?: boolean } = {}) {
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

/** Manual button / Ctrl+K: reads the last script from the Encyclopédie over the local network. */
export async function importFromEncyclopedie(base = ENCYCLO): Promise<boolean> {
  let pkg: EncycloPackage;
  try { pkg = await fetchEncyclopedie(base); } catch (e) { toast((e as Error).message, 'error'); return false; }
  await applyEncyclopedie(pkg, async (pg) => { const r = await fetch(base + pg.url); return r.ok ? r.blob() : null; });
  return true;
}

/** Asks the Studio window that opened Forge for its script; resolves null when no answer comes. */
function receiveFromOpener(timeoutMs = 20000): Promise<{ pkg: EncycloPackage; images: (Blob | null)[] } | null> {
  const opener = window.opener as Window | null;
  if (!opener) return Promise.resolve(null);
  return new Promise((resolve) => {
    const done = (v: { pkg: EncycloPackage; images: (Blob | null)[] } | null) => { window.removeEventListener('message', onMsg); clearTimeout(timer); resolve(v); };
    const onMsg = (e: MessageEvent) => {
      if (!ENCYCLO_ORIGINS.includes(e.origin) || e.source !== opener) return;
      const d = e.data as { type?: string; pkg?: EncycloPackage; images?: (Blob | null)[] };
      if (d?.type === 'encyclopedie:paquet' && d.pkg?.narration) done({ pkg: d.pkg, images: d.images ?? [] });
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    window.addEventListener('message', onMsg);
    // the target origin must match exactly: one of the two is the Encyclopédie, the other message is dropped
    for (const o of ENCYCLO_ORIGINS) { try { opener.postMessage({ type: 'forge:pret' }, o); } catch { /* closed */ } }
  });
}

/** Opened from the Encyclopédie (?depuis=encyclopedie): import once, then clean the address. */
export async function importFromLaunchUrl(): Promise<void> {
  const u = new URL(window.location.href);
  if (u.searchParams.get('depuis') !== 'encyclopedie') return;
  u.searchParams.delete('depuis');
  window.history.replaceState(null, '', u.toString());
  // 1. the Studio window hands the script over directly (no network permission needed)
  const got = await receiveFromOpener();
  if (got) { await applyEncyclopedie(got.pkg, async (_pg, i) => got.images[i] ?? null); return; }
  // 2. else the local network
  await importFromEncyclopedie();
}

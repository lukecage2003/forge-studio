import { getState, update } from '../store';
import { toast } from '../components/Toast';

/**
 * ENCYCLOPÉDIE COMICS — the local comics search engine (http://localhost:8777) writes sourced scripts in its
 * « Studio vidéo ». « Envoyer à Forge » there stores the script; this module brings it in: the narration becomes
 * the project script, and the exact pages it cites (issue + page, from the user's own files) are imported.
 * Nothing leaves the computer: both ends are on this machine.
 */
export const ENCYCLO = 'http://127.0.0.1:8777';

export interface EncycloPage { comic_id: number; page: number; label: string; name: string; url: string }
export interface EncycloSource { label: string; pages: number[]; writers?: string[]; artists?: string[] }
export interface EncycloPackage {
  topic: string; title: string; lang?: string; narration: string;
  pages: EncycloPage[]; sources: EncycloSource[]; caption?: string; sent_at?: string;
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
    throw new Error('Encyclopédie Comics injoignable : ouvre-la sur ce PC (http://localhost:8777), puis réessaie.');
  }
  if (r.status === 404) throw new Error('Aucun script reçu : dans l’Encyclopédie, ouvre le Studio vidéo et clique « Envoyer à Forge ».');
  if (!r.ok) throw new Error(`Encyclopédie Comics : erreur ${r.status}`);
  const pkg = (await r.json()) as EncycloPackage;
  if (!pkg.narration?.trim()) throw new Error('Le script reçu est vide.');
  return pkg;
}

/** Brings the last script of the Encyclopédie into the open project (undoable, pages already there are not doubled). */
export async function importFromEncyclopedie(base = ENCYCLO): Promise<boolean> {
  let pkg: EncycloPackage;
  try { pkg = await fetchEncyclopedie(base); } catch (e) { toast((e as Error).message, 'error'); return false; }
  update((p) => ({ ...p, script: pkg.narration, comicSources: pkg.sources ?? [] }), 'script');
  const have = new Set(getState().project.pages.map((pg) => pg.name.replace(/\.jpe?g$/i, '')));
  const files: File[] = [];
  const missing: string[] = [];
  for (const pg of pkg.pages ?? []) {
    if (have.has(pg.name)) continue;
    try {
      const r = await fetch(base + pg.url);
      if (!r.ok) throw new Error(String(r.status));
      files.push(new File([await r.blob()], `${pg.name}.jpg`, { type: 'image/jpeg' }));
    } catch { missing.push(pg.name); }
  }
  if (files.length) { const { importPages } = await import('../actions'); await importPages(files); }
  const words = pkg.narration.split(/\s+/).filter(Boolean).length;
  toast(`Depuis l’Encyclopédie : script de ${words} mots et ${files.length} page${files.length > 1 ? 's' : ''}${missing.length ? ` (${missing.length} illisible${missing.length > 1 ? 's' : ''})` : ''}. Lance le montage auto (A).`);
  return true;
}

/** Opened from the Encyclopédie (?depuis=encyclopedie): import once, then clean the address. */
export async function importFromLaunchUrl(): Promise<void> {
  const u = new URL(window.location.href);
  if (u.searchParams.get('depuis') !== 'encyclopedie') return;
  u.searchParams.delete('depuis');
  window.history.replaceState(null, '', u.toString());
  await importFromEncyclopedie();
}

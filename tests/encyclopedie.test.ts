import { afterEach, describe, expect, it, vi } from 'vitest';
import { newProject } from '../src/store';
import { buildPost } from '../src/engine/publish';
import { fetchEncyclopedie, sourceLine } from '../src/lib/encyclopedie';
import { analyseScript } from '../src/engine/scriptIntel';

const PKG = {
  topic: "qui a tué T'Chaka", title: 'Qui a tué T’Chaka', narration: 'Qui a vraiment tué T’Chaka ?\n\nKlaw tue le roi T’Chaka.',
  pages: [{ comic_id: 7, page: 12, label: 'Black Panther #27 (1998)', name: 'Black Panther #27 (1998) p12', url: '/img/7/12?h=2000' }],
  sources: [{ label: 'Black Panther #27 (1998)', pages: [12], writers: ['Christopher Priest'], artists: ['Sal Velluto'] }],
};

afterEach(() => vi.unstubAllGlobals());

describe('Encyclopédie Comics', () => {
  it('reads the last script sent by the studio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(PKG), { status: 200 })));
    const p = await fetchEncyclopedie('http://x');
    expect(p.pages[0].url).toBe('/img/7/12?h=2000');
  });

  it('says what to do when nothing was sent or the encyclopedia is closed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await expect(fetchEncyclopedie('http://x')).rejects.toThrow(/Envoyer à Forge/);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await expect(fetchEncyclopedie('http://x')).rejects.toThrow(/injoignable/);
  });

  it('puts the issues and pages in the publication text', () => {
    const p = { ...newProject(), script: PKG.narration, comicSources: PKG.sources };
    const post = buildPost(p, 'tiktok');
    expect(post.description).toContain('Black Panther #27 (1998), p. 12');
    expect(sourceLine(PKG.sources[0])).toBe('Black Panther #27 (1998), p. 12 — scénario Christopher Priest, dessin Sal Velluto');
  });

  it('does not take « Flash-back » for the Flash', () => {
    const p = { ...newProject(), script: 'Flash-back : Klaw tue le roi T’Chaka. Plus tard, Flash court plus vite que jamais.' };
    const names = analyseScript(p).entities.map((e) => e.name);
    expect(names).toContain('Klaw');
    expect(names.filter((n) => n === 'Flash').length).toBe(1);
    const p2 = { ...newProject(), script: 'Flash-back : Klaw tue le roi T’Chaka.' };
    expect(analyseScript(p2).entities.map((e) => e.name)).not.toContain('Flash');
  });
});

/** The way to the Encyclopédie: any address of this computer, never another; and the PC app's own reader. */
import { createRequire } from 'node:module';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getState, setUI } from '../src/store';
import { encycloAddresses, encycloImage, fetchEncyclopedie, importFromLaunchUrl, localAddress, setEncycloAddress, watchEncyclopedie, type EncycloError } from '../src/lib/encyclopedie';

const { encyclopedie, here } = createRequire(import.meta.url)('../desktop/encyclopedie.cjs') as { encyclopedie: (r: Request) => Promise<Response>; here: (x: string) => URL | null };
vi.mock('../src/components/Toast', () => ({ toast: vi.fn() }));
const PKG = { topic: 'essai', title: 'Essai', narration: 'Le gardien arrive en ville.', pages: [], sources: [] };
const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
  setUI({ encyclo: undefined, recordOpen: false });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('l’adresse de l’Encyclopédie', () => {
  it('une adresse de ce PC, avec n’importe quel port ; jamais une autre', () => {
    expect(['localhost:8790', 'http://127.0.0.1:5000/studio#x', ' http://[::1]:8777/ '].map(localAddress)).toEqual(['http://localhost:8790', 'http://127.0.0.1:5000', 'http://[::1]:8777']);
    expect(['exemple.com', 'https://localhost.exemple.com', 'http://127.0.0.1.exemple.com', '192.168.1.5:8777', 'file:///c:/x.html', 'null', ''].map(localAddress)).toEqual(Array(7).fill(null));
  });
  it('celle qui a répondu est retenue et sert aussi aux pages', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { asked.push(u); if (u.startsWith('http://localhost:8777')) return json(PKG); throw new TypeError('Failed to fetch'); }));
    expect((await fetchEncyclopedie()).title).toBe('Essai');
    expect(encycloAddresses()[0]).toBe('http://localhost:8777');
    await encycloImage({ comic_id: 1, page: 1, label: '', name: '', url: '/img/1/1?h=2000' });
    expect(asked.at(-1)).toBe('http://localhost:8777/img/1/1?h=2000');
  });
  it('un autre programme à l’ancienne adresse n’arrête pas la recherche ; un refus du navigateur est dit', async () => {
    setEncycloAddress('localhost:3000');
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.includes(':3000') ? new Response('<html>') : json(PKG))));
    expect((await fetchEncyclopedie()).title).toBe('Essai');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    vi.stubGlobal('navigator', { permissions: { query: async ({ name }: { name: string }) => { if (name !== 'loopback-network') throw new TypeError(name); return { state: 'denied' }; } } });
    await expect(fetchEncyclopedie()).rejects.toMatchObject({ code: 'refus' } satisfies Partial<EncycloError>);
  });
});

describe('« Envoyer à Forge » ouvre Forge', () => {
  const launch = (answerFrom: string | null) => {
    const w = new EventTarget() as unknown as Window & typeof globalThis, opener = { postMessage: vi.fn() };
    if (answerFrom) opener.postMessage.mockImplementation(() => queueMicrotask(() => w.dispatchEvent(Object.assign(new Event('message'), { source: opener, origin: answerFrom, data: { type: 'encyclopedie:paquet', pkg: PKG, images: [] } }))));
    Object.assign(w, { opener, location: { href: 'https://exemple.test/?depuis=encyclopedie' }, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (t: number) => clearTimeout(t), history: { replaceState: vi.fn() } });
    vi.useFakeTimers(); vi.stubGlobal('window', w); vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    return w;
  };
  it('le script arrive d’un autre port de ce PC, sans passer par le réseau', async () => {
    const w = launch('http://localhost:8790');
    await importFromLaunchUrl();
    expect(getState().project.script).toBe(PKG.narration); expect(getState().ui.encyclo).toBeUndefined();
    expect(encycloAddresses()[0]).toBe('http://localhost:8790'); expect(fetch).not.toHaveBeenCalled(); expect(w.history.replaceState).toHaveBeenCalled();
  });
  it('un site d’internet qui ouvre Forge ne peut rien y mettre', async () => {
    const before = getState().project.script; launch('https://exemple.com');
    await importFromLaunchUrl();
    expect(getState().ui.encyclo).toEqual({ step: 'echec', why: 'adresse' }); expect(getState().project.script).toBe(before);
  });
  it('sans réponse, l’attente se voit puis la raison reste, et l’adresse permet de réessayer', async () => {
    const w = launch(null), done = importFromLaunchUrl();
    expect(getState().ui.encyclo).toEqual({ step: 'attente' });
    await vi.advanceTimersByTimeAsync(20000); await done;
    expect(getState().ui.encyclo).toEqual({ step: 'echec', why: 'absent' }); expect(w.history.replaceState).not.toHaveBeenCalled();
  });
});

describe('dans l’application PC', () => {
  let srv: Server, at = '';
  beforeAll(async () => {
    srv = createServer((q, r) => {
      if (q.url === '/api/forge/last') { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(PKG)); }
      else if (q.url === '/img/1') { r.setHeader('content-type', 'image/png'); r.end('png'); }
      else if (q.url === '/dehors') { r.statusCode = 302; r.setHeader('location', 'https://exemple.com/'); r.end(); }
      else { r.setHeader('content-type', 'text/html'); r.end('<p>'); }
    });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); at = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  });
  afterAll(() => void srv.close());
  const get = (u: string, method = 'GET') => encyclopedie(new Request(`https://forge/__encyclopedie/?u=${encodeURIComponent(u)}`, { method }));

  it('le programme lit le script et les pages, sur ce PC seulement', async () => {
    expect(await (await get(`${at}/api/forge/last`)).json()).toEqual(PKG);
    expect(await (await get(`${at}/img/1`)).text()).toBe('png');
    expect((await get(`${at}/autre`)).status).toBe(415);
    expect((await get(`${at}/dehors`)).status).toBe(502);
    expect((await get(`${at}/img/1`, 'POST')).status).toBe(405);
    expect((await get('http://192.168.1.1/')).status).toBe(403);
    expect(['https://exemple.com', 'http://localhost.exemple.com', 'http://a:b@localhost', 'file:///etc/passwd', ''].map(here)).toEqual(Array(5).fill(null));
  });
  it('en revenant dans l’application, le script qui vient d’être envoyé est proposé une fois', async () => {
    const w = new EventTarget(); let pkg = { ...PKG, sent_at: new Date().toISOString() };
    vi.stubGlobal('window', w); vi.stubGlobal('location', { protocol: 'app:' }); vi.stubGlobal('fetch', vi.fn(async () => json(pkg)));
    watchEncyclopedie();
    await vi.waitFor(() => expect(getState().ui.encyclo).toMatchObject({ step: 'propose', title: 'Essai' }));
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toMatch(/^\/__encyclopedie\/\?u=http%3A%2F%2F127/);
    const asked = getState().ui.encyclo; if (asked?.step === 'propose') asked.no(); setUI({ encyclo: undefined });
    watchEncyclopedie(); await new Promise((r) => setTimeout(r, 30)); expect(getState().ui.encyclo).toBeUndefined();
    pkg = { ...pkg, title: 'Vieux', sent_at: '2020-01-01T00:00:00Z' };
    watchEncyclopedie(); await new Promise((r) => setTimeout(r, 30)); expect(getState().ui.encyclo).toBeUndefined();
  });
});

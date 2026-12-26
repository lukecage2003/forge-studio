import { afterEach, describe, expect, it, vi } from 'vitest';
import http from 'node:http';
// @ts-expect-error plain JavaScript shared with the extension
import { ABSENT, createRelay } from '../claude/relay.mjs';
// @ts-expect-error plain JavaScript shared with the extension
import { METHOD, TOOLS } from '../claude/tools.mjs';
import { namedPanels, review, runTool, TOOL_NAMES } from '../src/claude/tools';
import { getState, loadProject } from '../src/store';
import { storySentences } from '../src/engine/narration';
import { withDirected } from '../src/engine/directed';
import { withStaging } from '../src/engine/staging';
import { edit } from './stagedEdit';

const PAGE = 'http://localhost:5173', TIMES = { poll: 400, job: 1500, come: 300 };
let port = 18200; const open: { close: () => void }[] = [];
type Relay = { listen: () => Promise<boolean>; call: (t: string, a: object) => Promise<{ content: { text: string }[]; isError?: boolean }>; close: () => void };
const relay = (o: object = {}): Relay => { const r = createRelay({ port, timing: TIMES, version: '9', ...o }) as Relay; open.push(r); return r; };
afterEach(() => { open.splice(0).forEach((r) => r.close()); port++; });

/** a raw request: fetch does not let a test choose Host or Origin */
const ask = (path: string, headers: Record<string, string> = {}, body?: object, method = body ? 'POST' : 'GET') => new Promise<{ code: number; json: any; headers: http.IncomingHttpHeaders }>((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port, path, method, headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...headers } }, (res) => { let s = ''; res.on('data', (d) => { s += d; }); res.on('end', () => ok({ code: res.statusCode!, json: s ? JSON.parse(s) : null, headers: res.headers })); });
  r.on('error', no); r.end(body ? JSON.stringify(body) : undefined);
});
/** a Forge page that does one piece of work */
const page = async (tab: string, seen: number, does: (job: { tool: string }) => string) => { const r = await ask(`/next?tab=${tab}&seen=${seen}`, { origin: PAGE }); if (r.code !== 200) return null; await ask('/done', { origin: PAGE }, { id: r.json.id, result: { content: [{ type: 'text', text: does(r.json) }] } }); return r.json; };

describe('la liaison entre Claude et Forge', () => {
  it('une demande de Claude va à la page Forge et sa réponse revient', async () => {
    const r = relay(); await r.listen();
    const job = page('a', 1, (j) => `fait : ${j.tool}`), got = await r.call('forge_etat', { attendre: true });
    expect(got.content[0].text).toBe('fait : forge_etat'); expect(await job).toMatchObject({ tool: 'forge_etat', args: { attendre: true } });
  });
  it('plusieurs onglets : c’est le dernier touché qui travaille', async () => {
    const r = relay(); await r.listen();
    const old = page('vieux', 10, () => 'vieux'), now = page('neuf', 99, () => 'récent');
    await new Promise((ok) => setTimeout(ok, 60));
    expect((await r.call('forge_etat', {})).content[0].text).toBe('récent');
    expect(await now).not.toBeNull(); expect(await old).toBeNull();
  });
  it('sans Forge ouvert, Claude sait quoi demander ; une page qui se tait ne le bloque pas', async () => {
    const r = relay(); await r.listen();
    expect((await r.call('forge_etat', {})).content[0].text).toBe(ABSENT);
    const mute = ask('/next?tab=a&seen=1', { origin: PAGE }), got = await r.call('forge_etat', {});
    expect(got.isError).toBe(true); expect(got.content[0].text).toMatch(/pas répondu/); await mute;
  });
  it('seules les pages de Forge sont servies, et seulement sous cette adresse', async () => {
    const r = relay(); await r.listen();
    expect((await ask('/hello', { origin: PAGE })).json).toMatchObject({ forge: 'claude', proto: 1 });
    expect((await ask('/hello')).code).toBe(403);
    expect((await ask('/hello', { origin: 'https://example.com' })).code).toBe(403);
    expect((await ask('/hello', { origin: 'https://lukecage2003.github.io.example.com' })).code).toBe(403);
    // another name that leads to this computer (DNS rebinding)
    expect((await ask('/hello', { origin: PAGE, host: `forge.example.com:${port}` })).code).toBe(403);
    const pre = await ask('/next', { origin: PAGE, 'access-control-request-private-network': 'true' }, undefined, 'OPTIONS');
    expect(pre.code).toBe(204); expect(pre.headers['access-control-allow-private-network']).toBe('true'); expect(pre.headers['access-control-allow-origin']).toBe(PAGE);
  });
  it('aucune page web ne peut donner d’ordre à Forge par ce programme', async () => {
    const r = relay(); await r.listen();
    for (const h of [{}, { origin: PAGE, 'x-forge-claude': '1' }, { origin: 'https://example.com', 'x-forge-claude': '1' }, { 'x-forge-claude': '1', 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) expect((await ask('/call', h, { tool: 'forge_etat', args: {} })).code).toBe(403);
  });
  it('deux fenêtres de Claude partagent la même porte, la seconde la reprend quand la première se ferme', async () => {
    const a = relay(), b = relay(); expect(await a.listen()).toBe(true); expect(await b.listen()).toBe(false);
    const one = page('a', 1, () => 'par la première'); expect((await b.call('forge_etat', {})).content[0].text).toBe('par la première'); await one;
    a.close();
    const got = b.call('forge_etat', {}); await new Promise((ok) => setTimeout(ok, 50));
    await page('a', 1, () => 'par la seconde'); expect((await got).content[0].text).toBe('par la seconde');
  });
  it('un autre programme sur ce port : dit clairement, sans planter', async () => {
    const s = http.createServer((_q, res) => { res.writeHead(200); res.end('bonjour'); }); await new Promise<void>((ok) => s.listen(port, '127.0.0.1', ok));
    const r = relay(); expect((await r.call('forge_etat', {})).content[0].text).toMatch(/pris par un autre programme/);
    await new Promise((ok) => s.close(ok));
  });
});

describe('les outils', () => {
  it('ce que Claude peut demander, Forge sait le faire, et inversement', () => {
    expect((TOOLS as { name: string }[]).map((t) => t.name).sort()).toEqual([...TOOL_NAMES].sort());
    for (const m of (METHOD as string).matchAll(/forge_[a-z_]+/g)) expect(TOOL_NAMES).toContain(m[0]);
  });
  it('Claude pose un moment fort et une ambiance, et les voit ; ce qui ne va pas est dit', async () => {
    vi.stubGlobal('window', globalThis); loadProject(withStaging({ ...edit(), staging: 'cases' }, 'cases'));
    const n = getState().project.shots.findIndex((s, i) => i > 1 && s.stage?.plain && s.pageId) + 1, shot = () => getState().project.shots[n - 1];
    const a = await runTool('forge_corriger', { corrections: [{ plan: n, moment: 'eclats', ambiance: ['pluie', 'echo'] }] });
    expect(a.isError).toBeFalsy(); expect(shot().transition).toBe('eclats'); expect(shot().stage?.moment).toMatchObject({ air: 'pluie', echo: true, own: true });
    await runTool('forge_corriger', { corrections: [{ plan: n, moment: 'aucun', ambiance: [] }] });
    expect(shot().transition).not.toBe('eclats'); expect(shot().stage?.moment?.air).toBeUndefined();
    const b = await runTool('forge_corriger', { corrections: [{ plan: 1, moment: 'eclats' }] }); expect(b.content[0]).toMatchObject({ text: expect.stringContaining('ne se prête pas au moment') });
  });
  it('chaque case a un nom, page puis numéro', () => {
    const p = edit(), names = namedPanels(p).map((n) => n.name);
    expect(names.slice(0, 5)).toEqual(['P1.1', 'P1.2', 'P1.3', 'P1.4', 'P2.1']); expect(names).toHaveLength(15);
    // a page with no panel found is one panel: the whole page
    expect(namedPanels({ ...p, shots: [], pages: p.pages.map((g, i) => (i ? g : { ...g, panels: undefined })) })[0]).toMatchObject({ name: 'P1.1', rect: { x: 0, y: 0, w: 1500, h: 2260 } });
  });
  it('ce qui mérite un second regard est dit : trou, répétition, saut de page', () => {
    const p = edit(), list = storySentences(p), at = (page: number, k: number) => ({ pageId: 'pg' + page, rect: p.pages[page].panels![k] });
    const x = withDirected(p, [[0, 0], [0, 1], [0, 1], [3, 0], [1, 0]].map(([a, b], i) => ({ said: list[i].text, spots: [at(a, b)], sure: 0.9 }))), told = review(x, list, namedPanels(x)).join('\n');
    expect(told).toMatch(/phrases 2 et 3 : la même case \(P1\.2\)/); expect(told).toMatch(/phrase 4 : page 4, alors que/); expect(told).toMatch(/manque une case pour les phrases 6, 7, 8, 9, 10/);
  });
});

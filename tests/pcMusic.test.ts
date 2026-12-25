import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COLOURS, heardAs, wishFor } from '../src/engine/compose';
import type { Mood } from '../src/engine/library';

const { music, noises, noiseWish, wish } = createRequire(import.meta.url)('../desktop/music.cjs');
const ask = (what: string, init: RequestInit = {}) => new Request(`http://forge/__musique/${what}`, init);
const post = (body?: unknown): RequestInit => ({ method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });
const ok = wishFor('tension', 0, 40).wish;

describe('ce qui est demandé au moteur de musique', () => {
  it('change de couleur à chaque musique d’une ambiance, puis de notes, et se répète à l’identique', () => {
    const four = [0, 1, 2, 3].map((n) => wishFor('epique', n, 40));
    expect(new Set(four.map((w) => w.wish.text)).size).toBe(3);
    expect(four[3].wish.text).toBe(four[0].wish.text); expect(four[3].wish.seed).not.toBe(four[0].wish.seed);
    expect(wishFor('epique', 2, 40)).toEqual(four[2]);
  });
  it('décrit chaque couleur et son déroulé, sans artiste, sans paroles, dans ce que le moteur accepte', () => {
    expect([5, 40.4, 900].map((s) => wishFor('calme', 0, s).wish.seconds)).toEqual([40, 52, 240]);
    for (const m of Object.keys(COLOURS) as Mood[]) COLOURS[m].forEach((_, n) => { const w = wishFor(m, n, 60).wish; expect(wish(w)).toEqual(w); expect(w.text.length).toBeGreaterThan(150); expect(w.plan.replace(/\[[\w -]+\]/g, '').trim()).toBe(''); expect(w.text).not.toMatch(/\b(in the style of|vocals?|singer|singing|lyrics)\b/i); });
  });
  it('rejoue la même couleur autrement quand l’ambiance n’y est pas', () => {
    const a = wishFor('tension', 1, 40), b = wishFor('tension', 1, 40, 1);
    expect(b.wish.text).toBe(a.wish.text); expect(b.wish.seed).not.toBe(a.wish.seed); expect(b.wish.seed).not.toBe(wishFor('tension', 2, 40).wish.seed);
  });
  it('dit l’ambiance qu’une musique a vraiment, pas celle qui était demandée', () => {
    // the notes of two real pieces: the first « tension » ever made, which moved like an action scene, and the next one
    expect(heardAs({ energique: 2.488, calme: 2.022, tension: 1.899, epique: 1.328 }, 'tension')).toMatchObject({ mood: 'energique', right: false });
    expect(heardAs({ tension: 2.176, calme: 2.029, energique: 1.683, epique: 1.278 }, 'tension')).toMatchObject({ mood: 'tension', right: true });
  });
  it('refuse ce que Forge n’envoie pas', () => {
    for (const bad of [null, {}, { ...ok, seconds: 1e6 }, { ...ok, seconds: 30.5 }, { ...ok, key: '--out /x' }, { ...ok, text: '' }, { ...ok, text: 'x'.repeat(901) }, { ...ok, plan: 'des paroles' }, { ...ok, plan: '[Intro]\nla la la' }, { ...ok, plan: undefined }, { ...ok, seed: -1 }]) expect(wish(bad)).toBeNull();
  });
});

// a stand-in for audiocpp_cli: writes what it was asked where it was told, and has no card when told so
const FAKE = `#!${process.execPath}
const a = process.argv.slice(2), v = (k) => a[a.indexOf(k) + 1], fs = require('fs'), here = __dirname;
fs.appendFileSync(here + '/appels.txt', v('--backend') + '\\n');
if (fs.existsSync(here + '/lent')) setTimeout(() => {}, 60000);
else if (v('--backend') === 'vulkan' && fs.existsSync(here + '/sans-carte')) { console.error('error: out of device memory'); process.exit(1); }
else if (fs.existsSync(here + '/casse')) { console.error('error: unreadable model'); process.exit(1); }
else fs.writeFileSync(v('--out'), JSON.stringify(a));
`;
describe.skipIf(process.platform === 'win32')('le moteur de musique de l’application PC (desktop/music.cjs)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-musique-test-')), engine = path.join(root, 'moteur'), dir = path.join(root, 'modele');
  const M = Buffer.alloc(90_000, 'm'), flag = (n: string, on: boolean) => (on ? fs.writeFileSync(path.join(engine, n), '') : fs.rmSync(path.join(engine, n), { force: true }));
  const site = http.createServer((_q, r) => r.end(M)); let m: { handle: (r: Request) => Promise<Response>; close: () => void }, freed = 0;
  const calls = () => { const f = path.join(engine, 'appels.txt'), s = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n') : []; fs.rmSync(f, { force: true }); return s; };
  const state = async () => (await m.handle(ask('state'))).json();
  beforeAll(async () => {
    fs.mkdirSync(engine); fs.writeFileSync(path.join(engine, 'audiocpp_cli'), FAKE, { mode: 0o755 });
    await new Promise<void>((f) => site.listen(0, '127.0.0.1', f));
    const url = `http://127.0.0.1:${(site.address() as { port: number }).port}/m`;
    m = music({ dir, engine, fetch, before: async () => { freed++; }, model: { id: 'essai', label: 'Essai', files: [{ name: 'm.gguf', url, bytes: M.length, sha256: createHash('sha256').update(M).digest('hex') }] } });
  });
  afterAll(() => { m.close(); site.close(); fs.rmSync(root, { recursive: true, force: true }); });

  it('s’installe, puis crée une musique sur la carte, que l’autre IA a rendue', async () => {
    expect((await m.handle(ask('make', post(ok)))).status).toBe(409);
    await m.handle(ask('install', post()));
    for (let i = 0; i < 100 && (await state()).downloading; i++) await new Promise((r) => setTimeout(r, 30));
    expect(await state()).toMatchObject({ ready: true, making: false, error: '' });
    const r = await m.handle(ask('make', post(ok))), args = await r.json() as string[];
    expect(r.headers.get('content-type')).toBe('audio/wav'); expect(r.headers.get('x-forge-card')).toBe('1'); expect(freed).toBe(1);
    expect(args[args.indexOf('--text') + 1]).toBe(ok.text); expect(args[args.indexOf('--duration-seconds') + 1]).toBe('52'); expect(args).toContain('enable_thinking=false'); expect(args[args.indexOf('--output-gain-db') + 1]).toBe('-6'); expect(args[args.indexOf('--lyrics') + 1]).toBe(ok.plan);
    // the sound was handed over: nothing stays on the disk
    expect(fs.existsSync(args[args.indexOf('--out') + 1])).toBe(false); expect(calls()).toEqual(['vulkan']);
  });
  it('passe au processeur quand la carte n’a pas la place, et dit pourquoi quand rien ne marche', async () => {
    flag('sans-carte', true);
    const r = await m.handle(ask('make', post(ok)));
    expect(r.status).toBe(200); expect(r.headers.get('x-forge-card')).toBe('0'); expect(calls()).toEqual(['vulkan', 'cpu']);
    flag('casse', true);
    const no = await m.handle(ask('make', post(ok)));
    expect(no.status).toBe(503); expect((await no.json()).error.message).toContain('unreadable model');
    flag('casse', false); flag('sans-carte', false); calls();
  });
  it('une seule à la fois, arrêtée quand la page renonce, et fermée aux autres pages', async () => {
    flag('lent', true);
    const stop = new AbortController(), first = m.handle(ask('make', { ...post(ok), signal: stop.signal }));
    for (let i = 0; i < 100 && !fs.existsSync(path.join(engine, 'appels.txt')); i++) await new Promise((r) => setTimeout(r, 30));
    expect((await state()).making).toBe(true); expect((await m.handle(ask('make', post(ok)))).status).toBe(409);
    stop.abort(); expect((await first).status).toBe(499); expect((await state()).making).toBe(false); expect(calls()).toEqual(['vulkan']);
    flag('lent', false);
    expect((await m.handle(ask('make', { ...post(ok), headers: { origin: 'https://ailleurs.example' } }))).status).toBe(403);
    expect((await m.handle(ask('make', post({ ...ok, seconds: 9999 })))).status).toBe(400); expect((await m.handle(ask('make'))).status).toBe(405);
  });
});

describe('les bruitages sur mesure (même moteur, autre modèle)', () => {
  it('n’accepte qu’une description et une durée raisonnables', () => {
    expect(noiseWish({ text: 'Heavy rain.', seconds: 3.2, seed: 7 })).toMatchObject({ text: 'Heavy rain.', seconds: 3.2, seed: 7 });
    for (const bad of [null, {}, { text: '', seconds: 3, seed: 1 }, { text: 'x'.repeat(401), seconds: 3, seed: 1 }, { text: 'rain', seconds: 90, seed: 1 }, { text: 'rain', seconds: 3, seed: -1 }, { text: 'rain\n--out /x', seconds: 3, seed: 1 }]) expect(noiseWish(bad), JSON.stringify(bad)).toBeNull();
  });
  it('répond sur sa propre adresse, et dit quand il n’est pas installé', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-bruitage-test-')), engine = path.join(dir, 'moteur'); fs.mkdirSync(engine); fs.writeFileSync(path.join(engine, 'audiocpp_cli'), '', { mode: 0o755 });
    const n = noises({ dir: path.join(dir, 'modele'), engine, fetch }), r = await n.handle(new Request('http://forge/__bruitage/make', post({ text: 'Heavy rain.', seconds: 3, seed: 7 })));
    expect(r.status).toBe(409); expect((await r.json()).error.message).toMatch(/bruitage.*install/i); n.close(); fs.rmSync(dir, { recursive: true, force: true });
  });
});

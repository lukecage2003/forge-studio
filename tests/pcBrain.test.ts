import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pcBody } from '../src/ai/providers/pc';
import { DEFAULT_ROUTES, defaultConfig } from '../src/ai/config';
import { plan } from '../src/ai/orchestrator';
import { roomyCard, type PcBrain } from '../src/lib/pcApp';

const { brain, cardsOf, why } = createRequire(import.meta.url)('../desktop/brain.cjs');
const MODEL = createRequire(import.meta.url)('../desktop/model.json');
const sha = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const ask = (what: string, init: RequestInit = {}) => new Request(`http://forge/__ia/${what}`, init);
const post = (body?: unknown): RequestInit => ({ method: 'POST', ...(body ? { body: JSON.stringify(body) } : {}) });

// a stand-in for llama-server: lists a card, wants the key, answers what it was asked
const FAKE = `#!${process.execPath}
const a = process.argv.slice(2), v = (k) => a[a.indexOf(k) + 1];
if (a.includes('--list-devices')) { console.log('Available devices:\\n  Vulkan0: NVIDIA GeForce RTX 3050 Laptop GPU (3962 MiB, 3500 MiB free)'); process.exit(0); }
require('http').createServer((q, r) => {
  if (q.url === '/health') return r.end('{"status":"ok"}');
  if (q.headers.authorization !== 'Bearer ' + process.env.LLAMA_API_KEY) { r.statusCode = 401; return r.end('{}'); }
  let b = ''; q.on('data', (d) => { b += d; }).on('end', () => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ choices: [{ message: { content: JSON.parse(b).messages[0].content } }], line: a.join(' '), pid: process.pid })); });
}).listen(Number(v('--port')), '127.0.0.1');
`;

describe.skipIf(process.platform === 'win32')('l’IA de l’application PC (desktop/brain.cjs)', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-ia-test-')), engine = path.join(root, 'moteur');
  const A = Buffer.alloc(300_000, 'a'), B = Buffer.alloc(50_000, 'b');
  let cut = 0; const ranges: (string | undefined)[] = [];
  const site = http.createServer((q, r) => {
    const all = q.url === '/a' ? A : B, from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0);
    ranges.push(q.headers.range); r.statusCode = from ? 206 : 200; r.setHeader('content-length', all.length - from);
    // the connection breaks in the middle of the first file, once
    if (q.url === '/a' && !cut++) { r.write(all.subarray(0, 120_000), () => setTimeout(() => r.destroy(), 30)); return; }
    r.end(all.subarray(from));
  });
  let model: unknown;
  beforeAll(async () => {
    fs.mkdirSync(engine); fs.writeFileSync(path.join(engine, 'llama-server'), FAKE, { mode: 0o755 });
    await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok));
    const at = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
    model = { id: 'essai', label: 'Essai', files: [{ name: 'a.gguf', url: `${at}/a`, bytes: A.length, sha256: sha(A) }, { name: 'b.gguf', url: `${at}/b`, bytes: B.length, sha256: sha(B) }] };
  });
  afterAll(() => { site.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const done = async (b: { state: () => Promise<PcBrain> }) => { for (let i = 0; i < 200; i++) { const s = await b.state(); if (!s.downloading) return s; await new Promise((r) => setTimeout(r, 50)); } throw new Error('sans fin'); };

  it('télécharge le modèle une fois, reprend après une coupure, répond, puis rend la carte', async () => {
    const dir = path.join(root, 'ia'), b = brain({ dir, engine, fetch, model });
    const first = await (await b.handle(ask('state'))).json();
    expect(first).toMatchObject({ ready: false, got: 0, bytes: 350_000, cards: [{ name: 'NVIDIA GeForce RTX 3050 Laptop GPU', gb: 3.9 }], error: '' });
    expect((await b.handle(ask('chat', post({ messages: [] })))).status).toBe(409);
    fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'ancien.gguf'), 'x');
    await b.handle(ask('install', post()));
    expect(await done(b)).toMatchObject({ ready: true, got: 350_000, error: '' });
    // the second request asked only for what was missing, and the model of an earlier version is gone
    expect(ranges[1]).toMatch(/^bytes=[1-9]\d*-$/); expect(fs.readdirSync(dir).sort()).toEqual(['a.gguf', 'b.gguf']);
    const q = { messages: [{ role: 'user', content: 'bonjour' }] };
    const [x, y] = await Promise.all([1, 2].map(async () => (await b.handle(ask('chat', post(q)))).json()));
    expect(x.choices[0].message.content).toBe('bonjour');
    expect(y.pid).toBe(x.pid); // two questions at once start one server
    expect(x.line).toContain('--host 127.0.0.1'); expect(x.line).not.toMatch(/key/i);
    expect((await b.state()).running).toBe(true);
    await b.handle(ask('rest', post())); await new Promise((r) => setTimeout(r, 300));
    expect(() => process.kill(x.pid, 0)).toThrow();
    // asked again: it starts again by itself
    const z = await (await b.handle(ask('chat', post(q)))).json(); expect(z.pid).not.toBe(x.pid);
    b.close();
  });

  it('un fichier qui n’est pas le bon n’est jamais gardé ; seule la page de Forge peut demander', async () => {
    const wrong = structuredClone(model) as { files: { sha256: string }[] }; wrong.files[1].sha256 = '0'.repeat(64);
    const dir = path.join(root, 'faux'), b = brain({ dir, engine, fetch, model: wrong });
    await b.handle(ask('install', post()));
    const s = await done(b);
    expect(s.ready).toBe(false); expect(s.error).toMatch(/abîmé/); expect(fs.existsSync(path.join(dir, 'b.gguf'))).toBe(false);
    expect((await b.handle(ask('state', { headers: { origin: 'https://exemple.fr' } }))).status).toBe(403);
    expect((await b.handle(ask('install'))).status).toBe(405);
    b.close();
  });

  it('dit pourquoi quand le moteur manque ou ne démarre pas', async () => {
    const b = brain({ dir: path.join(root, 'rien'), engine: path.join(root, 'absent'), fetch, model });
    expect((await b.state()).error).toMatch(/pas le moteur/);
    expect(why(3221225781, '')).toMatch(/Visual C\+\+/);
    expect(why(1, 'ggml_vulkan: Device memory allocation failed: ErrorOutOfDeviceMemory')).toMatch(/mémoire/);
    expect(cardsOf('Available devices:\n  (none)')).toEqual([]);
  });
});

describe('l’IA du PC vue de Forge', () => {
  it('un modèle épinglé, à une adresse qui ne change pas', () => {
    for (const f of MODEL.files) { expect(f.url).toMatch(/^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/[0-9a-f]{40}\//); expect(f.sha256).toMatch(/^[0-9a-f]{64}$/); expect(f.url.endsWith(f.name)).toBe(true); }
  });
  it('les images passent avant la question, la forme de la réponse est imposée', () => {
    const b = pcBody({ system: 's', prompt: 'q', images: ['data:1', 'data:2'], schema: { type: 'object' } });
    expect((b.messages[1].content as { type: string }[]).map((x) => x.type)).toEqual(['image_url', 'image_url', 'text']);
    expect(b.response_format).toMatchObject({ type: 'json_schema', json_schema: { schema: { type: 'object' } } });
    expect(pcBody({ prompt: 'q' }).messages[0].content).toBe('q');
  });
  it('proposée avant les autres IA locales, jamais sur le site', () => {
    for (const [k, r] of Object.entries(DEFAULT_ROUTES)) if (r.includes('ollama')) expect(r.indexOf('pc'), k).toBeLessThan(Math.min(...(['webllm', 'ollama'] as const).filter((x) => r.includes(x)).map((x) => r.indexOf(x))));
    expect(defaultConfig().providers.pc.enabled).toBe(false);
    expect(plan({ kind: 'edit.choose', needs: ['vision'], data: ['images'] }).find((x) => x.provider === 'pc')?.skip).toBeTruthy();
  });
  it('installée toute seule seulement là où la carte a la place', () => {
    const with_ = (...gb: number[]) => roomyCard({ cards: gb.map((x) => ({ name: 'x', gb: x })) } as PcBrain);
    expect([with_(3.9), with_(2, 8), with_(2), with_()]).toEqual([true, true, false, false]);
  });
});

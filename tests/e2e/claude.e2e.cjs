// Forge linked to the user's own Claude, end to end: the real extension (the .mcpb that the site serves) is started the way
// Claude's app starts it and spoken to with the official MCP client; Forge is open in a browser. This test plays Claude: it reads
// the state, looks at the pages, chooses the panels, has the edit made, looks at it and corrects it.
// (The words of the voice are given: CI never downloads the 80 MB speech model.)
//   node tests/e2e/claude.e2e.cjs [port] [folder for the pictures Claude receives]
const { chromium } = require('playwright');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { comicPages, toneWav } = require('./fixtures.cjs');
const port = process.argv[2] || '5199', out = process.argv[3], LINK = 17900 + (process.pid % 90);
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const size = (b64) => { const b = Buffer.from(b64, 'base64'); for (let i = 2; i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return [0, 0]; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fcl-'));
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await (await fetch(`http://localhost:${port}/forge-claude.mcpb`)).arrayBuffer()));
  const man = JSON.parse(strFromU8(files['manifest.json'])), entry = path.join(dir, path.basename(man.server.entry_point));
  fs.writeFileSync(entry, files[man.server.entry_point]);
  check(man.manifest_version === '0.3' && man.tools.length === 8 && !!files['icon.png'] && !!files['LICENCES.txt'], `extension servie par Forge : version ${man.version}, ${man.tools.length} outils`);
  const { Client } = await import('@modelcontextprotocol/client'), { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio');
  const start = async () => {
    const c = new Client({ name: 'essai', version: '1' });
    await c.connect(new StdioClientTransport({ command: 'node', args: [entry], env: { ...process.env, FORGE_CLAUDE_PORT: String(LINK), FORGE_CLAUDE_ORIGINS: `http://localhost:${port}` }, stderr: 'inherit' }));
    return c;
  };
  const claude = await start();
  const say = async (name, args = {}) => {
    const t = Date.now(), r = await claude.callTool({ name, arguments: args }, { timeout: 60000 });
    return { text: r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'), pics: r.content.filter((c) => c.type === 'image'), bad: !!r.isError, ms: Date.now() - t, weight: JSON.stringify(r).length };
  };
  check((await claude.listTools()).tools.map((t) => t.name).join() === man.tools.map((t) => t.name).join() && /forge_voir_pages/.test(claude.getInstructions() ?? ''), 'Claude reçoit les outils et la méthode');
  const alone = await say('forge_etat');
  check(alone.bad && /Relier/.test(alone.text), 'Forge pas encore relié : Claude sait quoi demander à la personne');

  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  await ctx.grantPermissions(['local-network-access', 'clipboard-write', 'clipboard-read']).catch(() => {});
  await ctx.addInitScript((n) => localStorage.setItem('forge.claude.at', String(n)), LINK);
  const imgs = await comicPages(ctx, 4), p = await ctx.newPage(), errs = [], asked = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (r.url().includes(`:${LINK}`)) asked.push(r.url()); });
  await p.goto(`http://localhost:${port}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 60000 });
  await p.waitForTimeout(1500);
  check(!asked.length, 'rien n’est demandé à l’ordinateur tant que la personne n’a pas relié Claude');
  await p.keyboard.press('Escape'); await p.keyboard.press('Control+k'); await p.keyboard.type('monter avec claude'); await p.keyboard.press('Enter');
  const win = p.locator('.claude-modal'); await win.waitFor({ timeout: 10000 });
  if (out) await win.screenshot({ path: path.join(out, 'fenetre.png') });
  await win.locator('button', { hasText: 'Relier' }).click();
  await win.locator('li.done', { hasText: 'Forge et Claude se parlent' }).waitFor({ timeout: 15000 });
  check(true, 'un clic sur « Relier » : Forge et Claude se parlent');
  if (out) await win.screenshot({ path: path.join(out, 'fenetre-reliee.png') });
  await win.locator('button', { hasText: 'Copier' }).click();
  check(/Monte ma vidéo/.test(await p.evaluate(() => navigator.clipboard.readText()).catch(() => '')), 'la phrase à dire à Claude est copiée');
  await win.locator('button[aria-label="Fermer"]').click();
  const empty = await say('forge_etat');
  check(!empty.bad && /vide/.test(empty.text), 'projet vide : Claude demande la voix et les pages');

  // the voice (its words given), then the pages dropped on the window: everything is made ready, the edit is left to Claude
  const S = ['Le voyage commence dans la ville.', 'Personne ne connaît la porte bleue.', 'Une ombre avance sans un bruit.', 'Le gardien refuse de parler.', 'Alors tout le monde regarde le ciel.', 'La réponse était là depuis le début.'];
  const heard = []; { let t = 0.2; for (const s of S) { for (const w of s.split(' ')) { heard.push({ w, s: +t.toFixed(2), e: +(t + 0.4).toFixed(2) }); t += 0.5; } t += 0.25; } }
  const tone = toneWav(24);
  for (let i = 0, sr = 44100; i < 24 * sr; i++) { const t = i / sr; if (!heard.some((w) => t >= w.s && t < w.e + 0.04)) tone.buffer.writeInt16LE(0, 44 + i * 2); }
  await p.evaluate(async ({ b64, words }) => {
    const D = await import('/src/lib/direct.ts');
    await D.importAudioAuto([new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'DJI_28_20261218_195527.WAV', { type: 'audio/wav' })]);
    (await import('/src/store.ts')).update((x) => ({ ...x, audio: x.audio.map((c) => ({ ...c, words })) }));
  }, { b64: tone.buffer.toString('base64'), words: heard });
  await p.evaluate((pages) => {
    const dt = new DataTransfer(); const bin = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    for (const pg of pages) dt.items.add(new File([bin(pg.b64)], pg.name, { type: 'image/png' }));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, cancelable: true }));
  }, imgs.map((i) => ({ name: i.name, b64: i.buffer.toString('base64') })));
  await p.locator('.claude-line', { hasText: 'Tout est prêt' }).waitFor({ timeout: 240000 });
  const ready = await p.evaluate(() => { const x = window.__forge.getState().project; return { made: x.shots.filter((s) => s.match).length, audio: x.audio.length }; });
  check(ready.made === 0 && ready.audio === 1, 'voix et pages prêtes, aucun montage fait sans Claude');
  if (out) await p.screenshot({ path: path.join(out, 'pret.png') });
  const st = await say('forge_etat');
  const lines = st.text.split('\n').filter((l) => /^\d+ · /.test(l)), counts = st.text.split('\n').filter((l) => /^\d+\. \d+ case/.test(l)).map((l) => +l.match(/^\d+\. (\d+)/)[1]);
  check(lines.length === S.length && S.every((s, i) => lines[i].includes(s)) && counts.length === 4 && counts.every((n) => n > 0), `Claude lit ${lines.length} phrases et ${counts.length} pages (${counts.join(', ')} cases)`);

  // Claude looks
  const see = await say('forge_voir_pages', { pages: [1, 2, 3, 4] });
  see.pics.forEach((x, i) => out && fs.writeFileSync(path.join(out, `page${i + 1}.jpg`), Buffer.from(x.data, 'base64')));
  check(see.pics.length === 4 && see.pics.every((x) => size(x.data)[1] >= 1000) && see.weight < 1_000_000, `les 4 pages arrivent en images (${see.pics.map((x) => size(x.data).join('×')).join(', ')}, ${Math.round(see.weight / 1024)} Ko, ${see.ms} ms)`);
  const close = await say('forge_voir_pages', { cases: ['P1.1', 'P2.1'] });
  check(close.pics.length === 2 && /P1\.1/.test(close.text), 'deux cases vues de près');

  // Claude chooses: an unknown panel is refused in words, the others are kept
  const last = `P4.${counts[3]}`;
  const picks = [{ phrase: 1, cases: ['P1.1'], raison: 'la ville', sur: 0.9, mouvement: 'glisser' }, { phrase: 2, cases: ['P2.1'], raison: 'la porte', sur: 0.8, mouvement: 'approcher' }, { phrase: 3, cases: ['P2.2'], raison: 'l’ombre', sur: 0.8 }, { phrase: 4, cases: ['P3.1', 'P3.2'], raison: 'le gardien', sur: 0.7, mouvement: 'descendre' }, { phrase: 5, cases: ['P9.9'], raison: 'le ciel', sur: 0.9 }];
  const c1 = await say('forge_choisir', { choix: picks });
  check(/4 choix enregistrés/.test(c1.text) && /P9\.9 n’existe pas/.test(c1.text) && /phrases 5, 6/.test(c1.text), 'choix gardés, case inconnue signalée, phrases qui manquent nommées');
  const c2 = await say('forge_choisir', { choix: [{ phrase: 5, cases: [last], raison: 'le ciel', sur: 0.6, mouvement: 'reculer' }, { phrase: 6, cases: ['P1.2'], raison: 'le début', sur: 0.9, mouvement: 'tenir' }] });
  check(/Toutes les phrases ont leur case/.test(c2.text), 'toutes les phrases ont leur case');

  // the edit is made while Forge is behind another window: a browser slows such a page down
  const cover = await ctx.newPage(); await cover.goto('about:blank'); await cover.bringToFront();
  let made = await say('forge_monter');
  for (let i = 0; i < 8 && /TRAVAIL EN COURS/.test(made.text); i++) made = await say('forge_etat', { attendre: true });
  check(/montage fait/.test(made.text) && /forge_voir_montage/.test(made.text), `montage fait à la demande de Claude (${made.text.split('\n')[0]})`);
  const shown = () => p.evaluate(() => { const x = window.__forge.getState().project, by = new Map(); for (const s of x.shots) if (s.match) { const at = [x.pages.findIndex((g) => g.id === s.pageId) + 1, s.match.by, s.stage?.treat]; by.set(s.match.sentence, [...(by.get(s.match.sentence) ?? []), at]); } return { by: [...by.values()], n: x.shots.length, past: window.__forge.getState().past.length, subs: x.subtitles.length }; });
  const v1 = await shown();
  check(v1.by.length === 6 && [[1], [2], [2], [3, 3], [4], [1]].every((pages, i) => v1.by[i].map((q) => q[0]).filter((x, k, l) => i > 0 || k === 0 || x !== l[k - 1]).join() === pages.join()) && v1.by.every((s) => s.every((q) => q[1] === 'Claude')), `chaque phrase montre exactement la case choisie (pages ${v1.by.map((s) => s.map((q) => q[0]).join('+')).join(', ')})`);
  check(v1.by[1][0][2] === 'push' && v1.by[5][0][2] === 'card' && v1.subs > 0, `les mouvements demandés sont suivis (${v1.by.map((s) => s[0][2]).join(', ')})`);

  // Claude looks at the real frames, and corrects one shot
  const film = await say('forge_voir_montage');
  film.pics.forEach((x, i) => out && fs.writeFileSync(path.join(out, `montage${i + 1}.jpg`), Buffer.from(x.data, 'base64')));
  check(film.pics.length >= 1 && /Plan 1 · /.test(film.text) && film.weight < 1_000_000, `le montage arrive en images (${film.pics.map((x) => size(x.data).join('×')).join(', ')}, ${film.ms} ms)`);
  const at = await say('forge_voir_montage', { heures: [1, 4.5] });
  check(at.pics.length === 2 && size(at.pics[0].data)[1] >= 700, 'l’image exacte à deux instants');
  const no = +film.text.split('\n').find((l) => l.includes('ombre')).match(/Plan (\d+)/)[1];
  const fix = await say('forge_corriger', { corrections: [{ plan: no, case: 'P2.3', mouvement: 'reculer', raison: 'l’ombre est là' }] });
  const v2 = await say('forge_voir_montage', { plans: [no] });
  check(/1 plan changé/.test(fix.text) && /P2\.3 · recule/.test(v2.text), `une case corrigée (${v2.text.split('\n').pop()})`);
  // made again: the panels that were not in the edit are still there, the correction is kept
  let again = await say('forge_monter');
  for (let i = 0; i < 8 && /TRAVAIL EN COURS/.test(again.text); i++) again = await say('forge_etat', { attendre: true });
  const st2 = await say('forge_etat'), counts2 = st2.text.split('\n').filter((l) => /^\d+\. \d+ case/.test(l)).map((l) => +l.match(/^\d+\. (\d+)/)[1]);
  check(counts2.join() === counts.join() && /ombre.*→ P2\.3 /.test(st2.text), `refait : mêmes cases disponibles (${counts2.join(', ')}), la correction reste`);
  const list = await say('forge_reglage'), wide = await say('forge_reglage', { action: 'f169' });
  check(/annuler/.test(list.text) && !/supprim/i.test(list.text) && /Fait/.test(wide.text) && await p.evaluate(() => window.__forge.getState().project.format) === '16:9', 'réglages : la liste, puis le format large');
  await say('forge_reglage', { action: 'annuler' });
  check(await p.evaluate(() => window.__forge.getState().project.format) === '9:16', 'annuler remet le format d’avant');

  // a second copy of the program (Claude's app starts one per window): both reach the same Forge, and it survives the first
  const second = await start(), r2 = await second.callTool({ name: 'forge_etat', arguments: {} });
  check(!r2.isError, 'une deuxième fenêtre de Claude parle au même Forge');
  await claude.close(); await new Promise((r) => setTimeout(r, 1500));
  const r3 = await second.callTool({ name: 'forge_etat', arguments: {} }, { timeout: 60000 });
  check(!r3.isError, 'la première fermée, la deuxième prend le relais');
  await cover.close(); await second.close();
  let gone = ''; for (let i = 0; i < 40 && gone !== 'absent'; i++) { gone = await p.evaluate(() => import('/src/claude/link.ts').then((L) => L.claudeState().link)); await new Promise((r) => setTimeout(r, 500)); }
  check(gone === 'absent', `Claude fermé : Forge le voit, sans erreur (${gone})`);
  // switched off: nothing is asked any more, even after a reload
  await p.evaluate(() => import('/src/claude/link.ts').then((L) => L.linkClaude(false))); asked.length = 0;
  await p.reload(); await p.waitForFunction(() => !!globalThis.__forgeQueue); await p.waitForTimeout(2000);
  check(!asked.length, 'liaison coupée : plus aucune demande');
  check(!errs.length, `aucune erreur dans la page ${errs.slice(0, 3).join(' | ')}`);
  await b.close(); fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails.length ? `ÉCHEC : ${fails.length}` : 'OK'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

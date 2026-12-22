// Quality of the voice and of the page reading, with the real models in the real browser:
// speed of the voice (same pitch, whole edit follows, ×1 gives the take back), voice told from noise,
// balloons found on a page. With « build », only what the interface does, on the production build in dist.
//   node tests/e2e/quality.e2e.cjs [port] [build]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const { comicPages } = require('./fixtures.cjs');
const ROOT = path.join(__dirname, '..', '..'), built = process.argv[3] === 'build', port = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
const voix = fs.readFileSync(path.join(ROOT, 'tests/fixtures/voix.wav'));

(async () => {
  const server = built ? spawn(process.execPath, [path.join(ROOT, 'scripts/static-server.cjs'), path.join(ROOT, 'dist'), port], { stdio: 'ignore' }) : null;
  if (server) await new Promise((r) => setTimeout(r, 1500));
  const b = await chromium.launch({ args: ['--js-flags=--expose-gc'] }); const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } });
  const imgs = await comicPages(ctx, 2);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  try {
    await p.goto(`http://localhost:${port}/${built ? 'forge-studio/' : ''}`); await p.waitForFunction(() => !!window.__forge, null, { timeout: built ? 30000 : 150000 });
    const st = (f) => p.evaluate(`(() => (${f})(window.__forge.getState().project))()`);
    const idle = () => p.waitForFunction(() => { const q = globalThis.__forgeQueue; return !q || q.active(window.__forge.getState().project.id).length === 0; }, null, { timeout: 180000, polling: 250 });
    await p.locator('input[type=file][accept*="pdf"]').setInputFiles(imgs);
    await p.waitForFunction(() => window.__forge.getState().project.shots.length > 1, null, { timeout: 180000 }); await idle();
    // the browser cleans its memory just after the file window opens: the choice must still arrive
    await p.evaluate(() => { const click = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function () { click.call(this); if (this.type === 'file') setTimeout(() => window.gc(), 0); }; });
    const chooser = p.waitForEvent('filechooser');
    await p.keyboard.press('Control+k'); await p.keyboard.type('Importer la voix off'); await p.keyboard.press('Enter');
    await (await chooser).setFiles({ name: 'voix.wav', mimeType: 'audio/wav', buffer: voix });
    await p.waitForFunction(() => window.__forge.getState().project.audio.some((a) => a.kind === 'voice'), null, { timeout: 60000 }); await idle();
    const voice = "(p) => { const a = p.audio.find((x) => x.kind === 'voice'); return { d: a.duration, m: a.mediaId, k: a.speed ?? 1, from: a.spedFrom ?? null, shots: p.shots.map((s) => s.duration), n: p.shots.length }; }";
    const v0 = await st(voice);
    const speed = async (label, k) => {
      await p.locator('.clip-block.k-voice').first().click({ button: 'right', position: { x: 12, y: 8 } });
      await p.locator('.ctx-menu').getByRole('menuitem', { name: 'Vitesse de la voix' }).click();
      await p.locator('.ctx-menu').getByRole('menuitemradio', { name: label, exact: true }).click();
      await p.waitForFunction((x) => (window.__forge.getState().project.audio.find((a) => a.kind === 'voice').speed ?? 1) === x, k, { timeout: 60000 });
      return st(voice);
    };
    const v1 = await speed('10 % plus rapide', 1.1);
    check(Math.abs(v1.d - v0.d / 1.1) < 0.002 && v1.from === v0.m && v1.m !== v0.m, `voix 10 % plus rapide : ${v0.d.toFixed(2)} s → ${v1.d.toFixed(2)} s, prise d’origine gardée`);
    check(v1.n === v0.n && v1.shots.every((d, i) => Math.abs(d - v0.shots[i] / 1.1) < 0.002), 'les plans ont suivi la voix');
    const v2 = await speed('10 % plus lente', 0.9);
    check(Math.abs(v2.d - v0.d / 0.9) < 0.002 && v2.from === v0.m, 'une autre vitesse repart de la prise d’origine');
    const v3 = await speed('Normale', 1);
    check(v3.m === v0.m && Math.abs(v3.d - v0.d) < 0.002, 'vitesse normale : la prise d’origine revient');
    await p.locator('.topbar').click({ position: { x: 5, y: 5 } }); await p.keyboard.press('Control+z');
    check((await st(voice)).k === 0.9, 'Ctrl+Z annule en une fois');

    if (!built) {
      const r = await p.evaluate(async (bytes) => {
        const V = await import('/src/engine/vad.ts'), P = await import('/src/engine/speech.ts'), T = await import('/src/engine/stretch.ts'), A = await import('/src/engine/panelAI.ts');
        const ac = new OfflineAudioContext(1, 16000, 16000), buf = await ac.decodeAudioData(new Uint8Array(bytes).buffer), x = buf.getChannelData(0);
        // the voice, two seconds of blank with three knocks on the desk, the voice again
        const gap = 32000, pcm = new Float32Array(x.length * 2 + gap); pcm.set(x, 0); pcm.set(x, x.length + gap);
        let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
        for (let k = 0; k < 3; k++) { const at = x.length + 6000 + k * 9000; for (let i = 0; i < 2400; i++) pcm[at + i] += 0.6 * Math.exp(-i / 350) * (0.6 * rnd() + 0.4 * Math.sin(i * 0.08)); }
        const probs = await V.speechProbs(pcm), a = await P.analyseVoice(pcm), old = P.analyse(pcm), S = P.defaultRoughCut();
        const s = x.length / 16000, cutIn = (an) => P.proposeCuts(an, [], S).filter((c) => c.on).reduce((n, c) => n + Math.max(0, Math.min(c.e, s + 2) - Math.max(c.s, s)), 0);
        const inVoice = P.proposeCuts(a, [], S).filter((c) => c.on && c.s > 0.6 && c.e < s - 0.6).length;
        const pitch = (y, sr) => { const o = []; for (let i = 0; i + 1600 < y.length; i += 800) { let e = 0; for (let j = 0; j < 800; j++) e += y[i + j] ** 2; if (e < 8) continue; let best = 0, lag = 0; for (let L = Math.floor(sr / 400); L < sr / 70; L++) { let c = 0, n = 0; for (let j = 0; j < 800; j++) { c += y[i + j] * y[i + j + L]; n += y[i + j + L] ** 2; } const q = c / Math.sqrt(e * n || 1); if (q > best + 0.02) { best = q; lag = L; } } if (best > 0.75) o.push(sr / lag); } return o.sort((m, n) => m - n)[o.length >> 1]; };
        const fast = await T.stretchVoice(buf, 1.2);
        // a balloon that touches nothing, drawn with its text
        const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const g = c.getContext('2d');
        g.fillStyle = '#f4efe4'; g.fillRect(0, 0, 900, 1350); g.lineWidth = 8; g.strokeStyle = '#111';
        [[40, 40, 820, 600, '#5a86b8'], [40, 690, 400, 620, '#c0563c'], [470, 690, 390, 620, '#5f9464']].forEach(([X, Y, W, H, f]) => { g.fillStyle = f; g.fillRect(X, Y, W, H); g.strokeRect(X, Y, W, H); });
        g.lineWidth = 4; g.font = 'bold 24px "Comic Neue", sans-serif'; g.textAlign = 'center';
        [[260, 150, 'JE SAVAIS QUE', 'TU VIENDRAIS !'], [640, 200, 'IL EST DÉJÀ', 'TROP TARD…'], [230, 790, 'COUREZ TOUS', 'VERS LA SORTIE !'], [660, 800, 'NON, PAS', 'SANS ELLE.']].forEach(([X, Y, l1, l2]) => { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(X, Y, 150, 62, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(X - 20, Y + 58); g.lineTo(X + 10, Y + 110); g.lineTo(X + 25, Y + 56); g.fill(); g.fillStyle = '#111'; g.fillText(l1, X, Y - 4); g.fillText(l2, X, Y + 24); });
        const d = await A.detectWithAI('essai', c, 900, 1350);
        return { ready: !!probs, n: probs?.length, want: Math.ceil(pcm.length / 512), newCut: cutIn(a), oldCut: cutIn(old), inVoice, len: fast.length, wantLen: Math.round(buf.length / 1.2), p0: pitch(x, 16000), p1: pitch(fast, buf.sampleRate), bul: d?.bubbles.length ?? -1 };
      }, [...voix]);
      check(r.ready && r.n === r.want, 'le détecteur de voix répond dans le navigateur');
      check(r.newCut > r.oldCut + 0.3 && r.newCut > 1.2, `blanc de 2 s avec des chocs : ${r.newCut.toFixed(2)} s retirées (${r.oldCut.toFixed(2)} s avant)`);
      check(r.inVoice === 0, 'rien n’est coupé dans la phrase');
      check(r.len === r.wantLen, 'voix ×1,2 : durée exacte à l’échantillon');
      check(Math.abs(12 * Math.log2(r.p1 / r.p0)) < 0.35, `même timbre (${r.p0.toFixed(0)} Hz → ${r.p1.toFixed(0)} Hz)`);
      check(r.bul === 4, `les 4 bulles de la planche sont trouvées (${r.bul})`);
    }
    check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  } finally { await b.close(); server?.kill(); }
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nQualité : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

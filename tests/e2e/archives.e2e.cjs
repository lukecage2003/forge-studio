// Comic archives, through the interface: a real RAR (.cbr), a ZIP renamed .cbr (very common), a
// damaged file and a tar (.cbt). Pages come in reading order, the error says what to do.
//   node tests/e2e/archives.e2e.cjs [port | address of a served build]
const { chromium } = require('playwright');
const { comicPages, rarOf } = require('./fixtures.cjs');
const { zipSync } = require('fflate');
const where = process.argv[2] || '5199';
const fails = []; const T0 = Date.now();
const check = (ok, what) => { console.log(`${ok ? '✓' : '✗'} ${what}  [${((Date.now() - T0) / 1000).toFixed(0)} s]`); if (!ok) fails.push(what); };
/** one-file-after-the-other tar */
const tarOf = (files) => Buffer.concat([...files.flatMap((f) => {
  const h = Buffer.alloc(512); h.write(f.name, 0); h.write('0000644\0', 100); h.write('0000000\0', 108); h.write('0000000\0', 116);
  h.write(f.buffer.length.toString(8).padStart(11, '0') + '\0', 124); h.write('00000000000\0', 136); h.write('        ', 148); h[156] = 48; h.write('ustar\x0000', 257);
  h.write(h.reduce((a, x) => a + x, 0).toString(8).padStart(6, '0') + '\0 ', 148);
  return [h, f.buffer, Buffer.alloc((512 - (f.buffer.length % 512)) % 512)];
}), Buffer.alloc(1024)]);

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext();
  const imgs = await comicPages(ctx, 3);
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(/^http/.test(where) ? where : `http://localhost:${where}/`); await p.waitForFunction(() => !!globalThis.__forgeQueue, null, { timeout: 150000 });
  const pages = () => p.evaluate(() => window.__forge.getState().project.pages.map((x) => x.name));
  const put = async (name, buffer, want) => {
    await p.locator('input[type=file][accept*="cbr"]').first().setInputFiles({ name, mimeType: 'application/octet-stream', buffer });
    if (want) await p.waitForFunction((n) => window.__forge.getState().project.pages.length >= n, want, { timeout: 60000 }).catch(() => {});
  };
  const inside = (order) => order.map((i) => ({ name: `Tome 1\\page-${i + 1}.png`, buffer: imgs[i].buffer }));
  // stored out of order, with a file that is not a page
  await put('Tome un.cbr', rarOf([...inside([2, 0, 1]), { name: 'lisez-moi.txt', buffer: Buffer.from('bonjour') }]), 3);
  let l = await pages();
  check(l.length === 3 && l[0] === 'Tome un p01' && l[2] === 'Tome un p03', `CBR (RAR) : 3 pages (${l.join(', ')})`);
  const first = await p.evaluate(async () => { const s = window.__forge.getState(); const im = window.__forge.getImage(s.project.pages[0].mediaId)?.img; if (!im) return null; const c = document.createElement('canvas'); c.width = 900; c.height = 1350; const x = c.getContext('2d'); x.drawImage(im, 0, 0, 900, 1350); return [...x.getImageData(200, 500, 1, 1).data.slice(0, 3)]; });
  check(!!first && Math.abs(first[0] - 0xd9) < 12 && Math.abs(first[1] - 0x53) < 12, `la première page est bien la page 1, pas la première du fichier (${first})`);
  await put('Tome deux.cbr', Buffer.from(zipSync({ 'a1.png': imgs[0].buffer, 'a2.png': imgs[1].buffer })), 5);
  l = await pages();
  check(l.length === 5 && l[3] === 'Tome deux p01', `CBR qui est en fait un ZIP : ouvert quand même (${l.length} pages)`);
  await put('Tome trois.cbt', tarOf(imgs.slice(0, 2)), 7);
  check((await pages()).length === 7, 'CBT (tar) : 2 pages');
  await put('casse.cbr', Buffer.from('Rar!\x1a\x07\x00ceci n’est pas une archive'), 0);
  const said = await p.waitForFunction(() => /casse\.cbr : archive illisible/.test(document.body.innerText), null, { timeout: 70000 }).then(() => true, () => false);
  check(said, 'fichier abîmé : le message le dit');
  check((await pages()).length === 7, 'fichier abîmé : aucune page ajoutée');
  // a webtoon: one long strip, handed out in slices cut every 700 px, right through its five drawings
  const slices = await p.evaluate(() => {
    const W = 600, at = [[80, 520], [700, 460], [1500, 700], [2320, 420], [3100, 640]], H = 3860, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
    at.forEach(([y, h], i) => { const g = x.createLinearGradient(0, y, W, y + h); g.addColorStop(0, ['#b33', '#36a', '#383', '#a63', '#639'][i]); g.addColorStop(1, '#fd6'); x.fillStyle = g; x.fillRect(0, y, W, h); x.fillStyle = '#222'; x.beginPath(); x.ellipse(300, y + h * 0.55, 90, h * 0.3, 0, 0, 7); x.fill(); });
    const o = []; for (let y = 0; y < H; y += 700) { const h = Math.min(700, H - y), k = document.createElement('canvas'); k.width = W; k.height = h; k.getContext('2d').drawImage(c, 0, -y); o.push(k.toDataURL('image/png').split(',')[1]); } return { o, at };
  });
  await put('Chapitre 1.cbz', Buffer.from(zipSync(Object.fromEntries(slices.o.map((s, i) => [`${i + 1}.png`, Buffer.from(s, 'base64')])))), 8);
  await p.waitForFunction(() => window.__forge.getState().project.pages.every((x) => !x.analysing), null, { timeout: 90000 }).catch(() => {});
  const band = await p.evaluate(() => { const { pages, shots } = window.__forge.getState().project, mine = pages.filter((x) => x.source === 'Chapitre 1'); return { n: mine.length, strip: mine.every((x) => x.strip && x.kind === 'story' && !x.skip), h: mine.map((x) => x.height), cases: shots.filter((s) => mine.some((g) => g.id === s.pageId)).map((s) => Math.round(s.rect.h)) }; });
  check(band.n > 1 && band.strip && band.cases.length === 5 && band.cases.every((h, i) => Math.abs(h - slices.at[i][1]) < 24), `webtoon : la bande est recollée et recoupée entre les dessins, 5 cases entières (${JSON.stringify(band)})`);
  check(!errs.length, `aucune erreur (${errs.join(' | ')})`);
  await b.close();
  console.log(fails.length ? `\nÉCHEC : ${fails.join(', ')}` : '\nArchives : tout est bon'); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

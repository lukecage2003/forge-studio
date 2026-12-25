/**
 * CONTACT SHEET — the whole edit on paper: every shot with its number, its time and the words said on it. To read an
 * edit at a glance, or to tell somebody « shot 23 does not match ». Idea of vcsi (github.com/amietn/vcsi, MIT);
 * drawn by the same renderer as the preview and the export, so each picture is the one of the video.
 */
import { createRenderer, loadFonts, loadRare } from '../engine/render';
import { layoutShots, videoDuration } from '../engine/timeline';
import { ensureMedia } from '../engine/media';
import { DIAGRAM_3D, FORMATS, type Project } from '../types';
import { picturePdf } from './pdf';

export interface SheetShot { n: number; start: number; end: number; /** the instant shown */ at: number; said: string; where: string }
const clock = (t: number) => `${Math.floor(t / 60)}:${(Math.floor(t * 10 + 1e-6) / 10 % 60).toFixed(1).padStart(4, '0').replace('.', ',')}`;

/** the shots in the order they are seen, with the words whose middle falls in each (none said twice) */
export function sheetShots(p: Project): SheetShot[] {
  const words = p.audio.filter((a) => a.kind === 'voice').flatMap((a) => (a.words ?? []).filter((w) => w.s >= a.offset - 0.01 && w.e <= a.offset + a.duration + 0.01).map((w) => ({ m: a.start + (w.s + w.e) / 2 - a.offset, w: w.w })));
  const subs = words.length ? [] : p.subtitles.map((s) => ({ m: (s.s + s.e) / 2, w: s.text }));
  const end = videoDuration(p), timed = layoutShots(p).filter((x) => x.start < end - 0.02).sort((a, b) => a.start - b.start);
  return timed.map((x, i) => {
    const e = Math.min(end, x.start + x.shot.duration), next = timed[i + 1]?.start ?? end, till = Math.min(e, Math.max(next, x.start + 0.01)), pg = p.pages.find((g) => g.id === x.shot.pageId);
    return { n: i + 1, start: x.start, end: till, at: x.start + (till - x.start) * 0.6, said: [...words, ...subs].filter((w) => w.m >= x.start && w.m < till).sort((a, b) => a.m - b.m).map((w) => w.w.trim()).join(' ').replace(/ ([.,…])/g, '$1'), where: pg?.name ?? x.shot.diagram?.title ?? '' };
  });
}

const PW = 1240, PH = 1754, M = 60;
export async function contactSheet(p: Project, onStep: (k: number) => void = () => {}): Promise<Blob> {
  const list = sheetShots(p);
  if (!list.length) throw new Error('Aucun plan dans ce montage.');
  await loadFonts(); await loadRare(p);
  await Promise.all([...p.pages.map((g) => ensureMedia(g.mediaId, 'image').catch(() => null)), ...(p.overlays ?? []).flatMap((o) => (o.source.kind === 'image' ? [ensureMedia(o.source.mediaId, 'image').catch(() => null)] : []))]);
  if (p.shots.some((s) => s.diagram && DIAGRAM_3D.includes(s.diagram.kind))) await (await import('../engine/scene3d')).ensure3D();
  if (p.shots.some((s) => s.diagram?.visual)) await (await import('../engine/viz')).ensureViz(p.shots);
  const f = FORMATS[p.format], cols = f.w > f.h ? 3 : f.w === f.h ? 4 : 5, gap = 22, cw = Math.floor((PW - 2 * M - gap * (cols - 1)) / cols), ch = Math.round((cw * f.h) / f.w), text = 104, rows = Math.max(1, Math.floor((PH - M * 2 - 90 + gap) / (ch + text + gap))), per = cols * rows;
  // drawn at twice the size on paper, then reduced: small type stays clean
  const big = document.createElement('canvas'); big.width = cw * 2; big.height = ch * 2;
  const r = createRenderer(big.width, big.height), pages: { jpeg: Uint8Array; w: number; h: number }[] = [], total = Math.ceil(list.length / per);
  for (let k = 0; k < total; k++) {
    const c = document.createElement('canvas'); c.width = PW; c.height = PH;
    const x = c.getContext('2d')!, font = (w: number, s: number) => { x.font = `${w} ${s}px "Inter Variable", Inter, system-ui, sans-serif`; };
    x.fillStyle = '#FFFFFF'; x.fillRect(0, 0, PW, PH); x.imageSmoothingQuality = 'high'; x.textBaseline = 'top';
    x.fillStyle = '#141414'; font(800, 34); x.fillText(fit(x, p.name || 'Montage', PW - 2 * M - 420), M, M);
    x.fillStyle = '#5A5A5A'; font(500, 20); x.textAlign = 'right'; x.fillText(`${list.length} plans · ${clock(videoDuration(p))} · page ${k + 1}/${total}`, PW - M, M + 10); x.textAlign = 'left';
    for (const [i, s] of list.slice(k * per, (k + 1) * per).entries()) {
      const X = M + (i % cols) * (cw + gap), Y = M + 74 + Math.floor(i / cols) * (ch + text + gap);
      r.draw(big.getContext('2d')!, p, s.at);
      x.drawImage(big, X, Y, cw, ch);
      x.strokeStyle = '#141414'; x.lineWidth = 2; x.strokeRect(X, Y, cw, ch);
      x.fillStyle = '#141414'; font(800, 19); x.fillText(`${s.n}`, X, Y + ch + 9); const w = x.measureText(`${s.n}`).width;
      x.fillStyle = '#5A5A5A'; font(600, 16); x.fillText(`${clock(s.start)} · ${(s.end - s.start).toFixed(1).replace('.', ',')} s`, X + w + 10, Y + ch + 11);
      x.fillStyle = '#141414'; font(500, 16); lines(x, s.said || '(sans voix)', cw, 3).forEach((l, j) => x.fillText(l, X, Y + ch + 36 + j * 21));
      onStep((k * per + i + 1) / list.length);
      if (i % 4 === 3) await new Promise((ok) => setTimeout(ok));
    }
    const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
    if (!blob) throw new Error('page illisible');
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), w: PW, h: PH });
  }
  return picturePdf(pages, `${p.name || 'Montage'} : planche contact`);
}
const fit = (x: CanvasRenderingContext2D, s: string, max: number) => { if (x.measureText(s).width <= max) return s; let t = s; while (t && x.measureText(t + '…').width > max) t = t.slice(0, -1); return t.trimEnd() + '…'; };
function lines(x: CanvasRenderingContext2D, s: string, max: number, most: number): string[] {
  const out: string[] = []; let cur = '';
  for (const w of s.split(' ')) { if (cur && x.measureText(`${cur} ${w}`).width > max) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w; }
  if (cur) out.push(cur);
  return out.length > most ? [...out.slice(0, most - 1), fit(x, out.slice(most - 1).join(' '), max)] : out.map((l) => fit(x, l, max));
}
/** from the palette: made here, saved on the computer */
export async function saveContactSheet() {
  const [{ getState, setUI }, { toast }, { download }] = await Promise.all([import('../store'), import('../components/Toast'), import('./util')]);
  const p = getState().project;
  try { setUI({ busy: 'Planche contact…' }); download(await contactSheet(p, (k) => setUI({ busy: `Planche contact : ${Math.round(k * 100)} %` })), `${p.name || 'forge'}-planche-contact.pdf`); toast('Planche contact enregistrée : chaque plan avec son numéro, son heure et sa phrase.'); }
  catch (e) { toast('Planche contact impossible : ' + (e as Error).message, 'error'); } finally { setUI({ busy: null }); }
}

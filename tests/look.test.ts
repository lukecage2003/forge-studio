import { describe, expect, it } from 'vitest';
import type { Page, Project, Rect, Shot } from '../src/types';
import { faceCells, gazeAt, wantedLooks } from '../src/engine/gaze';
import { lookedAt, roomBefore } from '../src/engine/pageFaces';
import { caseCamera, caseWidth } from '../src/engine/cases';
import { screenCamera } from '../src/engine/alternate';
import { notTooEarly, tooEarly } from '../src/engine/tooEarly';

const R = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h }), A = 9 / 16;
const face = (x: number, y: number, w: number, h: number, look?: { x: number; y: number }) => ({ ...R(x, y, w, h), s: 0.9, n: 1, ...(look ? { look } : {}) });
const panel = R(0, 0, 1400, 420);

describe('Où regardent les personnages', () => {
  it('le visage dit au réseau, et la réponse remise sur la page', () => {
    const m = faceCells(R(700, 105, 350, 210), panel);
    expect([...m].filter(Boolean)).toHaveLength(8 * 16); expect(m[8 * 32 + 16]).toBe(1); expect(m[8 * 32 + 15]).toBe(0);
    // a face at the very edge still has a cell
    expect([...faceCells(R(1399, 419, 1, 1), panel)].filter(Boolean)).toHaveLength(1);
    const map = new Float32Array(64 * 64); map[32 * 64 + 48] = 0.4;
    expect(gazeAt(map, R(100, 200, 640, 640))).toEqual({ x: 585, y: 525 });
  });
  it('la caméra va du visage à ce qu’il regarde, pas à une bulle, ni juste à côté de lui', () => {
    const view = 480, on = (look: { x: number; y: number }, letters?: Rect[]) => lookedAt(panel, { faces: [face(100, 80, 150, 190, look)], letters }, view);
    expect(on({ x: 1000, y: 200 })).toEqual({ x: 0.714, y: 0.476 });
    expect(on({ x: 1000, y: 200 }, [R(900, 100, 250, 200)])).toBeNull();
    expect(on({ x: 260, y: 200 })).toBeNull();
    expect(on({ x: 1500, y: 200 })).toBeNull();
    expect(lookedAt(panel, { faces: [face(100, 80, 150, 190)] }, view)).toBeNull();
  });
  it('de la place devant le regard : deux personnes qui se répondent gardent chacune leur côté', () => {
    const left = roomBefore(panel, { faces: [face(300, 80, 150, 190, { x: 1200, y: 170 })] }, 500), right = roomBefore(panel, { faces: [face(900, 80, 150, 190, { x: 100, y: 170 })] }, 500);
    expect(left).toBeCloseTo(0.05, 3); expect(right).toBeCloseTo(-0.05, 3);
    expect(roomBefore(panel, { faces: [face(300, 80, 150, 190)] }, 500)).toBe(0);
  });
  it('en plein écran aussi, quand le plan dure assez pour y arriver', () => {
    const r = R(0, 0, 1040, 1000), o = { aspect: A, tight: 300, d: 3.4, faces: [face(200, 300, 160, 200, { x: 800, y: 420 })], toward: { x: 800, y: 420 } };
    const k = screenCamera(r, { x: 0.175, y: 0.38 }, o)!, end = k[k.length - 1];
    expect(end.cx - k[0].cx).toBeGreaterThan(150); expect(Math.abs(end.cx - 800)).toBeLessThan(end.vw * 0.5);
    expect(k[0].cx).toBeLessThan(500);
  });
  it('seulement les cases assez larges, dont le visage se voit, une fois chacune', () => {
    const pg = { id: 'a', width: 1400, height: 2100, faces: [face(100, 80, 150, 190), face(100, 700, 150, 190)] } as Page;
    const shot = (rect: Rect, duration = 2): Shot => ({ id: 's' + rect.y + duration, pageId: 'a', rect, duration } as Shot);
    const p = { pages: [pg], shots: [shot(panel), shot(panel, 3), shot(R(0, 600, 400, 700)), shot(panel, 0.6)] } as unknown as Project;
    expect(wantedLooks(p, A, () => 480, 9).map((w) => w.face.y)).toEqual([80]);
  });
});

describe('La caméra d’une case', () => {
  const look = { aspect: A, tight: 300, d: 3 }, travel = (k: ReturnType<typeof caseCamera>) => k[0].vw / k[k.length - 1].vw;
  it('elle va avec la voix : plus loin quand elle se presse, moins quand elle prend son temps', () => {
    const r = R(0, 0, 900, 1600), go = (pace?: number) => travel(caseCamera(r, 'avance', { x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }, { ...look, pace }));
    expect(go(1.35)).toBeGreaterThan(go(1)); expect(go(0.7)).toBeLessThan(go(1)); expect(go()).toBe(go(1));
  });
  it('un visage tout petit : un peu plus près, l’image autour reste ; jamais au-delà de ce qui reste net', () => {
    const r = R(0, 0, 900, 1600), at = { x: 0.5, y: 0.5 }, big = [face(380, 700, 140, 200)], small = [face(430, 770, 40, 60)], end = (faces: Rect[], tight = 300) => caseCamera(r, 'avance', at, at, { ...look, tight, faces }).at(-1)!.vw;
    expect(end(small)).toBeLessThan(end(big) * 0.96); expect(end(small)).toBeGreaterThan(end(big) * 0.85); expect(end(small, 640)).toBeGreaterThanOrEqual(640);
    expect(caseWidth(r, A, 300)).toBeGreaterThan(300);
  });
});

describe('Ne pas montrer la suite trop tôt', () => {
  const pages = Array.from({ length: 20 }, (_, i) => ({ id: 'p' + i, width: 1000, height: 1500, panels: [] }) as unknown as Page), rect = R(0, 0, 800, 500);
  const shot = (i: number, page: number, conf = 0.9, alts: number[] = []): Shot => ({ id: 's' + i, pageId: 'p' + page, rect, duration: 3, transition: 'cut', transitionDur: 0, layout: 'full', auto: { duration: 3 }, match: { sentence: 'x' + i, conf, alts: [], source: 'local', altPanels: alts.map((a) => ({ pageId: 'p' + a, rect })) } } as unknown as Shot);
  const story = (s: Shot) => ({ title: '', format: '9:16', pages, audio: [], subtitles: [], script: '', shots: [1, 1, 2, 2, 3, 3].map((q, i) => shot(i, q)).concat(s, [4, 4, 5, 5, 6, 6, 7].map((q, i) => shot(i + 20, q))), subject: 'recit' } as unknown as Project);
  it('une case de plus loin, choisie sans certitude, laisse sa place à une case déjà atteinte', () => {
    const p = story(shot(9, 15, 0.35, [16, 4])), e = tooEarly(p);
    expect(e.map((x) => [x.id, x.page, x.now, x.instead?.pageId])).toEqual([['s9', 15, 5, 'p4']]);
    const { project, n } = notTooEarly(p), s = project.shots.find((x) => x.id === 's9')!;
    expect(n).toBe(1); expect(s.pageId).toBe('p4'); expect(s.match!.altPanels![0].pageId).toBe('p15'); expect(tooEarly(project)).toEqual([]);
  });
  it('sûre d’elle, sans rivale, à la fin ou au tout début : elle reste', () => {
    expect(tooEarly(story(shot(9, 15, 0.9, [4])))).toEqual([]);
    expect(notTooEarly(story(shot(9, 15, 0.3, [16]))).n).toBe(0);
    const p = story(shot(9, 5, 0.3)); expect(tooEarly({ ...p, shots: [shot(40, 15, 0.3, [1]), ...p.shots, shot(41, 19, 0.3)] })).toEqual([]);
  });
});

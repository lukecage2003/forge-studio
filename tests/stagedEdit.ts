import { newProject, newShot } from '../src/store';
import type { Project, Word } from '../src/types';

/** words at a natural pace: 0.32 s each, a breath after a comma, a pause after a sentence */
export function say(text: string, t = 0.2): Word[] {
  return text.split(' ').map((w) => { const s = t, e = t + 0.28; t = e + (/[.!?]$/.test(w) ? 0.4 : /,$/.test(w) ? 0.25 : 0.04); return { w, s: +s.toFixed(3), e: +e.toFixed(3) }; });
}
export const STORY = [
  'Tout s’arrête, et la ville retient son souffle.', 'Il y a dix ans, cinq gardiens venus de partout se sont réunis en secret.',
  'Leur refuge est un pays caché, au bout de la carte.', 'Soudain une planète géante apparaît au-dessus de la ville.',
  'Imagine deux mondes qui se percutent, ville contre ville.', 'Elle le regarde droit dans les yeux et lui dit la vérité.',
  'Puis elle déclenche une explosion, et la planète est détruite.', 'Et toi, entre la ville et ton ami, tu sauves qui ?',
];
export const strips = [0, 1, 2, 3].map((i) => ({ x: 40, y: 40 + i * 540, w: 1420, h: 510 }));
export const mixed = [{ x: 40, y: 40, w: 1420, h: 600 }, { x: 40, y: 680, w: 690, h: 900 }, { x: 770, y: 680, w: 690, h: 900 }, { x: 40, y: 1620, w: 1420, h: 580 }];
const tall = [{ x: 40, y: 40, w: 460, h: 2180 }, { x: 530, y: 40, w: 460, h: 2180 }, { x: 1020, y: 40, w: 440, h: 2180 }];
export function edit(): Project {
  const p = newProject();
  p.format = '9:16'; p.alone = true;
  p.pages = [strips, mixed, tall, mixed].map((panels, i) => ({ id: 'pg' + i, name: 'p' + i, mediaId: 'm' + i, width: 1500, height: 2260, kind: 'story', panels })) as Project['pages'];
  const words = say(STORY.join(' ')), T = words[words.length - 1].e + 0.8;
  p.audio = [{ id: 'v', kind: 'voice', name: 'v', mediaId: 'mv', start: 0, offset: 0, duration: T, sourceDuration: T, volume: 1, fadeIn: 0, fadeOut: 0, words }];
  p.subtitles = [{ s: 0, e: T, text: STORY.join(' '), words }];
  let n = 0;
  const starts = STORY.map((s) => { const at = words[n].s; n += s.split(' ').length; return at; });
  p.shots = STORY.map((sentence, i) => {
    const pg = p.pages[i % 4], duration = +((starts[i + 1] ?? T) - (i ? starts[i] : 0)).toFixed(3);
    return { ...newShot(p, { id: 's' + i, pageId: pg.id, rect: pg.panels![i % pg.panels!.length], duration, layout: 'full', motion: 'zoom-in' }), match: { sentence, conf: 0.8, alts: [], source: 'local' as const }, auto: { duration, layout: 'full' as const, motion: 'zoom-in' as const, style: 'dynamic' } };
  });
  p.autoSfx = { on: true, volume: 0.5 };
  return p;
}

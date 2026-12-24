import type { Diagram, Project } from '../../types';
import { FORMATS } from '../../types';
import type { Box, Picture, TextLog } from './kit';
import { contrast, parseValue, resolveVisual } from './tokens';
import { WALL } from './wall';
import { levels, criteria, chooseComposition, COMPOSITIONS } from './scenes';

/**
 * CHECK OF A SCENE before it is accepted. The scene is really drawn once,
 * everything in place, and the texts it wrote are measured: size on a phone,
 * contrast, place (TikTok buttons, edges), overlaps. Then the data (nothing
 * missing, nothing invented), the reading time and the drawing time.
 */
export interface SceneIssue { level: 'bad' | 'warn'; topic: 'lisibilité' | 'données' | 'rythme' | 'fluidité'; text: string }
export interface SceneCheck { issues: SceneIssue[]; texts: number; ms: number; /** seconds needed to read it once */ reading: number }

const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** what the measured texts say (pure, tested without a canvas) */
export function textIssues(log: TextLog[], W: number, H: number): SceneIssue[] {
  const out: SceneIssue[] = [], say = (level: SceneIssue['level'], text: string) => { if (!out.some((o) => o.text === text)) out.push({ level, topic: 'lisibilité', text }); }, short = (s: string) => (s.length > 28 ? s.slice(0, 27) + '…' : s);
  const vertical = H > W;
  for (const t of log) {
    if (t.cut) say('bad', `« ${short(t.text)} » est coupé : raccourcis le texte ou retire un élément`);
    if (t.size < t.min - 0.5) say('bad', `« ${short(t.text)} » est trop petit pour un téléphone`);
    if (t.ratio < (t.size >= 40 ? 3 : 4.5)) say('bad', `« ${short(t.text)} » manque de contraste (${t.ratio.toFixed(1)} pour 1)`);
    if (t.box.x < 0 || t.box.y < 0 || t.box.x + t.box.w > W + 1 || t.box.y + t.box.h > H + 1) say('bad', `« ${short(t.text)} » sort de l’image`);
    else if (vertical && t.box.x + t.box.w > W * 0.9 && t.box.y + t.box.h > H * 0.45 && t.box.y < H * 0.82) say('warn', `« ${short(t.text)} » passe sous les boutons de TikTok`);
  }
  for (let i = 0; i < log.length; i++) for (let j = i + 1; j < log.length; j++) {
    const a = log[i], b = log[j], o = overlap(a.box, b.box);
    if (o > 0.12 * Math.min(a.box.w * a.box.h, b.box.w * b.box.h)) say('bad', `« ${short(a.text)} » et « ${short(b.text)} » se chevauchent`);
  }
  return out;
}

/** what the data say (pure) */
export function dataIssues(d: Diagram): SceneIssue[] {
  const out: SceneIssue[] = [], add = (level: SceneIssue['level'], text: string) => out.push({ level, topic: 'données', text }), n = d.items.length;
  const need = d.kind === 'versus' || d.kind === 'chart' || d.kind === 'process' ? 2 : 1;
  if (n < need) add('bad', `il faut au moins ${need} éléments`);
  const names = d.items.filter((x) => !x.label.trim()).length;
  if (names && d.kind !== 'stars') add('warn', `${names} élément${names > 1 ? 's' : ''} sans nom`);
  if (['scale', 'chart'].includes(d.kind)) {
    const miss = d.items.filter((x) => parseValue(x.sub) == null);
    if (miss.length) add('bad', `sans valeur : ${miss.map((x) => x.label || '?').join(', ')} (affiché « – », rien n’est inventé)`);
    if (!d.source) add('warn', 'des chiffres sans source : indique d’où ils viennent');
  }
  if (d.kind === 'world') { const miss = d.items.filter((x) => x.lat == null || x.lon == null); if (miss.length) add('bad', `lieu inconnu : ${miss.map((x) => x.label || '?').join(', ')} (tape ses coordonnées)`); }
  if (d.kind === 'map' && !d.map) add('warn', 'aucune image de carte choisie');
  if (d.kind === 'map' && d.items.some((x) => x.x == null)) add('warn', 'des lieux ne sont pas encore placés sur la carte');
  if (d.kind === 'network' && !d.links.length && n > 1) add('warn', 'aucun lien décrit : tout est relié au premier par défaut');
  if (d.comp === WALL && n > 9) add('warn', 'plus de neuf cases : elles seront petites quand la caméra recule');
  if (d.kind === 'tree' && n > 1 && !d.links.length) add('warn', 'aucune parenté décrite : tous sont enfants du premier');
  if (d.kind === 'tree' && Math.max(0, ...levels(d).depth) > 4) add('warn', 'plus de cinq générations : essaie « Branches »');
  if (d.kind === 'versus' && d.comp === 'tableau' && !criteria(d).length) add('warn', 'aucun critère commun : écris « Force 90 ; Vitesse 70 » pour les deux');
  return out;
}

/** words a viewer must read, at 3.2 words a second, plus the time to look at each picture */
export const readingTime = (d: Diagram) => 0.6 + [d.title, ...d.items.flatMap((x) => [x.label, x.sub ?? '']), ...d.links.map((l) => l.label ?? '')].join(' ').split(/\s+/).filter(Boolean).length / 3.2 + d.items.filter((x) => x.pageId).length * 0.25;

export function checkScene(p: Project, d: Diagram, dur: number, draw: (ctx: CanvasRenderingContext2D, W: number, H: number, d: Diagram, local: number, dur: number, pic: Picture, o: { subtitles?: boolean; log?: TextLog[] }) => void, pic: Picture): SceneCheck {
  const { w: W, h: H } = FORMATS[p.format], c = document.createElement('canvas'), log: TextLog[] = [], opt = { subtitles: p.subtitleStyle.on && p.subtitles.length > 0 };
  c.width = W; c.height = H;
  const x = c.getContext('2d')!, issues = dataIssues(d), at = Math.max(0, dur - 0.05);
  let ms = 0;
  if (d.items.length) {
    draw(x, W, H, d, at, dur, pic, { ...opt, log });
    const t0 = performance.now(); for (let i = 0; i < 3; i++) draw(x, W, H, d, at * (0.4 + i * 0.2), dur, pic, opt); x.getImageData(0, 0, 1, 1); ms = (performance.now() - t0) / 3;
    issues.push(...textIssues(log, W, H));
  }
  const v = resolveVisual(d.visual!, d.style);
  if (contrast(v.color.accent, v.color.bg) < 1.6 && v.id !== 'editorial') issues.push({ level: 'warn', topic: 'lisibilité', text: 'la couleur d’accent se confond avec le fond' });
  const reading = readingTime(d), comp = d.comp ?? chooseComposition(d, H > W).id, single = comp === 'defile' || comp === 'compte' || comp === 'voyage' || comp === WALL || (comp === 'globe' && d.items.length > 1);
  if (dur < reading) issues.push({ level: dur < reading * 0.65 ? 'bad' : 'warn', topic: 'rythme', text: `${dur.toFixed(1)} s à l’écran, il en faut environ ${reading.toFixed(1)} pour tout lire` });
  if (single && dur / Math.max(1, d.items.length) < 1.3) issues.push({ level: 'warn', topic: 'rythme', text: `chaque élément ne reste que ${(dur / d.items.length).toFixed(1)} s` });
  if (ms > 140) issues.push({ level: 'warn', topic: 'fluidité', text: `une image prend ${Math.round(ms)} ms à dessiner ici : l’aperçu peut saccader, pas l’export` });
  return { issues, texts: log.length, ms, reading };
}
export const compositionsOf = (d: Diagram) => COMPOSITIONS[d.kind] ?? [];

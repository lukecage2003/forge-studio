/**
 * Where the time of an export goes, measured on every real one: the pictures drawn, the encoder, the sound, what is
 * made ready before, the file checked after. Told at the end of the export and in « Copier la mesure de mon PC »,
 * so that a slow computer is understood from a video that was made anyway. Kept on this computer, never sent.
 */
export type ExportStep = 'prepare' | 'sound' | 'draw' | 'encode' | 'check';
export interface ExportTimes { at: string; /** seconds of film, and pictures really drawn this time (fewer when the export starts again where it stopped) */ film: number; frames: number; W: number; H: number; fps: number; codec: string; hardware: boolean; /** seconds of each step */ s: Record<ExportStep, number> }

export const NAMES: Record<ExportStep, string> = { draw: 'dessin des images', encode: 'encodage', sound: 'son', prepare: 'préparation', check: 'vérification' };
export const totalOf = (t: ExportTimes) => Object.values(t.s).reduce((a, b) => a + b, 0);

/** a stopwatch with one hand: every second goes to one step and one only */
export function stopwatch(now: () => number = () => performance.now()) {
  const s: Record<ExportStep, number> = { prepare: 0, sound: 0, draw: 0, encode: 0, check: 0 }, seen = { draw: 0, encode: 0 };
  let on: ExportStep | null = 'prepare', from = now(), witness = false;
  return {
    /** what goes on from here; `null`: nothing counted (the export is paused, the interface has its turn) */
    to(step: ExportStep | null) {
      const n = now(), d = (n - from) / 1000;
      if (on) { s[on] += d; if (witness && (on === 'draw' || on === 'encode')) seen[on] += d; }
      from = n; on = step;
    },
    /**
     * a picture whose drawing is really over before it is encoded. A browser puts the drawing off until the picture is
     * read: on the others it hides in the encoding. These few say how the time of both is shared.
     */
    witness(yes: boolean) { this.to(on); witness = yes; },
    read(): Record<ExportStep, number> {
      this.to(on);
      const both = s.draw + s.encode, w = seen.draw + seen.encode;
      return w > 0 ? { ...s, draw: (both * seen.draw) / w, encode: (both * seen.encode) / w } : { ...s };
    },
  };
}

const clock = (sec: number) => { const n = Math.max(1, Math.round(sec)), h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), r = n % 60; return h ? `${h} h ${String(m).padStart(2, '0')}` : m ? `${m} min${r ? ` ${String(r).padStart(2, '0')}` : ''}` : `${r} s`; };
const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',');
/** « 2 min 44 de vidéo en 3 min 10 · dessin des images 71 %, encodage 14 %… · encodeur de la carte graphique » */
export function timesText(t: ExportTimes): string {
  const all = totalOf(t), steps = (Object.entries(t.s) as [ExportStep, number][]).filter(([, v]) => v / all >= 0.01).sort((a, b) => b[1] - a[1]);
  const speed = t.frames && t.s.draw + t.s.encode > 0 ? ` · ${fr(t.frames / (t.s.draw + t.s.encode), 0)} images par seconde` : '';
  return `${clock(t.film)} de vidéo en ${clock(all)} · ${steps.map(([k, v]) => `${NAMES[k]} ${Math.round((v / all) * 100)} %`).join(', ')}${speed} · encodeur ${t.hardware ? 'de la carte graphique' : 'du processeur'}`;
}

const KEY = 'forge.exports', KEEP = 5;
export function lastExports(): ExportTimes[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.filter((t) => t && t.s && typeof t.film === 'number' && typeof t.s.draw === 'number') : []; } catch { return []; }
}
export function keepTimes(t: ExportTimes) { try { localStorage.setItem(KEY, JSON.stringify([t, ...lastExports()].slice(0, KEEP))); } catch { /* storage off */ } }

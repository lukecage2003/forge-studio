/** The sound of a panel, made on purpose by the PC app (engine/soundWish says what is heard, desktop/music.cjs makes it). */
import { ask } from './ask';
import { toast } from '../components/Toast';
import { layoutShots } from '../engine/timeline';
import type { NoiseWish } from '../engine/soundWish';
import { enqueue } from '../production/orchestrator';
import { getState } from '../store';
import { fetchPcNoise, pcBrain, pcNoise, roomyCard } from './pcApp';

/** the model is there, or the user agrees to fetch it once; false: not now */
async function installed(): Promise<boolean> {
  const st = await pcNoise();
  if (!st) { toast('Les bruitages sur mesure se créent dans l’application PC : ils ont besoin de ta carte graphique.', 'error'); return false; }
  if (st.error && !st.ready) { toast(st.error, 'error'); return false; }
  // measured on a processor alone: said before the wait, not after
  const b = await pcBrain(), slow = b && !roomyCard(b) ? 'Forge ne trouve pas de carte graphique assez grande : ton processeur fera le travail, et un seul bruitage peut prendre plus de vingt minutes.' : '';
  if (st.ready) return !slow || window.confirm(`${slow}\n\nLe créer quand même ?`);
  const gb = (n: number) => (n / 1e9).toFixed(1).replace('.', ',');
  if (!window.confirm(`Installer les bruitages sur mesure ? (${gb(st.bytes)} Go, une seule fois)${slow && `\n\n${slow}`}`)) return false;
  toast('Téléchargement des bruitages : tu peux continuer à monter.');
  try { await fetchPcNoise(new AbortController().signal, () => {}); return true; } catch (e) { toast((e as Error).message, 'error'); return false; }
}

/** one panel, with the words of the user when Forge does not know what is heard in it, or when he prefers his own */
export async function noiseOfShot(id: string) {
  const { noiseFor, noiseFromWords } = await import('../engine/soundWish'), p = getState().project, s = p.shots.find((x) => x.id === id);
  if (!s) return;
  const guess = noiseFor(p, s), words = await ask({ title: 'Qu’est-ce qu’on entend dans cette case ?', help: 'Un mot, ou une phrase en anglais.', value: guess?.name ?? '' });
  if (words === null) return;
  const w = guess && words.trim() === guess.name ? guess : noiseFromWords(s, words);
  if (w && await installed()) enqueue('sound.make', { list: [w], again: Date.now() % 100000 }, { force: true });
}
/** the strongest panels of the edit */
export async function noisesOfEdit() {
  const { noisyShots } = await import('../engine/soundWish'), list = noisyShots(getState().project);
  if (!list.length) return toast('Aucune case où Forge reconnaît un bruit : clique droit sur une case pour en demander un.');
  if (await installed()) enqueue('sound.make', { list, again: 0 }, { force: true });
}
/** where the sound goes: its strongest instant on the start of the panel for a hit, all along it for a place */
export function placeNoise(b: AudioBuffer, w: NoiseWish): { offset: number; volume: number } {
  const x = b.getChannelData(0), n = Math.round(b.sampleRate * 0.02); let best = 0, at = 0, first = -1, sum = 0;
  for (let i = 0; i + n < x.length; i += n) { let e = 0; for (let j = 0; j < n; j++) e += x[i + j] ** 2; sum += e; if (e > best) { best = e; at = i; } }
  const loud = Math.sqrt(sum / Math.max(1, x.length)), peak = Math.sqrt(best / n);
  for (let i = 0; i + n < x.length && first < 0; i += n) { let e = 0; for (let j = 0; j < n; j++) e += x[i + j] ** 2; if (Math.sqrt(e / n) > peak * 0.25) first = i; }
  // under the voice like the other sounds: a hit by its peak, a place by its mean
  const level = w.hit ? 0.2 / Math.max(0.02, peak) : 0.045 / Math.max(0.004, loud);
  return { offset: w.hit ? Math.max(0, Math.min(at, first < 0 ? at : first) / b.sampleRate - 0.02) : 0, volume: Math.round(Math.min(1.4, Math.max(0.05, level)) * 100) / 100 };
}
export const startOf = (id: string) => layoutShots(getState().project).find((t) => t.shot.id === id);

import { getState, update } from '../store';
import { clampSpeed, voiceSources, voiceSpeedOf, withVoiceSpeed } from '../engine/voiceSpeed';
import { toast } from '../components/Toast';

/** compute the copies of the takes at speed `k` (each original once); nothing in the project changes yet */
export async function makeSpedVoices(k: number, step?: (i: number, n: number) => void | Promise<void>): Promise<Map<string, string>> {
  const made = new Map<string, string>();
  if (k === 1) return made;
  const { ensureMedia, getAudio, importAudio } = await import('../engine/media');
  const { stretchVoice } = await import('../engine/stretch');
  const { wav } = await import('../ai/providers/http');
  const src = voiceSources(getState().project);
  for (let i = 0; i < src.length; i++) {
    await step?.(i, src.length);
    await ensureMedia(src[i], 'audio');
    const buf = getAudio(src[i]);
    if (!buf) throw new Error('Une prise de voix est introuvable : la vitesse n’a pas été changée.');
    made.set(src[i], (await importAudio(wav(await stretchVoice(buf, k), buf.sampleRate))).id);
  }
  return made;
}

/** put the copies in the project (one undo step); returns what to tell the user */
export function applySpedVoices(k: number, made: Map<string, string>): string {
  const before = getState().project;
  // repaired after the last speed change: that repair belonged to the copy being replaced
  const lost = before.audio.some((a) => a.kind === 'voice' && a.spedFrom && a.repairedFrom);
  update((p) => withVoiceSpeed(p, k, made));
  if (lost) void import('./direct').then((d) => d.repairVoices(['plosive'])).catch(() => undefined);
  return k === 1 ? 'Ta voix est revenue à sa vitesse d’origine, le montage aussi.' : `Voix à ×${k.toLocaleString('fr-FR')}, même timbre : tout le montage a suivi. Ctrl+Z pour revenir.`;
}

/** the speed of the voice as a task: long takes wait their turn, and the edit follows once every take is ready */
export async function setVoiceSpeed(k: number): Promise<void> {
  const p = getState().project, speed = clampSpeed(k);
  if (p.aroll || !p.audio.some((a) => a.kind === 'voice')) { toast(p.aroll ? 'La vitesse se change sur une voix off, pas sur un rush filmé.' : 'Ajoute d’abord ta voix.', 'error'); return; }
  if (speed === voiceSpeedOf(p)) { toast(`Ta voix est déjà à ×${speed.toLocaleString('fr-FR')}${Math.abs(k - speed) > 0.006 ? ' : au-delà, elle sonnerait artificielle' : ''}.`); return; }
  const { runTask } = await import('../production/kinds');
  const t = await runTask('voice.speed', { speed });
  if (t.state === 'failed') toast(`Vitesse de la voix : ${t.error?.message ?? 'échec'}. Rien n’a été changé.`, 'error');
}

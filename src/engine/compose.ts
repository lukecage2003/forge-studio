/**
 * ORIGINAL MUSIC — what is asked of the PC app's music engine (desktop/music.cjs) for each mood of the library: the
 * instruments, the tempo and the key, in several colours so two videos don't get the same bed. No artist and no title
 * is ever named: the piece must be nobody's. Pure, and the same number always gives the same request.
 */
import type { Mood } from './library';

interface Colour { /** shown to the user */ name: string; text: string; bpm: number; key: string }
export const COLOURS: Record<Mood, Colour[]> = {
  calme: [
    { name: 'Piano', text: 'soft felt piano, warm string pad, slow sparse melody, intimate and nostalgic film score', bpm: 72, key: 'D minor' },
    { name: 'Nappes', text: 'ambient analog synth pads, gentle electric piano, distant bell tones, wide and dreamy film score', bpm: 80, key: 'F major' },
    { name: 'Guitare', text: 'fingerpicked nylon guitar, soft cello, light brushed percussion, tender and melancholic film score', bpm: 76, key: 'A minor' },
  ],
  tension: [
    { name: 'Pulsation', text: 'low pulsing synth bass, ticking percussion, dissonant strings, dark suspense film score that slowly builds', bpm: 90, key: 'C minor' },
    { name: 'Cordes', text: 'staccato low strings, deep sub drones, muted piano notes, ominous mystery film score', bpm: 84, key: 'E minor' },
    { name: 'Nuit', text: 'dark trap drums, eerie bells, deep 808 bass, sinister cinematic atmosphere', bpm: 70, key: 'F# minor' },
  ],
  epique: [
    { name: 'Orchestre', text: 'full orchestra, heroic brass, thundering taiko drums, soaring strings, epic trailer score that rises to a climax', bpm: 100, key: 'D minor' },
    { name: 'Hybride', text: 'hybrid orchestral trailer score, distorted synth bass, massive drums, brass swells, powerful and majestic', bpm: 95, key: 'G minor' },
    { name: 'Cosmique', text: 'grand pipe organ, wide choir-like synths, slow heavy drums, immense cosmic film score', bpm: 82, key: 'C minor' },
  ],
  energique: [
    { name: 'Rock', text: 'driving electric guitars, punchy live drums, gritty bass, energetic action rock', bpm: 140, key: 'E minor' },
    { name: 'Électro', text: 'fast electronic breakbeat, aggressive synth bass, rising arpeggios, high energy chase music', bpm: 150, key: 'A minor' },
    { name: 'Boom bap', text: 'hard hitting hip hop drums, brass stabs, funky bassline, confident swagger', bpm: 96, key: 'G minor' },
  ],
};
export interface Wish { text: string; seconds: number; seed: number; bpm: number; key: string }

/** the nth piece of a mood: another colour each time, then the same colours with other notes */
export function wishFor(mood: Mood, n: number, seconds: number): { wish: Wish; name: string } {
  const list = COLOURS[mood], c = list[n % list.length];
  // the piece dies away before its end (measured: the last 6 s of 30), so more than the video is asked for
  return { name: c.name, wish: { text: `instrumental, no vocals, ${c.text}, clean professional mix`, seconds: Math.round(Math.max(40, Math.min(240, seconds + 12))), seed: 1000 + n * 7919, bpm: c.bpm, key: c.key } };
}

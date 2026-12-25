/**
 * ORIGINAL MUSIC — what is asked of the PC app's music engine (desktop/music.cjs) for each mood of the library, in
 * several colours so two videos don't get the same bed. Each colour is a real description (instruments, feeling, place)
 * and the plan of the piece: a list of key words gave a « tension » that moved like an action scene. No artist and no
 * title is ever named: the piece must be nobody's. Pure, and the same number always gives the same request.
 */
import type { Mood } from './library';

interface Colour { /** shown to the user */ name: string; text: string; /** how the piece unfolds, one tag a part */ plan: string[]; bpm: number; key: string }
export const COLOURS: Record<Mood, Colour[]> = {
  calme: [
    { name: 'Piano', bpm: 66, key: 'D minor', plan: ['Intro - soft piano', 'Main Theme - gentle piano', 'Interlude - low energy', 'Main Theme - gentle piano', 'Outro - fade out'],
      text: 'A soft and intimate solo piano piece. A felt piano plays a slow, simple and nostalgic melody, leaving long silences between its phrases, over a barely audible warm string pad. Tender, peaceful and a little sad, like remembering someone who is gone.' },
    { name: 'Nappes', bpm: 70, key: 'F major', plan: ['Intro - ambient', 'Main Theme - dreamy pads', 'Interlude - low energy', 'Outro - fade out'],
      text: 'A calm and dreamy ambient piece. Wide, warm analog synth pads drift slowly under soft electric piano chords and a few distant bells. Everything floats, gentle and weightless, like looking at the stars at night.' },
    { name: 'Guitare', bpm: 72, key: 'A minor', plan: ['Intro - soft guitar', 'Main Theme - gentle guitar', 'Interlude - cello', 'Main Theme - gentle guitar', 'Outro - fade out'],
      text: 'A quiet and tender acoustic piece. A fingerpicked nylon guitar plays a melancholic theme, joined by a soft, low cello. Warm, close and sincere, as if recorded in a small wooden room late in the evening.' },
  ],
  tension: [
    { name: 'Battement', bpm: 60, key: 'C minor', plan: ['Intro - dark ambient', 'Main Theme - suspenseful', 'Interlude - low energy', 'Main Theme - ominous', 'Outro - fade out'],
      text: 'A dark and suspenseful instrumental film score. A deep sustained bass drone lies under quiet tremolo strings, while a low muffled pulse beats like a slow heartbeat. Sparse, dissonant piano notes echo in a huge empty space. The atmosphere stays uneasy, menacing and restrained from the first second to the last, like someone hiding in the dark.' },
    { name: 'Cordes', bpm: 80, key: 'E minor', plan: ['Intro - ominous strings', 'Main Theme - suspenseful', 'Build - tense', 'Main Theme - ominous', 'Outro - fade out'],
      text: 'A tense and ominous thriller score for low strings. Cellos and double basses repeat a short, nervous figure, dry and insistent, over a rumbling synth drone. High violins hold a thin, shivering dissonance. Suspenseful, claustrophobic and threatening, with the constant feeling that something is about to happen.' },
    { name: 'Nuit', bpm: 68, key: 'F# minor', plan: ['Intro - eerie bells', 'Main Theme - dark', 'Interlude - low energy', 'Main Theme - sinister', 'Outro - fade out'],
      text: 'A sinister dark electronic score. Eerie, slightly detuned bells repeat an unsettling motif over deep sub bass swells and a cold, breathing synth drone, with rare heavy hits far away. Haunting, suspenseful and dangerous, like walking alone in an empty city at night.' },
  ],
  epique: [
    { name: 'Orchestre', bpm: 100, key: 'D minor', plan: ['Intro - building energy', 'Main Theme - heroic brass', 'Build - rising strings', 'Climax - powerful', 'Outro - final chord'],
      text: 'A massive and heroic orchestral trailer score. A full brass section plays a noble, soaring theme over pounding taiko drums and sweeping strings. The music grows in waves toward a triumphant and powerful climax. Grand, majestic and epic, like an army of heroes arriving.' },
    { name: 'Hybride', bpm: 90, key: 'G minor', plan: ['Intro - low brass', 'Main Theme - epic', 'Build - rising strings', 'Climax - massive', 'Outro - final chord'],
      text: 'A colossal hybrid orchestral score for an epic film trailer. Huge brass swells and full strings play a dramatic theme over enormous cinematic drums and a deep synth bass. Majestic, dramatic and overwhelming, as if the fate of the world were at stake.' },
    { name: 'Cosmique', bpm: 76, key: 'C minor', plan: ['Intro - pipe organ', 'Main Theme - majestic', 'Build - rising strings', 'Climax - immense', 'Outro - fade out'],
      text: 'An immense and awe-inspiring orchestral film score about the cosmos. A grand pipe organ and a full string orchestra rise slowly together, carried by deep timpani and wide brass chords. Majestic, solemn and epic, like standing before a giant planet.' },
  ],
  energique: [
    { name: 'Rock', bpm: 140, key: 'E minor', plan: ['Intro - guitar riff', 'Main Theme - high energy', 'Breakdown', 'Main Theme - high energy', 'Outro - final chord'],
      text: 'A driving, high-energy instrumental action rock track. Distorted electric guitars play a fast, catchy riff over punchy live drums and a gritty bass. Explosive, confident and relentless, made for a fight scene.' },
    { name: 'Électro', bpm: 150, key: 'A minor', plan: ['Intro - building energy', 'Drop - high energy', 'Breakdown', 'Drop - high energy', 'Outro'],
      text: 'A fast and aggressive electronic track. A breakbeat drum groove races under a growling synth bass and sharp rising arpeggios. Urgent, energetic and thrilling, made for a chase through a neon city.' },
    { name: 'Boom bap', bpm: 96, key: 'G minor', plan: ['Intro - drums', 'Main Theme - groovy', 'Breakdown', 'Main Theme - groovy', 'Outro'],
      text: 'An energetic instrumental hip hop beat with hard-hitting boom bap drums, bold brass stabs and a funky, bouncing bassline. Punchy, confident and full of swagger, made for the entrance of a hero.' },
  ],
};
export interface Wish { text: string; plan: string; seconds: number; seed: number; bpm: number; key: string }

/** the nth piece of a mood: another colour each time, then the same colours with other notes. `again`: the same colour, played another way */
export function wishFor(mood: Mood, n: number, seconds: number, again = 0): { wish: Wish; name: string } {
  const list = COLOURS[mood], c = list[n % list.length];
  // the piece dies away before its end (measured: the last 5 s or so), so more than the video is asked for
  return { name: c.name, wish: { text: c.text, plan: c.plan.map((x) => `[${x}]`).join('\n\n'), seconds: Math.round(Math.max(40, Math.min(240, seconds + 12))), seed: 1000 + n * 7919 + again * 104729, bpm: c.bpm, key: c.key } };
}

/** what a piece sounds like, from the notes Forge gave it for each mood: the mood asked for when it comes first, or so close to the first that nobody could tell */
export function heardAs(scores: Record<string, number>, wanted: Mood): { mood: Mood; right: boolean; gap: number } {
  const best = (Object.keys(COLOURS) as Mood[]).reduce((a, b) => ((scores[b] ?? -Infinity) > (scores[a] ?? -Infinity) ? b : a)), gap = (scores[wanted] ?? -Infinity) - (scores[best] ?? 0);
  return gap >= -0.05 ? { mood: wanted, right: true, gap } : { mood: best, right: false, gap };
}

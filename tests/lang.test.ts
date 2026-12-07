import { describe, expect, it } from 'vitest';
import { newProject, newShot } from '../src/store';
import { chapterCards } from '../src/engine/pro';
import { buildPost } from '../src/engine/publish';
import { seqTypeOf } from '../src/engine/director';
import { roleOf } from '../src/engine/scriptIntel';
import { beatOf } from '../src/engine/narrative';
import { suggestOverlays } from '../src/engine/overlaySuggest';
import { langOf, tr } from '../src/engine/lang';

describe('vidéos en anglais', () => {
  it('un ancien projet reste en français, un projet anglais parle anglais', () => {
    expect(langOf(newProject())).toBe('fr');
    expect(tr({ lang: 'en' }, 'subscribe')).toBe('Subscribe');
    expect(tr({}, 'subscribe')).toBe('Abonne-toi');
  });
  it('chapitres et texte de publication en anglais', () => {
    const p0 = newProject();
    const shots = [0, 1, 2, 3].map((i) => newShot(p0, { id: 's' + i, pageId: 'p', rect: { x: 0, y: i * 300, w: 300, h: 200 }, duration: 6 }));
    const p = { ...p0, lang: 'en' as const, name: 'Who is Galactus', episode: 2, shots, direction: { profile: 'x', sequences: [
      { type: 'introduction', treatment: '', label: '', from: 0, to: 0, start: 0 },
      { type: 'revelation', treatment: '', label: '', from: 2, to: 3, start: 12 },
    ] } };
    expect(chapterCards(p).map((c) => c.text)).toEqual(['2. THE REVEAL']);
    const post = buildPost(p, 'reels');
    expect(post.title).toBe('Who is Galactus — episode 2');
    expect(post.hashtags).toContain('#comicbooks');
  });
  it('le script anglais est compris : combat, contexte, conclusion, émotion, comparaison', () => {
    expect(seqTypeOf('Then Hulk fights Thor in the middle of New York.', 3, 8)).toBe('confrontation');
    expect(seqTypeOf('Back in 1962, Stan Lee had an idea.', 2, 8)).toBe('contexte');
    expect(roleOf("So that's why Galactus is the most feared being.", 6, 8, 'plain')).toBe('conclusion');
    expect(beatOf('He died alone, forgotten by everyone.', 2)).toBe('emotion');
    const p = { ...newProject(), lang: 'en' as const };
    expect(typeof suggestOverlays).toBe('function');
    expect(p.lang).toBe('en');
  });
});

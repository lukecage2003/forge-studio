/**
 * READY TO PUBLISH — the checks a video goes through before it leaves for TikTok and Instagram, read
 * from the project (no render): there is a voice and an edit, the length suits the platforms, the
 * video speaks the script's language, the subtitles are on, the first second holds, the sound is the
 * radio chain, plus the review's own remarks. Each check says what to do; fixes are proposals.
 */
import type { Project } from '../types';
import { checkProject, type Issue } from './qc';
import { firstSecondIssues } from './pro';
import { videoDuration } from './timeline';
import { detectLang, langOf } from './lang';
import { LONG, splitPoint } from './parts';
import { gridCheck } from './grid';
import { LONG_HOLD, paceIssues, splitHeld } from './twin';

type CheckId = 'voice' | 'edit' | 'length' | 'lang' | 'subs' | 'first' | 'sound' | 'grid' | 'pace' | 'review';
export interface Check { id: CheckId; level: 'ok' | 'warn' | 'error'; text: string; fix?: Issue['fix']; act?: Issue['act']; action?: 'record' | 'edit' | 'split' | 'measure' }

export function readiness(p: Project): Check[] {
  const out: Check[] = [];
  const hasVoice = !!p.aroll || p.audio.some((a) => a.kind === 'voice');
  out.push(hasVoice ? { id: 'voice', level: 'ok', text: 'Voix enregistrée' } : { id: 'voice', level: 'error', text: 'Pas encore de voix : enregistre-la au prompteur.', action: 'record' });
  const edited = p.shots.some((s) => s.pageId) && (p.shots.some((s) => s.auto) || !!p.direction || p.shots.length > 2);
  out.push(edited ? { id: 'edit', level: 'ok', text: `Montage : ${p.shots.length} plans` } : { id: 'edit', level: 'error', text: 'Pas encore de montage sur ta voix.', action: 'edit' });
  const d = videoDuration(p);
  if (d > LONG) {
    const sp = splitPoint(p);
    out.push({ id: 'length', level: 'warn', text: `${Math.round(d)} s : long pour TikTok et Reels (45 à 75 s tiennent le mieux).${sp ? ` Deux parties possibles, coupure à ${sp.t.toFixed(0)} s (${sp.why}).` : ''}`, action: sp ? 'split' : undefined });
  } else if (d > 0 && d < 15) out.push({ id: 'length', level: 'warn', text: `${d.toFixed(0)} s : très court, une phrase de contexte aide à comprendre.` });
  else if (d > 0) out.push({ id: 'length', level: 'ok', text: `Durée : ${Math.round(d)} s${d >= 45 && d <= 75 ? ' (idéal)' : ''}` });
  const sl = p.script ? detectLang(p.script) : null;
  if (sl && sl !== langOf(p)) out.push({ id: 'lang', level: 'error', text: `Le script est en ${sl === 'en' ? 'anglais' : 'français'} mais la vidéo est réglée en ${langOf(p) === 'en' ? 'anglais' : 'français'} (sous-titres, publication).`, fix: { label: `Passer en ${sl === 'en' ? 'anglais' : 'français'}`, apply: (x) => ({ ...x, lang: sl }) } });
  else out.push({ id: 'lang', level: 'ok', text: `Langue : ${langOf(p) === 'en' ? 'anglais' : 'français'}` });
  if (!p.subtitles.length) out.push({ id: 'subs', level: hasVoice ? 'warn' : 'ok', text: hasVoice ? 'Pas de sous-titres : beaucoup regardent sans le son.' : 'Sous-titres : après l’enregistrement' });
  else if (!p.subtitleStyle.on) out.push({ id: 'subs', level: 'warn', text: 'Sous-titres masqués : beaucoup regardent sans le son.', fix: { label: 'Afficher les sous-titres', apply: (x) => ({ ...x, subtitleStyle: { ...x.subtitleStyle, on: true } }) } });
  else out.push({ id: 'subs', level: 'ok', text: `Sous-titres ${p.subtitleStyle.mode === 'vivant' ? 'Vivant' : p.subtitleStyle.mode === 'simple' ? 'Simple' : p.subtitleStyle.mode === 'lettreur' ? 'Lettreur' : 'mot à mot'}, hors des boutons de TikTok et d’Instagram` });
  const first = firstSecondIssues(p);
  if (first.length) for (const i of first) out.push({ id: 'first', level: 'warn', text: i.text, fix: i.fix, act: i.act });
  else if (p.shots.length) out.push({ id: 'first', level: 'ok', text: 'Première seconde : case forte, coupe nette, voix tout de suite' });
  // a picture held too long (a sentence longer in this language than in the original, or a long sentence)
  const held = paceIssues(p);
  if (held.length) out.push({ id: 'pace', level: 'warn', text: `${held.length} image${held.length > 1 ? 's restent' : ' reste'} plus de ${LONG_HOLD} s à l’écran : ça paraît figé.`, fix: { label: 'Ajouter la case suivante', apply: (x) => paceIssues(x).reduce((acc, s) => splitHeld(acc, s.id), x) } });
  // the cover on the Instagram profile grid (cropped to 3:4)
  const g = gridCheck(p);
  if (g) out.push({ id: 'grid', level: g.level, text: g.text });
  const voice = p.mix?.voice ?? (p.mix?.voiceClean === false ? 'off' : 'radio');
  if (hasVoice) {
    if (voice !== 'radio') out.push({ id: 'sound', level: 'warn', text: 'Voix sans la chaîne radio (choisie à l’export).', fix: { label: 'Voix radio', apply: (x) => ({ ...x, mix: { voiceClean: true, target: -14, ...(x.mix ?? {}), voice: 'radio' } }) } });
    else out.push({ id: 'sound', level: 'ok', text: `Voix radio${p.mix?.voiceEq ? ' réglée sur ta voix' : p.mix?.mic === 'lav' ? ' pour micro-cravate' : ''}, volume à −14 LUFS`, action: p.mix?.voiceEq ? undefined : 'measure' });
  }
  // the review's remarks that are not already covered above
  for (const i of checkProject(p)) if (!first.some((f) => f.text === i.text)) out.push({ id: 'review', level: i.level, text: i.text, fix: i.fix, act: i.act });
  return out;
}

export const readyToExport = (c: Check[]) => !c.some((x) => x.level === 'error');

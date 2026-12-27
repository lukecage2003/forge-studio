/**
 * THE PANELS CHECKED ON THE PHONE — one card per shot: the panel, and the sentence said over it. To the right it stays,
 * to the left Forge puts the next panel it had thought of. The least sure ones come first, so that a minute is enough.
 * Shared by Forge (lib/phone) and the phone's page. Pure.
 */
import { narrationWords } from './narration';
import { layoutShots } from './timeline';
import type { Project } from '../types';

export interface PanelCard { id: string; /** place in the video */ n: number; text: string; /** other panels ready for it */ more: number; /** changed after a « no »: this is the new one */ fresh?: boolean }
/** what the phone answers */
export interface Verdict { id: string; ok: boolean; /** the last answer on this shot is taken back */ back?: boolean }
export const cardKey = (p: Project, id: string) => { const s = p.shots.find((x) => x.id === id); return s ? `${s.pageId}|${Math.round(s.rect.x)},${Math.round(s.rect.y)},${Math.round(s.rect.w)}` : ''; };

export function cardsOf(p: Project): PanelCard[] {
  const words = narrationWords(p), said = (s: number, e: number) => words.filter((w) => { const m = (w.s + w.e) / 2; return m >= s && m < e; }).map((w) => w.w).join(' ').trim();
  return layoutShots(p).flatMap(({ shot, start, end }, i) => (!shot.pageId || (shot.diagram && shot.diagram.kind) || shot.match?.conf === 1 ? [] : [{ card: { id: shot.id, n: i + 1, text: said(start, end) || shot.match?.sentence?.trim() || '', more: shot.match?.altPanels?.length ?? 0 }, sure: shot.match?.conf ?? 0.75 }]))
    .sort((a, b) => Number(a.sure >= 0.5) - Number(b.sure >= 0.5) || a.card.n - b.card.n).map((x) => x.card);
}
/** a card dragged by a finger: when it is let go, does it leave, and on which side */
export function letGo(dx: number, speed: number, width: number): 'garde' | 'change' | null { const far = Math.abs(dx) > width * 0.28, fast = Math.abs(speed) > 0.55 && Math.abs(dx) > width * 0.06 && Math.sign(speed) === Math.sign(dx); return far || fast ? (dx > 0 ? 'garde' : 'change') : null; }

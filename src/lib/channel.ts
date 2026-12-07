import type { VideoLang } from '../engine/lang';

/**
 * THE CHANNEL'S HABITS — what every new project starts with: the language of the
 * videos and whether the channel shows a face. Kept in this browser; the user
 * changes them in the settings. Faceless hides the face camera, it removes nothing.
 */
export interface Channel { lang: VideoLang; faceless: boolean }
const KEY = 'forge.channel';
const DEFAULT: Channel = { lang: 'en', faceless: true };
const subs = new Set<() => void>();

export function getChannel(): Channel {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return { ...DEFAULT, ...(v ?? {}) }; } catch { return DEFAULT; }
}
export function setChannel(c: Partial<Channel>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...getChannel(), ...c })); } catch { /* storage blocked: this session only */ }
  subs.forEach((f) => f());
}
export const onChannel = (f: () => void) => (subs.add(f), () => { subs.delete(f); });

/* React: the channel's habits, re-read when they change */
import { useSyncExternalStore } from 'react';
let snap: Channel | null = null;
const read = () => (snap ??= getChannel());
onChannel(() => { snap = null; });
export const useChannel = () => useSyncExternalStore(onChannel, read, read);

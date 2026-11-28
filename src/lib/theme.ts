/** interface theme: follows the system unless the user chose one (Réglages); never touches the video */
export type ThemeChoice = 'auto' | 'dark' | 'light';
const KEY = 'forge.theme';
const media = () => (typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: light)') : null);

export function themeChoice(): ThemeChoice {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'auto'; } catch { return 'auto'; }
}

export const resolveTheme = (c: ThemeChoice, systemLight: boolean): 'dark' | 'light' => (c === 'auto' ? (systemLight ? 'light' : 'dark') : c);

export function applyTheme() {
  const t = resolveTheme(themeChoice(), !!media()?.matches);
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f5f5f7' : '#0b0b0d');
}

export function setTheme(c: ThemeChoice) {
  try { localStorage.setItem(KEY, c); } catch { /* storage off: this session only */ }
  applyTheme();
}

/** once at start: apply, then follow the system while the choice is « automatique » */
export function installTheme() {
  applyTheme();
  media()?.addEventListener?.('change', applyTheme);
}

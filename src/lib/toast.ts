export type ToastItem = { id: number; text: string; tone: 'info' | 'error' };

let push: ((t: ToastItem) => void) | null = null;
let n = 0;

/** shows a short message in the toast stack (no-op before the stack is mounted) */
export const toast = (text: string, tone: 'info' | 'error' = 'info') => push?.({ id: ++n, text, tone });

/** the mounted stack registers here; returns the unregister function */
export function onToast(f: (t: ToastItem) => void) { push = f; return () => { if (push === f) push = null; }; }

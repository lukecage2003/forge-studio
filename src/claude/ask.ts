import { toast } from '../components/Toast';

/** the sentence that starts it all, said to Claude in its own app */
export const ASK_CLAUDE = 'Monte ma vidéo dans Forge';
export async function copyAsk() {
  try { await navigator.clipboard.writeText(ASK_CLAUDE); toast('Copié : colle-le dans l’app Claude.'); }
  catch { toast(`Écris à Claude : « ${ASK_CLAUDE} »`); }
}

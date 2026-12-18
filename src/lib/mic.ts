import { toast } from '../components/Toast';

/**
 * The microphone the user chose, remembered on this computer (a device id never leaves it).
 * Every recording in Forge opens the mic through `openMic`, so the prompter, the quick
 * recorder and the mic check all use the same one.
 */
const KEY = 'forge.micId';

export function micId(): string {
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}
export function setMicId(id: string) {
  try { if (id) localStorage.setItem(KEY, id); else localStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

export interface MicInfo { id: string; label: string }

/** the audio inputs; labels are empty until the browser has been allowed to use a mic once */
export async function listMics(): Promise<MicInfo[]> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Micro ${i + 1}` }));
  } catch { return []; }
}

/** true while the browser hides the mics (no permission yet): it lists them without id nor name */
export async function micsHidden(): Promise<boolean> {
  try {
    const ins = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
    return !ins.length || ins.every((d) => !d.label);
  } catch { return true; }
}

/** asks the browser for the mic once (then closes it at once): afterwards every mic shows with its real name,
 *  a wireless receiver plugged in later (DJI Mic…) included */
export async function revealMics(): Promise<MicInfo[]> {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
  } catch (e) {
    toast((e as Error).name === 'NotAllowedError'
      ? 'Le navigateur refuse le micro : clique le cadenas à gauche de l’adresse, autorise « Micro », puis recharge.'
      : 'Aucun micro trouvé : branche le récepteur (USB-C), vérifie qu’il est choisi dans les paramètres son de Windows.', 'error');
    return [];
  }
  return listMics();
}

/** opens the chosen mic; if it was unplugged, the default one, and says so */
export async function openMic(audio: MediaTrackConstraints): Promise<MediaStream> {
  const id = micId();
  if (id) {
    try { return await navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: id } } }); }
    catch (e) {
      if ((e as Error).name === 'NotAllowedError') throw e;
      toast('Le micro choisi est introuvable (débranché ?) : micro par défaut utilisé.', 'error');
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio });
}

import { getState, update } from '../store';
import { DISGUISES, type Disguise } from '../engine/disguise';
import { toast } from '../components/Toast';
import { setChannel } from './channel';

/** another voice for this project, and for the next ones: who hides a voice hides it in every video */
export function setDisguise(kind: Disguise | undefined): void {
  if (getState().project.mix?.disguise === kind) return;
  update((p) => ({ ...p, mix: { voiceClean: true, target: -14, ...(p.mix ?? {}), disguise: kind } }), 'disguise');
  setChannel({ disguise: kind });
  toast(kind ? `Voix « ${DISGUISES[kind].label} » : ${DISGUISES[kind].desc}. Les prochains projets la garderont.` : 'Ta voix telle que tu l’as enregistrée.');
}

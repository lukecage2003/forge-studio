/**
 * Files given to Forge, whatever the way: dropped, pasted (Ctrl+V, idea of Excalidraw, MIT), or opened from Windows
 * with « Ouvrir avec Forge » once it is installed (File Handling API, as wrapped by browser-fs-access, Apache 2.0).
 */
import { importPages } from '../actions';
import { toast } from '../components/Toast';
import { isComicFile } from '../engine/importers';
import { importRush } from '../rush';
import { importAudioAuto, maybeDirect } from './direct';

const isProject = (f: File) => /\.forge$/i.test(f.name);

/** open a project file, its versions and its history */
export async function openProjectFile(f: File) {
  try {
    const { importForge } = await import('./studio'), r = await importForge(f);
    toast(`Projet « ${r.name} » ouvert${r.versionsAdded ? ` avec ${r.versionsAdded} version${r.versionsAdded > 1 ? 's' : ''}` : ''}${r.keptBefore ? ' — l’état précédent est gardé dans les versions' : ''}`);
    if (r.manifest?.missing.length) toast(`${r.manifest.missing.length} média manquait déjà dans ce fichier`, 'error');
  } catch (e) { toast((e as Error).message, 'error'); }
}

export async function takeFiles(files: File[]) {
  const forge = files.find(isProject);
  if (forge) return openProjectFile(forge);
  const imgs = files.filter(isComicFile), auds = files.filter((f) => f.type.startsWith('audio/')), vids = files.filter((f) => f.type.startsWith('video/'));
  if (vids.length) await importRush(vids[0]);
  if (imgs.length) await importPages(imgs);
  // each recording filed as the voice or as music by its name and its sound (a DJI file is a voice)
  try { if (auds.length) await importAudioAuto(auds); } catch (er) { toast('Audio illisible : ' + (er as Error).message, 'error'); }
  // voice and comics both there: the edit is made at once
  if (auds.length || imgs.length) maybeDirect();
  if (!imgs.length && !auds.length && !vids.length && files.length) toast('Format non pris en charge : images, vidéo, audio ou projet .forge uniquement.', 'error');
}

/** a picture copied in a browser is called « image.png » whatever it is: a name that tells the pasted ones apart */
let pasted = 0;
export const pastedFiles = (d: DataTransfer | null): File[] => [...(d?.files ?? [])].map((f) => (/^image\.\w+$/i.test(f.name) ? new File([f], `collage-${++pasted}${/\.\w+$/.exec(f.name)![0]}`, { type: f.type }) : f));

type Launch = { files?: { getFile(): Promise<File> }[] };
/** files opened from the computer with the installed app */
export function installLaunch() {
  const q = (window as unknown as { launchQueue?: { setConsumer(f: (l: Launch) => void): void } }).launchQueue;
  q?.setConsumer((l) => { if (l.files?.length) void Promise.all(l.files.map((h) => h.getFile())).then(takeFiles).catch((e) => toast('Fichier illisible : ' + (e as Error).message, 'error')); });
}

import { WALL } from '../engine/viz/wall';
import { pickFiles } from './util';
import { inPcApp } from './pcApp';
import { getState, redo, setUI, undo, update } from '../store';
import { CINE } from '../engine/cine';
import { canTake } from '../engine/cuts';
import { addCine, addDiagram, addFx, addTitleCard, classifyWithGoogle } from '../actions';
import { detectFace, transcribe } from '../rush';
import { toggle } from '../engine/transport';
import { PAGE_ACCEPT } from '../engine/importers';
import { voiceSpeedOf } from '../engine/voiceSpeed';
import type { Format } from '../types';

/**
 * COMMANDS — the one list of things Forge can do from a menu. The command
 * palette (Ctrl K) searches it; each studio shows the commands tagged with it.
 * A command always runs the real action: no entry without an implementation.
 */
export type StudioId = 'production' | 'script' | 'visual' | 'editing' | 'audio' | 'motion' | 'finishing' | 'publishing';
export interface Cmd { id: string; label: string; group: string; keys?: string; /** what takes a moment gives a promise: Claude is answered once it is done */ run: () => void | Promise<unknown>; when?: () => boolean; /** workspaces that show this command */ studios?: StudioId[] }

/* installing Forge as an app: the browser offers it once its install conditions are met (manifest.webmanifest) */
type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let installEvt: InstallEvent | null = null;
if (typeof window !== 'undefined') window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e as InstallEvent; });
const canInstall = () => !!installEvt && !matchMedia('(display-mode: standalone)').matches;
async function installApp() {
  if (!installEvt) return;
  await installEvt.prompt();
  const r = await installEvt.userChoice.catch(() => ({ outcome: 'dismissed' }));
  if (r.outcome === 'accepted') installEvt = null;
}

/** the Windows app (desktop/), built and put online after each publication of the site */
const PC_APP = 'https://github.com/lukecage2003/forge-studio/releases/download/pc/Forge-Installation.exe';
export function downloadPcApp() { window.open(PC_APP, '_blank', 'noopener'); }

export const pick = pickFiles;

export function commands(): Cmd[] {
  const hasVoiceOff = () => !getState().project.aroll && getState().project.audio.some((a) => a.kind === 'voice');
  const hasVoice = () => !!getState().project.aroll || getState().project.audio.some((a) => a.kind === 'voice');
  const hasFace = () => !!getState().project.aroll;
  const fmt = (f: Format) => () => import('../engine/staging').then((m) => update((p) => m.withFormat(p, f)));
  return [
    { id: 'auto', studios: ['editing'], label: 'Lancer le montage automatique', group: 'Montage', keys: 'A', run: () => setUI({ autoOpen: true }) },
    ...([['cases', 'Case par case'], ['cinema', 'Cinéma'], ['percutant', 'Percutant'], ['pose', 'Posé'], ['classique', 'Classique']] as const).map(([v, l]) => ({
      id: `mise-en-scene-${v}`, studios: ['editing' as const, 'finishing' as const], label: `Mise en scène : ${l}`, group: 'Montage',
      run: () => import('./stagingChoice').then((m) => { m.rememberStaging(v); update((p) => m.withStagingChoice(p, m.stagingFor(p, v))); }),
    })),
    { id: 'alterner', studios: ['editing', 'finishing'], label: 'Montage simple : alterner cases encadrées et plein écran', group: 'Montage', run: () => import('../actions').then((m) => m.setEffects('simple')) },
    { id: 'melange', studios: ['editing', 'finishing'], label: 'Mélanger les styles de cases (tous les effets)', group: 'Montage', run: () => import('../actions').then((m) => m.setEffects('riches')) },
    { id: 'grands', studios: ['editing', 'finishing'], label: 'Grands moments : ouvrir la case en plein écran sur les mots forts', group: 'Montage', run: () => import('../actions').then((m) => m.setGrands(true)) },
    { id: 'export', studios: ['publishing','finishing'], label: 'Exporter la vidéo', group: 'Montage', run: () => setUI({ exportOpen: true }) },
    { id: 'play', label: 'Lecture / pause', group: 'Montage', keys: 'Espace', run: toggle },
    { id: 'undo', label: 'Annuler', group: 'Montage', keys: 'Ctrl Z', run: undo },
    { id: 'redo', label: 'Rétablir', group: 'Montage', keys: 'Ctrl Maj Z', run: redo },
    { id: 'pages', studios: ['visual'], label: 'Importer des planches (PDF, CBZ, CBR, images)', group: 'Importer', run: () => pick(PAGE_ACCEPT, true, (f) => void import('../actions').then((m) => m.importPages(f))) },
    { id: 'encyclo', studios: ['script','visual'], label: 'Importer le script de l’Encyclopédie Comics', group: 'Importer', run: () => void import('./encyclopedie').then((m) => m.importFromEncyclopedie()) },
    { id: 'rush', studios: ['editing','script'], label: 'Importer le rush face caméra', group: 'Importer', run: () => pick('video/*', false, (f) => f[0] && void import('../rush').then((m) => m.importRush(f[0]))) },
    { id: 'tab-rush', studios: ['editing'], label: 'Aller à l’onglet Rush', group: 'Navigation', keys: '1', run: () => setUI({ mode: 'rush' }) },
    { id: 'tab-cut', studios: ['visual','editing'], label: 'Aller à l’onglet Découpe', group: 'Navigation', keys: '2', run: () => setUI({ mode: 'cut' }) },
    { id: 'tab-prev', studios: ['finishing'], label: 'Aller à l’onglet Aperçu', group: 'Navigation', keys: '3', run: () => setUI({ mode: 'preview' }) },
    { id: 'title', studios: ['motion'], label: 'Ajouter un carton titre', group: 'Ajouter', run: () => addTitleCard() },
    { id: 'd-time', studios: ['motion'], label: 'Ajouter une frise chronologique', group: 'Ajouter', run: () => addDiagram('timeline') },
    { id: 'd-net', studios: ['motion'], label: 'Ajouter un réseau de personnages', group: 'Ajouter', run: () => addDiagram('network') },
    { id: 'd-wall', studios: ['motion'], label: 'Ajouter un tableau d’enquête (cases épinglées, fil rouge)', group: 'Ajouter', run: () => addDiagram('network', WALL) },
    { id: 'd-vs', studios: ['motion'], label: 'Ajouter un duel (VS)', group: 'Ajouter', run: () => addDiagram('versus') },
    { id: 'd-rank', studios: ['motion'], label: 'Ajouter un classement', group: 'Ajouter', run: () => addDiagram('ranking') },
    { id: 'script', studios: ['script'], label: 'Analyser le script (rôles, personnages, visuels proposés)', group: 'Ajouter', run: () => setUI({ scriptOpen: true }) },
    { id: 'd-scale', studios: ['motion'], label: 'Ajouter une échelle de puissance (barres)', group: 'Ajouter', run: () => addDiagram('scale') },
    { id: 'd-orbit', studios: ['motion'], label: 'Ajouter une scène 3D : orbite de cases', group: 'Ajouter', run: () => addDiagram('orbit') },
    { id: 'd-cosmos', studios: ['motion'], label: 'Ajouter une scène 3D : cosmos', group: 'Ajouter', run: () => addDiagram('cosmos') },
    { id: 'd-map', studios: ['motion'], label: 'Ajouter une carte animée (lieux, trajet)', group: 'Ajouter', run: () => addDiagram('map') },
    ...([['world', 'un globe ou un planisphère'], ['tree', 'un arbre familial'], ['process', 'des étapes ou un cycle'], ['chart', 'une courbe'], ['stars', 'un système de mondes'], ['quote', 'une citation']] as const).map(([k, l]) => ({ id: 'd-' + k, studios: ['motion' as const], label: `Ajouter ${l}`, group: 'Ajouter', run: () => addDiagram(k) })),
    ...CINE.map((c) => ({ id: 'cine-' + c.id, studios: ['motion' as const], label: `Effet cinéma : ${c.label.toLowerCase()}`, group: 'Ajouter', run: () => addCine(c.id) })),
    { id: 'd-tiers', studios: ['motion'], label: 'Ajouter une scène 3D : paliers de puissance', group: 'Ajouter', run: () => addDiagram('tiers') },
    { id: 'fx-tb', studios: ['motion'], label: 'Effet : texte derrière moi', group: 'Effets', run: () => addFx('textBehind'), when: hasFace },
    { id: 'fx-pb', studios: ['motion'], label: 'Effet : case derrière moi', group: 'Effets', run: () => addFx('panelBehind'), when: hasFace },
    { id: 'fx-co', studios: ['motion'], label: 'Effet : mot choc', group: 'Effets', run: () => addFx('callout') },
    { id: 'fx-bl', studios: ['motion'], label: 'Effet : fond flou', group: 'Effets', run: () => addFx('bgBlur'), when: hasFace },
    { id: 'fx-ht', studios: ['motion'], label: 'Effet : fond trame', group: 'Effets', run: () => addFx('bgHalftone'), when: hasFace },
    { id: 'face', studios: ['editing'], label: 'Détecter mon visage', group: 'Rush', run: () => void detectFace(), when: hasFace },
    { id: 'whisper', studios: ['audio','motion'], label: 'Transcrire le rush (local)', group: 'Rush', run: () => void transcribe('whisper'), when: hasFace },
    { id: 'gemini', studios: ['audio'], label: 'Transcrire le rush (Google)', group: 'Rush', run: () => void transcribe('gemini'), when: hasFace },
    { id: 'ai-tr', studios: ['audio'], label: 'Transcrire le rush (IA auto : Groq, Gemini ou local)', group: 'Rush', run: () => void transcribe('ai'), when: hasFace },
    { id: 'ai-center', studios: ['production'], label: 'Centre de contrôle IA (fournisseurs, clés, coûts)', group: 'IA', run: () => setUI({ aiOpen: true }) },
    { id: 'claude', studios: ['editing'], label: 'Monter avec Claude (ton abonnement, sans clé)', group: 'IA', run: () => setUI({ claudeOpen: true }) },
    { id: 'ai-assist', studios: ['editing','script'], label: 'Assistant de montage', group: 'IA', run: () => setUI({ assistantOpen: true }) },
    { id: 'classify', studios: ['visual'], label: 'Classer les pages avec Google', group: 'Planches', run: () => void classifyWithGoogle() },
    { id: 'see-panels', studios: ['visual'], label: 'Décrire les cases (IA locale)', group: 'Planches', run: () => void import('../actions').then((m) => m.describePanels()) },
    { id: 'f916', label: 'Format 9:16 (TikTok, Shorts)', group: 'Format', run: fmt('9:16') },
    { id: 'f169', label: 'Format 16:9 (YouTube)', group: 'Format', run: fmt('16:9') },
    { id: 'f11', label: 'Format 1:1', group: 'Format', run: fmt('1:1') },
    { id: 'f45', label: 'Format 4:5', group: 'Format', run: fmt('4:5') },
    { id: 'phone', studios: ['production'], label: 'Voir sur mon téléphone (code à scanner)', group: 'Affichage', run: () => setUI({ phoneOpen: true }), when: () => { const p = getState().project; return !!(p.shots.length || p.aroll); } },
    { id: 'safe', label: 'Afficher / masquer les zones de sécurité', group: 'Affichage', run: () => setUI({ safeZones: !getState().ui.safeZones }) },
    { id: 'loop', label: 'Lecture en boucle', group: 'Affichage', run: () => setUI({ loop: !getState().ui.loop }) },
    { id: 'keys', label: 'Raccourcis clavier', group: 'Affichage', keys: '?', run: () => setUI({ keysOpen: true }) },
    { id: 'settings', label: 'Réglages (Google, apprentissage)', group: 'Affichage', run: () => setUI({ settingsOpen: true }) },
    { id: 'channel', studios: ['publishing'], label: 'Ma chaîne : nom, décor derrière les cases, intro, écran de fin', group: 'Chaîne', run: () => setUI({ channelOpen: true }) },
    { id: 'thumb', studios: ['publishing'], label: 'Créer une miniature YouTube', group: 'Chaîne', run: () => setUI({ channelOpen: true }) },
    { id: 'chapter', studios: ['motion'], label: 'Ajouter un carton de chapitre (charte)', group: 'Ajouter', run: () => { addTitleCard(getState().project.lang === 'en' ? 'CHAPTER' : 'CHAPITRE'); const st = getState(); const sel = st.ui.selection; if (sel?.kind === 'shot') update((p) => ({ ...p, shots: p.shots.map((x) => (x.id === sel.id ? { ...x, titleBg: 'brand' } : x)) })); } },
    { id: 'projects', studios: ['production'], label: 'Projets : liste, avancement, versions, espace disque', group: 'Production', run: () => setUI({ projectsOpen: true }) },
    { id: 'tasks', studios: ['production'], label: 'File de tâches : progression, pause, relance', group: 'Production', run: () => setUI({ tasksOpen: true }) },
    { id: 'script-write', studios: ['script'], label: 'Écrire ou coller le script, recherche documentaire', group: 'Script', run: () => setUI({ scriptOpen: true }) },
    { id: 'research', studios: ['script'], label: 'Recherche documentaire sur les comics importés (IA)', group: 'Script', run: () => void import('../actions').then((m) => m.researchComics()) },
    { id: 'voice', studios: ['script','audio'], label: 'Importer la voix off', group: 'Importer', run: () => pick('audio/*', true, (f) => void import('../actions').then((m) => m.importAudioFiles('voice', f))) },
    { id: 'voice-faster', studios: ['audio'], label: 'Voix 10 % plus rapide (même timbre)', group: 'Son', run: () => void import('./voiceSpeed').then((m) => m.setVoiceSpeed(voiceSpeedOf(getState().project) * 1.1)), when: hasVoiceOff },
    { id: 'voice-slower', studios: ['audio'], label: 'Voix 10 % plus lente (même timbre)', group: 'Son', run: () => void import('./voiceSpeed').then((m) => m.setVoiceSpeed(voiceSpeedOf(getState().project) * 0.9)), when: hasVoiceOff },
    { id: 'voice-normal', studios: ['audio'], label: 'Voix à sa vitesse d’origine', group: 'Son', run: () => void import('./voiceSpeed').then((m) => m.setVoiceSpeed(1)), when: () => hasVoiceOff() && voiceSpeedOf(getState().project) !== 1 },
    ...([['naturelle', 'naturelle'], ['masquee', 'la plus éloignée de la tienne'], ['grave', 'grave']] as const).map(([k, l]) => ({ id: `voice-hide-${k}`, studios: ['audio' as const], label: `Masquer ma voix (anonymat) : ${l}`, group: 'Son', run: () => void import('./disguise').then((m) => m.setDisguise(k)), when: () => hasVoice() && getState().project.mix?.disguise !== k })),
    { id: 'voice-hide-off', studios: ['audio'], label: 'Reprendre ma vraie voix', group: 'Son', run: () => void import('./disguise').then((m) => m.setDisguise(undefined)), when: () => !!getState().project.mix?.disguise },
    { id: 'takes', studios: ['editing', 'motion'], label: 'Trois versions : comparer le montage calme, nerveux et spectaculaire', group: 'Montage', run: () => setUI({ takesOpen: true }), when: () => canTake(getState().project) },
    { id: 'two-cuts', studios: ['editing', 'motion'], label: 'Deux montages de ce passage, côte à côte (celui sous le curseur)', group: 'Montage', run: () => setUI({ twoCuts: getState().ui.playhead }), when: () => canTake(getState().project) },
    { id: 'scene', studios: ['editing', 'motion'], label: 'Mise en scène écrite : dire en français ce que tu veux voir et entendre', group: 'Montage', run: () => setUI({ sceneOpen: true }) },
    { id: 'watch', studios: ['editing', 'production'], label: 'Analyser une vidéo modèle : coupes, rythme, caméra, musique', group: 'Montage', run: () => setUI({ watchOpen: true }) },
    { id: 'music', studios: ['audio'], label: 'Bibliothèque musicale', group: 'Son', run: () => setUI({ libraryOpen: true }) },
    { id: 'music-file', studios: ['audio'], label: 'Importer une musique', group: 'Importer', run: () => pick('audio/*', true, (f) => void import('../actions').then((m) => m.importAudioFiles('music', f))) },
    { id: 'media', studios: ['visual','production'], label: 'Médiathèque : médias de tous les projets', group: 'Visuel', run: () => setUI({ mediaOpen: true }) },
    { id: 'storyboard', studios: ['visual','script'], label: 'Storyboard : une image par phrase', group: 'Visuel', run: () => setUI({ storyboardOpen: true }) },
    { id: 'review', studios: ['editing'], label: 'Correction express des placements douteux', group: 'Montage', run: () => setUI({ reviewOpen: true }) },
    { id: 'loop-back', studios: ['finishing', 'editing'], label: 'La fin rejoint le début : la vidéo tourne en boucle (mettre ou enlever)', group: 'Montage', run: () => void import('../actions').then((m) => m.toggleLoopBack()), when: () => !getState().project.aroll && getState().project.shots.length > 2 },
    { id: 'hero-names', studios: ['editing', 'motion'], label: 'Noms des héros à leur première apparition (mettre ou enlever)', group: 'Montage', run: () => void import('../actions').then((m) => m.toggleHeroNames()), when: () => getState().project.shots.length > 0 },
    { id: 'cast-voices', studios: ['editing'], label: 'Voix des personnages quand tu lis leurs bulles (mettre ou enlever)', group: 'Son', run: () => void import('../actions').then((m) => m.toggleCastVoices()), when: () => getState().project.shots.some((s) => s.match?.heard) },
    { id: 'recap', studios: ['editing', 'production'], label: 'Résumé de l’épisode précédent, 10 s au début (mettre ou enlever)', group: 'Série', run: () => void import('../actions').then((m) => m.toggleRecap()), when: () => getState().project.shots.length > 0 && !getState().project.aroll },
    { id: 'publish-ready', studios: ['publishing','finishing','editing'], label: 'Prêt à publier : contrôle, export TikTok + Reels, accroches, deux parties, autre langue', group: 'Export', run: () => setUI({ publishOpen: true }) },
    { id: 'phrase-review', studios: ['editing','motion'], label: 'Relire phrase par phrase : image finale, case, mots forts, encadré', group: 'Montage', run: () => setUI({ reviewOpen: true }) },
    { id: 'live', studios: ['editing'], label: 'Montage en direct', group: 'Montage', run: () => setUI({ liveOpen: true }) },
    { id: 'roughcut', studios: ['editing','audio'], label: 'Couper silences et hésitations du rush', group: 'Rush', run: () => void import('../rush').then((m) => m.roughCut()), when: hasFace },
    { id: 'subs', studios: ['motion'], label: 'Recréer les sous-titres depuis la transcription', group: 'Sous-titres', run: () => void import('../rush').then((m) => m.rebuildSubtitles({ voice: true })) },
    { id: 'subs-style', studios: ['motion'], label: 'Appliquer le style de sous-titre à tous les plans', group: 'Sous-titres', run: () => void import('../actions').then((m) => m.applyDefaultCaptionToAll()) },
    { id: 'subs-spell', studios: ['motion', 'audio'], label: 'Corriger l’orthographe de la transcription (accents, pluriels)', group: 'Sous-titres', run: () => void import('../actions').then((m) => m.spellSubtitles()) },
    { id: 'subs-vtt', studios: ['publishing'], label: 'Enregistrer les sous-titres en WebVTT (.vtt, pour un site)', group: 'Sous-titres', run: () => void import('../engine/export').then((m) => m.download(new Blob([m.exportVtt(getState().project)], { type: 'text/vtt' }), `${getState().project.name || 'forge'}.vtt`)), when: () => getState().project.subtitles.length > 0 },
    { id: 'sheet', studios: ['editing', 'finishing', 'publishing'], label: 'Enregistrer la planche contact (PDF : chaque plan, son heure, sa phrase)', group: 'Montage', run: () => void import('./contactSheet').then((m) => m.saveContactSheet()), when: () => getState().project.shots.length > 0 },
    { id: 'motion-prep', studios: ['motion'], label: 'Préparer les mouvements (profondeur, détourage)', group: 'Animation', run: () => void import('../actions').then((m) => m.prepareMotion()) },
    { id: 'ov-suggest', studios: ['editing', 'motion'], label: 'Proposer des calques d’après le script (à valider)', group: 'Superposition', run: () => setUI({ assistantOpen: true, assistantAsk: 'Propose des calques d’après le script' }) },
    { id: 'split', studios: ['editing'], label: 'Couper la sélection au curseur', group: 'Montage', keys: 'S', run: () => void import('../actions').then((m) => m.splitAtPlayhead()) },
    { id: 'trim-in', studios: ['editing'], label: 'Début de la sélection au curseur', group: 'Montage', keys: '[', run: () => void import('../actions').then((m) => m.trimToPlayhead('start')) },
    { id: 'trim-out', studios: ['editing'], label: 'Fin de la sélection au curseur', group: 'Montage', keys: ']', run: () => void import('../actions').then((m) => m.trimToPlayhead('end')) },
    { id: 'series-save', studios: ['finishing', 'production'], label: 'Enregistrer le thème de la série (couleurs, sous-titres, direction)', group: 'Série', run: () => void import('../actions').then((m) => m.saveSeriesTheme()) },
    { id: 'series-apply', studios: ['finishing'], label: 'Appliquer le thème de la série', group: 'Série', run: () => void import('../actions').then((m) => m.applySeriesTheme()) },
    { id: 'next-episode', studios: ['production'], label: 'Créer l’épisode suivant (même style, numéroté)', group: 'Série', run: () => void import('../actions').then((m) => m.nextEpisode()) },
    { id: 'short', studios: ['publishing', 'editing'], label: 'Créer une version courte (≤ 45 s) des meilleurs passages', group: 'Publication', run: () => void import('../actions').then((m) => m.makeShortVersion()) },
    { id: 'voice-orders', studios: ['editing'], label: 'Corriger le montage à la voix (micro)', group: 'Montage', run: () => void import('./voiceOrders').then((m) => m.toggleEar()), when: () => getState().project.shots.length > 0 },
    { id: 'calendar', label: 'Calendrier de mes prochaines vidéos', group: 'Projet', run: () => setUI({ calendarOpen: true }) },
    { id: 'two-langs', studios: ['editing', 'publishing'], label: 'Sous-titres en deux langues à la fois (mettre ou enlever)', group: 'Sous-titres', run: () => void import('../actions').then((m) => m.toggleTwoLangs()) },
    { id: 'fix-translation', studios: ['editing', 'publishing'], label: 'Relire et corriger la traduction des sous-titres', group: 'Sous-titres', run: () => void import('../actions').then((m) => m.fixTranslation()), when: () => !!getState().project.twoLangs },
    { id: 'reply', studios: ['publishing', 'editing'], label: 'Répondre à un commentaire (affiché au début de la vidéo)', group: 'Publication', run: () => void import('../actions').then((m) => m.replyToComment()) },
    { id: 'spoiler', studios: ['publishing', 'editing'], label: 'Avertissement spoiler, avec l’heure où reprendre (mettre ou enlever)', group: 'Publication', run: () => void import('../actions').then((m) => m.toggleSpoiler()) },
    { id: 'carousel', studios: ['publishing'], label: 'Carrousel de photos avec tes meilleures cases (TikTok, Instagram)', group: 'Publication', run: () => setUI({ publishOpen: true }) },
    { id: 'trailer', studios: ['publishing', 'editing'], label: 'Créer la bande-annonce de 15 s de cette vidéo', group: 'Publication', run: () => void import('../actions').then((m) => m.makeTrailer()) },
    { id: 'noises', studios: ['audio', 'editing'], label: 'Créer les bruitages des cases les plus fortes (application PC)', group: 'Son', when: inPcApp, run: () => void import('./noises').then((m) => m.noisesOfEdit()) },
    { id: 'record-voice', studios: ['script', 'audio'], label: 'Enregistrer la voix off au prompteur (coupe les blancs et les reprises)', group: 'Son', run: () => setUI({ recordOpen: true }) },
    { id: 'fmt-who', studios: ['script'], label: 'Modèle de script : Who is X? (qui est ce personnage)', group: 'Script', run: () => void import('../actions').then((m) => m.applyFormat('who')) },
    { id: 'fmt-top5', studios: ['script'], label: 'Modèle de script : Top 5 (compte à rebours)', group: 'Script', run: () => void import('../actions').then((m) => m.applyFormat('top5')) },
    { id: 'fmt-explained', studios: ['script'], label: 'Modèle de script : expliqué en 60 secondes', group: 'Script', run: () => void import('../actions').then((m) => m.applyFormat('explained')) },
    { id: 'fmt-strongest', studios: ['script'], label: 'Modèle de script : le moment le plus puissant', group: 'Script', run: () => void import('../actions').then((m) => m.applyFormat('strongest')) },
    { id: 'hook-ab', studios: ['publishing', 'editing'], label: 'Accroches A/B/C : trois ouvertures à comparer (versions)', group: 'Publication', run: () => void import('../actions').then((m) => m.hookVariants()) },
    { id: 'long-169', studios: ['publishing', 'editing'], label: 'Version YouTube longue en 16:9 (nouveau projet)', group: 'Publication', run: () => void import('../actions').then((m) => m.makeLongVersion()) },
    { id: 'enlarge', studios: ['visual', 'finishing'], label: 'Agrandir les petites pages, traits nets (local)', group: 'Visuel', run: () => void import('../actions').then((m) => m.enlargePages()) },
    { id: 'aim-faces', studios: ['editing'], label: 'Caméra sur les visages dessinés (local)', group: 'Montage', run: () => void import('../actions').then((m) => m.aimFaces()) },
    { id: 'shorts3', studios: ['publishing', 'editing'], label: 'Découper la vidéo longue en 3 Shorts autonomes', group: 'Publication', run: () => void import('../actions').then((m) => m.makeShorts(3)) },
    { id: 'cast-name', studios: ['visual', 'editing'], label: 'Galerie : nommer le personnage de la case sélectionnée (Forge le retrouve ailleurs)', group: 'Visuel', run: () => void import('../actions').then((m) => m.nameCharacter()) },
    { id: 'source-tag', studios: ['finishing'], label: 'Afficher / masquer la source des cases (« Watchmen #3 »)', group: 'Finition', run: () => void import('../actions').then((m) => m.toggleSourceTag()) },
    { id: 'translate-en', studios: ['script', 'production'], label: 'Traduire ce projet en anglais (nouveau projet, montage gardé)', group: 'Script', run: () => void import('../actions').then((m) => m.translateProject()) },
    { id: 'batch', studios: ['production', 'publishing'], label: 'Produire plusieurs projets à la suite (la nuit)', group: 'Production', run: () => setUI({ batchOpen: true }) },
    { id: 'swap-alt', studios: ['editing', 'visual'], label: 'Changer la case du plan sélectionné (autre case possible pour la phrase)', group: 'Montage', run: () => void import('../actions').then((m) => m.swapAlternative()) },
    { id: 'deliver-all', studios: ['publishing'], label: 'Exporter pour TikTok, Shorts et Reels (un clic, avec les kits)', group: 'Publication', run: () => void import('../actions').then((m) => m.deliverAll()) },
    { id: 'mark-best', studios: ['publishing', 'production'], label: 'Marquer cette vidéo comme réussie (ses réglages pour les prochaines)', group: 'Production', run: () => void import('../actions').then((m) => m.markBest()) },
    { id: 'weak', studios: ['finishing', 'editing'], label: 'Revoir les moments faibles (un par un, comme un spectateur)', group: 'Finition', run: () => void import('../actions').then((m) => m.nextWeakMoment()) },
    { id: 'stats', studios: ['publishing', 'production'], label: 'Statistiques de cette vidéo comparées aux précédentes', group: 'Production', run: () => void import('../actions').then((m) => m.showStats()) },
    { id: 'pro-finish', studios: ['editing', 'finishing'], label: 'Finition pro : image pleine, rythme rapide, impacts, musique, fin en boucle', group: 'Montage', run: () => void import('../actions').then((m) => m.applyProFinish()) },
    { id: 'my-da', studios: ['finishing', 'publishing'], label: 'Appliquer ma charte bleue', group: 'Charte', run: () => void import('../actions').then((m) => m.applyMyDA()) },
    { id: 'name-focus', studios: ['motion', 'editing'], label: 'Zoomer sur les personnages nommés par la voix (IA locale, expérimental)', group: 'Animation', run: () => void import('../production/kinds').then((K) => K.runTask('camera.names', { shots: getState().project.shots.length }, true)) },
    { id: 'pc-app', studios: ['production'], label: 'Télécharger Forge pour PC (Windows, marche sans internet)', group: 'Production', run: downloadPcApp, when: () => !inPcApp() },
    { id: 'install', studios: ['production'], label: 'Installer Forge comme application (fenêtre à part, plus de place)', group: 'Production', run: () => void installApp(), when: canInstall },
    { id: 'ov-file', studios: ['editing', 'motion'], label: 'Superposer une image ou une vidéo (au curseur)', group: 'Superposition', run: () => pick('image/*,video/*', true, (f) => void import('../actions').then((m) => m.importOverlayFiles(f))) },
    { id: 'ov-panel', studios: ['editing', 'motion'], label: 'Superposer la case sélectionnée (au curseur)', group: 'Superposition', run: () => void import('../actions').then((m) => m.overlaySelectedPanel()) },
    { id: 'qc', studios: ['finishing'], label: 'Contrôle qualité et export', group: 'Finition', run: () => setUI({ exportOpen: true }) },
  ];
}


# État technique de Forge — audit du 27 novembre 2026

Audit fait dans le code (commit `523d313`) et par l'exécution des contrôles du dépôt : 196 tests unitaires, 104 images de régression visuelle, 8 scénarios de bout en bout, build de production, intégration continue Linux et Windows. Aucun ancien rapport n'a été pris pour preuve.

## Technologies
- **Interface** : React 19, TypeScript 7, Vite 8 (rolldown), Canvas 2D.
- **Rendu** :
  - un seul moteur, `engine/render.ts`, pour l'aperçu et l'export ;
  - Three.js 0.187 pour les scènes 3D (`scene3d`) ;
  - WebGL pour les transitions (`gl/`).
- **Export** : MP4 par WebCodecs avec mediabunny. **Pas de FFmpeg** : il n'y en a nulle part dans le code. Dans un navigateur, WebCodecs encode sur le GPU sans les 30 Mo de FFmpeg.wasm, et ce choix est gardé.
- **Modèles locaux** :
  - dans le navigateur, par transformers.js 4 depuis un CDN, version fixée (`engine/aiLibs.ts`) : Cohere Transcribe 2 nano, Whisper tiny/base/small/turbo, CLIP, MiniLM, depth-anything, BiRefNet ;
  - livrés avec Forge : YOLO pour les cases et les bulles, RF-DETR pour les personnages, PaddleOCR détection et lecture ;
  - WebLLM ;
  - whisper.cpp par Forge Bridge (`bridge/`, facultatif).
- **Stockage** : dossier sur disque (File System Access) ou espace privé du navigateur (OPFS) ; journal et cache dans IndexedDB.

## A. Opérationnel (prouvé par un test qui passe aujourd'hui)
- **Projets** : création, ouverture, duplication, versions, modèles, récupération après fermeture brutale, stockage sur disque (`studio.e2e`, `workspace.test`).
- **Fichier `.forge` v2** : zip contenant tous les médias, y compris le rush.
- **Import de PDF et d'images** : classement des pages, découpage des cases (YOLO + géométrie), bulles, OCR (`panels.test`, `orchestrator.e2e`).
- **Caméra BD** : ordre de lecture avec ambiguïtés signalées, trajectoires, révélations, composition partagée, formes de cases (`camera.test`).
- **Direction** : Creative Director, profils, budget d'effets, `shot.why` (`director.test`).
- **Montage automatique et storyboard éditable** (`storyboard.e2e`).
- **Orchestrateur de production** : file de tâches, pause, reprise, annulation, persistance, protection des modifications manuelles (`queue.test`, `orchestrator.e2e`).
- **Médiathèque** : provenance, usages, doublons, recherche visuelle (`library.e2e`).
- **Finition** : couleur et comparaison de versions (`finish.e2e`).
- **Contrôle qualité et livraison** : relecture du MP4, règles TikTok, Shorts et Reels, kit de publication (`delivery.e2e`).
- **Son** : nettoyage de la voix, loudness, contrôle de l'enregistrement (`voice.test`).
- **Fins de mots** (`engine/radio`) : chaque fin est suivie jusqu'à son extinction (0,3 s au plus), la dernière syllabe soufflée et le « t » final compris. Corrigé le 23 décembre 2026 : à 44,1 kHz, les phrases se fermaient jusqu'à 0,28 s trop tôt après deux minutes.
- **Parti pris de la vidéo** (`engine/angle`, `lib/stagingChoice`) : six angles (Voyage, Intime, Révélation, Duel, Chronique, Tempête) qui orientent la mise en scène. Choisi selon l'histoire, jamais l'un des deux derniers utilisés, modifiable dans Finitions > Style. Il joue sur la caméra, les entrées et le rythme, pas sur les sous-titres ni la musique (`staging.test`, `direct.e2e`).
- **Trois versions** (`engine/cuts`, `components/TakesModal`, `versions.e2e`) : le même récit en calme, nerveux et spectaculaire, comparé passage par passage, assemblé en un montage de même durée, annulable d'un coup. Les choix gardés orientent les conseils suivants (douze vidéos au plus, sur cet appareil). Un plan réglé à la main n'est jamais refait : un montage entièrement réglé à la main n'a donc pas de versions.
- **Sujet de la vidéo** (`engine/subject`) : récit, explication, théorie ou portrait, reconnu dans la voix ou choisi. Il règle la durée des plans, la force de la caméra, le nombre d'effets et les schémas.
- **Visages masqués, de profil ou dans l'ombre** (`engine/drawnFaces`) : après la page entière, chaque case est regardée de plus près à trois tailles, à l'endroit et en miroir ; seul ce que plusieurs regards confirment est gardé. Mesuré à l'œil avec le même calcul en Python : sur 25 pages d'un numéro, 13 visages de plus pour 75 connus, aucun faux ; sur 11 pages d'autres séries, 10 de plus dont 1 faux. Coût mesuré sans carte graphique : 3 à 13 s par page, en arrière-plan, une seule fois.
- **Explosion et fumée en volume** (`engine/volume`, `engine/epic`) : calculées en profondeur (WebGL 2), derrière et devant le personnage détouré, sur le mot qui les appelle ; trois par vidéo au plus. Sans WebGL 2, un dessin à plat prend le relais.
- **Ambiances de lieu** (`engine/ambience`) : neuf lieux synthétisés (vent, foule, pluie, ville, mer, espace, feu, nature, grotte), très bas sous la voix, seulement quand elle nomme le lieu. Désactivables.
- **Identité de la vidéo** (`engine/identity`, `lib/identity`) : cinq ouvertures (Direct, Image choc, Détail, La fin d'abord, Question posée par la voix), couleur des mots importants prise dans les pages du comics, animation des sous-titres, silences de la musique avant les temps forts (quatre au plus). Tout est choisi en évitant les dernières vidéos (mémoire locale `forge.videos`, 20 au plus) et reste modifiable. Avant l'export, « Trop semblable » compare avec les quatre dernières vidéos et propose « Rendre différent ». Limite : la ressemblance est mesurée sur la recette (ouverture, mouvements, transitions, rythme, sous-titres, musique), pas sur les images.
- **Mise en scène écrite** (`engine/sceneScript`, `scene.e2e`) : un texte en français devient caméra, relief, titre, effets, silences et reprises de la musique. Lexique fixe, sans IA ni réseau, même texte = même résultat. Ce qui n'est pas compris, ou pas dit dans la voix, est affiché.
- **Relief dans la page** (`engine/relief`, `engine/figure`) : le personnage se détache pendant que la caméra se déplace dans la page, avec un fond doux en option. Contour réel (SAM 2.1) à partir du visage dessiné, ou montré à la main. Sans contour sûr, le plan reste à plat. **Limites** : un héros masqué n'est pas toujours trouvé, il faut alors le montrer ; le détourage par la carte graphique (BiRefNet) n'est **pas testé** ici.
- **Musique posée sur l'histoire** (`engine/musicMap`, `lib/musicStory`) : les mesures du morceau sont écoutées une fois (environ une minute de calcul sans carte graphique pour neuf minutes de musique), puis le morceau repart sur une mesure qui monte à chaque moment fort. Il n'est coupé que dans un silence. Un morceau trop régulier est laissé tel quel.
- **Transcription** locale par fenêtres, sous-titres alignés sur le script.
- **Choix des cases en regardant les pages** : une IA qui voit (Gemini, puis les autres, puis Ollama ou LM Studio) choisit la case et le mouvement de chaque phrase, le relais passe au suivant à la limite et l'IA locale finit (`eye.test`, `eye.e2e` avec des services simulés ; **non testé avec une vraie clé Gemini**).
- **Corrections gardées** : la case choisie ou confirmée à la main pour une phrase reste au montage suivant (`corrections.test`, `eye.e2e`).
- **IA notées sur les vidéos finies** : part des cases gardées à l'export, l'ordre ne suit qu'avec assez de preuves (`corrections.test` ; **pas encore éprouvé sur de vraies vidéos**).
- **Consigne tirée des corrections** (`engine/lessons`) : gardée seulement si elle fait mieux, y compris sur des phrases mises de côté (`six.test`, `six.e2e`, service simulé). **Non testé** avec une vraie clé Gemini.
- **Bruit de la voix par DeepFilterNet** (`engine/deepfilter`), secours : l'ancien filtre. Sur 30 s de voix et un bruit ajouté, fidélité en dB (avant / ancien filtre / DeepFilterNet) : ventilateur 5 / 9,6 / 11,7 ; rue 5 / 5,1 / 11,6 ; clavier 5 / 5 / 17,3.
- **Petites pages agrandies ×2** (`engine/upscale`) : original et cadrages gardés. Fidélité sur 3 pages réduites puis agrandies : 32,5 / 29,3 / 32,3 dB, contre 28,6 / 23,9 / 27,2 pour l'agrandissement ordinaire. Les petites cases du montage passent deux fois dans le réseau, sur une copie gardée jusqu'à ×3 (16 millions de pixels au plus) : 26,2 / 27,2 / 38,3 dB sur trois dessins réduits quatre fois, contre 24,1 / 25,1 / 34,6 après un seul passage. Sans carte graphique (4 cœurs), une page de 1000 px prend 15 s, 59 s avec deux petites cases redessinées ; c'est fait en arrière-plan. En « Case par case », les cases restées petites à l'écran sont alors filmées de plus près. Sans carte graphique : plusieurs secondes par morceau de 220 px. **Non testé** sur une vraie carte graphique.
- **Voir sur mon téléphone** (`lib/phone`, `engine/phoneLink`, page `tel.html` et `src/tel`) : rendu en 720p, puis envoi direct (WebRTC) au téléphone qui a scanné le code. Des relais publics (Nostr, par Trystero) mettent les deux appareils en relation : ils voient leurs adresses internet et des messages chiffrés, jamais la vidéo ni la clé, qui reste après le « # » du lien. Essai complet entre deux navigateurs séparés, avec un relais local : vidéo reçue et lue, nouvelle version reçue sans rescanner, 90 Mo en 2 s sur la même machine (`phone.e2e`, `phone.test`). **Non testé** : un vrai téléphone, un vrai Wi-Fi, les relais publics. Pas de serveur de secours : si les deux réseaux refusent la liaison directe (4G d'un côté, réseau d'entreprise de l'autre), l'envoi ne passe pas.
- **Webtoons et manhwas** (`engine/strip`) : la bande est reconnue (images très hautes, ou dessin qui continue d'une tranche à la suivante), recollée puis recoupée entre les dessins, sans perte. Essai sur un chapitre fabriqué avec de vrais dessins (29 tranches, 21 coupées en plein dessin) : 34 cases sur 34 retrouvées, aucune coupée, 4 s sans carte graphique. 175 planches de vrais comics importées : aucune prise pour une bande. Pas encore essayé sur un vrai chapitre du commerce. Seul « Case par case » défile ; les autres mises en scène traitent ces pages comme des pages de BD. `strip.test`, `cases.test`, `archives.e2e`.
- **Un trait à la main sur le détail dont la voix parle** (`engine/pointing`, `findThing`, `handMarks`) : « regarde sa main », « tu vois ce symbole ». Le détail est cherché dans la case (Grounding DINO, 8 Go et plus), puis un second modèle (CLIP) vérifie. Sur un vrai numéro : 12 choses absentes, aucun trait ; 5 présentes, 3 entourées au bon endroit. Lent sans carte graphique : 4 à 14 s par détail, 8 au plus par vidéo. À la main : clic droit sur l'image (`menus.e2e`). `pointing.test`.
- **La bulle se lit avec la voix** (`engine/readAlong`) : la réplique citée (grand modèle de sens, 8 Go et plus, ou la même langue, ou Claude) est retrouvée mot par mot sur la page ; ses mots s'allument au moment exact où ils sont dits, et la caméra tient la bulle. 9 répliques sur 38 phrases d'un vrai récit, aucune fausse.
- **Personnages entiers** (`engine/bodies`) : chaque personnage de la tête aux pieds, même masqué, de dos ou tout petit (113 des 116 trouvés par le modèle d'origine sur 22 pages, pour 38 Mo au lieu de 121). La caméra vise le héros sans visage visible, ne coupe personne en deux quand il tient dans l'image, et les sous-titres l'évitent.
- **Visages dessinés** (`engine/drawnFaces`) : 32 trouvés sur 7 pages, contre 9 (dont 2 faux) avant.
- **Schémas posés par la voix** (`engine/spokenVisuals`) : règles strictes, sans IA. Sur une vraie voix de 2 min 06, les trois moments trouvés sont ceux qui avaient été choisis à la main, aucun en trop (`autoTools.test`, `autotools.e2e`). Sur un récit, seule la scène de deux mondes qui se percutent (ou dont l'un doit disparaître) est posée : les pages montrent le reste.
- **Relecture du montage** (`engine/selfCheck`) : une correction ne reste que si sa remarque disparaît, sans nouvelle erreur ni coupe déplacée.
- **Caméra sans allers-retours** (`engine/staging`, `engine/filmed`) : plusieurs idées sur le même dessin, et la caméra visite ses autres visages, puis ses autres parties. Les contrôles (cases répétées, pages en entier, temps de lecture) jugent ce qui est filmé, pas la page derrière (`filmed.test`).
- **Machine lente** : le montage direct attend la lecture des planches tant qu'elle avance (avant : 5 minutes au plus, et la caméra partait sans les visages).
- **IA locale après une réinitialisation de la carte graphique** : modèle rechargé, question reposée une fois (`webllmLost.test`, moteur simulé). **Non testé** sur une vraie carte.
- **Zoom sur le personnage nommé** : reste manuel. Essai du nom seul (CLIP) sur 52 têtes d'un numéro : les notes les plus hautes pour un héros vont à d'autres personnages, donc aucun seuil sûr.
- **Galerie de personnages sur les têtes** (`engine/cast`), 85 têtes étiquetées à la main : 53 % de bonnes réponses avec une case nommée, 65 % avec deux, 69 % avec trois, 72 % avec quatre.
- **Diagnostic IA** en un clic (`eye.e2e`, services simulés).
- **Orchestrateur IA** : Zéro coût, quotas, cache, coffre de clés chiffré (`ai.test`).
- **Sous-titres coupés sur la phrase entière** (`engine/french`, `french.test`) : jamais un mot-outil seul en fin de ligne, temps de lecture, pas de clignotement, accents et pluriels rendus. `.vtt` en plus du `.srt`.
- **Sous-titres hors du sujet** (`engine/attention`, `engine/capPlace`, `attention.test`) : sans visage trouvé, les mots évitent ce qui retient l'œil dans la case. Sur un vrai montage de 97 blocs, 16 changent de place, aucun ne va sur une bulle ou un visage.
- **Glissement selon van Wijk et Nuij** (`vendor/d3-interpolate`, `engine/camerapath`, `glide.test`) : recul en route sur les longs trajets, durée selon la distance.
- **Page sautée par le récit** (`engine/pageStay`, `pageStay.test`) : montrée quand la voix s'attarde sur la page suivante. Mesuré sur deux récits : une phrase change dans chacun, la bonne.
- **L’image suit ce qui est dit** (`engine/pageStay`, `storyMatch.fitOf`, `pageStay.test`) : une page n'est quittée que quand toutes ses cases ont été vues ; une case déjà montrée laisse la place à celle de la même page qui répond le mieux à la phrase (18 bonnes sur 20 jugées à l'œil, contre 9 avec la plus proche) ; un dessin d'une page sautée qui montre nettement mieux la phrase la prend. Images finalement montrées, quatre récits et deux comics corrigés à la main : 141 bonnes sur 197 avant, 155 maintenant, mieux sur chacun des quatre. Refait avec les valeurs exactes du navigateur sur l’un d’eux : 27 sur 42 avant, 30 maintenant. Limite connue : une phrase courte qui renvoie à la précédente (« en descendent ») peut encore hésiter entre deux pages ; elle reste signalée peu sûre et une case choisie à la main est gardée. Essayé puis écarté : un dessin très ressemblant qui l'emporte sur une phrase peu sûre (moins bon), la page de remplacement choisie par ses indices (pas mieux), rester sur la page d’avant à égalité, reprendre une case sautée peu avant (une phrase réparée, une à trois abîmées).
- **Une image ne traîne plus** (`storyMatch.matchMeaning`, `pageStay.sameMoment`, `storyMatch.test`, `pageStay.test`) : passé 5 s sur une case, chaque seconde coûte ; une case déjà montrée ne laisse sa place à une nouvelle que si celle-ci répond presque aussi bien ; une bulle qui ne dit que des noms ne compte plus. Images finalement montrées, jugées à la main : 43 puis 45 bonnes sur 59 (image la plus longue 11,5 puis 5,8 s), 135 puis 145 sur 225 pour onze minutes de voix (33 puis 11 s), 28 et 28 sur 29 pour un autre comics. Limite connue : ce qui ne se voit que dans le dessin (qui tient quoi) reste le plus souvent raté sans une IA qui regarde. Essayé puis écarté : SigLIP 2 à la place de CLIP (13 bonnes sur 59 par le dessin seul, contre 20).
- **Où passe le temps d'un export** (`engine/exportTimes`, `exportTimes.test`, `atelier.e2e`) : le navigateur repousse le dessin au moment d'encoder ; une image sur douze est donc finie avant d'être encodée, et donne le partage entre les deux.
- **Vidéo large racontée comme la verticale** (`staging.canStage`, `staging.withLargerPages`, `staging.test`, `alternate.test`) : « Case par case » en 16:9. Sur un vrai récit de dix minutes, une case en plein écran sur trois avec des pages de 1 431 pixels, près d'une sur deux une fois les pages agrandies.
- **La case commence à son trait** (`engine/ownFrame`, `ownFrame.test`) : la gouttière et le bord de la case voisine restent dehors. Regardé sur 45 vraies pages : aucun dessin coupé. Une case sans trait noir n'est pas retouchée.
- **La voix répète une bulle** (`storyMatch.repeatsBalloon`, `staging.speakerIn`, `storyMatch.test`, `staging.test`, `identity.test`) : la phrase prend la case où c'est écrit (19 trouvées sur quatre récits et deux comics, aucune fausse ; avec le grand modèle seulement). Une phrase écrite sans virgule est aussi coupée aux mots qui la font tourner (oui, non, mais, alors, parce que, et puis) : une de plus trouvée sur les mêmes récits, toujours aucune fausse. Quand ce sont les premiers mots de la vidéo, elle s'ouvre sur cette case, recadrée sur le personnage et sa bulle, sans effet ni image choc avant.
- **Son fini** (`lib/soundFinish`, `engine/tune`, `engine/mixCheck`, `tune.test`) : musique baissée sous les seules phrases qu'elle couvre, boucles reprises sur les mêmes notes, impacts dans la tonalité, écoute de contrôle « téléphone » du fichier.
- **Image du fichier relue** (`engine/pictureCheck`, `pictureCheck.test`, `atelier.e2e`) : flashs dangereux, image figée, ressemblance avec le montage (SSIM), couverture prise sur l'image la plus nette.
- **Export suivi** (`production/onDuty`, `engine/eta`) : temps restant, veille empêchée, titre d'onglet, notification, place disque.
- **Atelier** (`lib/find`, `lib/incoming`, `lib/oneTab`, `lib/contactSheet`, `atelier.e2e`) : palette qui pardonne les fautes, fiche « ? », collage d'images, deux onglets gérés, planche contact en PDF.
- **Ouverture** (`lib/opening`, `components/Opening`, `opening.e2e`) : chaque étape a un nom et une limite de temps, sauf la lecture du projet, toujours attendue ; après 6 s l’écran dit ce qu'il attend et propose de recharger.
- **Fiche du comics** (`engine/comicInfo`, `comicInfo.test`) : série, numéro et auteurs lus dans l'archive, cités dans la publication.
- **Lettres rares** (`engine/glyphs`) et **réactivité** (`lib/liveness`) : une lettre absente de la police est signalée avant l'export ; la réponse la plus lente à un clic est dite dans la mesure du PC.
- **Publication web** : anciens fichiers gardés, vérification des références, contrôle du site en ligne (`update.e2e`, `verify-live`).

## B. Partiellement opérationnel
- **Format de projet sans numéro de schéma.** `migrate()` complète les champs manquants, mais il n'y a ni `schemaVersion`, ni `appVersion`, ni version des moteurs. Un projet ouvert par une version plus ancienne de Forge n'est pas signalé. Le `.forge` n'emporte pas les versions du projet.
- **Mémoire (Forge Brain)** : elle apprend des corrections, mais seulement de façon globale. Il n'y a de préférence ni par format ni par projet, et l'effacement est tout ou rien.
- **Contexte envoyé à l'IA** (`editContext`) : tout le projet est tronqué à des plafonds fixes, quelle que soit la demande. Rien ne choisit ce qui est utile.
- **Stockage** : les médias du dossier projet ne sont jamais supprimés, ce qui est sûr. En revanche :
  - aucun écran ne montre la place prise ;
  - il n'y a aucun moyen de libérer les médias que plus aucun projet ni aucune version n'utilise ;
  - la copie de cache dans le navigateur n'est libérée qu'après l'écriture d'un projet.
- **Timeline** : il y a plusieurs pistes (plans, rush, voix et musique, sous-titres, effets), mais une seule piste d'images. Ce n'est pas un montage multipiste libre façon NLE.
- **Scénario complet** : la production finale de la campagne précédente a été faite par un script hors du dépôt. Aucun test de la CI ne va de la création jusqu'à l'export puis à la réouverture.

## C. Seulement visuel ou simulé
Aucun trouvé. La recherche de « TODO », « bientôt », « simulé » et « mock » ne donne aucun bouton factice. Les fonctions sans clé ou sans GPU l'affichent déjà.

## D. Absent
- **Espaces de travail (« studios »)** : les outils existent, mais ils sont dispersés entre la barre du haut, la palette de commandes et les fenêtres. Rien ne les organise par étape de production, et rien ne dit ce qui reste à faire.
- **Rapport d'espace disque** et nettoyage sûr avec possibilité de récupération.
- **FFmpeg** : il n'est pas nécessaire (voir plus haut).

## E. Risques
- **Licence du détecteur de cases** : YOLOv13n est déclaré Apache-2.0 sur sa page Hugging Face. L'outil d'entraînement Ultralytics, lui, est sous AGPL. C'est acceptable pour un usage personnel, à revérifier avant toute diffusion commerciale.
- **Dépendance au CDN** : les modèles transformers.js viennent de jsdelivr et de Hugging Face au premier usage. Hors ligne, ils ne fonctionnent qu'une fois en cache.
- **Projets futurs** : un projet enregistré par une version plus récente puis rouvert par une plus ancienne peut perdre des réglages inconnus sans prévenir. C'est corrigé dans cette campagne.
- **Place disque** : les médias d'un projet supprimé restent dans le dossier sans que ce soit visible.

## Licences (vérifiées le 27 novembre 2026, ajouts du 23 décembre)
| Élément | Licence | Remarque |
|---|---|---|
| React, fflate, three.js | MIT | |
| lucide-react | ISC | |
| pdf.js, WebLLM | Apache-2.0 | |
| mediabunny | MPL-2.0 | copyleft par fichier, sans effet tant que ses fichiers ne sont pas modifiés |
| Polices (Inter, Space Grotesk, Anton, Bangers, Comic Neue) | OFL-1.1 | |
| d3-geo, topojson-client | ISC | cartes et globe |
| world-atlas | ISC | contours Natural Earth, domaine public |
| Polices Newsreader, IBM Plex Mono | OFL-1.1 | styles Cinéma, Archives, Science |
| Whisper, CLIP | MIT | modèles chargés au premier usage |
| MiniLM multilingue, depth-anything-v2-small, PaddleOCR, Tesseract | Apache-2.0 | |
| BiRefNet lite | MIT | |
| wllama (llama.cpp) | MIT | |
| Opus-MT français ↔ anglais (Helsinki-NLP, version Xenova) | Apache-2.0 | second sous-titre ; téléchargé seulement si on le demande, version exacte figée |
| Qwen3-VL 2B, Qwen2.5 1.5B (GGUF), SAM 2.1 tiny, wav2vec 2.0 français et anglais | Apache-2.0 | version exacte figée dans le code |
| TransNetV2, Beat This! | MIT | coupes et temps ; versions figées dans le code |
| CLAP (laion/clap-htsat-unfused) | Apache-2.0 | ambiance ; seule la partie son est téléchargée |
| ml-random-forest | MIT | |
| Trystero, noble-secp256k1, uqr | MIT | aperçu sur le téléphone |
| llama.cpp (llama-server, Vulkan) | MIT | IA de l'application PC ; version officielle figée, vérifiée par son empreinte (`desktop/engine.cjs`) |
| Qwen3.5 4B (GGUF) | Apache-2.0 | modèle de l'application PC ; version figée (`desktop/model.json`) |
| node-llama-cpp | MIT | **écarté** : ne lit pas les images |
| audio.cpp (Vulkan) | Apache-2.0 | création de musique dans l'application PC ; version officielle figée. Mesuré sur 4 cœurs sans carte graphique : 30 s de musique en 3 min, 8 Go de mémoire au plus fort, tempo demandé retrouvé (90) ; pas encore mesuré sur une carte |
| ACE-Step 1.5 turbo (GGUF 8 bits) | MIT | modèle de musique, 6,2 Go, téléchargé à la demande (`desktop/music.json`) |
| ACE-Step 1.5 en ONNX (navigateur) | MIT, Apache-2.0 | **écarté** : environ 10 Go, et les petits formats abîment le son d'après leur auteur |
| TRL, PEFT | Apache-2.0 | outil séparé (`outils/entrainement`), pas dans l'application |
| PySceneDetect, ReelMimic | BSD-3, MIT | règle et idée reprises, aucun code |
| AutoShot | MIT (code) | **écarté** : modèle seulement sur Baidu ou Google Drive, impossible à figer ; TransNetV2 fait le même travail |
| All-In-One | MIT (code) | **écarté** : dépend de madmom, dont les modèles sont CC BY-NC-SA (non commercial) |
| V-JEPA 2 | MIT / Apache-2.0 | **écarté** : 1 Go ou plus, reconnaît des actions, ne mesure pas un montage |
| Depth Anything 3 | Apache-2.0 (small, base) | essayé et **écarté** : relief flou sur des dessins, la V2 small reste nette |
| Aligneur MMS multilingue | CC-BY-NC | **refusé** : usage commercial interdit |
| DeepFilterNet3 | MIT ou Apache-2.0 | bruit de la voix ; version ONNX de soniqo, figée |
| waifu2x (cunet, art) | MIT | petites pages agrandies ; la copie de deepghs ne redit pas la licence, l'original est MIT |
| imgutils, visages dessinés | MIT déclarée | Ultralytics est sous AGPL : à revérifier avant un usage commercial |
| Re:Cognize, GEPA, ctc-forced-aligner | MIT, MIT, BSD-2 | règles et idées reprises, code réécrit |
| CCIP (imgutils) | OpenRAIL | **écarté** : 150 Mo, pas mieux que CLIP ici (56 % contre 54 %) |
| Gaze-LLE, DINOv2 base | MIT, Apache-2.0 | direction des regards ; la tête est livrée avec Forge, DINOv2 est figé dans le code |
| UVDoc (grille, ONNX) | MIT, export Apache-2.0 | pages photographiées remises à plat ; version figée |
| Photos de la Terre (NASA), three-globe | domaine public, MIT | `public/terre/CREDITS.txt` |
| YOLOv13n cases et bulles | Apache-2.0 déclarée | Ultralytics est sous AGPL : à revérifier avant un usage commercial |
| IA locale WebLLM : Qwen2.5 0,5 / 1,5 / 7 B, SmolLM2 | Apache-2.0 | |
| IA locale WebLLM : Qwen2.5-3B | Qwen Research License | **non commercial** |
| IA locale WebLLM : Llama 3.1 / 3.2 | Llama Community License | commercial autorisé sous conditions, mention requise |

`npm audit --omit=dev` : 0 vulnérabilité. Aucune clé d'API dans le code ni dans le dépôt : les tests utilisent des clés factices.

## Analyse et vitesse — mesures du 22 décembre 2026
Machine de test : 4 cœurs, sans carte graphique.

| Mesure | Avant | Après |
|---|---|---|
| Temps d'une musique, 40 extraits GTZAN annotés (F-mesure) | 0,42 | 0,89 |
| Tempo exact, mêmes extraits | 48 % | 85 % |
| Lecture de 120 plans et 220 sous-titres, processeur ralenti 4 fois | 8,7 à 10,2 images/s | 15,2 à 16,2 images/s |

- **Coupes** : 67 transitions sur 69 trouvées dans trois vidéos fabriquées, aucune inventée ; la mesure simple en trouve 51.
- **Durée d'une analyse** : 50 s pour 24 s de vidéo avec un cœur. Le travail est partagé entre 4 copies au plus selon la machine, avec un résultat identique au bit près.
- **Montage auto** : modèle à 1,2 s par plan → 1,19 s ; modèle à 5 s → 4,43 s ; sans modèle 2,16 s.
- **Ambiance (CLAP)** : juste sur les styles énergiques, moins sûre sur le classique et le jazz. Aucune musique étiquetée « ambiance » n'a servi à la noter.
- **Limites** : aucune vraie vidéo YouTube ou TikTok n'a été analysée dans ces tests ; Forge ne télécharge pas de vidéo, l'utilisateur donne un fichier.

## Schémas et effets cinéma — 23 décembre 2026
Quatre styles (`src/engine/viz/tokens.ts`) et vingt-neuf compositions (`src/engine/viz/scenes.ts`), dessinés par le moteur de Forge : l'aperçu et l'export sont identiques. Un ancien projet garde l'ancien dessin tant qu'aucun style n'est choisi.

**Écartés après audit** : MapLibre (tuiles en ligne), vis-timeline, X6 et Rough Notation (dessin HTML), Cytoscape et G6 (inutiles à 12 éléments), ECharts, Excalidraw et PixiJS (46 à 81 Mo installés), Motion Canvas et Remotion (second moteur ; licence spéciale pour Remotion), OpenFX (modules natifs), EffectCraft (alpha). Blender et Natron sont sous GPL : jamais embarqués.

**Case vivante** (`engine/alive`, `alivePrep`, `aliveShot`, `gl/alive`) : le moment `vit`. La case est coupée en trois couches (décor, personnage, ce qui flotte) par SAM 2.1, à partir du visage et de ce que Grounding DINO montre pour « cheveux » ; une cape se touche à la main, car le détecteur la rate. LaMa complète seulement ce qu'une couche cachait. Une passe WebGL 2 dessine le tout : même code pour l'aperçu et l'export, même instant = même image. Chaque mèche bouge selon sa distance à la racine, en suivant la mèche. Un crâne ras ou un sourcil n'est jamais pris pour une chevelure. Les découpes sont gardées dans le navigateur (`alive:…`). **Limites** : sur un processeur sans carte graphique, compter 30 à 60 s par case la première fois ; de profil, un seul œil s'allume ; sans WebGL 2, la case reste fixe.

**Mondes filmés** (`src/engine/planet.ts`, `src/engine/viz/space.ts`) : dans le style cinéma, le globe, le système et la collision sont éclairés par un soleil unique (relief, nuages et leur ombre, villes la nuit, lave, désintégration). Les surfaces viennent d'un calcul de bruit et des vraies côtes de Natural Earth ; aucune image n'est téléchargée ni générée. Il faut WebGL 2 ; sans lui, l'ancien dessin à plat est gardé.

**Impact et carte satellite** : le point de contact fond et la zone brûlée avance sur le sol, l'onde de choc traverse les nuages, la croûte part plaque par plaque quand un monde explose (`LIGHT`), la matière en feu est projetée (`drawBlast`) et le planisphère est une vue satellite avec le jour et la nuit (`drawPlate`). `states[].at` donne l'instant du choc (le mot dit) ; `focus` dit lequel des deux mondes tient.

**Style par défaut : cinéma** (`viz/tokens`, `visualFor`) : un schéma, une scène 3D ou un titre sans style choisi est éclairé comme un film. Les styles Comics, Archives et Science restent disponibles à la main et avec leur direction artistique ; un projet existant garde le style déjà écrit dans ses schémas.

**Sous-titres « Vivant »** (`src/engine/livingSubs.ts`) : le ton de chaque groupe vient des mots (choc, citation, murmure, chiffre, nom, question) et change la mise en page et l'arrivée. Trois familles de lettres : affiche, encre, roman.

**Place des sous-titres** (`src/engine/capPlace.ts`) : une seule recherche sur toute la vidéo évite les bulles, les visages repérés et les mots des schémas, sans faire sauter le texte à l'intérieur d'un plan. Un montage réel de 125 s, mesuré à 182 instants : bulles touchées, de 10 à 1 ; visages touchés, de 19 à 0. Limite : un visage que le détecteur n'a pas trouvé (héros masqué) n'est pas évité.

**Polices** : le contrôle avant export affiche une erreur si une police n'a pas pu être chargée.

**Couleur** (`src/engine/grading.ts`, panneau Image) : exposition, température, contraste, saturation et LUT `.cube` (3D de 2 à 129 points, ou 1D), réunies dans une seule table 33³ appliquée à l'image avant les titres et les sous-titres. Carte graphique, ou processeur sans elle : écart mesuré de 1/255. Une LUT est gardée dans le projet (au plus 33 points, 8 bits).

**Temps de lecture** (`src/engine/readTime.ts`) : mots lus dans la case par le lecteur local, à 3,2 mots par seconde. L'inspecteur compare avec la durée du plan ; le contrôle avant export signale les cases trop rapides quand personne ne parle. Rien n'est affiché pour une page que le lecteur n'a pas lue.

**Reste à faire** : export d'une scène sur fond transparent ; import CSV ; placement libre à la souris.
**Non testé** : vraie carte graphique, application Windows.

## Case par case — 25 décembre 2026
Mise en scène proposée d'office (`src/engine/cases.ts`, `filmCases` dans `src/engine/staging.ts`) : une phrase, une case découpée sur fond sombre, les mots dessous. La caméra avance, recule, parcourt la case ou la tient. Rien d'autre n'est ajouté.

- **Sons** : seulement si le dessin en montre un (`drawnSound`), plus cinq temps forts au plus ; la musique se tait juste avant.
- **Pages** : la page n'étant jamais à l'écran, on n'en change plus parce qu'elle dure, mais parce que la même case dure (9 s d'affilée, `CUT_OUT_PANEL`). Mesuré sur cinq récits dont les réponses ont été écrites à la main : 192 phrases sur la bonne page contre 187, sur 239 ; aucun des cinq récits n'y perd.
- **Limite** : le choix des cases reste le point faible. Sur un récit réel de 164 s, l'IA locale seule est encore loin des cases choisies en regardant les pages ; un service qui voit les pages (`src/engine/eye.ts`) est fait pour cela, mais n'a pas été mesuré sur ce récit.

### Décor de la chaîne
Arrière-plan « Ma chaîne » (`src/engine/ground.ts`) : le nom du compte, une couleur et un des trois dessins (mur de noms, planche vide, rayons), dessinés par le code, sans image. Le décor suit le temps de la vidéo : il ne saute pas aux coupes, et seules les cases bougent pendant un glissement.

- **Cadrage** : la même image, au même endroit, réduite à 87 % et posée comme une carte. Le nom fait partie du dessin et passe derrière les cases : il n'est jamais mis à part au-dessus d'elles.
- **Mémoire** : le nom, le dessin et la couleur sont gardés dans le navigateur pour les prochains projets. Un ancien projet garde son fond.
- **Logo** : Forge ne met plus de logo par défaut. Sans logo, l'intro écrit le nom ; sans nom non plus, elle n'est pas ajoutée.
- **Non testé** : l'affichage dans les vraies applications TikTok et YouTube.

### Le mur qui suit l'histoire
- **Poussée** : à une nouvelle phrase, la case suivante arrive du côté où elle est dessinée sur la page et pousse l'ancienne (une toutes les 3,2 s au plus). Une autre page arrive d'en bas, un retour en arrière d'en haut. Le décor glisse dans le même sens, trois fois moins vite.
- **Temps fort** : la case passe de 87 % à toute la largeur en 0,28 s, cinq fois au plus par vidéo.
- **Vertical et 16:9** : changer de format recadre chaque case. En 16:9, une grande case tient debout, 74 % de sa hauteur visible. Le premier cadrage est gardé et revient avec son format.
- **Limite** : les autres mises en scène (Cinéma, Percutant, Posé) ne sont pas recadrées au changement de format.

### Le mélange des styles
- **Six styles** en plus de la case seule (`engine/mix.ts`) : face à face, cases empilées, bande sur le regard, case et détail, plein écran, mur des cases. Tout vient des vraies cases, rien n'est généré ni redessiné.
- **Le choix** vient de la phrase (« répond », « le lendemain », un regard) et du dessin (visage assez grand, case assez large, dessin qui tient plein écran). Au moins 1,8 s entre deux styles, 11 s avant le même (28 s pour le mur), la moitié de la vidéo au plus.
- **Rien d'autre ne bouge** : mêmes coupes, mêmes durées, mêmes cases. « Case seule » rend le plan exactement comme avant.
- **Les mots** se tiennent sous les cases posées ; un bloc trop haut est un peu réduit. Un petit bruit de papier accompagne une case posée, sans prendre la place d'un son fort.
- **Vertical et 16:9** : les places se calculent dans le format demandé.
- **Limite** : « regard » et « case et détail » ont besoin des visages repérés sur la page. Sans eux, ces deux styles ne sont pas choisis.

## Quarante-cinq idées — 27 décembre 2026
Chaque idée a été essayée sur de vraies pages et de vraies voix quand c'était possible. Ce qui n'apportait rien n'est pas dans Forge.

### Ajouté
- **Image et voix** : examen des bonnes cases (`exam.ts`), case trop en avance (`tooEarly.ts`), visage de celui qui entend (`reaction.ts`).
- **Caméra** : regard suivi (`gaze.ts`), vitesse selon la voix, pause après un choc, petits visages approchés (`cases.ts`, `alternate.ts`). Mesuré sur un montage réel court : 5 regards suivis, 4 pauses.
- **Scènes** : trou noir, soleil mourant, lune brisée, passage, ville qui s'éteint (`cosmos.ts`), avec leur son (`skySounds.ts`) et un instant commun à l'image et au son (`viz/instant.ts`).
- **Netteté** : fond bleu sans bandes après compression. Part de l'image en bandes : de 25 % à 0 % à 12 Mb/s, de 29 % à 3,5 % à 2,5 Mb/s ; le fichier grossit d'environ 40 % à ce débit.
- **Son** : place pour la voix dans la musique (`voiceRoom.ts`, la voix ressort de 1,6 à 5,9 dB de plus selon la musique), air entre les phrases (`roomTone.ts`, 4 trous de silence complet en 60 s, puis 0, volume final inchangé), réécoute (`relisten.ts`).
- **Pages** : photo remise à plat (`unwarp.ts`).
- **Mots** : nuance par personnage (`heroShade.ts`), police de ton écriture (`myHand.ts`, essayée sur deux photos simulées de travers, avec ombre et lumière jaune : 82 lettres écrites, 82 lues ; **pas encore essayée avec une vraie écriture**).
- **Installation des outils** : un téléchargement coupé, ou refusé un moment par le site des modèles, reprend seul après une pause ; deux coupures au même endroit veulent dire que le disque est plein, et Forge le dit (`autoInstall.ts`). Vérifié sur un disque rempli exprès.
- **Confort** : « À revoir » (`marks.ts`), deux versions côte à côte, choix des Shorts (`polish.ts`).

### Essayé et écarté
| Outil ou idée | Pourquoi |
|---|---|
| RTMO (gestes des personnages) | repère bien les corps dessinés (39 têtes sur 47), mais sur 12 phrases qui nomment un geste, il n'en aide qu'une ou deux et en abîme deux |
| DINOv2 pour reconnaître les héros | 51 à 67 % de bonnes réponses, contre 55 à 73 % pour CLIP déjà présent |
| « il / elle » rattaché au dernier personnage | 217 phrases sur la bonne page sur 313, contre 220 sans |
| DINOv3 | licence non libre |
| FBCNN (traces de JPEG) | 0,06 à 0,36 dB de mieux après l'agrandissement de Forge, pour 144 Mo |
| UVQ (qualité vidéo de Google) | aucun modèle prêt pour le navigateur |
| WebSR, lancer de rayons | demandent une vraie carte graphique : impossible à vérifier ici |
| three-geospatial, three.quarks, postprocessing | les scènes de Forge font déjà ce travail sans dépendance de plus |
| Meta Open Sound | 289 bruitages en CC BY 4.0 : ton crédit serait obligatoire dans chaque vidéo |
| SFXMint | bruitages entièrement créés par une IA |
| Conversion de voix | aucun modèle prêt pour le navigateur ; la voix « Grave » reste |
| Règle de coupe d'auto-editor | garde 178 s d'une vraie voix là où Forge en garde 163 : elle laisse les phrases redites |
| Export CapCut | impossible à vérifier sans CapCut ; l'outil libre vise la version chinoise |
| Velocut, bang-motion, OpenCut | lus : rien à reprendre que Forge ne fasse déjà |

## Trente idées — 27 décembre 2026

### Ajouté
- **Cases animées** (`aliveMatter.ts`) : feu, fumée, eau, éclairs, paupières, bouche, poing, ce qui traverse, profondeur de chaque personnage. CLIP dit ce que la case montre, les couleurs disent où, SAM 2.1 découpe ; dans le doute, rien ne bouge. Chaque lumière forte est jugée de près : sur 32 cases réelles, le soleil couchant, le bouclier et les bulles ne crépitent plus, les pouvoirs et les explosions oui. Cape trouvée sans clic, page qui s'éveille case par case (`wake.ts`).
- **Montage** : boucle (`loop.ts`), case qui revient (`recall.ts`), résumé de l'épisode précédent (`recap.ts`), titre détaché de la couverture (`coverTitle.ts`, `coverShot.ts`), noms des héros (`heroNames.ts`, éteint par défaut), cases déjà vues dans une ancienne vidéo (`seenPanels.ts`), deux montages côte à côte (`TwoCutsModal.tsx`).
- **Son** : ambiance suivie (`ambience.ts`), voix des personnages (`castVoice.ts`, éteint par défaut), côté du bruit (`side.ts`), voix monotone (`melody.ts`).
- **Publication** : réponse à un commentaire et avertissement spoiler (`notices.ts`), commentaire à épingler (`pinned.ts`), carrousel (`carousel.ts`), Shorts, deux langues (`twoLangs.ts`, `translate.ts`), calendrier (`calendar.ts`).
- **Confort** : ordres à la voix (`spoken.ts`, `voiceOrders.ts`), cases validées au téléphone (`swipe.ts`, `src/tel/deck.ts`).

### Mesuré
- Ordres à la voix, micro simulé et voix de synthèse naturelle : 8 ordres sur 8 compris, 1 à 2 s chacun. **Pas encore essayé avec un vrai micro.** Une voix robotique est mal comprise ; seules les phrases qui commencent comme une demande agissent.
- Traduction locale (Opus-MT) : 37 phrases en 25 s sans carte graphique, avec des fautes ; la fenêtre de relecture s'ouvre après chaque traduction.
- Sous-titres sur un montage réel (131 phrases) : 2 posés sur du texte dessiné et 1 sur un visage ; en deux langues, 5 et 2.

### Limites
- Une très petite silhouette (trente points de haut) garde un léger bord clair quand elle traverse la case.
- Les personnages du fond demandent un visage visible, ou un corps repéré.

# État technique de Forge — audit du 27 novembre 2026

Mis à jour le 28 novembre 2026 : 265 tests unitaires, 10 scénarios de bout en bout, lint sans avertissement en CI.

Audit fait dans le code (commit `523d313`) et par l'exécution des contrôles du dépôt : 196 tests unitaires, 104 images de régression visuelle, 8 scénarios de bout en bout, build de production, intégration continue Linux et Windows. Aucun ancien rapport n'a été pris pour preuve.

## Technologies
- **Interface** : React 19, TypeScript 7, Vite 8 (rolldown), Canvas 2D.
- **Rendu** :
  - un seul moteur, `engine/render.ts`, pour l'aperçu et l'export ;
  - Three.js 0.187 pour les scènes 3D (`scene3d`) ;
  - WebGL pour les transitions (`gl/`).
- **Export** : MP4 par WebCodecs avec mediabunny. **Pas de FFmpeg** : il n'y en a nulle part dans le code. Dans un navigateur, WebCodecs encode sur le GPU sans les 30 Mo de FFmpeg.wasm, et ce choix est gardé.
- **Modèles locaux** :
  - dans le navigateur, par transformers.js 3.5.1 depuis un CDN, version fixée : Whisper tiny/base/small, CLIP, MiniLM, depth-anything, BiRefNet ;
  - livrés avec Forge : YOLO pour les cases et les bulles, PaddleOCR détection et lecture ;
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
- **Transcription** Whisper locale par fenêtres, sous-titres alignés sur le script.
- **Orchestrateur IA** : Zéro coût, quotas, cache, coffre de clés chiffré (`ai.test`).
- **Publication web** : anciens fichiers gardés, vérification des références, contrôle du site en ligne (`update.e2e`, `verify-live`).

## B. Partiellement opérationnel
- **Timeline** : une piste d’images principale et trois pistes de superposition (case, image ou vidéo muette), mais pas de montage multipiste libre façon logiciel de montage.

Réglés depuis l’audit du 27 novembre : numéro de schéma et migrations (`lib/schema`), Forge Brain par projet, par format et en général, contexte de l’IA choisi selon la demande (`contextFor`), place disque et corbeille restaurable, scénario complet testé en CI (`production.e2e`).

## C. Seulement visuel ou simulé
Aucun trouvé. La recherche de « TODO », « bientôt », « simulé » et « mock » ne donne aucun bouton factice. Les fonctions sans clé ou sans GPU l'affichent déjà.

## D. Absent
- **FFmpeg** : il n’est pas nécessaire (voir plus haut). Les studios et le rapport d’espace disque existent maintenant.

## E. Risques
- **Licence du détecteur de cases** : YOLOv13n est déclaré Apache-2.0 sur sa page Hugging Face. L'outil d'entraînement Ultralytics, lui, est sous AGPL. C'est acceptable pour un usage personnel, à revérifier avant toute diffusion commerciale.
- **Dépendance au CDN** : les modèles transformers.js viennent de jsdelivr et de Hugging Face au premier usage. Hors ligne, ils ne fonctionnent qu'une fois en cache.

## Licences (vérifiées le 27 novembre 2026)
| Élément | Licence | Remarque |
|---|---|---|
| React, fflate, three.js | MIT | |
| lucide-react | ISC | |
| pdf.js, WebLLM | Apache-2.0 | |
| mediabunny | MPL-2.0 | copyleft par fichier, sans effet tant que ses fichiers ne sont pas modifiés |
| Polices (Inter, Space Grotesk, Anton, Bangers, Comic Neue) | OFL-1.1 | |
| Whisper, CLIP | MIT | modèles chargés au premier usage |
| MiniLM multilingue, depth-anything-v2-small, PaddleOCR, Tesseract | Apache-2.0 | |
| BiRefNet lite | MIT | |
| YOLOv13n cases et bulles | Apache-2.0 déclarée | Ultralytics est sous AGPL : à revérifier avant un usage commercial |
| IA locale WebLLM : Qwen2.5 0,5 / 1,5 / 7 B, SmolLM2 | Apache-2.0 | |
| IA locale WebLLM : Qwen2.5-3B | Qwen Research License | **non commercial** |
| IA locale WebLLM : Llama 3.1 / 3.2 | Llama Community License | commercial autorisé sous conditions, mention requise |

`npm audit --omit=dev` : 0 vulnérabilité. Aucune clé d'API dans le code ni dans le dépôt : les tests utilisent des clés factices.

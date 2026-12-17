# Rapport de campagne — Forge Complete Creative Production Studio

27 novembre 2026. Commits `363cb65` → `ea34d48`, tous publiés après les contrôles automatiques (Linux, Windows, puis vérification du site en ligne).

## 1. État initial
Voir [ETAT-TECHNIQUE.md](ETAT-TECHNIQUE.md). En résumé :
- Socle opérationnel : planches, caméra BD, montage auto, storyboard, orchestrateur de tâches, médiathèque, son, livraison, Zéro coût.
- Partiel : pas de numéro de schéma, mémoire globale seulement, contexte IA non ciblé, aucun outil d'espace disque, pas de scénario complet dans la CI.
- Absent : espaces de travail (studios).
- Aucune fonction factice trouvée.

## 2. Architecture réellement présente
- Une source de vérité, `store.ts`, avec historique d'annulation.
- Moteurs purs (`engine/`) et un seul rendu pour l'aperçu et l'export.
- Stockage `lib/workspace` : dossier ou OPFS.
- Orchestrateur de production (`production/`) et orchestrateur IA (`ai/`).
- Les huit studios sont des vues sur ce même noyau.
- L'export passe par WebCodecs avec mediabunny. FFmpeg n'est pas utilisé, et ce choix est assumé.

## 3–4. Modifications et fonctionnalités finalisées
| Phase | Réalisé | Validation |
|---|---|---|
| 2–3 Projets | `schemaVersion`, migrations ordonnées ; un projet d'une version plus récente garde ses réglages inconnus et l'utilisateur est prévenu | tests unitaires |
| 2–3 `.forge` | manifeste (schéma, version de Forge, versions des moteurs, médias manquants) ; versions du projet et médias qu'elles utilisent | tests unitaires et e2e |
| 2–3 Ouverture d'un `.forge` | un projet remplacé est d'abord gardé dans ses versions | tests unitaires et e2e |
| 2–3 Stockage | place prise par type ; « Libérer de la place » met à la corbeille (restaurable) et ne touche jamais un média utilisé par un projet ou une version | tests unitaires et navigateur |
| 4/6 Studios | huit studios, état lu dans le projet, vraies commandes ; une seule liste de commandes pour la palette et les studios ; pas de faux « prêt » | tests unitaires et e2e |
| 4/6 Barre du haut | le sélecteur de format ne chevauche plus le reste à 1440 px (bug existant) | mesuré dans le navigateur |
| 5 Contexte IA | l'assistant n'envoie que le passage et les parties concernés, et affiche ce qui est envoyé (4 fois moins de texte pour une demande ciblée) | tests unitaires |
| 5 Mémoire | Forge Brain par projet, par format et en général ; effacement par niveau, annulable ; reprise de l'ancienne mémoire | tests unitaires |
| 5 Zéro coût | vérifié : aucun appel payant ne contourne la garde | tests existants |
| 7 Performance | moteur vidéo retiré du premier chargement | mesuré |
| 7–8 Corrections | rush WebM sans durée (durée infinie) ; versions perdues en ouvrant un `.forge` juste après le démarrage | e2e |
| 8 Scénario complet | les 15 étapes demandées | e2e, CI Linux et Windows |
| 10 Documentation | lancement, compilation, sauvegarde et récupération, studios, licences | — |

## 5. Encore incomplet (non fait dans cette campagne)
- **Montage multipiste** : trois pistes de calques au-dessus de la piste principale. Ce n'est pas une timeline de NLE illimitée : les calques vidéo sont muets, ils n'ont pas de transitions propres et ne sont pas exportés vers DaVinci (OTIO).
- **Historique d'annulation** : il n'est pas conservé après fermeture. Les versions jouent ce rôle.
- **Barre de nouvelle version et fenêtre de rechargement** : testées localement et en CI, pas encore observées en ligne sur un vrai changement de version.

## Suite : aperçus légers (proxies)
Fait après le rapport initial.
- **Fabrication** : un rush de plus de 720p reçoit une copie 540p sans son. C'est une tâche de l'orchestrateur, en basse priorité.
- **Rangement** : la copie est rangée dans `proxies/`, à part des originaux, et retrouvée à la session suivante.
- **Lecture** : l'aperçu lit la copie. L'export lit toujours l'original.
- **Même image** : le rendu dessine le rush à la taille de sa zone, donc la composition est identique. Seule la netteté de l'aperçu change.
- **Suppression** : les copies se suppriment sans risque depuis Projets › Stockage.
- **Mesure** (`tests/e2e/proxy.e2e.cjs`, Chromium sans GPU) : un déplacement dans l'aperçu prend environ 400 ms sur un original 1080p WebM et 26 ms sur la copie. Cet original vient d'un enregistrement du navigateur, sans index, donc particulièrement lent à parcourir. Le gain sur un MP4 de caméra sera plus faible : **non mesuré**.

## Suite : pistes de calques
Fait avec ton accord.
- **Contenu** : trois pistes au-dessus de la piste principale, pour une case, une image ou une vidéo muette.
- **Placement** : plein écran, incrustation façon BD (bord blanc et ombre franche, sans halo), ou moitiés de l'écran.
- **Réglages** : fondu, zoom lent sans toucher au dessin, départ dans la vidéo.
- **Commandes** : réglage dans l'inspecteur, déplacement et raccourcissement à la souris dans la timeline, annulation avec Ctrl+Z.
- **Projets** : schéma 3, avec migration automatique des anciens projets.
- **Médias** : ceux des calques sont sauvegardés, emportés dans le `.forge` et jamais nettoyés.
- **Contrôle qualité** : il signale un calque sans média, avec une correction proposée, et un calque qui dépasse la fin de la vidéo.
- **Mesure** (`tests/e2e/overlays.e2e.cjs`) : sur les images du MP4 exporté, l'écart avec l'aperçu est de 0,1/255 pour la case et de 0,9/255 pour la vidéo, contre 136 et 59 sans calque. L'aperçu et l'export sont donc la même image.
- **Barre du haut** : plus aucun chevauchement de 1 024 à 1 440 px. Sous 1 200 px, elle défile de côté.

## Suite : améliorations des calques (sans export DaVinci, à ta demande)
Toutes vérifiées sur de vraies planches Watchmen.
- **Placement conseillé selon la forme de la case.** Le plein écran n'est conseillé que s'il est nettement meilleur.
- **Case trop rognée montrée entière.** En incrustation ou en calque libre, le cadre prend la forme de la case.
- **Calque libre.** On le glisse et on le redimensionne dans l'aperçu, et il peut se déplacer d'une position à une autre.
- **Entrées** : glissé, pop, volet encré.
- **Son des vidéos en calque.** Il devient un bruitage lié, qui suit le calque et disparaît avec lui.
- **Aperçu léger pour les vidéos en calque de plus de 720p.**
- **Rapport « mon PC ».** C'est un complément au banc d'essai qui existait déjà.
- **Bugs trouvés grâce aux vraies planches et corrigés** : les coordonnées des cases étaient mal lues, la bulle d'une case était rognée en moitié d'écran, et une case large flottait dans un cadre flou en incrustation.

## Suite : optimisations mesurées
| Mesure | Avant | Après |
|---|---|---|
| Mémoire du navigateur, numéro de 24 pages | 1 795 Mo | essai retiré (voir ci-dessous) |
| Relief 2.5D au premier export après rechargement (50 s de vidéo) | 29,3 s | 1,4 s |
| Ctrl+Z après rechargement | 0 étape | 13 sur 13 |
| Hauteur utile, Forge installé | environ 870 px | environ 960 px |

- **Mémoire** : un essai remplaçait le décodage des planches (`ImageBitmap`) par des images que le navigateur peut libérer, soit 1 795 → 1 640 Mo. Il a été retiré : la régression visuelle a montré des traits légèrement moins nets (19 images sur 104, écart jusqu'à 42/255 sur les contours). La qualité passe avant un gain de 9 %.
- **Relief 2.5D** : les cartes de profondeur sont gardées.
- **Encodage vidéo sans carte graphique** : 79 ms par image, alors que le dessin ne prend que 3 ms. C'est l'encodeur du navigateur. Le mode temps réel a été essayé sans aucun gain, puis retiré. Aucun processus de rendu séparé n'a été ajouté, puisque le dessin n'est pas le goulot.
- **Ajouts** : Forge installable comme application ; coupe (S) et ajustements ([ ]) au curseur ; aimantation sur tous les bords ; miniatures dans les blocs de calques ; calques proposés d'après le script.
- **Fichiers PNG du logo** (`brand-kit/logo-forge-*.png`) : ils sont défectueux, ce sont des captures d'une image cassée. Le problème existait déjà. Les icônes de l'application sont générées depuis `favicon.svg`.

## Suite : finition pro et économies d'API
- **Finition pro** (`src/engine/pro.ts`) : interrupteur du montage automatique, activé par défaut, et commande « Finition pro ». Elle ne touche que les plans automatiques que tu n'as jamais modifiés, et chaque plan dit pourquoi il a changé.
  - Impacts sur les onomatopées (BOOM, KRAK…) : la case secoue, zoome sur le mot quand le lettrage a été lu, et reçoit un son d'impact.
  - Rythme selon l'émotion : coupes sèches pour l'action, fondus lents pour l'émotion.
  - Bandeau du nom à la première fois qu'un personnage est nommé par la voix.
  - Cartons de chapitre noir et jaune au début de chaque séquence du directeur.
  - Variété : jamais trois fois le même mouvement de caméra d'affilée.
  - La musique suit l'histoire : plus forte sur les révélations et les combats, plus douce pendant les explications. Cela vaut pour l'aperçu et l'export.
  - Fin en boucle (formats verticaux) : la dernière demi-seconde fond vers la première image.
- **Couverture TikTok automatique** : le bouton « Choix auto » parcourt les cases les plus fortes et n'en garde que les **personnages détourés**, jamais une case entière.
  - Le détourage se fait avec BiRefNet, sur la carte graphique.
  - Les bulles et le lettrage lus sur la page sont effacés, et une seule silhouette est gardée.
  - Un résultat est refusé s'il reste une case : bords opaques, forme plus large que haute (un véhicule, deux personnages collés), ou trou laissé par une bulle sur le corps.
  - Si aucun personnage ne sort proprement, Forge demande de coller un PNG au lieu de poser une case.
  - Testé sur 4 pages de Watchmen avec le modèle exécuté hors navigateur : Rorschach est gardé, les 7 autres cases sont refusées.
  - **Non testé** : le détourage dans le navigateur sur ta carte graphique. Ici, sans carte graphique, le modèle manque de mémoire et les secours (Magic Touch, profondeur) sont refusés par les mêmes règles.
- **Contrôle « première seconde »** dans la revue : ouverture sur un carton, transition depuis le noir, image fixe, voix qui commence tard. Chaque point propose une correction.
- **Moins d'appels payants** :
  - une réponse déjà obtenue est réutilisée, quel que soit le fournisseur ;
  - la même demande envoyée deux fois en même temps ne part qu'une fois ;
  - une transcription déjà faite du même son n'est pas refaite ;
  - les espaces inutiles sont retirés des requêtes ;
  - le cache passe de 60 à 200 réponses ;
  - les instructions système sont mises en cache chez Anthropic.
- **Non testé** : l'économie réelle sur une vraie clé API (pas de clé ici), et le rendu de la musique variable à l'oreille.

## Suite : tournée complète de l'application
- **Tournée automatique** à la taille de ton écran (1896×870) : les 8 studios, les 15 fenêtres, les modes Découpe et Aperçu, plus un écran de 1366×700. On y cherche les erreurs, les débordements, les textes en anglais et « undefined » ou « NaN ». Résultat : rien dans l'application.
- **Défauts trouvés et corrigés** :
  - Dans « Ma chaîne », l'aperçu TikTok était étiré dans un cadre 16:9 et le titre disait « Miniature YouTube ». L'aperçu est maintenant vertical, à côté des réglages, et la fenêtre tient dans l'écran.
  - Le directeur créatif répétait son explication à chaque passage (« Introduction · … — Introduction · … »).
  - Les chapitres affichaient des noms techniques (« IMPACTS ») au lieu de vrais titres (« L'affrontement »).
  - En vertical, les cases très larges étaient de minces bandes perdues dans le fond flou. Elles sont maintenant filmées en panoramique, sur environ la moitié de leur largeur, deux fois plus grandes et sans perte de netteté.
- **Rendu réel** : montage automatique de 4 pages de Watchmen avec un script, finition pro, contrôle qualité corrigé, puis export MP4 1080×1920 à 30 i/s en H.264. Le fichier fait 38 s, est relu sans erreur et montre 3 chapitres, le bandeau « Le Comédien » et la fin en boucle.

## Suite : continuité de caméra (cases qui se suivent)
- **Plus d'effet de pompe** (zoom avant, recul sur la page, zoom avant) : les cases qui se suivent sur une même page forment un seul trajet de caméra. Seule la première case de la page peut s'ouvrir en plan large ; chaque case suivante est atteinte en glissant depuis la précédente, dans l'ordre de lecture, avec une légère dérive vers la case d'après (`withContinuity`).
- **Changement de page** : la page se tourne, avec un glissement latéral dans le sens de lecture, même en vertical.
- **Glissement sur la page** : quand les deux cases sont filmées dans la page, la caméra voyage sur la page elle-même. La petite fenêtre qui se déformait entre deux formes de case a disparu.
- **Bandeaux en vertical** : le panoramique remplace aussi le trajet automatique du directeur, avec un agrandissement jusqu'à 1,8× (le trait reste net).
- **Chapitres** : chacun est rattaché à son plan (`anchor`) et suit le plan si le minutage change. Pas de carton dans les 3 premières secondes, au moins 8 s entre deux, aucun dans les 4 dernières secondes.
- **Bug corrigé à la source** : le montage automatique recalculait les durées sans mettre à jour son empreinte. Tous les plans semblaient donc modifiés à la main : la finition pro les sautait et la mémoire de Forge apprenait de fausses corrections. Le montage terminé est maintenant la référence.

## Suite : refonte des effets (banc d'essai complet)
Un banc d'essai rend chaque mouvement de caméra, chaque transition (24) et la 2.5D sur de vraies cases de Watchmen. Chaque résultat a été regardé, puis corrigé.
- **Cases allongées** (bandeau en vertical, colonne en 16:9) : tous les mouvements choisis par le montage automatique (zoom, panoramique, fixe, lecture des bulles, exploration) les cadrent maintenant en grand et les parcourent le long de leur grand côté, avec au moins la moitié de la case visible et un agrandissement de 1,8× au plus. Il n'y a plus de mince bande dans un fond flou, ni de panoramique dans le mauvais sens. Les mouvements réglés à la main sont respectés.
- **2.5D refaite** :
  - l'effet part de l'image exacte et y revient, donc aucun saut aux coupes ni aux glissés ;
  - le décalage est réduit (1,4 % au lieu de 4,5 %) et le personnage avance à peine ;
  - les bulles et les légendes restent sur le dessin ;
  - les calques sont en pleine résolution (2400 px au lieu de 1200) ;
  - le trou derrière le personnage est reconstruit à partir du décor seul, ce qui supprime le halo sombre ;
  - l'effet est refusé quand le sujet n'est pas une silhouette nette, et sur une image qui couvre plus de 60 % de la page (souvent plusieurs cases mal séparées).
- **Transitions** :
  - « Trame BD » : points 2,3 fois plus fins ;
  - « Tracé de case » : plus de page vide, l'image arrive avec le papier ;
  - « Trou noir » : il noircit tout l'écran, donc il n'est plus choisi par le montage automatique (toujours disponible à la main).
  - Les 21 autres transitions ont été vérifiées sans défaut.
- **Tests visuels** : 4 références mises à jour (trame et tracé de case), après comparaison à l'œil.

## Suite : vidéos faceless en anglais
- **Langue de la vidéo**, réglée par projet (`project.lang`, `src/engine/lang.ts`). L'application reste en français. Les nouveaux projets prennent la langue de la chaîne, l'anglais par défaut ; les projets d'avant restent en français. La langue s'applique à :
  - la transcription (Whisper et Google) ;
  - les chapitres (« THE FIGHT », « THE REVEAL ») ;
  - l'écran de fin (« Subscribe ») ;
  - le carton de titre ;
  - le nom des épisodes ;
  - les titres de schémas (« Timeline », « Scale », « X vs Y ») ;
  - le texte de publication (« episode », « Featuring », #comicbooks) ;
  - les textes que l'IA propose pour la vidéo.
- **Compréhension du script bilingue** : rôles des phrases (accroche, preuve, exemple, conclusion…), séquences (affrontement, contexte, personnage), émotions, comparaisons, « pendant ce temps », mots vides.
- **Chaîne faceless** (réglage « Ma chaîne », activé par défaut) : le face caméra est replié dans la barre latérale et la piste « Visage » est masquée tant que le projet n'a pas de rush. Rien n'est supprimé : « Importer un rush quand même » reste à un clic.
- **Un seul bandeau par personnage** : « The Comedian » et « Comedian », ou « Dr Manhattan » et « Manhattan », sont reconnus comme la même personne.
- **Non testé** : la transcription anglaise sur une vraie voix (pas de voix enregistrée ici).

## Suite : studio voix off au prompteur
- **Studio voix off** (bouton « Enregistrer » de la barre latérale ; un clic droit garde l'enregistrement rapide sans prompteur) :
  - le script défile phrase par phrase et passe tout seul à la suivante après une vraie pause (Espace pour avancer à la main) ;
  - « Reprendre la phrase » (touche R) marque une prise ratée ; si le prompteur était déjà passé à la suite, Forge revient à la phrase précédente ;
  - un niveau de micro et l'indicateur REC restent visibles.
- **Nettoyage en parallèle** : chaque phrase terminée part en transcription (dans la langue du projet) pendant que tu continues de lire. À l'arrêt, Forge coupe :
  - les silences ;
  - les « uh/um » ;
  - les sons tenus ;
  - les débuts répétés ;
  - les prises marquées au bouton.
- **Non destructif** : la prise est enregistrée sans perte (son brut, sans le traitement du navigateur), puis posée sur la piste Voix en morceaux qui sont des fenêtres sur l'original. Chaque coupe se rattrape dans la timeline ; tout s'annule avec Ctrl+Z.
- **Sous-titres** : ils reprennent le texte exact du script, calé sur ta voix.
- **Testé de bout en bout** avec un faux micro (voix anglaise de synthèse avec un long blanc, un « uhhh » et une phrase reprise) : 25,5 s enregistrées, 9,4 s gardées en 3 morceaux, la prise ratée et le « uhhh » coupés, sous-titres exacts.
- **Non testé** : un vrai micro et ta voix (la transcription d'une voix naturelle sera meilleure que celle de la voix de synthèse du test).

## Suite : coach de voix off (ta voix uniquement, aucune voix de synthèse)
Le studio voix off se déroule en trois temps.
- **Avant d'enregistrer :**
  - **Test du micro** (5 s) : bruit de la pièce, niveau de la voix, saturation, avec un conseil concret.
  - **Script préparé pour la voix** : phrases trop longues à dire d'une traite, avec « Couper en deux » à la virgule du milieu ; noms et mots difficiles soulignés dans le prompteur.
  - **Accroche** : première phrase de plus de 3 s ou qui commence mollement (« Today… »), avec une phrase plus forte proposée et le bouton « Mettre en premier ». Le conseil figure aussi dans la revue qualité.
  - **Mon intro** et **Ma conclusion** : un clic les ajoute au projet si elles ont été gardées.
- **Pendant l'enregistrement :** le rythme s'affiche en mots par minute (anglais : 150 à 185 visés) et le prompteur avance à ta vitesse, mesurée sur les phrases déjà lues.
- **Après, l'écran de relecture :**
  - chaque phrase avec ses prises ; la meilleure est choisie (la dernière, sauf si une précédente est nettement meilleure) et chacune s'écoute ;
  - **les mots que la transcription n'a pas compris sont surlignés**, là où la prononciation accroche ;
  - **« Réenregistrer »** refait une seule phrase, qui remplace l'ancienne (les anciennes prises restent au choix ; une prise sans voix ne remplace jamais une bonne) ;
  - **les respirations sont adoucies** (volume à 30 %), pas coupées ;
  - **« Monter maintenant sur ma voix »** lance le montage (une case par phrase) et la finition pro ;
  - **« Garder comme intro / conclusion de série »** assemble les morceaux choisis en un seul fichier, gardé à part de tout projet.
- **Testé de bout en bout** avec un faux micro : la prise ratée est attribuée à la bonne phrase même quand le prompteur était déjà passé à la suivante. Une phrase a été réenregistrée et l'intro gardée (8,97 s).
- **Non testé** : un vrai micro et ta voix.

## Suite : outils de chaîne (`src/engine/channelPro.ts`, `cast.ts`, `BatchModal`)
- **Modèles de format** (palette, studio Script) : « Who is X? », « Top 5 », « Expliqué en 60 secondes », « Le moment le plus puissant ». Le squelette du script est posé dans la langue de la vidéo, avec des [CROCHETS] à remplir ; un script existant n'est jamais écrasé (le modèle s'ajoute à la fin).
- **Moments ennuyeux** (revue qualité) : image fixe de plus de 3,5 s, plan de plus de 7 s sans mouvement, blanc de plus de 1,6 s dans la voix. Chaque point propose une correction.
- **3 Shorts autonomes** depuis une vidéo longue : fenêtres de phrases sans chevauchement, chacune centrée sur une phrase forte, en projets séparés avec fin en boucle.
- **Galerie de personnages** : tu nommes un personnage sur une case et une tâche CLIP le cherche sur les autres (fenêtres carrées, pour que la forme de la case ne pèse pas). La règle a été calibrée sur de vraies mesures Watchmen : les cases sans rapport se ressemblent entre 0,84 et 0,88. Une case n'est donc retenue qu'au-dessus de 0,90 et à au moins 0,06 au-dessus de la médiane. Sur le test, aucune fausse détection. **Non mesuré** : le taux de bonnes détections (il faudrait des pages où le personnage revient souvent).
- **Source à l'écran** : « Watchmen #3 », tirée du fichier, en noir et jaune en haut à droite.
- **Usage raisonnable** (revue qualité) : page entière montrée plus de 6 s, voix sur moins de 55 % de la vidéo ou absente, plus de 30 % d'un numéro montré.
- **Scans trop petits** : pages de moins de 1500 px de large signalées. Forge n'invente jamais de détails.
- **Production en série** : coche des projets ; Forge monte ceux qui ne l'ont jamais été, vérifie, rend et range dans « exports », avec un rapport. L'écran est gardé allumé. Testé de bout en bout sur un projet.
- **Traduire un projet en anglais** : nouveau projet en anglais, montage et style gardés ; script traduit par l'IA autorisée, sinon tu colles la traduction ; prompteur ouvert. **Non testé** avec une vraie IA (aucune clé ici).

## Suite : montage inspiré de tes 4 exemples (et sans chapitres ni titres)
Analyse des 4 vidéos de référence : 63, 43, 14 et 14 coupes pour 60 à 87 s. On y voit une page pleine écran sur fond noir, sans flou ; des sous-titres gros, placés au milieu, avec des mots-clés en couleur ; et une caméra qui se promène dans la page.
- **Image pleine** (finition pro) : chaque case est filmée dans sa page, les voisines restent visibles autour, fond noir hors de la page. Plus jamais de copie floue derrière.
- **Sous-titres** plus gros (×1,3) et plus hauts (62 % de la hauteur), au-dessus des boutons de TikTok.
- **Rythme rapide** :
  - un plan fixe de plus de 3,4 s devient la case, puis un gros plan dans la même case (coupe franche) ;
  - un long trajet de caméra (plus de 4,5 s) est coupé net en plein mouvement ;
  - la durée totale ne change pas, donc la voix reste calée.
- **Pas de chapitres ni de titre d'accroche** dans les vidéos (ton choix) : désactivés par défaut, comme le carton de titre que le montage automatique posait devant une couverture nommée. Le code reste disponible en option.

## Suite : testé sur d'autres comics que Watchmen (The Ultimates 2016 #1)
- **Rythme entre cases voisines** : le montage automatique garde la liste des cases de chaque page (`page.panels`, dans l'ordre de lecture). Un plan fixe long devient 2 à 4 images d'environ 2,3 s : sa case, puis les cases suivantes de la même page. Le gros plan dans la case ne sert plus que de secours, quand il n'y a pas assez de voisines. Durée totale gardée.
- **Bandeaux de nom plus justes** : un personnage n'est reconnu que sur son nom complet, ou sur un dernier mot distinctif. « Marvel » (aussi dans « Marvel universe »), « Man », « America » ou « Panther » ne suffisent plus.
- **Revue qualité** : les coupes de rythme ne sont plus signalées comme « images qui disparaissent avant d'être comprises ». Sans voix off, la correction « allonger » ne les recolle plus.
- **Constat** : sur The Ultimates, la vidéo passe de plans de 9 à 12 s à une image toutes les 2 à 3 s, en plein écran.

## Suite : plus de bandeaux de nom
- Les bandeaux de nom des personnages (« THE COMEDIAN ») ne sont plus posés automatiquement, ni par le montage ni par la finition pro (ton choix). Ils restent possibles en option (`brand.nameTags`).

## Suite : 10 finitions (testées sur The Ultimates 2016 #1)
1. **Pages inutiles écartées.** Les images importées une à une ne passent plus toutes pour des couvertures : elles gardent leur ordre. La page de titre et crédits est maintenant reconnue et écartée. Sur une planche d'ouverture, le bloc de crédits et chaque ligne de crédits lue sont masqués par un flou fort, même quand la caméra filme la page.
2. **Coupes calées sur la voix.** Dans les respirations, sinon en fin de mot, jamais au milieu d'un mot.
3. **Sous-titres en deux tailles.**
   - Mot-clé en grand et en jaune, sinon mot fort de 5 lettres ou plus en grand blanc, le reste en petit.
   - Sans mot fort, une seule taille : jamais un « BUT » en grand.
4. **Rouge et noir sur les moments sombres** (mort, trahison, vérité) : un filtre sur l'image, qui ne modifie pas le dessin, au plus une fois toutes les 20 s, annoncé par un whoosh.
5. **Coup et flash sur les mots-chocs** (« killed », « never », « forever »…) : au plus un toutes les 6 s, avec un son d'impact.
6. **Sons** : les impacts et whooshes de synthèse existants suivent ces effets. Pas de nappe ajoutée : un fond sonore synthétique aurait fait bon marché.
7. **Ouverture sur l'image la plus forte** (1,4 s), seulement une vraie planche : jamais une couverture, une page de crédits ni une page à crédits masqués.
8. **Changer la case d'un plan** (commande) : la case suivante parmi les candidates du découpage, l'ancienne revient dans la liste.
9. **Export TikTok, Shorts et Reels en un clic**, avec les 3 kits de publication.
10. **« Marquer cette vidéo comme réussie »** : ses réglages servent de point de départ aux nouveaux projets.
- **Pas de fond noir imposé** (ton choix) : l'image pleine garde ton fond habituel.
- **Limite** : des crédits imprimés en tout petit directement sur le dessin ne sont pas toujours lus par l'OCR, donc pas masqués. Il faut alors exclure la page ou la case.

## Suite : son de la voix enregistrée et montage plus fin
**Voix enregistrée.** Mesurée sur une prise « home studio » : voix trop basse, bruit de pièce, ronflement 50 Hz et son harmonique 150 Hz.
- **Anti-ronflement** : le 50 ou le 60 Hz est cherché dans les pauses seulement (jamais dans les graves de la voix), avec un vrai niveau minimal. La fondamentale et 2 harmoniques sont coupées par des filtres étroits. Résultat : 150 Hz de -49 à -79 dB, 50 Hz de -58 à -91 dB. Aucun faux ronflement sur une prise propre.
- **Expandeur doux entre les mots**, mesuré sur l'énergie : il redescend le bruit que la compression avait remonté, sans toucher la voix (écart inférieur à 0,5 dB).
- **Niveau final** : le limiteur fait jusqu'à 6 passes, soit -14,6 LUFS au lieu de -15,1 (cible -14). Rapport voix/bruit final : 35,2 dB, contre 33,8.
- **Profil de micro** : le test du micro mesure le bruit de la pièce et règle la force du débruitage, la même pour toute la chaîne. Les nouveaux projets partent en traitement « radio » à -14 LUFS.

**Montage.**
- **Raccord de regard** : sur une coupe franche, le point d'intérêt de la case suivante arrive là où était l'œil.
- **Accélération avant une révélation** : coupes de 50 %, 30 % puis 20 % du plan, puis l'image se pose.
- **Pleines pages qui respirent** : léger recul, sans découpage, jusqu'à 6 s.
- **Musique** : elle retient son souffle (15 %) une demi-seconde avant la révélation.
- **Voisines manquantes** : quand une page n'a pas assez de cases, des gros plans sur d'autres zones de la case complètent le rythme.

**Qualité et publication.**
- **Moments faibles** à revoir un par un (commande).
- **Orthographe des sous-titres corrigée d'après le script**, hors ligne.
- **Texte de publication** avec les mots-clés que le script répète, et #marvel ou #dccomics selon le contenu.
- **Statistiques de chaque export** (une image toutes les X s, coupes par minute, part de voix), comparées aux vidéos précédentes.

**Non fait.** Le panoramique qui suit la direction de l'action dessinée : il demanderait de reconnaître le mouvement dans le dessin. La caméra suit le sens de lecture et le regard.

## Suite : passer à un autre niveau (testé sur The Ultimates 2016 #1)
Les dix propositions, plus le montage visible en direct. Tout est activé par défaut sauf mention, et rien n'a été retiré.

1. **Caméra sur les visages dessinés** (`engine/pageFaces.ts`, tâche `pages.faces`).
   - Le détecteur de visages MediaPipe (local, gratuit) lit chaque page à 4 échelles.
   - Un visage n'est gardé que s'il est vu à deux échelles ou avec plus de 85 % de confiance. L'emblème de poitrine de Captain Marvel (0,73, vu une seule fois) est écarté.
   - Les plans automatiques visent les yeux. Sur les 6 pages des Ultimates, 7 visages ont été retenus et 5 plans les visent.
2. **2.5D par personnage**. Avec une carte graphique WebGPU, le calque de premier plan est la silhouette détourée par BiRefNet ; sans carte graphique, la carte de profondeur reste utilisée. **Non testé** : pas de carte graphique ici.
3. **Bulle citée par la voix**. Quand la narration dit les mots d'une bulle de la case, la caméra va vers cette bulle. La bulle est entourée de jaune, le reste de l'image s'assombrit un peu (pas de fond noir) et les sous-titres se décalent pour ne pas la couvrir.
4. **Page puis plongée**. À l'entrée d'une nouvelle page d'histoire, on voit la planche entière pendant 1,3 s, puis la caméra plonge exactement là où le plan commence.
   - Au plus une fois toutes les 20 s.
   - Les bulles déjà lues restent visibles, sans réapparition animée.
5. **Boucles ouvertes**. La revue signale une question ou un teaser jamais refermé, et un long script sans question au début.
6. **Accroches A/B/C** (commande). Trois ouvertures sur des images fortes différentes, gardées comme versions.
7. **Vrais bruitages CC0** (`public/sfx`, auteurs dans `CREDITS.txt`) : impact, coup, souffle, explosion sourde, glissé. Ils remplacent les sons synthétiques, qui restent en secours.
8. **Musique selon l'histoire**. Les mots du script donnent l'humeur (tension, épique, énergique, calme), qui passe devant celle du profil créatif dans ta bibliothèque.
9. **Version YouTube longue 16:9** (commande). La même histoire remontée en 16:9, dans un nouveau projet.
10. **60 i/s et codec H.265 ou AV1** à l'export. La fenêtre indique quels codecs l'ordinateur sait encoder et lesquels passent par la carte graphique. H.264 reste le défaut.

**Montage en direct**. La fenêtre montre la vraie image du montage, rendue par le même moteur que l'export, pendant que chaque plan se pose avec sa raison. Une bande d'images défile, et une étape « Finition » liste les touches ajoutées.


## Outils plus rapides et finitions (12 améliorations)
Mesuré dans le conteneur de test (4 cœurs, rendu logiciel sans GPU) sur de vraies pages de The Ultimates. Ce qui n'a pas pu être mesuré ici est marqué « non testé ».

**Vitesse**
1. **Import** : les analyses (cases, texte, visages) sont gardées par signature d'image, d'un projet à l'autre (`lib/analysisCache.ts`). Six pages : 55,4 s la première fois, 0,7 s quand on les réimporte dans un nouveau projet. Sur un PC d'au moins 8 cœurs et 8 Go, deux analyses lourdes tournent en parallèle (non testé ici : 4 cœurs).
2. **Interface fluide** : les calculs longs (calques 2.5D, visages) rendent la main à l'interface entre deux étapes, et la vue en direct ne redessine plus la planche à chaque image.
3. **Export** : nouvelle qualité « Publication » (8 Mb/s en 1080p). Sur 15 s de vidéo, le fichier passe de 29,5 Mo à 15,3 Mo. Le temps d'export dépend du rendu : 82 ms par image ici, sans carte graphique. Chrome dessine déjà sur la carte graphique quand il en a une, donc il n'y a rien de plus à activer. L'accélération réelle sur ton PC : non testé.
4. **Aperçu** : pendant la lecture, le filtrage des images est allégé (environ deux fois moins de calcul mesuré ici ; l'export reste en qualité maximale). Le début du plan suivant est préparé une seconde avant la coupe.

**Qualité**
5. **Sous-titres** : ils évitent toutes les bulles et tout le texte lu à l'écran, et pas seulement la bulle mise en lumière.
6. **Bulles** : chaque bulle fait un petit « pop » quand la voix l'atteint, sans tache floue. L'ancien style, qui cache les bulles avant leur tour, reste disponible en option.
7. **Gros plans du rythme** : ils visent les visages dessinés, puis le point d'intérêt, puis les bulles. Les tiers de la case ne servent plus qu'en secours.
8. **Son sans voix** : une vidéo sans voix ni musique n'est plus remontée au volume d'une vidéo parlée. Seuls ses pics sont limités.

**Outils**
9. **Cases à la main** (Découpe) : en plus des poignées qui existaient déjà, « Fusionner ▶ » réunit une case et la suivante, en additionnant les durées pour que la suite reste calée sur la voix. « Couper » sépare une case en deux le long de la gouttière trouvée dans le dessin.
10. **Timeline** : la durée d'un plan s'aimante au début des mots de ta voix (Maj : sans aimant). Avec Alt, seule la coupe bouge et le reste de la vidéo reste calé sur la voix. Raccourcis J, K et L : relire 2 s, pause, lecture ; avec Maj, image par image.
11. **Remplacer une case** : sélectionne une case et fais glisser « ⠿ Glisser sur un plan » sur un plan de la timeline. Le plan montre la nouvelle case, et son mouvement, sa durée, sa transition et son texte restent.

**Hors ligne**
12. Réglages, « Modèles hors ligne » : téléchargement avec progression des modèles de cases et bulles, lecture du texte (PaddleOCR et Tesseract), visages, détourage, bruitages et Whisper. Ils restent en cache sur le PC (`public/sw-models.js`), qui ne garde que les fichiers des modèles, jamais ceux de l'application. Vérifié avec internet coupé : une page s'importe, ses cases sont détectées par l'IA, ses visages sont trouvés, et aucune requête ne part. La transcription Whisper hors ligne : non testé.

## 6. Fichiers importants
- **Nouveaux :**
  - `src/lib/schema.ts`
  - `src/lib/commands.ts`
  - `src/lib/studios.ts`
  - `src/components/StudioBar.tsx`
  - `tests/e2e/production.e2e.cjs`
  - `tests/{schema,studios,context,brain}.test.ts`
  - `docs/ETAT-TECHNIQUE.md`
- **Modifiés :**
  - `src/lib/projectFile.ts`, `src/lib/workspace.ts`, `src/lib/studio.ts`
  - `src/engine/brain.ts`, `src/engine/media.ts`
  - `src/ai/tasks.ts`
  - `src/store.ts`, `src/App.tsx`
  - `ProjectsModal`, `SettingsModal`, `AssistantModal`, `CommandPalette`, `TopBar`
  - `README.md`, `CLAUDE.md`, `deploy.yml`

## 7. Tests
- **Unitaires :** 217 passés, 5 ignorés. Les 5 ignorés sont les tests de services en ligne, lancés seulement à la demande.
- **Régression visuelle :** 104 images, 0 différence.
- **Bout en bout :** 9 scénarios, tous passés. Ils couvrent la production complète, la livraison, le storyboard, la médiathèque, la finition, l'orchestrateur, le studio et la mise à jour de version.
- **Build :** vérification des références passée (102 fichiers).
- **CI :** tout passe sur Linux et sur Windows, puis le site en ligne est vérifié.

## 8. Mesures
Mesurées sur le build de production, sous `/forge-studio/`.

| Mesure | Avant | Après |
|---|---|---|
| Premier chargement | 1,63 Mo | 1,05 Mo |
| Interface visible, local | 0,23 s | 0,21 s |
| Interface visible, 4G simulée | 1,84 s | 1,38 s |
| Import et analyse de 4 planches (modèle compris) | — | 11 à 13 s |
| Rendu 1080×1920 | — | environ 4 × la durée de la vidéo |
| Réouverture d'un `.forge` de 2,2 Mo | — | 0,4 s |

Le rendu a été mesuré sans GPU, dans un conteneur Linux. Il n'a pas été mesuré sur ton PC.

## 9. Compatibilité
- **Linux et Windows :** les scénarios de bout en bout passent sur Linux et sur Windows, dans Chromium sur les machines de GitHub Actions. Le scénario complet passe sur les deux. Ton PC Windows : **non testé**.
- **Firefox et Safari :** non testés de bout en bout.

## 10. Licences
Le tableau est dans [ETAT-TECHNIQUE.md](ETAT-TECHNIQUE.md#licences-vérifiées-le-27-novembre-2026).
- Les licences sont toutes permissives et npm audit ne trouve aucune vulnérabilité.
- À surveiller :
  - **Qwen2.5-3B** (IA locale) est **non commercial** ;
  - **Llama** demande une mention ;
  - pour **YOLOv13**, la licence est à revérifier avant tout usage commercial.

## 11–12. Problèmes connus et risques
- Les modèles transformers.js viennent d'un CDN au premier usage : ils sont indisponibles hors ligne tant qu'ils ne sont pas en cache.
- Le rendu logiciel est lent sans carte graphique.
- La mémoire de préférences reste dans ce navigateur. Elle ne voyage pas dans le `.forge`, et c'est volontaire.
- Un onglet resté ouvert plus de 30 jours après une publication passera par la fenêtre de rechargement.

## 13–15. Lancement, compilation, sauvegarde
Voir le [README](../README.md) : « Lancer en local », « Compiler et vérifier », « Sauvegarder et récupérer son travail ».

## 16. Préparation à la release
**Utilisable en production personnelle.** La chaîne complète, du projet vide à la vidéo exportée puis au projet rouvert, est validée automatiquement à chaque publication, sur Linux et Windows.

**Pas une release « professionnelle » complète.** Il manque la timeline multipiste libre et les proxies, et le test sur ta machine reste à faire.

## 17. Lettreur : les sous-titres deviennent du lettrage de comic
**Le constat.** Les sous-titres mot à mot en Anton, le fond flou derrière la page et l'aplat rouge des moments sombres faisaient « montage automatique ».

**Ce qui change.**
- **Encadré récitatif** (`src/engine/lettering.ts`) : la phrase entière dans une case jaune encrée, comme la narration d'un comic.
  - Les phrases sont coupées au sens : par phrase, puis à la virgule ou à la pause la plus équilibrée, jamais un mot seul.
  - Lignes équilibrées, en Comic Neue capitales.
  - Mots forts en gras italique (chiffres, mots d'intensité, noms) : au plus 2 par phrase, un nom reste entier, une liste de noms n'est pas appuyée.
  - Placement loin des bulles, des lignes de texte et des visages, dans la zone sûre de TikTok. La place reste la même d'une phrase à l'autre tant qu'elle est libre.
- **Défauts :** un nouveau projet démarre en Lettreur sur fond Papier. Un ancien projet garde le style Mot à mot (migration).
- **Rouge et noir :** deux encres imprimées (le noir reste de l'encre, le papier reste clair) au lieu d'un écran rouge uni.
- **Contrôle à la main :**
  - les mots forts se choisissent phrase par phrase, au clic ;
  - la place de l'encadré se choisit case par case. Forge déplace quand même l'encadré s'il cachait une bulle ou un visage.

**IA optionnelle** (centre de contrôle IA, Zéro coût par défaut) :
- « Mots forts par l'IA » envoie le texte des phrases. Un mot absent de la phrase est refusé. Les phrases que tu as retouchées ne sont pas envoyées.
- « Placement par l'IA » envoie une petite image par case, sans sous-titres, à une IA qui lit les images. Seules les cases sans place choisie changent.
- Sans IA autorisée, rien ne change.
- Choix des cases par Google : si Google refuse (Zéro coût, quota, réseau), le montage continue avec les associations locales et la note dit pourquoi. Avant, le montage échouait.

**Vérifié :**
- tests unitaires du lettrage et des deux tâches IA avec un fournisseur simulé ;
- 11 images rendues sur 6 pages d'Ultimates ;
- inspecteur à 1896×870.

**Non testé :** les deux tâches IA avec une vraie clé (aucune clé dans ce conteneur).

## 18. Papier imprimé, plus de répétitions, coupes sur les phrases
**Le constat.** Le fond Papier avait une texture ondulée régulière et un coin tramé décoratif : ça faisait « design IA ». Certaines cases revenaient deux fois, des crédits restaient visibles, des coupes tombaient au milieu d'une phrase.

**Ce qui change.**
- **Papier** (`src/engine/ink.ts`) : vrai grain de papier journal (bruit à trois échelles, fibres sombres), sans motif répété. Plus de coin tramé derrière les cases. Derrière une case isolée, sa propre page reste visible très pâle, comme une page imprimée sous la découpe.
- **La vue reste sur la page** : plus de bandes de papier vide quand la caméra sortait de la page.
- **Une case n'apparaît qu'une fois** : le montage remplace une case déjà utilisée par une alternative ou par la case voisine la plus proche, et le dit dans la note. Les coupes rapides n'empruntent plus une case qui a son propre plan.
- **Crédits masqués** : les lignes sûres (© avec au moins 3 mots, « NOM & NOM », « RÔLE : NOM ») et les lignes courtes en capitales qui les touchent. Jamais sur une couverture.
- **Coupes sur les phrases** (Lettreur) : une coupe à moins de 0,3 s du début d'une phrase s'y aligne. Aucun plan ne descend sous 0,8 s.
- **Relire phrase par phrase** : l'image finale de chaque phrase, les mots forts au clic, la place de l'encadré. Entrée valide et passe à la suivante.
- **Respirations** : après une phrase forte en fin de phrase, Forge propose une pause de 0,45 s (au moins 6 s d'écart). La voix, les sons, les sous-titres et les effets se décalent ; la musique continue. Rien n'est appliqué sans ton clic.
- **Fin en boucle** : la revue prévient si la dernière image n'est pas celle du début et propose de finir dessus.
- **« Ma DA »** passe aussi en Lettreur et remplace un fond flou ou uni par le papier.

**Vérifié :** tests unitaires (respirations, coupes sur les phrases, pas de répétition, crédits, vue sur la page) ; rendus sur Ultimates et New Avengers ; revue phrase par phrase à 1896×870.

**Reste :** 7 coupes sur 10 tombent sur une phrase dans le projet Ultimates (l'accroche et une coupe trop éloignée restent). Sur New Avengers, deux plans d'une même page se ressemblent parfois.

**Non testé :** les respirations dans l'interface sur une vraie voix (le projet de test n'a pas de piste voix).

## 19. Sous-titres « Simple » par défaut
**Le constat.** L'encadré jaune du Lettreur ne plaît pas : il faut des sous-titres simples et efficaces.

**Ce qui change** (`src/engine/simpleSubs.ts`) :
- deux à cinq mots à la fois, coupés à la virgule ou à la pause, jamais au milieu d'un nom ;
- texte blanc en gras, cerné de noir, lisible sur n'importe quelle case ;
- le mot prononcé passe en couleur d'accent (jaune avec « Ma DA »), désactivable ;
- toujours à la même hauteur, sauf pour ne pas cacher une bulle éclairée ;
- pas d'encadré, pas de rebond, juste une entrée courte en fondu.

**Où :** nouveau bouton « Simple » dans Sous-titres auto, choisi par défaut pour les nouveaux projets et par « Ma DA ». Le Lettreur et le Mot à mot restent disponibles. Un projet existant garde son style. Les coupes sur les phrases et les respirations marchent aussi en Simple.

**Vérifié :** tests unitaires (aucun mot changé, morceaux de 2 à 5 mots, pas de trou entre deux morceaux) ; 11 images rendues sur Ultimates.

## 20. Du script de l'Encyclopédie au micro
**Ce qui change.**
- Un script reçu de l'Encyclopédie Comics ouvre directement le **Studio voix off**, script dans le prompteur : un clic sur « Démarrer » et tu enregistres.
- **Choix du micro** dans le Studio voix off, retenu sur cet ordinateur (`src/lib/mic.ts`). Le test du micro, le prompteur et l'enregistrement rapide utilisent tous ce micro. S'il est débranché, Forge prend le micro par défaut et le dit.
- Si un script arrive alors que le prompteur est déjà ouvert, il remplace celui affiché (avant le début de l'enregistrement seulement).

**Vérifié :** `tests/e2e/prompter.e2e.cjs` (une fausse page Studio envoie le script ; prompteur ouvert avec le texte, micros proposés, choix retenu après rechargement, enregistrement sur le micro choisi), avec des micros simulés par Chromium.

**Non testé :** avec ton vrai micro et la vraie Encyclopédie (ni l'un ni l'autre dans ce conteneur).

## 21. Voix radio avec un micro-cravate (DJI Mic 2)
**Le constat.** Un micro-cravate est posé sur la poitrine, sous la bouche. Il entend la résonance de la poitrine (son « en boîte » vers 400–800 Hz) et perd la présence et le corps d'un micro de radio placé devant la bouche.

**Ce qui change.**
- **Égalisation cravate** dans la chaîne radio (`voicepro.toneEq`), mesurée sur des sinus : −2,4 dB à 400 Hz, −3 dB à 800 Hz, +4 dB à 4,5 kHz, +2,4 à +3 dB d'air, et +1,6 dB de corps à 120 Hz de plus que le réglage studio. Le reste de la chaîne est inchangé : coupe des graves parasites, dé-esseur, nivellement, compression 3:1, plafond à −1 dBFS, puis −14 LUFS à l'export.
- **Reconnaissance du micro par son nom** (DJI Mic, RØDE Wireless, Hollyland Lark, Saramonic, Boya Link…) dès que tu le choisis ou que tu enregistres. Le réglage passe en « Micro-cravate » ; tu peux le changer à l'export (Voix → Radio).
- **Conseils de pose** affichés dans le Studio voix off.
- L'enregistrement demande le micro en 48 kHz, sans traitement du navigateur : Forge nettoie lui-même.

**Vérifié :** tests unitaires (courbe d'égalisation, reconnaissance des noms, aucun dépassement de −1 dBFS en cravate).

**Non testé :** sur une vraie prise au DJI Mic 2 (aucun micro dans ce conteneur). Les valeurs sont des corrections classiques de micro-cravate ; une prise réelle permettra de les ajuster à ta voix.

## 22. Prêt pour TikTok et Instagram, en français comme en anglais
**Ce qui change.**
- **La langue suit le script.** Un script de l'Encyclopédie prend la langue qu'elle indique, sinon celle détectée dans le texte (`lang.detectLang`, par les petits mots les plus courants). Un script collé dans le prompteur dans l'autre langue fait basculer la vidéo, avec un message. La transcription, les sous-titres et le texte de publication suivent cette langue. Rien ne change quand le texte est trop court ou trop mélangé pour décider.
- **Durée estimée dans le prompteur**, à ton rythme mesuré (sinon 165 mots/min en français, 155 en anglais). Au-delà de 90 s : conseil de couper ou de faire deux parties. TikTok et Reels tiennent mieux entre 45 et 75 s.
- **Sous-titres Simple dans la zone sûre des deux réseaux** : en vertical, le texte reste dans les 74 % du milieu (loin des boutons à droite) et ne descend jamais sous 74 % de la hauteur, là où TikTok et Instagram affichent la description et le nom du compte.
- **Coupes françaises** : un morceau ne finit plus sur « de », « ne », « que », « a », « ont », « quelque »… et peut aller jusqu'à 7 mots plutôt que de couper mal. Les phrases ne sont plus coupées par le découpage du Lettreur.
- **Respirations** : les tournants français (« mais », « puis », « alors », « pourtant »…) comptent comme les anglais.

**Déjà là** : première image = la case la plus forte (cold open), fin en boucle, texte de publication par réseau avec ses limites de hashtags et les sources de l'Encyclopédie, volume à −14 LUFS.

**Vérifié :** tests unitaires (langue, coupes françaises), `prompter.e2e.cjs` (langue anglaise reconnue, durée affichée), images rendues en français sur Ultimates avec les repères de zone sûre.

## 23. Prêt à publier
**Le constat.** Du prompteur à la publication, il fallait enchaîner à la main : montage, finition, contrôles, export, textes. Et pour une chaîne en français et en anglais, refaire tout le montage dans l'autre langue.

**Ce qui change.**
- **Fenêtre « Prêt à publier »** (bouton « Publier » en haut, ou Ctrl+K). Elle s'ouvre aussi toute seule après « Monter sur ma voix » dans le Studio voix off.
  - Contrôles avec leur correction (`engine/readiness`) : voix, montage, durée, langue du script, sous-titres, première seconde, voix radio, puis les remarques de la revue, repliées.
  - **Export TikTok + Reels** (Shorts en option) : la vidéo et les textes de publication de chaque réseau, dans « exports ».
  - **Texte de publication** par réseau, à copier en un clic.
- **Accroches à tester** : deux copies qui s'ouvrent sur une autre case forte (accroche B et C), enregistrées dans tes projets.
- **Deux parties** (`engine/parts`) pour une vidéo de plus de 90 s : coupure en fin de phrase près du milieu, juste avant un retournement (« But… », « Mais… ») ou après une question. Voix, musique (avec fondu), sous-titres, effets et script répartis sans trou ni doublon. « Partie 1/2 » dans le titre et une phrase « la partie 2 est sur mon profil », jamais à l'écran. Le projet complet reste intact.
- **Même vidéo dans l'autre langue** (`engine/twin`) : tu colles le script traduit, Forge crée la copie avec les mêmes images phrase par phrase (dans l'ordre de l'histoire si le nombre de phrases diffère), sans la voix ni les textes de l'original, et ouvre le prompteur. Forge ne traduit rien lui-même.
- **Voix réglée sur ta voix** (`engine/voiceMatch`) : après une prise de 20 s ou plus, le ton de ta voix est mesuré octave par octave sur les seuls passages parlés, puis rapproché d'une voix radio (60 % de l'écart, ±3 dB au plus). Le réglage est gardé pour la chaîne et appliqué aux prises suivantes. Bouton « Mesurer ma voix » dans les contrôles.

**Vérifié :**
- tests unitaires : coupure, répartition sans perte, texte de publication, correction de voix mesurée sur des signaux de synthèse (prise terne, prise « en boîte »), images reprises phrase par phrase, contrôles ;
- `tests/e2e/publish.e2e.cjs` : contrôles, texte Reels, accroches, deux parties, version française et prompteur ;
- fenêtre et barre du haut à 1896×870.

**Non testé :**
- l'export réel depuis cette fenêtre : elle appelle la livraison déjà testée par `delivery.e2e` ;
- la mesure de voix sur ta vraie voix au DJI Mic 2 ;
- les accroches sur de vraies planches : le projet de test n'a pas d'autre case forte. La fonction des variantes est couverte par ses tests unitaires.

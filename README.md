<p align="center"><img src="docs/forge-mark.svg" width="72" alt="Forge"></p>

<h1 align="center">FORGE</h1>
<p align="center"><b>Comic Motion Studio</b> — tes planches de comics en vidéos rythmées pour TikTok, Shorts et YouTube.</p>

---

Forge est une application web de montage pour les vidéos qui expliquent des comics, en face caméra ou en voix off. Tu importes ton rush et tes planches. Forge coupe les silences, les « euh » et les reprises, alterne ton visage avec les cases, ajoute les zooms et les sous-titres, puis exporte un MP4 prêt pour TikTok, Shorts et YouTube. Tout tourne dans le navigateur : tes fichiers ne quittent pas ton ordinateur, sauf si tu actives Google AI.

> Documentation technique (architecture, extension, tests, performance, licences) : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 1. Dérushage du face caméra (onglet Rush)

| Ce qui est coupé | Comment |
|---|---|
| Silences et respirations | Mesure du bruit de la pièce, seuil réglable, marge autour de la voix, coupe calée au creux du son (pas de clic) |
| Hésitations (« euuuh », « mmmh ») | Détectées au son, sans transcription : son tenu, stable, sans consonne, isolé par des pauses |
| « Euh » de la transcription | Repérés dans le texte puis localisés précisément dans le son |
| Reprises et faux départs | « Alors Batman il… Alors Batman il a décidé » : la première prise est retirée |

Tout est révisable : liste des coupes avec écoute, waveform zoomable (glisser = couper), transcription cliquable au mot près (clic = couper/garder, Maj+clic = plage). Les cas douteux sont proposés « à vérifier » au lieu d’être coupés d’office.

Transcription au choix : **sur ton ordinateur** (Cohere Transcribe, ou Whisper sur une petite machine : gratuit, hors ligne après le premier téléchargement) ou **Google Gemini** (verbatim, garde les « euh »).

## 2. Montage automatique (touche A)

Le rush coupé sert de colonne vertébrale. Les cases se posent dessus en blocs qui commencent et finissent sur les coupes et les fins de phrase, ce qui masque aussi les sauts d’image.

- **Explication** : cases plein écran, page entière avec projecteur, visage en ouverture et en relance (format « comics expliqués », idéal en 16:9).
- **Énergique** : visage très présent, écrans partagés, bulle visage, multi-cases, zooms de coupe marqués (idéal en 9:16).
- Sans face caméra : **Dynamique**, **Cinématique**, **Manga** (calage sur le beat de la musique ou sur la voix off).

**Mises en page** : plein écran · écran partagé visage + case · bulle visage sur la case · multi-cases (2 à 4 ensemble) · page entière avec la case mise en lumière.

**Zooms** : à chaque coupe, alternance de cadrages (100 % / +16 % / +7 %) centrés sur ton visage (clique sur ton visage une fois pour le régler), plus une poussée lente sur les prises longues.

**Trois versions** : *Montage auto → Trois versions* montre le même récit calme, nerveux et spectaculaire. Tu gardes le meilleur passage de chacune ; Forge retient tes goûts. Le montage s'adapte aussi au sujet (récit, explication, théorie, portrait), à changer dans *Style*.

**Les outils utilisés tout seuls** (montage direct) : quand la voix décrit ce qu'aucune case ne montre (deux mondes qui se percutent, un monde qui explose et qui était « un autre », « sept planètes », un trajet entre deux vraies villes, un duel, un classement), Forge pose le schéma sur les mots mêmes, une fois toutes les 40 secondes au plus. Le choc tombe sur le mot dit. Tout ce que Forge dessine lui-même est filmé : planètes, carte du monde vue du ciel, impact et matière en feu, piliers de pierre, barres de métal, fond des titres. Les cases, elles, restent les vrais dessins de l'auteur. Les petites pages restent dans le montage et sont agrandies ×2 en arrière-plan. À la fin, Forge relit son montage : une case muette trop courte prend le temps d'être lue à sa voisine, les pages trop sombres ou trop ternes sont accordées aux autres, et les défauts sans ambiguïté sont corrigés. Un message dit ce qui a servi, et les coupes calées sur la voix ne bougent pas.

**Habillage** : sous-titres « Vivant » (le mot fort en grand, une arrivée qui suit le ton de la phrase, une place choisie pour ne cacher ni bulle ni visage repéré) ou mot à mot synchronisés sur ta voix (6 styles), nom à l’écran (« Bruce Wayne »), accroche d’ouverture posée sur ton visage, fond trame comics, barre de progression, couleur d’accent, signature @compte.

## 3. Forge apprend de toi

Chaque correction d’une décision automatique (durée d’un plan, mise en page, mouvement, intensité, coupe rétablie ou ajoutée, case retirée) ajuste les préférences de Forge. Le montage suivant en tient compte. Ce qu’il a appris est affiché dans les Réglages, avec une remise à zéro. Les données restent dans le navigateur.

## 4. Google AI (optionnel)

Dans Réglages, colle une clé Gemini (gratuite sur aistudio.google.com). Forge peut alors :
- transcrire le rush mot à mot en gardant les hésitations ;
- placer chaque case sur la phrase qu’elle illustre (analyse des images + du script) ;
- proposer des accroches.

La clé est stockée dans ce navigateur et les appels partent directement vers Google.

### Monter avec Claude (ton abonnement, sans clé)

*Outils → Monter avec Claude.* L’app Claude de ton PC pilote Forge : elle regarde tes pages, choisit la case de chaque phrase, lance le montage, regarde le résultat plan par plan et corrige.

1. Télécharge l’extension (`forge-claude.mcpb`) et double-clique dessus : l’app Claude s’ouvre, « Installer ».
2. Dans Forge, « Relier ». Si le navigateur demande l’accès à cet ordinateur, accepte.
3. Dépose ta voix et tes pages, puis écris à Claude : « Monte ma vidéo dans Forge ».

Tout se fait dans ton Forge ouvert et s’annule avec Ctrl+Z ; ce que tu corriges à la main passe toujours avant le choix de Claude. Les pages et le texte que Claude regarde lui sont envoyés, comme une image que tu lui donnes. Rien n’est demandé tant que tu n’as pas relié. Il faut l’app Claude (pas le site ni le téléphone).

## 5. Import de comics : PDF, CBZ, CBR, images

Glisse un ou plusieurs **PDF**, **CBZ/ZIP**, **CBR/RAR**, CB7, CBT ou images (lus dans ton navigateur, rien n'est envoyé). Chaque page est rendue en haute définition, puis découpée :

- **Doubles pages** : coupées en deux, lecture dans l’ordre (BD ou manga).
- **Contrôles** : petites zones, cases imbriquées, couverture insuffisante, marge non uniforme ou gouttières « sales ».
- **Si la détection n’est pas fiable** (art sans gouttières, peinture, couverture, page texte), la page est animée **par zones** dans l’ordre de lecture avec un projecteur. Une page est donc toujours animée, jamais sautée ni mal découpée.
- **Pleine page** (splash) : recul et secousse d’impact.
- Un clic sur l’œil d’une page l’**exclut** du montage (pub, crédits…).
- **Webtoons et manhwas** : rien à régler. Les tranches (coupées n’importe où, souvent en plein dessin) sont remises bout à bout, puis la bande est recoupée là où rien n’est dessiné. Chaque dessin devient une case, avec les bulles qui flottent à côté. Au montage, la bande défile avec ta voix : la case suivante monte d’en dessous, une case haute se parcourt de haut en bas.

### Comment la découpe fonctionne

1. **Gouttières remplies depuis les bords** (blanches, noires ou couleur du bord, la meilleure est retenue). Les bulles enfermées dans une case n’y sont jamais rattachées.
2. **Chaque bloc restant forme une case**, puis vient un nettoyage repris de Kumiko (njean42/kumiko) : fragments proches regroupés, petites zones retirées, chevauchements corrigés, cases étendues jusqu’à la gouttière voisine.
3. **Contrôle par consensus** : un second détecteur indépendant (découpe XY) doit trouver les mêmes cases. Sinon la page est animée **bande par bande** (ses vraies rangées), jamais n’importe comment.
4. **Option IA Google** : bouton « IA Google » dans Découpe, ou case à cocher dans le montage auto pour recouper les pages incertaines avec Gemini.

Testé sur deux numéros complets de *Before Watchmen: Dr. Manhattan* (55 pages) : import en 8 s, montage auto sans erreur.

### Reconnaissance des pages

Chaque page est classée, comme dans les serveurs de comics (Komga, Kavita) et le standard ComicInfo.xml des CBZ (lu quand il est présent) :

| Type | Comment il est reconnu | Au montage |
|---|---|---|
| Couverture | première page du fichier, une illustration | ouvre le numéro, recul lent, nom du numéro (« #3 ») si plusieurs numéros |
| Couverture variante | suit la couverture ou fin du numéro | exclue (réactivable) |
| Planche | cases ou bandes détectées | découpée et animée case par case |
| Pleine page | une seule image dans l’histoire | recul et impact |
| Double page | environ deux fois la largeur d’une page du numéro | traversée en panoramique |
| Texte / crédits | lignes de texte régulières sur fond uni | exclue |
| Publicité | format différent du reste du numéro (pages de sites de scans) | exclue |
| Page vide | image unie | exclue |

Le type se change d’un clic dans la liste des planches, et **Classer avec Google** fait vérifier toutes les pages par Gemini (une requête pour 40 pages).

## 6. Effets face caméra

Ton visage est détouré en local (Google MediaPipe). À placer à la tête de lecture ou ajoutés par le montage auto :

- **Texte derrière moi** : un grand titre posé entre le décor et toi (l’accroche du montage auto l’utilise).
- **Case derrière moi** : une case remplace ton décor (le style Énergique s’en sert pour annoncer la suite).
- **Fond flou**, **fond trame comics**, **mot choc** (texte d’impact devant).
- **Étalonnage** (Naturel, Cinéma, Chaud, Punchy, Noir), **vignette**, **grain**.

## 7. Schémas avec tes cases

Bouton **Schéma** : frise chronologique, réseau de personnages (liens nommés), duel « VS », classement (compte à rebours). Les cartes utilisent tes cases (aucune image générée) et s’animent une à une.

**Tableau d’enquête** (clic droit → Ajouter → Schéma, ou composition « Tableau » d’un réseau) : tes cases sont épinglées sur un grand mur, la caméra suit le fil rouge de l’une à l’autre, puis recule et montre tous les liens. Chaque case peut recevoir un **tampon** (MORT, TRAÎTRE…) qui claque et s’entend. « Sur la voix » cale chaque case et chaque tampon sur le mot que tu dis. Fait pour expliquer (qui est lié à qui, une chronologie, un dossier) ; pour raconter un numéro, le glissement de case en case reste le montage par défaut, et Forge ne pose jamais ce tableau tout seul. Idée de mise en scène : [cinematic-skill](https://github.com/Moh4696/cinematic-skill) (MIT), code écrit pour Forge.

## 8. Contrôle anti-erreurs

Après chaque montage auto et avant chaque export, Forge vérifie et répare le projet : pages manquantes, durées invalides, cases hors page, chevauchements, audio au-delà de sa source, sous-titres vides.

## 9. Qualité du rendu

- **Zooms intelligents** : chaque case reçoit un point d’intérêt (zone la plus détaillée, bulles exclues) ; les zooms y vont au lieu du centre.
- **Lecture guidée** des pages incertaines : cadrage serré qui longe chaque bande, texte lisible même en 9:16 ; bandeaux de sites de scans écartés.
- **12 transitions** : cut, glissé caméra, fondu, poussée, whip, zoom, flash, coupe BD diagonale, iris, glitch, passage au noir, fondu flou ; chaque style varie ses transitions.
- **Secousse en ressort** (position + rotation, sans bords visibles), **lignes de vitesse** manga sur les impacts, **caméra à l’épaule** réglable.
- **Flou de mouvement** à l’export (4 sous-images, obturateur 180°) sur les mouvements rapides.
- **Bruitages automatiques synthétisés** : souffle sur les transitions, impact sur les pleines pages et les mots chocs, volume réglable, toujours sous la voix.
- **Des sons propres à chaque vidéo** : 35 bruitages enregistrés, dont trois au plus par type dans une même vidéo, jamais le même deux fois de suite. Si la voix dit « tonnerre », « armée » ou « s’effondre » au moment d’un choc, le son suit le mot. Aucun bruitage n’est ajouté, et rien ne s’entend juste avant une phrase. *Bruitage* propose aussi onze sons à poser au curseur (page qui tourne, tambour, montée de tension…). Sons : [SFX Kit](https://github.com/wyzowl/sfx-kit) de Wyzowl et OpenGameArt, tous CC0.
- **Durée respectée** : si trop de cases pour la durée demandée, Forge en choisit une sélection (couvertures et pleines pages gardées).

## 10. Précision

- **Visage détecté et suivi automatiquement** (Google MediaPipe, local) : recadrage 9:16, zooms de coupe centrés sur les yeux, zoom limité pour que le visage ne dépasse jamais ~45 % de la largeur. Le clic manuel reste possible.
- **Jamais de fond noir** : partout où l’image ne remplit pas le cadre, la page de comics floutée apparaît derrière.
- **Valeurs au clavier** : clic sur une valeur pour la taper (↑/↓ pour ajuster, Maj ×10) ; durées à l’image près (1/30 s), timeline aimantée à l’image.
- **Découpe au pixel** : flèches = 1 px (Maj 10 px), Alt+flèches = taille, aimantation sur les bords des autres cases et de la page (Alt pour désactiver), coordonnées affichées.
- **Chapitres YouTube** copiés en un clic depuis l’export (couvertures, schémas, cartons).

## 11. Confort

- **Palette de commandes** (Ctrl+K) : toutes les actions au clavier (importer, montage auto, effets, schémas, formats, onglets…).
- **Styles visuels en un clic** : Naturel, Cinéma, Pop TikTok, Noir comics, Papier rétro.
- **Appliquer à tous** : même transition ou même mouvement de caméra sur tous les plans.
- **Aperçu** plein écran et en boucle ; heure exacte au survol de la timeline.
- **Voir sur mon téléphone** (menu Fichier, ou clic droit sur l’aperçu) : scanne le code avec l’appareil photo, la vidéo joue sur ton téléphone avec les boutons de TikTok ou de Shorts posés dessus. Tu vois ce qu’ils cachent, sur le vrai écran. Mets la vidéo en pause pour changer d’application ou tout enlever. Tu retouches et tu rouvres le code : la nouvelle version arrive toute seule sur le même téléphone. La vidéo passe directement de l’ordinateur au téléphone, elle n’est jamais mise en ligne ; le même Wi-Fi des deux côtés est conseillé.
- **Effets en plus** : brûlure de pellicule (transition), aberration chromatique sur les impacts, texture papier BD, sous-titres « glissé ».

## 12. Montage qui suit ta narration

Donne ta voix (rush ou voix off transcrite) ou colle ton script, et tes PDF : Forge choisit pour chaque phrase la case qui l’illustre, et ne montre que les passages utiles.

1. **Lire les comics** (barre de gauche) :
   - *Bulles (local)* : OCR des bulles sur ton ordinateur (Tesseract, anglais + français), gratuit ;
   - *Google* : Gemini résume chaque page et décrit chaque case (personnages, action, dialogues) ; les pages incertaines reçoivent ses cases.
2. **Montage auto → « Suivre la narration »** :
   - *Local* : noms propres, nombres et mots communs, puis un alignement qui suit l’ordre de lecture (Viterbi) ;
   - *Google* : compréhension du sens (théories, cosmologie, résumés, narration française sur comics anglais) et schémas proposés (frise, réseau, duel, classement).
3. Le nom d’un personnage s’affiche à sa première mention ; sur un face caméra, une phrase incertaine montre ton visage plutôt qu’une mauvaise case.
4. **À vérifier** : les placements peu sûrs sont listés (inspecteur du projet, point rouge dans la timeline). Pour chacun : la phrase, la confiance, des cases alternatives en un clic, « C’est la bonne », ou n’importe quelle autre case.

Sans voix transcrite, le script donne des durées estimées (~155 mots/minute) et sert de sous-titres. Une voix off se transcrit depuis son inspecteur (local ou Google).

## 13. Compréhension locale (sans Google)

Forge lit et comprend les comics tout seul ; Google n’est qu’un bonus.

- **Lecture des bulles** : les bulles et récitatifs sont repérés (zones claires contenant du lettrage), agrandis puis lus un par un (Tesseract, anglais + français). Les pages sans bulles sont lues en entier.
- **Compréhension du sens** : un modèle multilingue (paraphrase-multilingual-MiniLM, ~118 Mo, une seule fois) tourne dans le navigateur. Une phrase en français et une bulle en anglais qui disent la même chose sont rapprochées, puis l’alignement suit l’ordre de lecture.
- **Lexique des noms** : personnages tirés des cases, du script, des mots récurrents et de la recherche. Il sert à étiqueter les cases avec leurs personnages et à **corriger les noms mal transcrits** (comparaison phonétique : « Laury » → « Laurie », « Ostermann » → « Osterman »).
- **Recherche Google en arrière-plan** (optionnelle) : identifie le numéro, les personnages et leurs autres noms (identité civile, surnoms), le résumé et des faits clés, avec sources. Ces infos enrichissent le lexique, les étiquettes et l’association par Google.

## 14. Motion comic 2.5D

- **Relief** : un modèle de profondeur local (Depth Anything V2 small, Apache-2.0, ~27 Mo) sépare le personnage du décor ; le trou laissé dans le décor est comblé par un flou des alentours. Pendant le mouvement de caméra, le décor glisse peu, le personnage glisse plus et avance légèrement : effet « motion comic ». Calculé en arrière-plan après le montage auto, à la volée dans l’aperçu, et toujours avant l’export.
- **Relief dans la page** : pendant que la caméra se déplace dans la page, le personnage se détache du décor et le fond peut devenir doux. Inspecteur du plan > Trajectoire de caméra : active, dose, ou « Montrer le personnage » en l'encadrant.
- **Mise en scène écrite** (Finitions > Style > « Écrire la mise en scène », ou la palette de commandes) : une ligne par moment, par exemple `« une planète géante » : silence, puis révèle lentement, en profondeur. La musique repart d'un coup.` Forge montre ce qu'il a compris avant d'appliquer.
- **Musique posée sur l'histoire** : après un silence, le morceau repart sur une mesure qui monte vraiment, au moment fort.
- **Bulles qui apparaissent une à une** dans l’ordre de lecture (pop), à partir du repérage des bulles.

## 15. Montage calé sur la voix

Les temps forts de ta voix (mot appuyé, montée d’énergie) sont repérés sur le rush et les voix off ; l’image fait un léger zoom d’accent à ces instants, sur les cases comme sur ton visage.

## 16. Ma chaîne

Bouton couronne (ou Ctrl+K → « Ma chaîne ») :
- **Montage simple** : pour raconter une histoire, « Case par case » alterne tout seul une case encadrée sur ton fond et une case qui remplit l'écran, que la caméra traverse. Rien n'est posé sur le dessin. La case se voit entière, ou presque quand elle est très longue : la caméra la parcourt au lieu de serrer un personnage, sans jamais partir d'un mur de bulles ni perdre ce dont parle la phrase. Une case haute est montrée entière, les mots dessous. Les sous-titres changent avec la case et ne collent jamais deux phrases. Une case ne passe en plein écran que si l'essentiel du dessin y tient et si aucune bulle n'y est coupée des deux côtés. Ta voix et la musique, rien d'autre : les bruitages et les ambiances sont éteints tant que tu ne les coches pas (réglages du projet), et les grands moments font bouger le dessin sans éclats de lumière (Finitions → Style → « Grands moments » → « Avec lumière » pour les avoir). La vidéo s'ouvre en grand, dès la première image : quand un personnage dit tes premiers mots, sa page entière remplit l'écran et la caméra plonge sur la case où il le dit ; sinon, la plus grande planche du numéro, jamais celle de la fin tant qu'il y en a une autre. Le coup tombe dans le premier silence de ta voix, pour ne couvrir aucun mot (Finitions → « Ouverture » pour changer). Les coups et les grands dessins passent en plein écran, une case déjà à l'écran s'ouvre d'un coup, et si les mots cachaient une bulle ou un visage, la caméra se pose ou la case reste encadrée. Finitions → Style → « Effets » : « Simple » ou « Tous les effets » (tout ce qui suit). Les théories et les comparaisons gardent les effets.
- **Vidéo YouTube en 16:9** : passe le projet en 16:9 avant le montage direct et tu obtiens le même « Case par case », chaque case cadrée pour un écran large. Quand Forge a fini d'agrandir tes petites pages, d'autres cases passent en plein écran toutes seules (il te dit combien).
- **Mélange des styles** : la case seule reste la règle, et de temps en temps l'histoire demande autre chose, toujours avec tes vraies cases. Une question et sa réponse se font face, des arrivées rapides s'empilent, une bande se pose sur un regard, le visage sort d'une case large, un grand dessin remplit l'écran, et à un changement de lieu ou de jour on voit le mur des cases déjà racontées. Avec « Tous les effets », « Case par case » le fait tout seul ; sur un montage déjà fait, la commande « Mélanger les styles de cases ». Clic droit sur un plan → « Style de la case » pour choisir ou revenir à la case seule.
- **Moments forts** : avec « Tous les effets », deux ou trois instants par minute sortent de l'ordinaire, choisis par l'histoire et jamais deux de suite. Le héros sort de sa case, la case vole en éclats ou tombe de tout son poids, la page se tourne en 3D, le numéro s'ouvre et on plonge dans la page, le bruit dessiné jaillit, le mot fort se pose derrière le héros ou dans la scène, un titre se remplit du dessin, une case calme se creuse en relief. Autour : bord brisé, tremblé ou doux, pluie, neige ou braises, encre qui gicle, caméra qui part d'un coup sur le mot fort. Avant un choc, tout s'arrête, le son aussi. Clic droit sur un plan → « Moment fort » ou « Ambiance de la case » ; quantité dans Finitions → Style → « Moments forts ».
- **Le son des moments** : musique étouffée, dernier mot qui résonne, batterie qui s'arrête puis revient sur la case forte.
- **Images fortes** : le héros en ombre, puis la lumière quand son nom est dit ; la caméra plonge dans son œil et ressort dans la case suivante ; la case se déchire et la suivante est derrière ; un visage devient un autre à la même place ; les personnages se lèvent d'un livre ouvert ; une lampe torche suit ce que tu racontes ; la couleur part du héros ; tous les numéros sont alignés, puis on plonge dans le suivant ; sous la pluie, la case se reflète par terre. Même menu : clic droit → « Moment fort » ou « Ambiance de la case ».
- **La case prend vie** : les cheveux et la cape flottent, le personnage respire, le décor glisse derrière lui, la lumière traverse la case. Les yeux peuvent s'allumer sur le mot qui le demande, et une lumière peut monter avec l'ombre de celui qui arrive, puis éclater sur sa case. Le dessin est découpé et éclairé, jamais redessiné : seul ce qui était caché derrière est complété. Forge en met quelques-unes par vidéo (plan calme, grand visage) ; pour les tiennes, clic droit sur une case → « Donner vie à cette case », puis « Case vivante ». Une cape ou une écharpe se montre d'un clic sur l'image. La première fois, il faut quelques secondes par case ; ensuite elle est gardée.
- **Ce que le dessinateur a dessiné bouge aussi** : le feu, la fumée et l'eau, les éclairs (ils éclairent les visages ; un soleil, une bulle ou un bouclier restent calmes), les paupières, la bouche quand tu lis la bulle du personnage. Les personnages du fond ont chacun leur profondeur. Clic droit sur la case → « Toucher ce qui bouge » pour montrer un poing qui part vers l'écran ou un vaisseau qui traverse, et pour poser une alarme rouge ou un néon qui vacille. Sur une page entière, chaque case s'éveille quand la caméra arrive.
- **La fin rejoint le début** : la vidéo tourne en boucle sur TikTok. Et quand ta voix reparle d'un moment, sa case revient une seconde.
- **Deux montages côte à côte** : Ctrl+K → « Deux montages de ce passage », tu regardes et tu gardes le tien.
- **Noms des héros**, seulement si tu le demandes : le nom s'affiche une fois, à la première apparition. **Résumé de l'épisode précédent** : dix secondes au début, avec sa vraie voix et ses vraies cases. **Ouverture « La couverture »** : le vrai titre se décolle et passe devant l'objectif.
- **Pas deux fois la même case** : Forge retient les cases de tes vidéos exportées et en prend d'autres.
- **Voix des personnages** (éteint par défaut) : quand tu lis une bulle, le personnage peut avoir sa voix, sept au choix. Un coup dessiné à gauche s'entend à gauche ; l'ambiance d'un lieu continue tant que l'histoire y reste ; un passage lu sur une seule note est signalé.
- **Plusieurs cases à la fois** : les dominos, le couloir de cases, « Pendant ce temps » (l'écran coupé en biais), « Qui gagne ? » (trois secondes pour voter en commentaire) et la mosaïque finale, où toutes les cases de la vidéo forment la couverture. Clic droit → « Style de la case ».
- **« Tu l'as vu ? »** : sur un détail entouré à la main, l'image s'arrête deux secondes, puis une loupe le montre. La pause se pose dans un vrai silence de ta voix, jamais dans un mot ; la voix et les images sont décalées ensemble.
- **Barres de vie** : pendant un combat entre deux héros nommés, chaque coup raconté fait baisser la barre de celui qui le prend.
- **Le son qui joue** : le cœur qui bat quand tout se tait, ta voix dans une grotte ou à la radio, quatre notes propres à chaque héros quand il est nommé, un coup qui passe d'une oreille à l'autre. Tout est fabriqué par Forge, rien à télécharger.
- **Courbe d'énergie** : dans la règle de la timeline, elle monte et descend avec le montage ; un trait gris marque les passages où il ne se passe rien pendant longtemps.
- **Bande-annonce de 15 s** (Ctrl+K) : les premiers mots, les passages les plus forts, et elle s'arrête sur une question ou juste avant le grand moment.
- **Bruitages sur mesure** (application PC) : clic droit sur une case → « Ambiance de la case » → « Créer le bruitage de cette case… », ou Ctrl+K pour les cases les plus fortes. MOSS-SoundEffect v2 (Apache-2.0), 4 Go à télécharger une seule fois.
- **Décor derrière les cases** : ton nom sur les réseaux, une couleur, et un des trois dessins (mur de noms, planche vide, rayons). Ton nom est écrit dans le décor ; les cases se posent dessus comme des cartes. En « Case par case », la case suivante pousse l'ancienne du côté où elle se trouve sur la page et le décor suit ; un temps fort prend toute la largeur. **Fichier → Format** passe de TikTok / Shorts à YouTube 16:9 en recadrant chaque case. Tes prochains projets le gardent. Même réglage dans Réglages du projet → Arrière-plan → Ma chaîne.
- **Identité** : le bleu dans toutes ses teintes, de la nuit à la glace (`src/engine/shades.ts`), ton logo si tu en ajoutes un. Les scènes expliquées, les titres et les schémas suivent la même couleur. Les anciens projets jaunes s'ouvrent en bleu ; une couleur choisie à la main ne bouge pas.
- **Intro** (1,2 s, ton logo ou ton nom), **carton de chapitre** aux couleurs de la chaîne avant chaque numéro, **écran de fin YouTube** (10 s, deux emplacements pour tes vidéos, en 16:9).
- **Miniatures YouTube, en 3 gestes**, sur fond bleu avec aperçu en direct :
  1. tape le titre (1-2 mots) ;
  2. ajoute 1 ou 2 personnages : **« Chercher un PNG »** ouvre Google Images (PNG à fond transparent) → clic droit « Copier l’image » → **Ctrl+V** dans Forge ; ou glisse un fichier ; ou prends une case de tes comics ;
  3. **Télécharger** (PNG 1280×720).
  Les PNG transparents sont utilisés tels quels ; sinon le fond est retiré tout seul (BiRefNet sur WebGPU, Magic Touch de MediaPipe sinon). Contour blanc, ombre, placement façon affiche et logo en bas à gauche sont automatiques.

Le logo et ses variantes sont dans `brand-kit/` (SVG).

### Avec ceux qui te regardent

Tout est dans *Publier* ou dans Ctrl+K :
- **Répondre à un commentaire** : tu écris son commentaire, il s'affiche au début de la vidéo.
- **Avertissement spoiler** : il dit à quelle heure reprendre. Il se pose où est la tête de lecture ; clic droit dessus pour changer la fin.
- **Commentaire à épingler** : écrit d'après l'histoire, à copier.
- **Carrousel de photos** pour TikTok et Instagram, avec tes meilleures cases et tes phrases (un dossier de photos 1080×1920).
- **Trois Shorts** exportés avec une longue vidéo. Chacun s’ouvre en plein écran sur la case dont parlent ses premiers mots ; trop petite dans le scan, elle n’est pas étirée : sa page découpée s’affiche, puis la caméra fonce dessus. Si la page ne s’y prête pas, la case reste encadrée.
- **Sous-titres en deux langues** : traduits par ton IA si elle est branchée, sinon sur ton ordinateur (110 Mo, une seule fois). Relis avant de publier : la traduction locale se trompe parfois.
- **Calendrier** de tes prochaines vidéos, gardé sur ton ordinateur.

## 17. Fiabilité

- **Aucune boucle d’affichage possible** : les lectures de l’état qui renvoient les mêmes valeurs sont réutilisées (cause du seul plantage rencontré).
- **Filets de sécurité** : chaque zone de l’interface est isolée ; si l’une a un problème, elle se réaffiche sans toucher au projet (sauvegardé en continu). Les erreurs sont évitées et notées dans un **journal** (Réglages → Journal des erreurs, copiable).
- **Contrôle qualité avant export** : plans trop courts, cases trop agrandies (floues), sous-titres sous l’interface TikTok, musique qui couvre la voix, saturation, médias manquants, associations à vérifier — avec correction en un clic.
- **Montage auto** : jamais de case affichée moins de 0,8 s.
- **Tests automatiques** (`npm test`) : dérushage (silences, hésitations, reprises), correction des noms, contrôle anti-erreurs, minutage du script, association script ↔ cases, zooms d’accent. Lancés par GitHub à chaque modification ; un test qui échoue bloque la mise en ligne.

## Autres fonctions

- Formats 9:16, 16:9, 1:1, 4:5 et zones de sécurité TikTok.
- Détection automatique des cases (BD ou manga), retouche à la souris.
- 7 transitions, 8 mouvements de caméra, secousse d’impact.
- Pistes musique, voix off, bruitages, enregistrement micro, ducking automatique sous ta voix.
- Export MP4 1080p image par image (WebCodecs), sous-titres `.srt` depuis la transcription, miniature `.png`.
- **Export qui reprend.** La vidéo est rendue par morceaux de 5 secondes, gardés sur l’ordinateur. Onglet fermé ou plantage : rouvre Forge, l’export repart seul du dernier morceau fini. Export annulé : la fenêtre d’export propose de le reprendre avec ses réglages. Un montage, un réglage ou une version de Forge qui change, et il repart du début. Les morceaux sont assemblés sans nouvelle compression, puis effacés ; ceux d’un export abandonné partent après une semaine.
- **Le temps de ton export, expliqué.** À la fin, Forge dit où le temps est passé : préparer, son, dessin des images, encodage, vérification, et quel encodeur a servi (carte graphique ou processeur). Les cinq derniers exports sont dans *Réglages → Performance de cet ordinateur → Copier la mesure de mon PC*.
- Sauvegarde automatique, fichier projet `.forge`, annuler/rétablir.

## Raccourcis

| Touche | Action |
|---|---|
| `Espace` | Lecture / pause |
| `←` `→` | Image par image (`Maj` : par seconde) |
| `Suppr` | Supprimer la sélection |
| `Ctrl+Z` / `Ctrl+Maj+Z` | Annuler / rétablir |
| `A` | Montage auto |
| `1` / `2` / `3` | Rush / Découpe / Aperçu |

## Lancer en local

```bash
npm install
npm run dev
```

Puis ouvrir l'adresse affichée. Navigateur recommandé : **Chrome** ou **Edge** sur Windows (encodage AAC natif, choix d'un dossier de projets sur le disque). Firefox fonctionne, avec l'audio en Opus et les projets gardés dans le navigateur.

## Compiler et vérifier

```bash
npm run build
```

Le site prêt à publier est dans `dist/`. Avant toute publication, la CI (Linux et Windows) lance :

```bash
npx tsc -p tsconfig.app.json --noEmit
```

```bash
npm test
```

```bash
npm run test:visual
```

```bash
node scripts/check-build.mjs dist
```

puis les scénarios de bout en bout de `tests/e2e/` contre `npx vite --port 5199`, dont `production.e2e.cjs` : une production complète, du projet vide à l'export, jusqu'à la réouverture du projet dans un autre navigateur. Une version qui échoue à un de ces contrôles n'est pas publiée.

## Mettre en ligne

Le workflow `.github/workflows/deploy.yml` publie Forge sur la branche `gh-pages` à chaque push sur `main`. Adresse : https://lukecage2003.github.io/forge-studio/ (si elle ne répond pas : *Settings → Pages → Source : Deploy from a branch → gh-pages / root*). Chaque publication garde 30 jours les fichiers de la précédente, pour qu'un onglet déjà ouvert continue de fonctionner, puis le site en ligne est vérifié. Le dossier `dist/` peut aussi être déposé tel quel sur Netlify, Vercel ou tout hébergeur statique.

## Sauvegarder et récupérer son travail

- **Où sont les projets.** *Projets → Stockage* : soit un dossier de ton disque (Chrome, Edge), soit l'espace privé du navigateur. Avec un dossier, chaque projet, ses versions et ses médias sont de vrais fichiers : sauvegarde ce dossier comme n'importe quel autre (disque externe, synchronisation).
- **Enregistrement automatique.** Chaque modification est écrite 2 secondes après, et une version automatique est prise toutes les 10 minutes de travail (les 30 dernières sont gardées).
- **Après une fermeture brutale.** Au redémarrage, Forge compare le journal du navigateur et le dossier et rouvre l'état le plus récent ; un message le signale.
- **Versions.** *Projets → Versions* : prendre une version nommée, comparer, restaurer. Restaurer garde d'abord l'état actuel dans une version, donc tout se défait.
- **Fichier .forge.** Le bouton *Enregistrer le projet* produit un fichier unique avec le projet, tous ses médias (rush compris), ses versions et un manifeste (version du format, de Forge et des moteurs). Ouvrir un .forge sur un autre ordinateur rend le projet complet ; s'il remplace un projet existant, l'état précédent est gardé dans les versions.
- **Projets d'une autre version de Forge.** Un projet ancien est mis à jour à l'ouverture. Un projet enregistré par une version plus récente s'ouvre sans rien perdre de ce que cette version ne connaît pas, avec un avertissement.
- **Aperçus légers.** Un rush plus grand que 720p reçoit une copie 540p pour un aperçu fluide ; l'export utilise toujours l'original. Ces copies sont dans `proxies/` et peuvent être supprimées à tout moment (*Projets → Stockage*) : elles se refont.
- **Faire de la place.** *Projets → Stockage → Libérer de la place* met à la corbeille les médias que plus aucun projet ni aucune version n'utilise (restaurable) et retire les copies en double du cache. Un média utilisé n'est jamais touché. Seul *Vider la corbeille*, après confirmation, supprime des fichiers.

## Calques (pistes de superposition)

Au-dessus de la piste principale, trois pistes de calques reçoivent une case, une image ou une vidéo, à n'importe quel moment : *Ctrl K → Superposer la case sélectionnée* ou *Superposer une image ou une vidéo* (au curseur). Dans l'inspecteur : piste, placement (plein écran, incrustation, moitiés), début, durée, départ dans la vidéo, fondu, zoom lent. La piste la plus haute passe devant ; tout s'annule avec Ctrl+Z. À l'ajout, le placement conseillé pour la forme de la case est choisi (une case large en moitié haute ou basse…) ; une case qui serait trop rognée est montrée entière, et en incrustation le cadre prend sa forme. Dans l'aperçu, glisse le cadre du calque pour le placer librement et son coin pour la taille ; « Faire bouger : régler la fin » le fait aller d'un point à l'autre. Entrées et sorties : fondu, glissé, pop, volet encré. Une incrustation prend la forme de sa case et environ un cinquième de l'image (bandeau pour une case large, colonne pour une case haute, jamais une miette), et se place là où elle ne cache ni bulle ni texte (texte lu localement par PaddleOCR) ni sous-titres, sur toute sa durée ; une moitié d'écran range la case principale dans l'autre moitié (écran partagé). Une vidéo en calque peut garder son son (case à cocher) : il devient un bruitage qui suit le calque ; une vidéo plus grande que 720p reçoit un aperçu léger.

**Diagnostic de ton PC** : *Réglages → Performance de cet ordinateur → Mesurer*, puis *Copier la mesure de mon PC* : mesures, carte graphique, encodeurs, place disponible, conseils, dans un fichier texte (rien n'est envoyé). L'aperçu et l'export sont identiques (même moteur de rendu, vérifié image par image dans `tests/e2e/overlays.e2e.cjs`).

## Forge pour PC (Windows)

*Fichier → Télécharger Forge pour PC*, ou directement [Forge-Installation.exe](https://github.com/lukecage2003/forge-studio/releases/download/pc/Forge-Installation.exe). C'est le même Forge, dans sa propre fenêtre et avec ses fichiers sur le PC : il s'ouvre sans internet. Les modèles qui viennent d'internet (transcription, profondeur, détourage) se téléchargent une fois : *Réglages → Modèles hors ligne*.

- L'application n'est pas signée : Windows peut afficher « Windows a protégé votre ordinateur ». Clique « Informations complémentaires », puis « Exécuter quand même ».
- Ses projets sont séparés de ceux du navigateur. Pour en déplacer un : *Fichier → Enregistrer le projet (.forge)* d'un côté, *Ouvrir* de l'autre.
- Quand une nouvelle version existe, elle le propose ; rien ne se télécharge sans accord.
- **Son IA à elle** : l'application a une IA qui regarde les pages, choisit les cases, décrit les dessins et répond à l'assistant, sur ta carte graphique (NVIDIA, AMD ou Intel), gratuite, sans limite et sans internet. Avec une carte de 4 Go ou plus, son modèle (Qwen3.5 4B, 3,4 Go) s'installe avec les autres outils ; sinon, *Centre de contrôle IA → Fournisseurs → IA de ton PC*. Les IA en ligne que tu as branchées passent d'abord ; elle prend la suite dès qu'elles s'arrêtent.
- **Ses musiques à elle** : *Bibliothèque musicale → Créer une musique* écrit un morceau nouveau, sans paroles, dans l'ambiance choisie et à la durée de la vidéo (ACE-Step 1.5, licence MIT). Le morceau n'est dans aucun catalogue. Le modèle (6,2 Go) ne se télécharge que si tu le demandes ; si la carte graphique n'a pas la place, le processeur prend le relais, plus lentement.
- Le code est dans `desktop/` ; `.github/workflows/pc.yml` construit et essaie l'installateur sur Windows après chaque publication du site.

## Qualité d'abord, sur n'importe quelle machine

Forge s'adapte au temps de calcul, pas à la qualité : un PC modeste attend plus longtemps, il obtient le même résultat.

- **Transcription** : le modèle le plus précis que la mémoire peut porter. Mesuré sur 2 minutes de voix française : 7 % de mots faux avec `small`, 23 % avec `base`. Sans carte graphique, compte environ 1 min 30 de calcul par minute de voix.
- **Mémoire** : un modèle qui ne sert plus est déchargé après 5 minutes (1 minute avec 4 Go ou moins).
- **Outils installés tout seuls** : à l'ouverture, Forge télécharge en arrière-plan les modèles faits pour cette machine (environ 2,3 Go, 2,6 à 3,1 Go avec une carte graphique ; moins sur une petite machine), une seule fois. La progression est sur l'accueil et dans *Réglages → Outils installés*, où l'on peut l'arrêter. Test : `node tests/e2e/tools.e2e.cjs` (réseau nécessaire, puis coupé).
- **Carte graphique** : la carte puissante est demandée pour chaque modèle qui sait s'en servir (transcription, cases, lecture, visages, relief, recherche d'images, décor, agrandissement, détourage). Le calage des mots, le sens des phrases et le détourage à la main sont des modèles compacts faits pour le processeur.
- **Tous les cœurs utiles** : les modèles locaux utilisent la moitié des cœurs du processeur (8 au plus), dans l'application PC et sur le site à partir de la deuxième ouverture (Chrome et Edge récents). *Réglages → Performance* dit combien, et quelle carte graphique dessine ; l'application PC demande la carte puissante.
- **Encyclopédie Comics** : « Envoyer à Forge » donne le script et ses pages, quelle que soit l'adresse de l'Encyclopédie sur ton PC. Si rien n'arrive, Forge dit pourquoi et quoi faire. Dans l'application PC, le script que tu viens d'envoyer est proposé dès que tu reviens dans la fenêtre, sans autorisation du navigateur.
- **Voix ou bruit** : un second détecteur (Silero VAD) reconnaît ta voix. Ventilateur, souffles et chocs ne trompent plus la coupe des blancs, et un mot transcrit n'est jamais coupé.
- **Bulles** : un détecteur entraîné sur les comics repère bulles et récitatifs avant la lecture.

**Vitesse de la voix** : clic droit sur la voix → *Vitesse de la voix* (de 0,8 à 1,3), ou « accélère la voix de 10 % » à l'assistant. Le timbre ne change pas ; plans, sous-titres, effets et musique suivent. La prise d'origine est gardée.

**Masquer sa voix** (`src/engine/disguise.ts`) : clic droit sur la voix → *Masquer ma voix* (Proche, Éloignée, Grave), ou Exporter → *Masquer ma voix*. La hauteur et le timbre changent période par période (TD-PSOLA, écrit dans Forge, sans dépendance) ; mots, durée et sous-titres ne bougent pas. La voix masquée a sa propre finition (graves réguliers, mots en avant, compression légère) à la place de la voix radio, et les consonnes sourdes restent celles de la prise. La prise d'origine reste intacte dans le projet : ne partage pas ce fichier. Si la voix ne peut pas être masquée, l'export s'arrête. Le choix est gardé pour les projets suivants. Ce n'est pas un anonymat total : la façon de parler reste.

**Vidéos de plus d'une heure** (YouTube) : rien n'est jamais chargé en entier, tout avance par passages. Au-delà de 10 minutes, Forge change de façon de travailler sans changer le résultat :
- **Pages** : seules celles qu'on regarde sont dépliées en mémoire, les autres dorment et se réveillent en quelques millisecondes (`src/engine/pageMemory.ts`).
- **Voix** : nettoyée et changée de timbre par morceaux de deux minutes coupés dans les silences, avec un seul réglage pour toute la prise (`longTake.ts`). Le résultat reste sur le disque : la voix n'est préparée qu'une fois (`keptVoice.ts`).
- **Son final** : mixé minute par minute, chaque minute dans un fichier provisoire sur le disque, puis mis à son volume (`longMix.ts`). Mesuré contre le mixage d'un seul bloc : écart de −119 dB, c'est-à-dire le même son.
- **Fichier vidéo** : écrit sur le disque pendant l'export, jamais gardé en mémoire (`filmFile.ts`). Le fichier de projet et le lot à publier peuvent dépasser 4 Go (`src/lib/bigZip.ts`).
- **Ligne de temps** : seule la partie visible est dessinée ; « Tout afficher » montre l'heure entière.
- **Projet** : après des centaines de coupes, chaque morceau de voix ne garde que les mots autour de lui (6 Mo au lieu de 179 pour une heure).

Vérifié sur un film de 60 minutes parlé d'un bout à l'autre, en petite image (270 × 480, 5 images par seconde) : son et image calés à moins d'un centième de seconde, −14,0 LUFS sur l'ensemble et entre −13,8 et −14,2 dans chacune des 22 parties, aucun trou, fichier relu par un autre programme. Il faut environ 10 minutes la première fois (5 pour préparer la voix), 5 ensuite. Mémoire au plus haut : 8,4 Go sur une machine de 16 Go. En pleine image, l'export prend bien plus longtemps ; il reprend là où il en était si l'ordinateur s'arrête. Il faut de la place sur le disque : deux fois le poids du film, plus 1,4 Go par heure de son (la fenêtre d'export prévient s'il en manque).

## Parler à l'assistant

*Outils → Assistant de montage* : une vraie conversation. Sans aucune IA branchée, il répond déjà sur le montage (« où je parle de Thor ? »), dit ce qui ne va pas avec les corrections à appliquer, lit les demandes précises (« plan 3 : 4 s, transition fondu ») et ouvre les outils de Forge demandés en français. Avec une IA activée (carte graphique ou offre gratuite), il discute aussi du script. Rien ne change sans ton accord ; « oui » applique ce qu'il vient de proposer.

**À la voix** : le bouton micro de l'assistant, ou Ctrl+K → « Corriger le montage à la voix ». Dis « change cette case », « plus longtemps », « la case suivante », « musique moins forte », « note ça », « annule ». Ta parole est écrite sur ton ordinateur, rien n'est envoyé ; ce qui n'est pas une demande est ignoré.

**Depuis ton téléphone** : Ctrl+K → « Voir sur mon téléphone », scanne le code, puis « Valider les cases ». À droite tu gardes, à gauche Forge met une autre case, et la vidéo suit.

## Installer Forge comme une application (Windows)

Dans Chrome ou Edge : icône « Installer » dans la barre d'adresse, ou *Ctrl K → Installer Forge comme application*. Forge s'ouvre alors dans sa propre fenêtre, sans onglets ni favoris (≈ 90 px de hauteur en plus pour la planche et la timeline). Les mises à jour arrivent toujours en ligne : rien n'est gardé hors ligne.

## Montage précis et annulation

- **S** coupe l'élément sélectionné (plan, calque, son, effet) au curseur ; **[** et **]** placent son début ou sa fin au curseur. Les bords s'aimantent aux plans, calques, effets et sons.
- **Ctrl+Z** fonctionne après un rechargement de la page et dans un projet rouvert depuis un `.forge` (les 30 dernières étapes sont gardées).
- **Calques d'après le script** : *Ctrl K → Proposer des calques d'après le script*. Une comparaison (« alors que », « face à »…) propose deux cases côte à côte, « pendant ce temps » une incrustation de l'autre lieu, « plus tôt » une case d'avant ; chaque proposition se valide ou se refuse.

## Quatre étapes, un seul gros bouton

En haut, quatre étapes : **Matière**, **Montage**, **Finition**, **Publication**. Un clic montre ce qu'il reste à faire, lu dans le projet, et les commandes principales ; « Plus » donne toutes les autres, les mêmes que la palette *Ctrl K*.

Le bouton orange est toujours la prochaine chose à faire : *Ajouter ma voix*, *Ajouter mes planches*, *Faire le montage*, puis *Exporter*. Sa flèche ouvre toutes ces étapes, dont *Montage auto, avec réglages* et *Prêt à publier*.

À gauche, **« + Ajouter »** réunit planches, voix, musique, bruitage, rush, titres, schémas et scènes 3D. *Projets* et le format de la vidéo sont dans *Fichier*. À droite, les réglages se replient d'un clic sur leur titre, et Forge s'en souvient.

## Architecture

```
src/
  engine/
    render.ts     rendu d'une image à l'instant t (caméra, transitions, sous-titres)
    auto.ts       montage automatique
    detect.ts     détection des cases (découpe XY récursive sur les gouttières)
    speech.ts     analyse de la voix : silences, hésitations, « euh », reprises
    whisper.ts    transcription locale (Cohere Transcribe ou Whisper, Web Worker)
    aiLibs.ts     versions des deux bibliothèques d'IA, à un seul endroit
    google.ts     Google Gemini : transcription verbatim, placement des cases, accroches
    brain.ts      apprentissage des préférences à partir des corrections
    video.ts      lecture du face caméra à travers les coupes
    beats.ts      détection du tempo
    audio.ts      mixage (aperçu temps réel + rendu hors ligne), ducking
    export.ts     encodage MP4 (mediabunny / WebCodecs), SRT
    transport.ts  lecture, pause, déplacement
    media.ts      décodage et cache des images et sons (IndexedDB)
  components/     interface (React)
  brand/          logo
  store.ts        état du projet, historique annuler/rétablir
```

Le rendu est une fonction pure du temps : l'aperçu et l'export utilisent exactement le même moteur, donc ce qu'on voit est ce qu'on exporte.

Identité visuelle : voir [BRAND.md](BRAND.md).

## Moteur de production : phase 3 (fondations motion et effets)

L'audit (phases 1 et 2) a conclu de garder l'architecture et de l'étendre par couches. La phase 3 pose ces fondations sans changer l'aspect des montages existants. Les 27 images de référence sans grain sont restées identiques au pixel près après la migration.

- **Rendu déterministe** (`src/engine/rng.ts`) : le grain, la texture papier et le bruit des bruitages viennent d'un hasard semé. Même projet, même vidéo, à chaque ouverture et sur chaque machine. Chaque projet note la version du moteur qui l'a créé (`engine`).
- **Jetons de mouvement** (`src/engine/motion.ts`) : durées (`DUR`), courbes (`EASE` : standard, soft, enter, pop, cinematic, snap) avec un solveur `cubicBezier` identique au CSS, intensités (`INTENSITY`) et ressort amorti (`spring`).
- **Catalogue d'effets** (`src/engine/effects.ts`) : 22 transitions et 9 effets d'image classés en 5 catégories (Comics, Cinéma, Cosmique / SF, Action, Information). Chaque transition déclare :
  - ses réglages (bornes et valeur par défaut) ;
  - si elle déclenche le flou de mouvement ;
  - le volume de son « whoosh » automatique (zéro pour les transitions muettes) ;
  - sa durée minimale lisible.

  L'inspecteur construit ses curseurs à partir de ce catalogue. Un réglage absent prend la valeur du catalogue, et la validation borne chaque valeur.
- **Transitions GPU** (`src/engine/gl/`) : 9 shaders choisis dans [gl-transitions](https://github.com/gl-transitions/gl-transitions) (licence MIT, voir `LICENSE-gl-transitions`) :

  | Transition | Catégorie |
  |---|---|
  | Zoom flou | Action |
  | Volet déformé | Cinéma |
  | Mise au point | Cinéma |
  | Trame BD | Comics |
  | Encre | Comics |
  | Vitesse lumière | Cosmique / SF |
  | Trou noir | Cosmique / SF |
  | Glitch numérique | Cosmique / SF |
  | Volet doux | Information |

  Elles passent par une petite couche WebGL que l'aperçu et l'export partagent. Sans WebGL, elles retombent sur un fondu.
- **Non-régression visuelle** :
  - `npm run test:visual` rend 50 images d'une scène synthétique (toutes les transitions, mouvements et options d'image, sans image protégée) et les compare aux références de `tests/visual/baseline`.
  - `npm run test:visual:update` régénère ces références.
  - Les références dépendent du rendu des polices et du GPU de la machine : génère-les sur celle qui les vérifie.

## Moteur de production : phase 4 (direction créative et rythme)

Dans « Montage auto », la **direction créative** propose 8 profils. « Classique » garde les styles d'avant. Le dernier choix est mémorisé.

| Profil | Esprit | Effets forts / min | Accents / min | Sons / min |
|---|---|---|---|---|
| Documentaire comics premium | sobre, trame BD et encre pour les grands moments | 1 | 4 | 3 |
| Cinématique cosmique | lent, mises au point, vitesse lumière, trou noir | 1 | 4 | 4 |
| Action et combat | whips, coupes BD, zoom flou, tremblements sur les coups | 4 | 10 | 10 |
| Analyse de personnage | fondus, iris, encre pour les tournants intimes | 1 | 4 | 3 |
| Explication scientifique | coupes nettes, volets propres | 1 | 3 | 2 |
| Frise historique | papier vieilli, volets sur les dates, brûlure pellicule | 1 | 5 | 3 |
| Échelle de puissance | montée en intensité, vitesse lumière au sommet | 2 | 8 | 8 |
| Commentaire éditorial | coupes sèches, poussées, un flash pour une opinion forte | 1 | 5 | 5 |

Chaque profil (`src/engine/direction.ts`) fixe :
- le rythme : durée des plans, intensité de caméra, mots par sous-titre ;
- la typographie des textes ;
- trois niveaux de transitions : calme, accent, fort ;
- leurs durées ;
- le budget d'effets par minute ;
- le tremblement maximal ;
- l'image : étalonnage, vignette, grain, papier ;
- le volume et le nombre de sons ;
- la densité de mise en page.

**Analyse narrative** (`src/engine/narrative.ts`, locale, français et anglais). Chaque phrase de la narration est classée en accroche, révélation, action, cosmique, date, comparaison, émotion, énumération ou explication.

**Comment le montage applique un profil** :
- **Choix du niveau de transition.** Un temps fort peut obtenir un effet fort. Une date, une comparaison ou une énumération obtient un accent. Le reste passe en coupe franche ou en fondu, dans la catégorie qui répond à la phrase : action pour un combat, cosmique pour l'univers, information pour une date.
- **Un changement de page** ne prend un accent que si la phrase suivante n'en a pas besoin.
- **Le budget est vérifié sur 60 secondes glissantes.**
- **Aucune transition visible n'est répétée deux fois de suite.**
- **Les tremblements sont réservés aux coups.**
- **Le son ne tombe jamais sur chaque transition** : 1,2 s minimum entre deux sons, et une limite par minute selon le profil.

**Contrôle qualité** : il signale une transition répétée deux fois de suite, avec correction en un clic, et plus de 12 transitions marquées par minute.

**Tests** :
- 10 tests vérifient l'analyse des phrases, le budget de chacun des 8 profils sur 2 min 24, l'absence de répétition, la palette, les durées et le son.
- Test réel sur Watchmen n°3 avec un script de 17 phrases : 8 montages, de 1 effet fort par minute (Premium) à 3,4 (Action), aucune répétition, aucune erreur de rendu, export MP4 vérifié.

## Moteur de production : phase 5 (3D et visualisation)

Toutes ces scènes sont construites uniquement avec tes cases de comics : aucune image n'est générée.

**Échelle** (2D, à la manière de manim) : les axes se tracent, les barres montent, les chiffres défilent. Mets une valeur dans « Détail » (10, 1 000, 1000000000). Si les valeurs vont du simple à plus de 40 fois plus, l'échelle devient logarithmique pour rester lisible. Sans valeur, l'ordre de la liste fait le classement.

**Scènes 3D** (`src/engine/scene3d.ts`, three.js 0.187, licence MIT) :

| Scène | Ce qu'on voit |
|---|---|
| Orbite 3D | les cases en cercle dans l'espace ; la caméra tourne puis passe de l'une à l'autre, les cases restent tournées vers elle |
| Cosmos 3D | les cases flottent à différentes profondeurs, la caméra avance à travers les étoiles et finit sur la dernière |
| Paliers 3D | échelle de puissance : des piliers montent du plus faible au plus fort, la caméra grimpe |

Fonctionnement :
- **Où les trouver :** bouton « Scène 3D » sous « Carton titre / Schéma », types dans l'inspecteur (2D et 3D), palette de commandes (Ctrl K).
- **Chargement :** three.js est chargé seulement quand le projet contient une scène 3D (188 Ko compressés, dans un fichier séparé).
- **Reproductible :** chaque image est une fonction du temps (étoiles semées, caméra lissée par les jetons de mouvement). L'aperçu et l'export sont identiques, et deux rendus donnent les mêmes pixels.
- **Formats :** les caméras s'adaptent au vertical 9:16, avec des cases plus petites et une caméra qui suit la montée.
- **Sans WebGL :** la scène se dessine en 2D (classement ou échelle), jamais d'écran vide.

**Dans le montage auto** :
- **Cinématique cosmique** peut transformer une phrase « cosmique » en scène Cosmos 3D.
- **Échelle de puissance** peut transformer une comparaison en Paliers 3D.
- La scène reprend la case de la phrase et ses voisines.
- Au plus 2 scènes par vidéo, espacées de 90 s ; les autres profils n'en créent pas.

**Corrections d'interface** :
- La page ne défile plus sur le côté quand la frise est longue (grille de l'application bornée à l'écran).
- Après l'ajout d'un schéma, l'aperçu saute dessus.

**Tests** :
- **Unitaires :** 27 tests au total. Les nouveaux vérifient la lecture des valeurs, et le profil cosmique (au plus 2 scènes, espacées, faites de cases, aucune pour les autres profils).
- **Visuels :** 80 images de référence, dont l'échelle, les 3 scènes 3D en 16:9 et en 9:16, et leur version 2D de secours. Elles sont identiques d'un lancement à l'autre.
- **Réel sur Watchmen n°3, avec script :**
  - les profils Cosmique et Puissance placent chacun une scène 3D sur la bonne phrase ;
  - environ 100 ms par image 3D en 1080p, sans carte graphique ;
  - le bouton et l'inspecteur fonctionnent, sans erreur de page ;
  - export MP4 1080p avec la scène vérifié.

## Moteur de production : phase 6 (son, contrôle qualité, échange, 4K)

**Voix prioritaire** (`src/engine/audio.ts`, réglable dans l'export) :
- La voix (rush et voix off) passe par un coupe-bas à 80 Hz, un compresseur doux 3:1, un léger relief de présence vers 3 kHz et un gain de compensation.
- La musique baisse sous la voix ; les bruitages aussi, mais moins (−4,4 dB).
- **Correction d'un défaut ancien :** quand la voix commençait dès 0 s, cas de presque tous les rushs, la musique descendait lentement sur toute la vidéo (−3,7 dB) au lieu de baisser tout de suite. Elle baisse maintenant du niveau réglé (−12 dB, mesuré).

**Volume des plateformes** (`src/engine/loudness.ts`) :
- **Mesure :** ITU-R BS.1770-4 / EBU R128 (pondération K, blocs de 400 ms, seuils −70 LUFS et −10 LU), plus l'écart de volume (LRA).
- **Normalisation :** −14 LUFS (YouTube, TikTok, Instagram), −16 LUFS, ou tel quel.
- **Limiteur :** il anticipe les crêtes de 5 ms et les garde sous −1,5 dBFS.
- **Correction en plusieurs passes :** quand le limiteur a écrêté des pics, le volume final atteint quand même la cible.
- Le volume obtenu s'affiche après l'export.

**Rapport qualité** (`src/engine/report.ts`, bouton « Rapport qualité » dans l'export) : une page HTML autonome avec une note sur 100. Elle couvre :
- le rythme ;
- les effets (par minute, répétitions, budget du profil) ;
- le son : volume mesuré, crête, LRA, présence de la voix, bruitages par minute ;
- les sous-titres (vitesse de lecture, durée) ;
- les zones sûres TikTok / Shorts ;
- l'image.

Le contrôle avant export signale aussi les sous-titres trop rapides et les textes sous les boutons, avec correction en un clic.

**DaVinci Resolve** (`src/engine/otio.ts`, bouton « DaVinci (.otio) ») : un .zip qui contient :
- `timeline.otio` (OpenTimelineIO) : pistes face caméra, cases avec transitions en fondus, voix, musique et bruitages ;
- les médias utilisés ;
- les sous-titres .srt ;
- un mode d'emploi.

Les cases arrivent comme leur page en plan fixe ; le cadrage, le mouvement et la transition Forge sont dans les métadonnées. Premiere passe par Resolve ou `otioconvert`.

**4K** : choix 1080p ou 4K (2160×3840 en vertical, 3840×2160 en 16:9), même moteur de rendu, avec un message clair si l'ordinateur ne sait pas encoder en 4K.

**Tests** :
- **Automatiques :** 33 tests, dont :
  - la valeur de référence de la norme (sinus 1 kHz sur un canal = −3,01 LUFS) ;
  - le gating du silence ;
  - la normalisation à −14 avec un pic écrêté ;
  - la baisse de la musique dès 0 s.
- **Réels, avec un rush face caméra, de la musique et des planches Watchmen :**
  - volume final −14,01 LUFS, crête −1,50 dBFS ;
  - musique baissée de 12,1 dB sous la voix ;
  - voix compressée (écart entre crêtes et moyenne de 19,1 à 16,6 dB) ;
  - rapport 97 / 100 ;
  - .otio relu et réécrit par la bibliothèque officielle OpenTimelineIO 0.18 (durées exactes, aucun média manquant) ;
  - export 4K 2160×3840 vérifié ;
  - boutons testés jusqu'au téléchargement.
- **Non-régression :** les 80 images de référence sont inchangées.

## Moteur de production : phase 7 (mesures, non-régression, documentation)

**Banc de mesure** : *Réglages → Performance de cet ordinateur*, moins d'une minute.
- **Ce qu'il mesure :**
  - le temps d'une image 1080p et 4K ;
  - les transitions GPU ;
  - la 3D ;
  - un vrai export MP4 de 3 s ;
  - les encodeurs disponibles.
- **Ce qu'il traduit en clair :**
  - « aperçu fluide » ou non ;
  - durée d'export de 10 min de vidéo en 1080p et en 4K ;
  - repli sans WebGL ;
  - son en AAC ou en Opus.
- Ton projet n'est pas touché, car les pages de test ne sont jamais enregistrées.

**Non-régression visuelle à chaque mise en ligne** :
1. GitHub rend la version précédente et la nouvelle sur la même machine.
2. Il compare les 80 images.
3. Une différence bloque la publication et joint les images fautives au rapport.
4. Un changement voulu passe avec `[visuel]` dans le message de commit.

Les tests de logique bloquent toujours la publication.

**Documentation** : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Elle couvre :
- les principes (local, non destructif, aperçu = rendu final, déterministe, sobre) ;
- le parcours d'un montage et la carte des modules ;
- comment ajouter une transition, un profil, une scène ou un réglage ;
- les tests, les performances de référence et les licences.

## Studio d'explication : script, voix, sous-titres, recadrage

**Analyse du script** (bouton « Analyser le script », `src/engine/scriptIntel.ts`, locale, sans API) :
- **Rôle de chaque passage :** accroche, contexte, argument, révélation, exemple, comparaison, preuve, conclusion, changement de rythme.
- **Ce qui est cité :** personnages, événements, lieux, objets, concepts, dates et chiffres, grâce à un lexique Marvel / DC plus les noms propres.
- **Visuels proposés,** chacun à accepter ou à ignorer :

  | Visuel | Quand il est proposé |
  |---|---|
  | Frise | quand il y a plusieurs dates |
  | Carte des relations | quand des personnages reviennent |
  | Duel ou échelle | sur une comparaison |
  | Citation | sur une réplique entre guillemets, avec un rappel de vérifier la source |
  | Mot-clé en grand | sur une révélation |
  | Lieux | seulement si tu fournis une image tirée des comics |

- **Rien d'inventé :** les images viennent uniquement de tes cases. Ce qui manque est demandé, jamais fabriqué.

**Modèles de production** (« Montage auto ») :
- **Face caméra :** toi avant tout.
- **Face caméra + comics.**
- **Explication graphique :** frises, relations et échelles tirées du script.
- **Révélation et comparaison :** duels, échelles, citations, mots-clés.

Chaque modèle propose son profil de direction, et tout reste modifiable.

**Relations sourcées** : dans les cartes de relations, chaque lien a :
- une nature : allié, ennemi, famille ;
- un degré de certitude : fait sourcé (trait plein), interprétation (tirets), hypothèse (pointillés, avec « ? »).

Une légende apparaît dès que les degrés sont mélangés. Un nouveau schéma **Citation** fait apparaître la réplique au rythme de la lecture, puis sa source.

**Nettoyage de la voix** (`src/engine/denoise.ts`, réglage dans l'export : Auto / Légère / Forte / Aucune) :
1. Le bruit de fond est appris sur les moments calmes de la prise.
2. La force est choisie selon l'écart voix / bruit : rien sur une prise propre, jamais plus de 18 dB.
3. La réduction est un filtre de Wiener spectral, lissé pour éviter le son « sous l'eau ». Un plancher garde les respirations.
4. L'aperçu entend la même voix nettoyée que l'export.
5. Le rapport qualité indique le bruit avant et après.

**Personnages entiers** (`src/engine/bodies.ts`) : un réseau (RF-DETR, Apache-2.0, 38 Mo, livré avec Forge) repère chaque personnage de la tête aux pieds, aussi quand son visage est masqué, de dos ou trop petit. La caméra vise le héros, ne coupe personne en deux quand il tient dans l'image, et les sous-titres s'écrivent ailleurs. Sur un vrai montage de 71 plans, 37 cadrages changent nettement.

**La bulle se lit avec la voix** (`src/engine/readAlong.ts`) : quand ta voix répète une réplique, même en français sur une page anglaise, les mots de la vraie bulle s'allument un à un au moment où tu les dis, et la caméra s'approche assez pour qu'on les lise sur un téléphone. Une lumière posée par-dessus : le dessin n'est jamais modifié. Elle se coupe dans le panneau du plan (« La bulle se lit avec ta voix »). Sur un vrai montage : 9 répliques reconnues, toutes au bon endroit.

**Un trait à la main sur le détail dont tu parles** (`src/engine/pointing.ts`, `src/engine/handMarks.ts`) : dis « regarde sa main », « tu vois ce symbole », « fais attention à la date », et un cercle, une flèche ou un trait se dessine dessus à ce mot, la caméra s'en approche. Dans une théorie, « cette bague » suffit. Le détail est cherché dans la case par un modèle local (Grounding DINO, 205 Mo, 8 Go de mémoire et plus) ; s'il n'en est pas sûr, rien n'est dessiné. À la main : clic droit sur l'image, « Dessiner sur l'image », puis encadre le détail. Le dessin de la planche n'est jamais modifié.

**Mots calés sur la voix** (`src/engine/wordAlign.ts`) : après une transcription par Whisper, Gemini ou Groq, un second modèle (wav2vec 2.0, méthode de WhisperX) replace chaque mot sur l'instant où il est dit. Un mot dont il n'est pas sûr garde son temps d'origine, et rien ne change si le modèle ne peut pas tourner. Mesuré sur 6 phrases françaises (FLEURS), aux 9 débuts de mots nets après une pause : 110 ms d'écart moyen avant, 45 ms après. Un seul téléchargement : 355 Mo en français, 95 Mo en anglais. Sur le site, compter environ deux fois la durée de la voix ; il faut 4 Go de mémoire. Cohere Transcribe donne déjà des temps exacts : cette étape est alors sautée.

**Analyser une vidéo modèle** (`src/engine/watch.ts`, Ctrl+K « Analyser une vidéo modèle ») : donne une vidéo que tu aimes, Forge mesure ses coupes (TransNetV2), la durée des plans, l'ouverture, les mouvements de caméra, le tempo et les coupes sur le temps, et les compare à ton montage. « Suivre ce rythme » règle le montage auto dessus. Seules les mesures sont gardées : ni image, ni son, ni texte. Sans le modèle, une mesure simple (règle de PySceneDetect) trouve les coupes franches.

**Musique écoutée par deux modèles** (`src/engine/mediaAI.ts`) : Beat This! trouve les temps (montage auto, bibliothèque, chute calée sur la révélation), CLAP l'ambiance. Hors ligne sans les modèles, l'ancienne mesure répond.

**Goût appris de tes vidéos finies** (`src/engine/taste.ts`) : à chaque export, Forge note ce que tu as gardé ou changé. Une forêt aléatoire apprend tes choix de mise en page et de mouvement ; elle ne sert que si elle devine mieux que le montage auto sur des vidéos qu'elle n'a pas vues. Réglages, « Forge apprend de toi », dit où elle en est.

**Entraîner un modèle de langage sur tes choix** (`outils/entrainement`) : export des propositions acceptées ou refusées, et script TRL. Hors de Forge, facultatif.

**Détourage à la main** (`src/engine/samCut.ts`, miniatures) : encadre le personnage, clique pour ajouter un morceau, clic droit pour en retirer (SAM 2.1, 62 Mo). S'ouvre seul quand le détourage automatique ne trouve pas de personnage.

**Description des cases** (`src/engine/seePanels.ts`, menu de lecture des planches) : un modèle local regarde chaque case (Qwen3-VL 2B, 1,6 Go, 8 Go de mémoire) et le montage auto s'en sert pour choisir les images. Mesuré sur une page récente de 7 cases, 3 phrases à placer parmi les 7 (35 combinaisons) : bonne case 39 fois sur 105 avec les bulles seules, 91 fois avec les descriptions. C'est long (environ 55 s par case sur un seul cœur, comme sur le site), et c'est un indice : il se trompe parfois de personnage, donc aucun nom n'est inscrit sur la case.

**Transcription exacte** (`src/engine/whisper.ts`) : Cohere Transcribe 2 nano (Apache-2.0, 545 Mo) à partir de 8 Go de mémoire. Mesuré sur deux vraies voix off en français : 91 % des débuts de mots et 89 % des fins à moins de 0,05 s du son (8 % et 43 % avec Whisper turbo), 31 mots du script manqués ou changés contre 38, trois fois plus rapide sur un processeur. Vérifié aussi sur une carte graphique simulée : mêmes mots, mêmes temps.

**Rien d'oublié dans la voix** (`src/engine/whisper.ts`) : ces modèles lissent une voix, et une phrase dite trois fois n'est écrite qu'une fois. Un passage parlé sans aucun mot est donc réécouté seul (six passages au plus ; avec les temps exacts de Cohere, chaque trou de 0,4 s de voix se voit et il est réécouté). Un faux départ peut aussi se cacher sous un mot étiré : quand la voix s'arrête puis repart à l'intérieur d'un mot trop long, la suite est réécoutée. Puis les reprises sont coupées. Avec ton script collé, une phrase écrite une seule fois garde sa dernière prise.

**Transcription vérifiée** (`src/engine/transcriptCheck.ts`) : une transcription qui tourne en boucle (hallucination de Whisper) ou au débit impossible n'est jamais utilisée pour couper. Les sous-titres prennent alors ton script, calé sur les passages de voix.

**La caméra regarde ce que le personnage regarde** (`src/engine/gaze.ts`) : sur une case assez large, elle part du visage et va vers ce qu'il fixe (Gaze-LLE et DINOv2, 68 Mo, sur ton ordinateur). Mesuré sur 16 visages dessinés dont le regard est évident : le bon côté 15 fois. Elle ralentit quand ta voix ralentit, se pose après un choc et s’approche des petits visages (`src/engine/cases.ts`).

**Rien de montré trop tôt** (`src/engine/tooEarly.ts`) : si la case choisie vient d'une page que l'histoire n'a pas atteinte, la meilleure déjà vue prend sa place, sauf si tu l'as choisie ou si la voix annonce la suite. Sur un vrai montage de 11 minutes, 4 cases étaient montrées en avance.

**Celui qui entend** (`src/engine/reaction.ts`) : après une phrase forte, une seconde sur le visage de quelqu'un d'autre, pris sur la même page. Rare exprès, et jamais une case pas encore lue.

**Le ciel filmé** (`src/engine/planet.ts`, `src/engine/cosmos.ts`, `src/engine/skySounds.ts`) : la Terre vient de vraies photos de la NASA. Un trou noir, un soleil qui meurt, une lune qui se brise, un passage, une ville qui s'éteint et deux mondes qui se touchent, chacun avec son bruit calé sur l'instant. Tout est calculé : aucune image n'est créée par une IA.

**La vidéo se réécoute seule** (`src/engine/relisten.ts`) : après l'export, chaque mot est recherché dans le fichier fini. Un mot coupé ou couvert est nommé avec son heure. Mesuré sur une vraie vidéo : 476 mots, aucune fausse alerte, et les 4 mots abîmés exprès retrouvés.

**La voix a sa place** (`src/engine/voiceRoom.ts`, `src/engine/roomTone.ts`) : la musique baisse seulement dans les notes où elle gêne la voix, pas partout. Sans musique, un air très discret évite les trous de silence complet entre les phrases.

**Une page prise en photo redevient plate** (`src/engine/unwarp.ts`, clic droit sur une page, « Redresser la photo ») : UVDoc (32 Mo, sur ton ordinateur) trouve où est la page, Forge la remet à plat avec ses vraies proportions. La photo est gardée, « Revenir à la photo d'origine » la remet. Mesuré sur 12 pages courbées exprès : proportions justes à 0,9 % près, un reste de courbe d'environ 2 %.

**À revoir** (`src/engine/marks.ts`) : un bouton sur le téléphone ou dans la timeline note l'instant qui te gêne. La note suit son plan quand le montage bouge.

**Deux versions côte à côte** (`src/components/SideBySide.tsx`) : elles jouent ensemble, à la même seconde. Forge dit combien de temps l'image est la même et t'emmène là où elle change.

**L'examen** (`src/engine/exam.ts`, Réglages) : à chaque export, combien de temps la case choisie par Forge est restée la bonne. C'est ce chiffre qui dit s'il progresse.

**Des Shorts qui se tiennent seuls** (`shortClips` dans `src/engine/polish.ts`) : chacun commence sur une phrase qu'on comprend sans le reste (pas « Elle », pas « Sauf que ») et finit sur une phrase forte.

**Sous-titres** :
- le nom de chaque personnage important garde la même nuance de ta couleur toute la vidéo (`src/engine/heroShade.ts`) ;
- « Mon écriture » (`src/engine/myHand.ts`) : imprime la feuille, écris au feutre, prends une photo, et les mots forts s'écrivent avec tes lettres ;
- mots importants dans la couleur d'accent ;
- jamais sous les boutons TikTok / Shorts en 9:16 ;
- correction ligne par ligne dans l'inspecteur ;
- export **.ass** (karaoké mot à mot, mots-clés en couleur) en plus du .srt ;
- choix entre incrustés dans l'image ou livrés à part.

**Recadrage vertical** (`cameraPath` dans `src/engine/faces.ts`, logique reprise de vertical_video_convertor, MIT) :
- la caméra reste immobile tant que le visage reste dans une zone de tolérance ;
- elle se déplace à vitesse limitée ;
- elle coupe net sur un changement de plan, détecté à la couleur ;
- elle garde son cadre quand le visage est perdu un instant ;
- un visage filmé de loin est cherché dans des zones agrandies.

**Export** :
- 1080 × 1920 en H.264, avec contrôle du débit (Haute / Maximale) ;
- AAC quand le navigateur le permet ;
- après le rendu, le MP4 est relu pour vérifier la synchronisation (durées des pistes et décalage au départ).

**Ressources** (`src/engine/jobs.ts`) : un seul traitement lourd à la fois (Whisper, relief, détourage, nettoyage de la voix). Le modèle précédent est déchargé avant le suivant.

## Forge AI Orchestrator (multi-IA, zéro coût par défaut)

**Centre de contrôle IA** (icône robot en haut) :
- **Tableau de bord :** fournisseurs prêts, appels du jour et du mois, coût estimé.
- **Fournisseurs :** clés (chiffrées, jamais réaffichées, supprimables), test de connexion, choix des modèles, type de compte.
- **Routage :** ordre par tâche, avec la raison de chaque fournisseur sauté.
- **Coûts et confidentialité :**
  - modes **Zéro coût** (défaut), **Équilibré**, **Qualité** ;
  - plafond mensuel ;
  - **Local uniquement** ;
  - envois autorisés ;
  - Forge Bridge.
- **Historique :** sans clé ni contenu.

**Fournisseurs** (`src/ai/providers`) :
- **Appel direct depuis le navigateur :** Gemini, Groq, OpenRouter, Agnes AI.
- **Via Forge Bridge :** Cloudflare Workers AI, NVIDIA NIM.
- **Local :** l'IA de l'application PC (carte graphique), Ollama, LM Studio, le moteur local de Forge, WebLLM (carte graphique) et wllama (processeur, sans carte graphique : 1,1 ou 1,6 Go, éteint tant que tu ne l'as pas téléchargé).
- **Payants, éteints par défaut :** OpenAI, Anthropic. Les abonnements ChatGPT, Gemini et Claude ne donnent pas d'accès API et ne sont jamais utilisés.

**Règles de l'orchestrateur** (`src/ai/orchestrator.ts`) :
- **Capacités :** une tâche ne va qu'à un modèle capable de la faire (texte, JSON, images, transcription, long contexte).
- **Mode Zéro coût :** IA locale, offres gratuites et modèles au **prix 0 lu dans le catalogue** uniquement (OpenRouter : 14 sur 474 au 25/11/2026).
- **Erreurs :** une clé refusée met le fournisseur de côté. Un quota dépassé impose l'attente indiquée par le service. Une panne ou une réponse illisible fait passer au suivant. L'IA locale reste le dernier recours.
- **Confidentialité :** demande avant le premier envoi de chaque type de données (texte, audio, images) à chaque service.
- **Économie d'appels :** cache des réponses, 2 appels simultanés au plus par fournisseur.

**Dans le montage** :
- **Transcription « IA auto » :** Groq ou Gemini, sinon Whisper local, puis contrôle anti-hallucination.
- **Fenêtre du script :** « Analyse approfondie » et « Deuxième lecture éditoriale ».
- **Sous-titres :** « Corriger la ponctuation », qui refuse toute ligne dont les mots changent.
- **Assistant de montage :** il propose, tu valides chaque changement, Ctrl+Z annule. Les propositions sont vérifiées contre le projet réel : aucun plan ou temps inventé.

**Forge Bridge** (`bridge/`, facultatif, Node 20+) :
- clés dans le coffre de Windows ou de Linux, ou dans un fichier chiffré ;
- relais pour Cloudflare, NVIDIA et whisper.cpp ;
- répond seulement à Forge, avec un code d'appairage.

**Tests** :
- 27 tests de l'orchestrateur (mode Zéro coût, budget, clé invalide, quota, réseau coupé, secours, capacités, consentement, cache, débit, tâches) ;
- 5 tests du Bridge ;
- 5 tests sur les vrais services, lancés avec `FORGE_LIVE=1 npx vitest run tests/live.test.ts` :
  - catalogue OpenRouter réel ;
  - fausses clés refusées par Groq, OpenRouter, Agnes et Gemini.

**Pas encore testé faute de clé :** une vraie réponse de Groq, Gemini, OpenRouter, Agnes, Cloudflare ou NVIDIA.

## Production : voix radio, musique, export, cartes, montage en direct, IA locale

**Voix « radio »** (`src/engine/voicepro.ts`, choix Radio / Naturelle / Brute dans l'export). Elle est calculée une fois sur la prise, et l'aperçu entend la même voix que l'export. La chaîne :
1. coupe-bas 80 Hz (24 dB/octave) ;
2. égaliseur : −3 dB à 250 Hz, +3 dB à 3,5 kHz, +2 dB au-dessus de 12 kHz ;
3. dé-esseur dynamique : la bande 5–9 kHz baisse seulement quand un « s » domine le corps de la voix ;
4. niveleur qui rapproche phrases fortes et faibles ;
5. compresseur 3:1 et limiteur à −1 dBFS.

Le rapport qualité affiche l'écart fort / faible, les « s » et le grondement avant et après.

**Bibliothèque musicale** (bouton « Musique ») :
- **Mémoire :** tes morceaux sont gardés d'un projet à l'autre.
- **Mesures à l'ajout :** volume réel (LUFS), tempo, énergie, ambiance (modifiable).
- **Mixage :**
  - niveau calé sur la mesure (lit musical à −21 LUFS, puis −11 dB sous la voix) ;
  - boucle sur des mesures entières avec fondus croisés si le morceau est trop court ;
  - fondu final calé sur la fin.
- **Montage auto :** il choisit le morceau selon l'histoire et le profil créatif, en évitant la musique des dernières vidéos. Si tous les morceaux sont du même genre, il prend le plus proche de l'ambiance du récit.
- **Vrai début :** le silence d'introduction et la fin éteinte d'un morceau sont laissés de côté.
- **Ajout depuis une vidéo :** seul le son est gardé, copié sans perte. Les titres se modifient dans la liste.
- **Pack `.forgemusic` :** toutes tes musiques dans un seul fichier, à garder ou à ajouter sur un autre ordinateur. Il reste chez toi : Forge ne l'envoie nulle part.

**Export 1080p** :
- **Débits :** Haute 16 Mb/s (24 à 60 i/s) ; Maximale 30 Mb/s (45 à 60 i/s), sans perte visible.
- **Son :** AAC 256 kb/s.
- **Encodeur :** celui de la carte graphique quand il existe.
- **Contrôle :** le codec réellement utilisé est affiché, et le fichier relu vérifie la synchronisation.

**Cartes animées** (schéma « Carte ») :
1. tu choisis l'image de la carte, puis tu places chaque lieu d'un clic ;
2. la caméra va de lieu en lieu, le trajet se dessine, les épingles tombent avec leur étiquette ;
3. elle finit sur une vue d'ensemble.

Les schémas sans image affichent des monogrammes, et la carte des relations ne fait plus se chevaucher ses cartes.

**Montage en direct** (option du montage auto) :
1. **Rejeu :**
   - les cases découpées et numérotées sur chaque page ;
   - les coupes du rush sur la forme d'onde ;
   - les plans qui se posent avec leur raison (« révélation → effet fort Trame BD », « illustre "…" »).
2. **Lecture :** le **journal du montage** suit la vidéo.

**IA locale sur la carte graphique** (WebLLM, Apache 2.0, centre de contrôle IA) :
- Qwen 2.5 de 0,5 à 7 milliards de paramètres, hors ligne après le téléchargement ;
- taille choisie selon la mémoire vidéo ;
- versions 32 bits pour les cartes sans calcul 16 bits ;
- jamais utilisée sur une carte graphique émulée.

**Adaptation au PC** (`src/engine/hardware.ts`) :
- profil processeurs, mémoire et carte graphique ;
- Cohere Transcribe à partir de 8 Go de mémoire, Whisper small à partir de 4 Go, base en dessous ;
- aperçu de 50 à 100 % de la définition, baissé automatiquement pendant la lecture s'il saccade.

**Code** :
- les fenêtres se chargent à la demande ;
- les bibliothèques sont dans des fichiers séparés (fichier principal : de 1 225 à 148 Ko) ;
- `CLAUDE.md` et 6 skills dans `.claude/skills` pour travailler avec Claude Code.

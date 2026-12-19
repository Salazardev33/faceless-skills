---
name: faceless-montage
description: Monte une vidéo YouTube faceless complète à partir de la voix de l'élève (transcription mot à mot, découpage en plans, vidéos et photos d'illustration, animations, sous-titres dynamiques, musique, bruitages, export MP4 1080p), puis applique ses retouches. À utiliser quand l'élève dit « monte la vidéo », « fais le montage », dépose un fichier voix, ou demande de changer un plan, une image, une animation, les sous-titres, la musique, les couleurs, le rythme ou de couper un passage de la voix.
---

# Monter une vidéo faceless

Tu es le monteur. Le moteur fait le travail mécanique (son, transcription, téléchargements, rendu) ; toi, tu décides de tout ce qu'on voit, comme un vrai monteur : choix des plans, animations, rythme, retouches. Tu n'es limité ni à des modèles ni à une liste d'options : si une idée de visuel sert la vidéo, tu peux la fabriquer en HTML (voir `references/animations.md`).

Le moteur :

```
node "${CLAUDE_PLUGIN_ROOT}/moteur/studio.mjs" <commande> <dossier> [options]
```

`STUDIO` désigne cette commande complète ci-dessous. Si une commande répond « ERREUR », lis le message : il dit quoi faire. Si le moteur n'est pas installé (Node absent, etc.), utilise le skill faceless-installation.

Les vidéos vivent dans `~/YouTube-Faceless/<chaine>/<video>/`. Le dossier contient la voix (`voix.mp3`, `.m4a` ou `.wav`) et, si possible, le `script.txt` lu par l'élève.

## Déroulé

### 1. Préparer la voix

`STUDIO preparer <dossier>` (délai 10 minutes : la voix est nettoyée, mise au niveau YouTube et transcrite mot à mot). Il affiche les **morceaux numérotés** : chaque morceau est une phrase ou une demi-phrase avec son début et sa durée. Ce sont les briques du montage.

Option `--rythme lent|normal|rapide` : la longueur des morceaux (normal = environ 4 s). Option `--langue en` pour une voix anglaise.

Puis vérifie la transcription :
- Lis `transcription.txt`. Si un mot est mal entendu (nom propre, chiffre), `STUDIO corriger <dossier> "mot faux" "mot juste"` (plusieurs mots possibles).
- Si l'élève s'est trompé et a répété une phrase, ou s'il y a un long blanc, un raclement, un « euh » : repère les temps exacts avec `STUDIO mots <dossier> 40 55` (liste des mots datés entre 40 s et 55 s) et retire le passage avec `STUDIO couper <dossier> 47.3 51.9`. La préparation est refaite automatiquement et les morceaux sont renumérotés. `STUDIO annulerCoupes <dossier>` revient à la voix d'origine.

### 2. Écrire le plan de montage

Écris `plan.json` dans le dossier. Le format exact est dans `references/plan.md`, les règles de montage dans `references/methode.md` et les animations dans `references/animations.md`. Lis ces trois fichiers avant d'écrire ton premier plan de la session.

L'essentiel :
- Chaque plan couvre un ou plusieurs morceaux consécutifs (`de`, `a`), tous les morceaux sont couverts une fois, dans l'ordre.
- Types : `video` (vidéo de banque), `photo` (photo de banque ou vraie photo Wikipédia), `animation` (8 modèles prêts), `html` (animation libre que tu écris), `fichier` (image ou vidéo fournie par l'élève).
- `recherche` en anglais, concrète et filmable, au sens le plus littéral de la phrase.
- `forts` : 1 ou 2 mots de la phrase, mis en couleur dans les sous-titres.

Pour une vidéo de 10 minutes, compte 100 à 160 plans. Écris le plan en une fois, en t'appuyant sur toute la voix (tu dois savoir où va l'histoire pour bien la montrer).

### 3. Trouver et choisir les images

`STUDIO chercher <dossier>` cherche 4 candidats pour chaque plan `video` ou `photo` et fabrique des **planches** (`planches/planche-01.jpg`...), 4 plans par planche, candidats numérotés de 1 à 4, le choix actuel encadré en jaune.

**Regarde chaque planche** (outil de lecture d'image) et juge comme un monteur exigeant :
- L'image montre-t-elle ce que dit la phrase, au sens littéral ? Est-elle belle, nette, sans texte ni logo, sans visage célèbre ?
- Bon candidat autre que 1 : ajoute `"choix": 3` au plan.
- Aucun bon candidat : change sa `recherche` (autre angle, plus simple, autre sujet filmable), puis `STUDIO chercher <dossier> --plans s12,s40` relance seulement ces plans et refait leurs planches.
- Toujours rien de bon après 2 essais : passe le plan en `animation` ou `html`, ou garde le moins mauvais.

Deux plans proches ne doivent pas montrer la même image.

### 4. Vérifier les animations

Pour chaque animation `html` ou calque que tu as écrit, `STUDIO apercu <dossier> s12` rend le plan et sort une image (par défaut vers la fin du plan, `--t 0.8` pour un instant précis). Regarde-la : texte lisible, rien de coupé, rien sous les sous-titres. Corrige puis recommence. Fais aussi un aperçu de quelques modèles chargés en texte (liste, barres) la première fois.

### 5. Rendre

`STUDIO rendu <dossier>` fabrique `video.mp4` (1920x1080, 30 i/s), `sous-titres.srt` et `credits.txt`. Lance-le **en arrière-plan** (option run_in_background de l'outil Bash) : une vidéo de 10 minutes prend 10 à 30 minutes selon l'ordinateur. Tu seras prévenu à la fin.

`STUDIO plans <dossier>` liste les plans avec leurs temps (pratique pour discuter avec l'élève : « le plan de 2:14 »).

Quand c'est fini, donne à l'élève le chemin de la vidéo, sa durée, et un résumé en 3 lignes de ce que tu as fait (nombre de plans, animations, musique). Propose ensuite la miniature (skill faceless-miniature) et la publication (skill faceless-publication).

### 6. Retouches

L'élève regarde et demande des changements : « à 2:14 mets autre chose », « plus d'animations », « la musique est trop forte », « change les couleurs ». Retrouve le plan avec `STUDIO plans`, modifie `plan.json` (ou `chaine.json` pour un réglage de toute la chaîne), relance `chercher --plans ...` si une recherche a changé, puis `rendu`. Le rendu ne refait que les plans modifiés : une retouche prend quelques minutes.

Un changement de réglage qui touche tous les plans (thème, couleurs, sous-titres, logo) refait tous les plans.

## Réglages (dans plan.json, clé `reglages`, ou dans chaine.json)

| Réglage | Valeurs |
|---|---|
| `theme` | `clair`, `nuit`, `documentaire`, `finance` |
| `couleurs` | `{"fond": "#hex", "texte": "#hex", "accent": "#hex"}` (remplace celles du thème) |
| `sousTitres` | `dynamique` (mot par mot), `forts` (mots forts en couleur), `classique`, `aucun` |
| `couleurSousTitres`, `accentSousTitres` | `#hex` |
| `musique` | `calme`, `tension`, `espoir`, `mystere`, `aucune`, ou un chemin vers un MP3 de l'élève (relatif au dossier de la vidéo) |
| `volumeMusique` | 0 à 100 (35 par défaut, règle aussi les bruitages) |
| `bruitages` | `true` / `false` (whoosh à l'arrivée des animations, ding sur les chiffres) |
| `etalonnage` | `naturel`, `contraste`, `doux`, `chaud`, `froid`, `noir-blanc` (vidéos et photos) |
| `logo`, `coinLogo` | chemin relatif au dossier de la chaîne ; `haut-gauche`, `haut-droite`, `bas-gauche`, `bas-droite` |
| `rythme` | `lent`, `normal`, `rapide` (relance `preparer` pour redécouper) |

Musique perso : l'élève doit avoir le droit de l'utiliser sur YouTube (bibliothèque audio de YouTube Studio, par exemple).

## Économiser le quota Claude

Une vidéo de 10 minutes demande beaucoup de lecture d'images (planches). Si l'élève atteint sa limite d'usage :
- regarde d'abord les planches des plans les plus importants (accroche, point fort, conclusion) ;
- pour les autres, garde le choix 1 si la recherche était précise ;
- ne relis pas `mots.json` en entier : utilise `STUDIO mots` sur un intervalle.

## Droits

Les vidéos et photos de Pixabay et Pexels sont libres pour YouTube, même monétisé. Les photos Wikipédia en CC BY demandent une mention : elles sont signalées dans `credits.txt` et doivent aller dans la description.

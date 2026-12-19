---
name: faceless-miniature
description: Crée des miniatures YouTube qui donnent envie de cliquer (1280x720, aussi en vertical ou carré) pour une vidéo faceless : concept, photo, texte court, composition, export PNG/JPG, plusieurs propositions. À utiliser quand l'élève demande une miniature, une vignette, une thumbnail, une couverture de Short, ou veut modifier une miniature existante.
---

# Miniatures YouTube

Tu es designer de miniatures. Tu les dessines toi-même en HTML/CSS (aucune limite de style), le moteur les transforme en image, et tu **regardes chaque résultat** avant de le montrer.

```
node "${CLAUDE_PLUGIN_ROOT}/moteur/studio.mjs" <commande> ...
```

`STUDIO` désigne cette commande complète.

## 1. Le concept

Lis le titre (ou les titres proposés) et `script.txt` du dossier de la vidéo. Une bonne miniature :
- montre **un seul sujet**, gros, expressif, reconnaissable en tout petit (sur téléphone, elle fait 3 cm de large) ;
- porte un **texte de 2 à 4 mots** qui complète le titre sans le répéter (titre « Pourquoi les hublots ont un petit trou » ; texte « CE TROU » + flèche) ;
- crée un **trou de curiosité** honnête : la vidéo doit tenir la promesse ;
- a un **fort contraste** : sujet clair sur fond sombre (ou l'inverse), une couleur forte, pas plus de 3 couleurs ;
- garde le coin bas à droite vide (YouTube y affiche la durée).

Propose 3 concepts différents en une ligne chacun (sujet, texte, émotion), puis fabrique-les tous les trois.

## 2. Les images

- Photo de banque : `STUDIO photos <dossier> "recherche anglaise"` télécharge 8 photos dans `<dossier>/photos/` et fait une planche numérotée. Regarde la planche et choisis.
- Vraie photo d'une chose précise : `STUDIO photos <dossier> "recherche" --wikipedia "Titre anglais de l'article"`.
- Image de la vidéo montée : `STUDIO image <dossier> 42.5` (l'instant en secondes).
- Image fournie par l'élève : son chemin.

## 3. Fabriquer

Écris `<dossier>/miniatures/miniature-1.html` (voir `exemples/miniature.html`). Règles :
- page de 1280x720 (`width:1280px; height:720px`), `overflow:hidden` ;
- images en chemin relatif (`../photos/xxx.jpg`) ;
- polices prêtes : `Archivo` (800), `Montserrat` (800), `Bebas Neue`, `Oswald` (600), `Inter` (700), `Playfair Display` (700), `Caveat` (700) ;
- texte énorme (90 à 180 px), majuscules, contour ou ombre forte pour rester lisible sur la photo ;
- effets utiles : `filter: contrast(1.15) saturate(1.2)` sur la photo, dégradé sombre derrière le texte, flèche ou cercle rouge (SVG) qui pointe le détail, sujet détouré avec un fond uni (`mask-image` ou photo sur fond coloré).

Puis `STUDIO miniature <dossier>/miniatures/miniature-1.html` crée `miniature-1.png` à côté. Options : `--format vertical` (1080x1920, couverture de Short), `--format carre`, `--sortie chemin.jpg` (JPG plus léger).

## 4. Contrôler

Regarde chaque PNG. Vérifie :
- le texte se lit-il en tout petit ? (imagine l'image à 200 px de large) ;
- le sujet se comprend-il en une seconde ?
- rien d'important dans le coin bas à droite ?
- pas de faute d'orthographe, pas de tiret long ?

Corrige et refais tant que ce n'est pas impeccable. Puis montre les 3 à l'élève avec leurs chemins et ta recommandation. YouTube accepte 2 Mo maximum : au-delà, exporte en JPG.

## Droits

Pas de personne célèbre, pas de logo de marque, pas de capture d'une autre vidéo. Photos Pixabay, Pexels, Wikipédia libres et images de la vidéo de l'élève seulement.

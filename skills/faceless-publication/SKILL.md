---
name: faceless-publication
description: Prépare la mise en ligne d'une vidéo faceless montée - titres, description, chapitres, tags, crédits, commentaire épinglé - et découpe les meilleurs passages en Shorts verticaux 9:16 avec sous-titres. À utiliser quand l'élève demande les titres, la description, les tags, les chapitres, des Shorts, ou « prépare la publication ».
---

# Publication et Shorts

```
node "${CLAUDE_PLUGIN_ROOT}/moteur/studio.mjs" <commande> ...
```

`STUDIO` désigne cette commande complète. La vidéo doit être montée (`video.mp4` présent, skill faceless-montage).

## 1. Le texte YouTube

Lis `script.txt` (ou `transcription.txt`), puis `STUDIO plans <dossier>` pour les temps, et `credits.txt`.

Écris `<dossier>/publication.md` avec :

- **5 titres** de 45 à 65 caractères, chacun avec un angle différent (question, contraste, chiffre du script, révélation, conséquence). Le titre donne envie et la vidéo tient la promesse : aucune exagération que la vidéo ne prouve pas. Mets ta recommandation en premier.
- **Description** : 2 phrases d'accroche (ce sont les seules visibles avant « plus »), un paragraphe de résumé, une question pour les commentaires, puis les chapitres, puis les crédits.
- **Chapitres** : la première ligne est obligatoirement `0:00`, au moins 3 chapitres, chacun d'au moins 10 secondes, un titre de 2 à 6 mots par grande partie. Prends les temps dans `STUDIO plans` (début du plan où commence la partie).
- **Crédits** : recopie chaque ligne de `credits.txt` marquée « MENTION OBLIGATOIRE » (photos Wikipédia sous licence CC BY). Les autres sources (Pixabay, Pexels) n'en demandent pas.
- **Tags** : 10 à 15 mots-clés séparés par des virgules, du plus précis au plus large.
- **Commentaire épinglé** : une question simple qui donne envie de répondre.

Jamais de tiret long. Pas de lien inventé.

## 2. Les Shorts

Choisis 2 à 5 passages de 25 à 60 secondes qui tiennent seuls :
- ils commencent par une phrase qui accroche sans contexte (une question, un chiffre, un fait surprenant) ;
- ils finissent sur une phrase conclusive (pas au milieu d'une idée) ;
- ils contiennent l'information la plus étonnante de la vidéo.

Pour chacun : `STUDIO short <dossier> --de 63 --a 112 --nom short-1` (temps en secondes). Le moteur cale l'extrait sur les plans les plus proches, recadre en 1080x1920, refait les sous-titres en gros et reprend le son mixé. Les animations sont remises en page en vertical automatiquement ; vérifie une animation `html` libre avec `STUDIO apercu <dossier> s12 --vertical`.

Regarde une image de chaque Short (`STUDIO apercu`) avant de le livrer. Ajoute dans `publication.md`, pour chaque Short : son fichier, un titre de moins de 60 caractères et 3 hashtags.

## 3. Rappel pour l'élève

Dans YouTube Studio : importer `video.mp4`, coller titre, description et tags, importer la miniature, ajouter `sous-titres.srt` dans l'onglet Sous-titres (meilleur référencement), cocher « contenu modifié ou synthétique » seulement si la vidéo contient des images générées par IA réalistes.

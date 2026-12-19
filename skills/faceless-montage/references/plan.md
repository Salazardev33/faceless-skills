# Format de plan.json

```json
{
  "reglages": { "theme": "nuit", "musique": "mystere" },
  "plans": [
    { "de": 0, "a": 0, "type": "video", "recherche": "old paper clips on desk", "rechercheAlt": "office desk papers", "forts": ["trombone"] },
    { "de": 1, "a": 1, "type": "photo", "wikipedia": "Paper clip", "recherche": "paper clip macro" },
    { "de": 2, "a": 4, "type": "animation", "modele": "liste", "donnees": { "titre": "Trois usages oubliés", "items": [ { "label": "Crochet de serrure" }, { "label": "Support de téléphone" }, { "label": "Marque-page" } ] } },
    { "de": 5, "a": 5, "type": "animation", "modele": "chiffre", "donnees": { "valeur": 1899, "titre": "l'année du brevet" } },
    { "de": 6, "a": 6, "type": "html", "fichier": "animations/carte-norvege.html" },
    { "de": 7, "a": 7, "type": "video", "recherche": "factory machine bending wire", "calque": "animations/milliards.html", "choix": 2, "debut": 3.5 },
    { "de": 8, "a": 8, "type": "fichier", "fichier": "mes-images/photo-grand-pere.jpg", "mouvement": "dezoom" }
  ]
}
```

## Champs communs

| Champ | Rôle |
|---|---|
| `de`, `a` | premier et dernier morceau couverts (numéros affichés par `preparer` et `morceaux`). `a` vaut `de` si absent. |
| `type` | `video`, `photo`, `animation`, `html`, `fichier` |
| `forts` | 1 ou 2 mots de la phrase, copiés à l'identique, mis en couleur dans les sous-titres. Jamais un article ou une préposition. Les nombres sont toujours mis en couleur. |
| `sousTitres` | `false` pour masquer les sous-titres sur ce plan (quand le texte est déjà écrit à l'écran). |
| `calque` | page HTML à fond transparent posée par-dessus le plan (titre, flèche, chiffre qui apparaît sur une vidéo...). |
| `son` | `whoosh`, `ding` ou `aucun` : force le bruitage à l'arrivée du plan. |
| `etalonnage` | change l'étalonnage de ce plan seulement. |

Le plan s'appelle `s<de>` (exemple : le plan qui commence au morceau 12 est `s12`). C'est ce nom qu'utilisent `chercher --plans`, `apercu` et les planches.

## Par type

**video** : `recherche` (2 à 4 mots anglais, concrets : un sujet + une action ou un lieu), `rechercheAlt` (recherche plus large si la première ne donne rien), `choix` (1 à 4, rempli après avoir regardé la planche), `debut` (secondes à sauter au début du clip, s'il commence mal).

**photo** : `recherche` (banque de photos) et/ou `wikipedia` (titre ANGLAIS exact de l'article : « Eiffel Tower », « Minitel ») pour une vraie photo d'une chose précise et reconnaissable. `mouvement` : `zoom` (défaut), `dezoom`, `fixe`. `choix` comme pour video.

**animation** : `modele` + `donnees`, voir `animations.md`.

**html** : `fichier` (chemin relatif au dossier de la vidéo), voir `animations.md`.

**fichier** : `fichier` (image ou vidéo fournie par l'élève, chemin relatif au dossier de la vidéo). `debut` et `mouvement` comme au-dessus.

## Fichiers du dossier

| Fichier | Qui l'écrit | Contenu |
|---|---|---|
| `voix.mp3` | l'élève | la voix off |
| `script.txt` | toi (skill faceless-script) ou l'élève | le texte lu ; s'il existe, les sous-titres reprennent son orthographe exacte |
| `morceaux.json`, `mots.json`, `transcription.txt` | `preparer` | morceaux numérotés, mots datés, texte entendu |
| `coupes.json` | `couper` | passages retirés de la voix |
| `plan.json` | toi | le montage |
| `candidats.json` | `chercher` | les 4 candidats de chaque plan |
| `planches/`, `apercus/` | le moteur | images de contrôle |
| `animations/` | toi | pages HTML |
| `video.mp4`, `sous-titres.srt`, `credits.txt`, `shorts/` | `rendu`, `short` | le résultat |
| `.cache/` | le moteur | fichiers intermédiaires (supprimable une fois la vidéo publiée) |

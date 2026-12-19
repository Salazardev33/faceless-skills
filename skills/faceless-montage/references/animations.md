# Animations

Deux façons d'animer : les **modèles** (rapides, propres, aux couleurs du thème) et le **HTML libre** (tout ce que tu peux imaginer).

## 1. Modèles (`"type": "animation"`)

Chaque élément de liste apparaît au moment où la voix le prononce (calé automatiquement sur les mots).

| modele | donnees | Pour |
|---|---|---|
| `titre` | `titre` (2 à 7 mots), `sousTitre` facultatif | changement de partie, phrase clé |
| `chiffre` | `valeur` (nombre), `prefixe`, `suffixe` (unité : « € », « % », « km »), `titre` (ce que c'est, 2 à 6 mots) | un nombre fort dit dans la phrase ; il est compté de 0 jusqu'à la valeur (sauf une année) |
| `citation` | `titre` = la phrase DITE mot pour mot, `sousTitre` = l'auteur s'il est nommé | une phrase forte |
| `liste` | `titre` facultatif, `items`: 2 à 5 × `{ "label": "1 à 5 mots repris de la voix" }` | énumération |
| `barres` | `titre`, `suffixe`, `items`: 2 à 5 × `{ "label", "valeur" }` (toutes dites dans la voix) | comparaison de valeurs |
| `courbe` | `titre`, `suffixe`, `items`: 3 à 8 × `{ "label": "date", "valeur" }` | évolution dans le temps |
| `versus` | `titre` facultatif, `items`: exactement 2 × `{ "label", "detail" }` | deux options opposées |
| `frise` | `titre` facultatif, `items`: 3 à 5 × `{ "label": "date", "detail": "fait en 2 à 6 mots" }` | chronologie |

Les couleurs viennent du thème (`clair`, `nuit`, `documentaire`, `finance`) ou des `couleurs` des réglages.

## 2. HTML libre (`"type": "html"` ou `"calque"`)

Tu écris une page HTML dans `animations/<nom>.html`. Le moteur l'ouvre dans un vrai navigateur et la filme image par image : tout ce qui s'affiche dans une page web peut devenir un plan (texte animé, schéma SVG, carte, compteur, collage de photos, graphique, effet de typo).

### Règles techniques

- **Taille** : la page fait 1920x1080 (et 1080x1920 dans un Short vertical). Utilise `100vw` / `100vh` et des tailles en `vw` / `vh` pour que la page s'adapte aux deux formats.
- **Le temps** : anime avec des **animations CSS** (`@keyframes`, `animation-delay`) ou l'API Web Animations. Le moteur les met en pause et les place exactement à chaque image : le rendu est parfait et identique à chaque fois. Le temps 0 = le début du plan.
- **Animation en JavaScript** (canvas, compteur, calcul) : définis `window.seek = (t) => { ... }` qui dessine l'état exact à l'instant `t` en secondes. Pas de `setTimeout`, `setInterval` ni `requestAnimationFrame` : le temps réel n'avance pas pendant le rendu.
- **Couleurs du thème** : variables CSS `var(--bg)`, `var(--ink)` (texte), `var(--acc)` (couleur forte), injectées automatiquement.
- **Polices disponibles** sans rien charger : `Archivo` (600, 800), `Inter` (500, 700), `Montserrat` (800), `Bebas Neue`, `Oswald` (600), `Playfair Display` (700), `Serif4` (600, 700), `Caveat` (700, manuscrite), `JetBrains Mono` (700).
- **Images** : chemins relatifs à la page (`../photos/x.jpg`, `../mes-images/y.png`). Télécharge une photo avec `STUDIO photos <dossier> "recherche"` si besoin. Une vidéo `<video src="...">` est aussi calée image par image.
- **Sous-titres** : ils occupent le bas de l'écran (environ 20 %). Laisse cette zone vide, ou mets `"sousTitres": false` sur le plan si la page écrit déjà la phrase.
- **Calque** : même chose avec `body { background: transparent }`. Seul ce que tu dessines apparaît par-dessus la vidéo.
- **Durée** : la page est filmée pendant tout le plan. Après la dernière animation CSS, la dernière image est tenue jusqu'à la fin du plan.

### Exemple : animation plein écran

```html
<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin:0; width:100vw; height:100vh; background:var(--bg); color:var(--ink);
         display:grid; place-items:center; font-family:Archivo; overflow:hidden }
  .big { font-size:14vw; font-weight:800; color:var(--acc); animation:pop .7s cubic-bezier(.2,.9,.2,1) both }
  .sub { font:500 3vw Inter; text-align:center; animation:up .5s .45s both }
  @keyframes pop { from { transform:scale(.3); opacity:0 } to { transform:none; opacity:1 } }
  @keyframes up  { from { transform:translateY(4vh); opacity:0 } to { opacity:1 } }
</style></head><body>
  <div><div class="big">6 KM</div><div class="sub">le trou le plus profond jamais creusé</div></div>
</body></html>
```

### Exemple : calque sur une vidéo

```html
<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin:0; width:100vw; height:100vh; background:transparent }
  .tag { position:absolute; left:6vw; top:8vh; background:var(--acc); color:#fff;
         font:800 3.4vw Archivo; padding:.35em .8em; animation:in .5s .2s both }
  @keyframes in { from { transform:translateX(-120%) } to { transform:none } }
</style></head><body><div class="tag">MILLIARDS PAR AN</div></body></html>
```

### Exemple : compteur en JavaScript

```html
<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin:0; width:100vw; height:100vh; background:var(--bg); display:grid; place-items:center }
  #n { font:800 16vw Archivo; color:var(--acc); font-variant-numeric:tabular-nums }
</style></head><body><div id="n">0</div>
<script>
  const el = document.getElementById("n");
  window.seek = (t) => {
    const k = Math.min(1, t / 1.5), ease = 1 - Math.pow(1 - k, 3);
    el.textContent = Math.round(ease * 12000).toLocaleString("fr-FR") + " m";
  };
</script></body></html>
```

Après avoir écrit une page : `STUDIO apercu <dossier> s<de>` et regarde l'image. Pour vérifier un instant précis du mouvement : `--t 0.3`.

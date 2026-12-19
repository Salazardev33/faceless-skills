---
name: faceless-installation
description: Installe et vérifie le studio de montage YouTube faceless sur l'ordinateur (Node.js, ffmpeg, navigateur des animations, modèle de transcription, clé Pixabay gratuite, dossier de la chaîne). À utiliser au premier lancement du pack, quand l'élève dit « installe le studio », « configure le pack faceless », ou quand une commande du moteur échoue (ERREUR, Node trop ancien, Chromium introuvable, clé refusée).
---

# Installer le studio faceless

Tu installes le studio de l'élève, pas à pas, en lui parlant simplement (c'est souvent un débutant complet). Tu fais toi-même tout ce qui peut se faire en ligne de commande. Tu ne lui demandes une action que quand elle est impossible pour toi (créer un compte, cliquer sur un installateur, coller une clé).

Le moteur se lance toujours ainsi (guillemets compris) :

```
node "${CLAUDE_PLUGIN_ROOT}/moteur/studio.mjs" <commande>
```

Dans la suite, `STUDIO` désigne cette commande complète.

## 1. Node.js (20 ou plus récent)

Lance `node -v`.

- Version 20 ou plus : passe à l'étape 2.
- Absent ou trop ancien :
  - **Mac** : si `brew -v` répond, lance `brew install node`. Sinon, demande à l'élève de télécharger la version « LTS » sur https://nodejs.org, d'ouvrir le fichier .pkg et de suivre l'installateur, puis de te dire « c'est fait ». Ensuite il faut parfois redémarrer Claude Code pour que `node` soit trouvé : dis-le-lui si `node -v` échoue encore.
  - **Windows** : lance `winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements`. Si winget n'existe pas, même méthode qu'au-dessus avec le fichier .msi de nodejs.org. Redémarrer Claude Code ensuite.
  - **Linux** : utilise le gestionnaire de paquets de la distribution (Node 20 ou plus).

## 2. Le moteur

Lance `STUDIO verifier` avec un délai long (10 minutes). Au premier lancement, il installe tout seul ffmpeg, la transcription et le navigateur qui dessine les animations (2 à 5 minutes, environ 400 Mo). Préviens l'élève que c'est normal que ce soit long.

Si une ligne affiche MANQUE :
- **ffmpeg** ou **navigateur** : relance `STUDIO verifier`. Si l'erreur persiste, supprime le dossier `~/.faceless/moteur/node_modules` (après avoir vérifié son chemin exact) puis relance.
- **banque de vidéos** : étape 3.

Puis lance `STUDIO modele` (délai 10 minutes) : il télécharge une fois pour toutes le modèle de transcription (environ 560 Mo). Il tourne ensuite sans internet ni clé.

## 3. La clé Pixabay (gratuite, obligatoire)

Les vidéos d'illustration viennent de Pixabay. Explique à l'élève :
1. Crée un compte gratuit sur https://pixabay.com (bouton « S'inscrire »).
2. Une fois connecté, ouvre https://pixabay.com/api/docs/
3. Descends jusqu'à la partie « Parameters » : sur la ligne « key », ta clé est écrite (une suite de chiffres et de lettres). Copie-la et colle-la ici.

Quand il la colle : `STUDIO cle pixabay LA_CLE`. Le moteur la teste. Si elle est refusée, demande-lui de la recopier sans espace.

Optionnel : s'il a déjà une clé Pexels, `STUDIO cle pexels LA_CLE` ajoute une deuxième banque.

## 4. Le dossier de la chaîne

Toutes les vidéos vivent dans `~/YouTube-Faceless/<nom-de-la-chaine>/<nom-de-la-video>/`. Demande le nom de la chaîne et son thème, puis crée le dossier de la chaîne et son fichier `chaine.json` (réglages communs à toutes ses vidéos) :

```json
{
  "nom": "Nom de la chaîne",
  "sujet": "De quoi parle la chaîne, en une phrase",
  "reglages": {
    "theme": "clair",
    "sousTitres": "dynamique",
    "musique": "calme",
    "volumeMusique": 35
  }
}
```

Thèmes : `clair`, `nuit`, `documentaire`, `finance`. On peut aussi donner ses propres couleurs (`"couleurs": {"fond": "#101820", "texte": "#ffffff", "accent": "#ff5a36"}`) et un logo (`"logo": "logo.png"` posé dans le dossier de la chaîne, `"coinLogo": "haut-droite"`). Tous les réglages sont décrits dans le skill faceless-montage (`references/plan.md`).

Sur un ordinateur de 16 Go de mémoire ou plus, `STUDIO reglage parallele 3` accélère les rendus.

## 5. Fin

Relance `STUDIO verifier` : tout doit être OK. Explique à l'élève la suite en 3 lignes :
1. « Trouve-moi des idées de vidéos » puis « écris le script » (skill faceless-script).
2. Il enregistre sa voix (téléphone ou micro, pièce calme) et dépose le fichier dans le dossier de la vidéo sous le nom `voix.mp3`.
3. « Monte la vidéo » (skill faceless-montage), puis « fais la miniature » et « prépare la publication ».

Astuce à lui donner : pour ne pas valider chaque commande à la main, il peut autoriser les commandes `node` dans Claude Code quand la question apparaît (« Yes, and don't ask again »).

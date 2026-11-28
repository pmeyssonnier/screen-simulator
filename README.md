# Simulateur d'écrans

Vérifier le rendu d'une page web sur différentes tailles d'écran — GSM, tablettes
(Android / iOS) et PC — depuis un PC. Deux outils, un seul catalogue d'appareils.

| Outil | À quoi il sert | Comment |
|---|---|---|
| **Simulateur interactif** (`index.html`) | Regarder et manipuler la page dans plusieurs écrans côte à côte | Ouvrir la page (en ligne, ou double-clic sur `index.html`) |
| **Banc** (`banc/simu.js`) | Captures + contrôles automatiques + rapport HTML | `node banc/simu.js <url>` |

## Installation (pour le banc)

Node.js 20 ou supérieur est requis.

```sh
npm install
npx playwright install chromium
```

Le simulateur interactif ne demande aucune installation.

## Le banc

```sh
node banc/simu.js https://exemple.be/page.html            # sélection type : 10 appareils
node banc/simu.js <url> --type gsm --os android           # tous les GSM Android
node banc/simu.js <url> --appareils "iphone 15, pixel 7"  # par nom ou identifiant
node banc/simu.js <url> --marque samsung --les-deux       # portrait ET paysage
node banc/simu.js <url> --taille 320x480,1280x720         # tailles libres
node banc/simu.js --liste                                 # le catalogue
node banc/simu.js --aide                                  # toutes les options
```

Résultat dans `rapport/` : `index.html` (synthèse + une capture par appareil, à ouvrir
dans le navigateur), `rapport.json` (les mêmes mesures, pour un script) et les captures.

### Ce qui est contrôlé

| Contrôle | Classement |
|---|---|
| Débordement horizontal de la page (avec les éléments fautifs) | échec |
| Balise `<meta name="viewport">` absente (GSM / tablette) | échec |
| Viewport plus large que l’écran émulé (GSM / tablette) | échec |
| Cible tactile sous 24 px (minimum WCAG 2.2) | échec |
| Chargement impossible, réponse HTTP ≥ 400 | échec |
| Cible tactile sous 44 px (taille conseillée) | avertissement |
| Texte affiché sous 12 px | avertissement |
| Champ de saisie sous 16 px sur iOS (Safari zoome à la saisie) | avertissement |
| Zoom de l'utilisateur bloqué par la balise viewport | avertissement |
| Erreur JavaScript / console | avertissement |

`--strict` renvoie le code de sortie 1 dès qu'un appareil est en échec (utile en
intégration continue). Les tailles sont mesurées **telles qu'affichées** : un `zoom` CSS
sur la page et la réduction initiale du navigateur mobile sont pris en compte.
Les éléments masqués par un ancêtre transparent sont ignorés.

## Le simulateur interactif

Saisir l'adresse, cocher les appareils (filtre par type, système, marque, modèle ou
largeur), basculer portrait / paysage, régler le zoom. L'adresse de la page mémorise la
configuration : adresse, sélection (même vide), orientation, zoom, barres du navigateur
et ouverture du volet. Un lien partagé prend priorité sur les préférences locales.
Changer les réglages conserve la navigation et les saisies dans les aperçus.

**Un cadre reste vide ?** Le site interdit l'affichage dans une autre page (en-tête
`X-Frame-Options` ou `frame-ancestors`, posé par l'hébergeur). Deux solutions :

- lancer le **relais** : `node banc/servir.js https://adresse-du-site 8080`, puis
  `localhost:8080` dans le simulateur (le relais re-sert le site sans cet en-tête) ;
- tester une **copie locale** : `node banc/servir.js chemin/du/site 8080` ;
- utiliser le **banc**, qui n'est pas concerné.

## Limites

- On reproduit la **taille** de l'écran (pixels CSS), la densité, le tactile et le
  user-agent — pas l'appareil. Le simulateur interactif ne reproduit que la taille.
- Un « iPhone » émulé tourne sous Chromium, pas sous Safari : les défauts propres à iOS
  (clavier virtuel, hauteur `100vh`, encoche) ne se voient que sur un vrai appareil.
- La taille qui compte est le viewport CSS, pas la résolution physique : un iPhone 15
  fait 393 × 852, pas 1179 × 2556.

## Catalogue des appareils

`appareils.js` est **généré** par `banc/gen-catalogue.js` à partir des descripteurs de
Playwright, complétés d'entrées saisies à la main (iPad récents, PC). Pour ajouter un
appareil : l'ajouter dans `CHOIX` (connu de Playwright) ou `MANUEL` (sinon), puis
`npm run catalogue`.

### Mesurer un vrai appareil

`mesure.html` affiche, sur l'appareil qui l'ouvre, la taille de son écran, sa fenêtre, sa
densité et la ligne prête à coller dans le catalogue. Pour l'ouvrir depuis un GSM branché
sur le même Wi-Fi que le PC :

```sh
node banc/servir.js . 8080 --reseau
```

puis, sur le GSM, l'adresse affichée suivie de `/mesure.html`.

## Organisation

```
index.html, css/, js/   simulateur interactif (statique, scripts classiques : s'ouvre en file://)
mesure.html             page à ouvrir sur un vrai appareil pour relever ses valeurs
appareils.js            catalogue unique (navigateur + Node)
banc/simu.js            banc : émulation, captures, classement
banc/controles.js       les contrôles exécutés dans la page
banc/rapport.js         rapport HTML + JSON
banc/gen-catalogue.js   génération du catalogue
banc/servir.js          petit serveur statique local
tests/                  npm test
```

Seul le simulateur interactif est publié (`.vercelignore` exclut `banc/` et `tests/`).

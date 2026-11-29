# Simulateur d’écrans

Comparer le rendu d’une page web sur des GSM, tablettes et ordinateurs depuis un même poste. Le projet associe des aperçus interactifs, un banc de contrôle automatisé et une page de mesure pour les appareils réels.

L’interface est en français. Le simulateur et la page de mesure sont des pages statiques, sans étape de compilation.

| Outil | Usage | Point d’entrée |
|---|---|---|
| Simulateur interactif | Afficher une page dans plusieurs tailles d’écran et interagir avec elle | [index.html](index.html) |
| Banc de contrôle | Émuler des appareils, prendre des captures et produire un rapport | [banc/simu.js](banc/simu.js) |
| Serveur local et relais | Servir un dossier ou afficher un site distant dans les aperçus | [banc/servir.js](banc/servir.js) |
| Mesure d’un appareil | Relever les dimensions CSS, la densité et le user-agent d’un appareil réel | [mesure.html](mesure.html) |

## Démarrage rapide

### Ouvrir le simulateur

Télécharger le dépôt ou le cloner :

```sh
git clone https://github.com/pmeyssonnier/screen-simulator.git
cd screen-simulator
```

Ouvrir `index.html` dans un navigateur, saisir l’adresse d’une page, puis cliquer sur **Afficher**. Cocher les appareils à comparer dans le volet **Appareils**.

Cette utilisation ne nécessite ni Node.js ni installation de dépendances. Les restrictions d’affichage imposées par le site testé peuvent toutefois empêcher son ouverture dans un cadre ; voir [Dépannage](#dépannage).

### Tester une page de son poste, pas à pas

Cas le plus courant : la page à tester est un fichier sur le poste, par exemple `C:/Sites/mon-site/page.html`. Seul Node.js est nécessaire, sans installation de dépendances.

1. Ouvrir un terminal dans le dossier du simulateur et servir le dossier qui contient la page :

   ```sh
   cd screen-simulator
   node banc/servir.js "C:/Sites/mon-site" 8080
   ```

   Le terminal affiche « Dossier … servi sur http://localhost:8080 ». Le laisser ouvert.

2. Ouvrir `index.html` dans le navigateur (double-clic sur le fichier).

3. Saisir l’adresse de la page dans le champ du haut, puis cliquer sur **Afficher** :

   ```text
   http://localhost:8080/page.html
   ```

4. Cocher les appareils à comparer dans le volet **Appareils** ; régler au besoin l’orientation et le zoom.

5. Après une modification de la page, cliquer sur **Recharger** pour rafraîchir tous les cadres.

6. Pour terminer, revenir au terminal et arrêter le serveur avec `Ctrl+C`.

Sous Windows, [demarrer.bat](demarrer.bat) enchaîne les étapes 1 et 2 ; voir [Démarrage en un double-clic sous Windows](#démarrage-en-un-double-clic-sous-windows).

Le simulateur retient l’adresse et les appareils : les fois suivantes, les étapes 1 et 2 suffisent. Si le terminal signale que le port est déjà utilisé, fermer l’ancien terminal ou choisir un autre port (`8081`) et adapter l’adresse.

### Démarrage en un double-clic sous Windows

Le fichier [demarrer.bat](demarrer.bat) lance le serveur local ou le relais, ouvre le simulateur dans le navigateur et affiche l’adresse à saisir. Il nécessite Node.js, sans installation de dépendances.

1. Double-cliquer sur `demarrer.bat`.
2. À la question « Dossier ou site », répondre selon ce qu’il faut afficher :

   | Réponse | Effet | Adresse à saisir dans le simulateur |
   |---|---|---|
   | Un dossier du poste, par exemple `C:\Sites\mon-site` | Sert ce dossier | Une des adresses listées dans la fenêtre, par exemple `http://localhost:8080/page.html` |
   | Un site en ligne, `https://exemple.be` ou `exemple.be` | Relaie ce site, y compris s’il refuse les cadres | `http://localhost:8080/`, sans rien ajouter |
   | Touche Entrée seule | Sert le dossier du simulateur | `http://localhost:8080/` suivi du nom de la page |

3. Saisir l’adresse indiquée dans le simulateur, puis cliquer sur **Afficher**.
4. Laisser la fenêtre du serveur ouverte pendant les essais ; `Ctrl+C` l’arrête.

Variantes :

- **Glisser-déposer** : glisser le dossier de la page sur `demarrer.bat` évite de saisir son chemin.
- **Ligne de commande** : `demarrer.bat "C:\Sites\mon-site"` ou `demarrer.bat exemple.be`. Un second argument change le port : `demarrer.bat exemple.be 8081`.

En cas de problème :

- **« Node.js est introuvable »** : installer Node.js depuis <https://nodejs.org>, puis relancer.
- **« Introuvable »** : le dossier n’existe pas. Pour un site, écrire son adresse complète avec `https://`.
- **Le serveur s’arrête aussitôt** : le port est déjà pris, souvent par une ancienne fenêtre de `demarrer.bat`. La fermer, ou choisir un autre port.
- **Cadres vides dans le simulateur** : vérifier que la fenêtre du serveur est toujours ouverte et que l’adresse saisie est bien celle qu’elle affiche.

### Lancer les outils en ligne de commande

Le banc et les tests nécessitent **Node.js 20 ou supérieur**, npm et Chromium installé par Playwright. Depuis la racine du dépôt :

```sh
npm ci
npx playwright install chromium
```

Démarrer le serveur local :

```sh
npm run servir -- . 8080
```

Ouvrir `http://localhost:8080/index.html`. Pour un premier essai sans site externe, saisir `http://localhost:8080/tests/fixtures/propre.html` dans le simulateur.

Dans un second terminal, exécuter le banc sur cette même page témoin :

```sh
npm run banc -- http://localhost:8080/tests/fixtures/propre.html --appareils iphone-15,pc-1366x768 --strict
```

Ouvrir ensuite `rapport/index.html` pour consulter les résultats et les captures. Arrêter le serveur avec `Ctrl+C`.

## Simulateur interactif

- Filtrer les appareils par type, système, marque, modèle ou largeur.
- Comparer plusieurs aperçus côte à côte.
- Basculer les GSM et tablettes entre portrait et paysage ; les PC et les tailles libres conservent leur orientation.
- Choisir un zoom d’affichage ou un ajustement automatique à la fenêtre.
- Déduire les barres du navigateur en portrait lorsque leur hauteur est connue dans le catalogue.
- Ajouter une taille libre entre 200 et 5 000 pixels par dimension.
- Utiliser **Recharger** pour recharger volontairement les pages affichées.
- Masquer le rappel « Cadres vides ? » avec **Ne plus afficher** ; ce choix est mémorisé sur le poste, et l’explication reste disponible dans le volet, sous « Ce que ce simulateur ne montre pas ».

Les changements de zoom, d’orientation et de sélection conservent les documents des cadres qui restent affichés, ainsi que leurs saisies et leur navigation. Retirer un cadre ou changer l’adresse charge un nouveau document.

### Partager une configuration

Copier l’adresse complète du simulateur après avoir effectué les réglages. Le fragment de l’URL contient l’adresse testée, les appareils sélectionnés, les tailles libres, l’orientation, le zoom, l’option des barres du navigateur et l’ouverture du volet.

Un lien partagé prend priorité sur les préférences enregistrées localement, même lorsque la sélection est vide. Sans configuration dans le lien, le simulateur restaure les préférences locales disponibles. Les saisies et la navigation à l’intérieur des pages ne sont pas partagées.

Pour utiliser le lien depuis un autre appareil, le simulateur et la page testée doivent tous deux être accessibles depuis cet appareil. Une adresse `localhost` désigne le poste qui ouvre le lien.

## Banc de contrôle

Le banc lance Chromium avec les dimensions, la densité et les capacités tactiles du profil choisi, ainsi que son user-agent lorsqu’il est renseigné. Il produit une capture et des mesures pour chaque appareil et orientation.

### Exemples

Placer l’URL avant les options. Remplacer l’adresse des exemples par celle de la page à contrôler.

```sh
# Sélection par défaut du catalogue
node banc/simu.js https://example.com

# Tous les GSM Android
node banc/simu.js https://example.com --type gsm --os android

# Sélection par identifiant ou morceau de nom
node banc/simu.js https://example.com --appareils "iphone 15, pixel 7"

# Appareils Samsung en portrait et en paysage
node banc/simu.js https://example.com --marque samsung --les-deux

# Dimensions libres
node banc/simu.js https://example.com --taille 320x480,1280x720

# Thème sombre, capture complète et dossier de sortie distinct
node banc/simu.js https://example.com --sombre --pleine-page --sortie rapport-sombre

# Fichier local sous Windows
node banc/simu.js "file:///C:/Sites/mon-site/index.html" --appareils iphone-15

# Catalogue et aide
node banc/simu.js --liste
node banc/simu.js --aide
```

### Options

| Option | Effet |
|---|---|
| `--appareils "a,b"` | Sélectionner des identifiants ou des morceaux de noms |
| `--type gsm,tablette,pc` | Filtrer les catégories |
| `--os ios,android,windows,macos` | Filtrer les systèmes du catalogue |
| `--marque apple,samsung` | Filtrer les marques |
| `--tous` | Sélectionner tout le catalogue |
| `--taille 400x800,1280x720` | Ajouter des dimensions libres |
| `--paysage` | Tourner les GSM et tablettes en paysage |
| `--les-deux` | Tester les deux orientations des GSM et tablettes |
| `--navigateur` | Utiliser la hauteur visible connue, barres du navigateur déduites, en portrait |
| `--pleine-page` | Capturer toute la hauteur de la page |
| `--attente 500` | Délai en millisecondes après le chargement (défaut : 300 ; `0` pour aucun) |
| `--sombre` | Émuler la préférence de thème sombre |
| `--sortie rapport` | Choisir le dossier des résultats |
| `--strict` | Renvoyer le code 1 si au moins un essai est en échec |
| `--chromium "chemin"` | Utiliser un exécutable Chromium compatible déjà installé |
| `--liste` / `--aide` | Afficher le catalogue ou l’aide et quitter |

La variable d’environnement `CHROMIUM_PATH` peut également désigner l’exécutable utilisé par le banc et les tests.

### Contrôles et résultats

| Contrôle | Classement |
|---|---|
| Débordement horizontal de la page | Échec |
| Balise viewport absente sur GSM ou tablette | Échec |
| Viewport plus large que l’écran émulé sur GSM ou tablette | Échec |
| Cible tactile dont une dimension est inférieure à 24 px | Échec |
| Chargement impossible ou réponse HTTP ≥ 400 | Échec |
| Cible tactile entre 24 et moins de 44 px sur sa plus petite dimension | Avertissement |
| Texte affiché sous 12 px | Avertissement |
| Champ de saisie sous 16 px sur un profil iOS | Avertissement de risque de zoom à la saisie |
| Blocage du zoom détecté dans la balise viewport | Avertissement |
| Erreur JavaScript ou message de console de type erreur | Avertissement |

Les mesures de texte et de cibles prennent en compte le zoom CSS et la réduction initiale du navigateur mobile. Les éléments masqués par un ancêtre transparent sont ignorés. Les contrôles tactiles concernent les profils mobiles ; certains liens au fil du texte sont exclus et les libellés associés aux cases à cocher sont pris en compte.

Le dossier de sortie, `rapport/` par défaut, contient :

- `index.html` : synthèse, détails des problèmes et aperçus des captures ;
- `rapport.json` : résultats et mesures exploitables par un script ;
- une image JPEG par essai réussi jusqu’à l’étape de capture.

Une nouvelle exécution dans le même dossier remplace les rapports et les captures portant les mêmes noms. Utiliser `--sortie` pour conserver plusieurs sessions.

| Code de sortie | Signification |
|---|---|
| `0` | Exécution terminée ; sans `--strict`, le rapport peut contenir des échecs |
| `1` | Au moins un essai en échec avec `--strict` |
| `2` | Erreur de lancement ou de configuration |

Pour une intégration continue, installer les dépendances et Chromium, démarrer le site à tester, puis lancer le banc avec `--strict`. Des avertissements seuls ne font pas échouer la commande.

## Serveur local et relais

### Servir une copie locale

```sh
node banc/servir.js "C:/Sites/mon-site" 8081
```

Saisir `http://localhost:8081` dans le simulateur. Le serveur sert les fichiers du dossier choisi et utilise `index.html` pour les répertoires. Choisir un port différent de celui du simulateur si les deux serveurs tournent en même temps.

### Afficher un site qui refuse les cadres

```sh
node banc/servir.js https://example.com/dossier/page.html 8081
```

Saisir `http://localhost:8081` dans le simulateur. Le relais conserve le chemin de la page initiale, les paramètres et les redirections vers la même origine, pour que les ressources relatives restent accessibles.

Ce mode est prévu pour des pages statiques : il accepte uniquement `GET` et `HEAD`, ne transmet pas les cookies de session et retire notamment les en-têtes CSP et `X-Frame-Options` de la réponse relayée. Il ne reproduit donc pas exactement le contexte du site d’origine ; les connexions utilisateur et les formulaires envoyés en `POST` nécessitent une autre méthode de test. Le banc ouvre directement les pages et n’a pas besoin de ce relais pour contourner un refus d’iframe.

Sous Windows, `demarrer.bat exemple.be` lance ce relais et ouvre le simulateur en une seule étape.

### Accéder au serveur depuis le réseau local

```sh
node banc/servir.js . 8080 --reseau
```

Le terminal affiche les adresses réseau disponibles. Depuis un appareil connecté au même réseau, utiliser l’une de ces adresses à la place de `localhost`. Sans `--reseau`, le serveur écoute uniquement sur la boucle locale ; avec cette option, le dossier servi est accessible aux autres appareils du réseau, sous réserve du pare-feu.

## Mesurer un appareil réel

Ouvrir `mesure.html` sur le téléphone ou la tablette à mesurer, en portrait et sans zoom du navigateur. Avec le serveur réseau lancé ci-dessus, ajouter `/mesure.html` à l’adresse affichée dans le terminal.

La page indique les dimensions de l’écran en pixels CSS, la fenêtre visible, la densité, une estimation des dimensions physiques, la capacité tactile et le user-agent. Elle propose une ligne à copier dans le catalogue ; compléter la marque, le modèle et le système avant de l’utiliser.

## Catalogue des appareils

Le simulateur et le banc utilisent le même fichier [appareils.js](appareils.js). Ce fichier est généré : modifier [banc/gen-catalogue.js](banc/gen-catalogue.js), puis lancer :

```sh
npm run catalogue
```

Ajouter l’appareil dans `CHOIX` s’il existe dans les descripteurs Playwright, ou dans `MANUEL` pour une entrée personnalisée.

| Champ | Description |
|---|---|
| `w`, `h` | Dimensions de référence en pixels CSS, portrait pour GSM/tablettes et paysage pour PC |
| `dpr` | Densité de pixels |
| `hNav` | Hauteur visible connue après déduction des barres du navigateur |
| `ua` | User-agent utilisé par le banc, si renseigné |
| `defaut` | Inclusion dans la sélection par défaut du banc |
| `apres` | Dans `MANUEL`, identifiant après lequel insérer l’entrée |

Les valeurs saisies manuellement restent à vérifier sur l’appareil. Les réglages de zoom du système ou du navigateur peuvent modifier les dimensions observées.

## Tests et développement

Après installation de Chromium :

```sh
npm test
```

La suite couvre le catalogue, les rapports du banc sur des pages témoins, les dimensions des aperçus, la conservation des saisies, les liens partagés, les données invalides, le relais, les contrôles de visibilité et la page de mesure.

| Commande npm | Usage |
|---|---|
| `npm run servir -- . 8080` | Servir le dépôt localement |
| `npm run banc -- URL --strict` | Contrôler une page |
| `npm run catalogue` | Régénérer le catalogue |
| `npm run catalogue -- --verifier` | Vérifier que le catalogue est à jour, sans l’écrire |
| `npm run lint` | Contrôler le code avec ESLint |
| `npm test` | Exécuter la suite de tests |

Le flux GitHub Actions [.github/workflows/tests.yml](.github/workflows/tests.yml) lance ESLint puis la suite de tests à chaque pull request et à chaque poussée sur `main`.

### Mises à jour automatiques

[Dependabot](.github/dependabot.yml) vérifie chaque semaine les actions GitHub du flux, épinglées par SHA complet, et les paquets npm. Il ouvre une pull request par mise à jour ; `eslint`, `@eslint/js` et `globals` sont regroupés dans une seule. Le flux de tests s’exécute sur chacune.

Une pull request qui met à jour Playwright échoue au test du catalogue : chaque version change les user-agents des appareils. Pour la faire passer, récupérer sa branche, puis :

```sh
npm ci
npm run catalogue
```

et pousser le fichier `appareils.js` régénéré sur cette branche.

## Dépannage

| Symptôme | Vérification ou action |
|---|---|
| Cadre vide ou connexion refusée | Vérifier que l’adresse répond ; si le site refuse les iframes, utiliser le relais, une copie locale ou le banc |
| Fichier local refusé depuis le simulateur en ligne | Servir le fichier en HTTP local ou ouvrir aussi `index.html` en local |
| Page HTTP bloquée depuis un simulateur HTTPS | Utiliser HTTPS ou servir le simulateur en local ; consulter le message affiché dans l’interface |
| Chromium introuvable | Exécuter `npx playwright install chromium` avec le même compte que celui qui lance les tests |
| Port déjà utilisé | Choisir un autre port, par exemple `8081` |
| `demarrer.bat` se ferme ou affiche une erreur | Voir [Démarrage en un double-clic sous Windows](#démarrage-en-un-double-clic-sous-windows) |
| Téléphone incapable d’ouvrir le serveur | Ajouter `--reseau`, utiliser l’adresse réseau du PC et vérifier le réseau commun et le pare-feu |
| Contenu chargé après la capture | Augmenter `--attente`, par exemple `--attente 1500` |
| Code 0 malgré des échecs dans le rapport | Ajouter `--strict` pour faire échouer la commande |

## Structure du projet

```text
index.html                Simulateur interactif
demarrer.bat              Démarrage en un double-clic sous Windows : serveur ou relais + simulateur
mesure.html               Mesure d’un appareil réel
appareils.js              Catalogue généré, commun au navigateur et à Node.js
css/                      Styles des pages
js/                       Logique des pages
banc/
  simu.js                 Émulation, captures et classement des essais
  controles.js            Mesures exécutées dans la page testée
  rapport.js              Génération des rapports HTML et JSON
  servir.js               Serveur statique et relais HTTP
  gen-catalogue.js         Génération du catalogue
tests/
  fixtures/               Pages témoins pour les contrôles
  *.test.js               Tests automatisés
.github/
  workflows/tests.yml     Flux GitHub Actions : ESLint puis tests
  dependabot.yml          Mises à jour automatiques (actions GitHub, paquets npm)
eslint.config.js          Configuration d’ESLint
vercel.json               En-têtes de sécurité pour l’hébergement Vercel
package.json              Scripts et dépendances
package-lock.json         Versions verrouillées des dépendances
```

## Hébergement

Les pages `index.html` et `mesure.html`, avec `appareils.js`, `css/` et `js/`, peuvent être servies par un hébergeur statique. Aucune compilation n’est nécessaire.

Le fichier [vercel.json](vercel.json) ajoute des en-têtes de sécurité (pas d’affichage du simulateur dans le cadre d’un autre site, pas de détection de type, pas de référent transmis aux pages testées).

Le fichier [.vercelignore](.vercelignore) exclut notamment le banc, les tests, les rapports par défaut et les fichiers npm du déploiement Vercel. Le banc et le relais restent des outils à exécuter avec Node.js.

## Limites

Le simulateur interactif reproduit les dimensions du cadre. Le zoom de son interface réduit l’aperçu à l’écran sans changer la largeur CSS vue par la page testée.

Le banc ajoute la densité, le tactile et le user-agent disponible, mais tous les profils tournent sous Chromium. Un profil iPhone ne remplace pas Safari iOS : clavier virtuel, encoches et comportements propres à un appareil doivent être vérifiés sur du matériel réel.

Les contrôles sont des heuristiques ciblées de rendu. Ils ne constituent pas un audit complet d’accessibilité et ne couvrent pas tous les parcours interactifs, les états authentifiés ou les contenus chargés tardivement.

# cadence-databases

Votre recueil personnel de tunes en notation ABC, sur le modèle de [thesession.org](https://thesession.org), pour tous les répertoires (trad français, gallois, suédois, irlandais…).

**Ouvrir l'application : <https://la-bede.github.io/cadence-databases/>**

Aucun compte, aucune installation : tout se passe dans votre navigateur, sur ordinateur comme sur smartphone.

## Deux bases : Ma base et la Base La Bède

- **Ma base** (par défaut) : votre propre base, enregistrée dans votre navigateur. Vous y ajoutez, importez et modifiez vos tunes.
- **Base La Bède** : la base du mainteneur du site, publiée et lisible par tous, en lecture seule. Ses données sont sous licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) et téléchargeables sur [github.com/la-bede/cadence-databases-data](https://github.com/la-bede/cadence-databases-data).

On passe de l'une à l'autre en bas de chaque page. Une seule base est affichée à la fois.

## Ce que vous pouvez faire

### Retrouver un air en l'écoutant

Sur l'accueil, sous la barre de recherche, appuyez sur **Écouter** : jouez ou faites écouter un air au micro, et il est reconnu parmi les tunes de votre base. L'onglet **Fichier** analyse un enregistrement. Le nom de l'air mène directement à sa page.

La reconnaissance utilise le moteur de l'app [Cadence](https://batpapa.github.io/Cadence/). Elle ne cherche que dans votre base, et un tune que vous venez d'ajouter est reconnu tout de suite. Le son ne quitte pas votre appareil.

### Noter et jouer vos tunes

- **Pages de tunes** : partition (lecture avec curseur, tempo modifiable et répétition, impression) et texte ABC (télécharger, copier). Plusieurs versions (settings) par tune, titres alternatifs (avec « définir comme titre principal »), type, compositeur, commentaires liés à une version.
- **Éditeur ABC** : coloration du texte, aperçu de la partition en direct, lecture avec curseur synchronisé sur la partition et dans le texte. Titre (T:) et type (R:) sont remplis automatiquement ; mesure (M:) et durée de note (L:) sont proposées selon le type (type « Autre » : saisie libre).
- **Types** : une liste par défaut (Bourrée 3 temps en 3/4, Polka en 2/4…), noms jamais traduits. Vous pouvez en ajouter, depuis le formulaire ou les Préférences, avec leurs M: et L: par défaut.
- **Synthèse** : tous les settings par ordre d'ajout, articles reportés en fin de titre (« Filles de Montpellier, Les »).
- **Compositeurs** : une page par compositeur, renseigné depuis la page d'un tune ou par le champ C: à l'import.
- **Supprimer ou fusionner** : un tune supprimé affiche « 410 — Gone » ; un tune fusionné renvoie vers celui qui le remplace. Supprimer le dernier setting supprime le tune. Un numéro de tune n'est jamais réattribué.

### Relier vos tunes aux enregistrements

- **Recordings** : une page par album, par artiste, et la liste des enregistrements de chaque tune. Saisie à la main ou import d'une tracklist, puis découpe des suites (`/`, ` - `, ` – `, ` — `, ` + `) avec un aperçu modifiable.
- **Associer une plage à un tune** : à la main, ou proposé puis validé lors de l'import d'un recueil. Le titre de la plage devient alors un titre alternatif du tune (sauf les rangs de suite, « (2/4) »).

Sources d'import des tracklists :

| Source | Sur le site en ligne | Avec `serve.py` (voir *Pour les développeurs*) |
|---|---|---|
| Bandcamp (album, ou page d'artiste/label pour choisir un album) | bookmarklet fourni + collage | direct |
| Deezer | direct | direct |
| Spotify | connexion Spotify, avec un Client ID à créer sur developer.spotify.com | direct (page d'intégration publique) |
| violoneux.fr | collage | direct |
| Discogs | jeton personnel (Préférences) | idem |
| Texte collé | ✓ | ✓ |

### Importer un recueil ABC

**Importer** accepte un fichier `.abc` de plusieurs tunes, enregistré en une seule fois (tout ou rien) :

- L'ABC garde X, T, R, M, L, K, P et les lignes `%%`. Les T: suivants deviennent des titres alternatifs, C: le compositeur, la 1re ligne S: et les N: un commentaire.
- Option « X: = numéro du tune » : un X: répété ajoute un setting au même tune. Ces numéros doivent être libres dans la base.
- Une ligne `%redirect 67 5` en tête de fichier fait renvoyer le tune 67 vers le tune 5.
- Une ligne `%date 2020-12-25` dans un tune donne sa date d'ajout. Si le recueil est déjà importé, les dates peuvent être mises à jour seules.
- Les albums cités dans les S: sont ensuite proposés pour validation avant enregistrement.

### Exporter et partager

- **Exporter** produit un zip au format de [TheSession-data](https://github.com/adactio/TheSession-data) (`tunes`, `aliases`, `recordings`, en JSON et CSV), plus des fichiers complémentaires (commentaires, artistes, compositeurs, albums, types, tunes supprimés ou fusionnés). Ce zip peut être réimporté.
- **Index pour Cadence** : un fichier au [format de reconnaissance de Cadence](https://github.com/Batpapa/Cadence/blob/main/docs/recognition-index-format.md), à ajouter dans les réglages de l'analyseur de l'app Cadence pour y reconnaître vos tunes.

### Publier la Base La Bède (mainteneur)

Ces commandes sont masquées aux autres visiteurs : elles apparaissent une fois enregistrés, dans les Préférences, un jeton GitHub et le dépôt de publication (`la-bede/cadence-databases-data` pour la Base La Bède). Sur un nouvel appareil, ces champs s'affichent à l'adresse [`preferences#publication`](https://la-bede.github.io/cadence-databases/preferences#publication).

**Publier sa propre base.** N'importe qui peut publier sa base dans son propre dépôt GitHub (par exemple `prenom/cadence-databases-data`, avec au moins un README pour que la branche `main` existe) : jeton limité à ce dépôt, puis ce dépôt comme dépôt de publication. Publication, bandeau de mise à jour et blocage ne concernent alors que ce dépôt, jamais la Base La Bède. La vue « Base La Bède » du site reste celle de La Bède.

Dans **Ma base**, **Exporter › Base La Bède › Publier** envoie la base dans le dépôt de données, en un seul commit : elle est en ligne une à deux minutes plus tard. Un bandeau signale les modifications non publiées, avec une page qui en donne le détail, pour les vérifier une par une et annuler celles qui ne doivent pas être publiées. Seul un compte autorisé sur le dépôt de données peut publier.

Avec plusieurs appareils (PC, smartphone…), chacun avec son jeton : quand la base a été publiée depuis un autre appareil, le bandeau le signale. Si Ma base n'a pas changé sur cet appareil, **Mettre Ma base à jour** suffit ; sinon, le bandeau propose de voir les différences ou de remplacer Ma base par la version publiée (après une sauvegarde). Tant que Ma base n'est pas à jour, l'appareil ne peut pas publier. **Exporter › Base La Bède › Charger la Base La Bède** fait la même chose à la main.

### Préférences

Pseudo (repris dans les exports), tempo par défaut des tunes sans Q: (180 noires par minute), types, jeton Discogs, et purge de la base (après une sauvegarde). La langue (français ou anglais) et le thème d'affichage se choisissent en bas de chaque page.

## Vos données

- Ni compte ni e-mail : votre base vit dans votre navigateur. Un identifiant aléatoire est créé à la première visite et n'est jamais transmis.
- **Chaque navigateur a sa propre base** : celle de votre ordinateur et celle de votre smartphone sont distinctes. Pour passer de l'un à l'autre : **Exporter › Sauvegarde complète**, puis **Importer › Restaurer une base complète** sur l'autre appareil. La restauration remplace toute la base, après avoir téléchargé la base actuelle.
- **Faites des sauvegardes régulières** : effacer les données du navigateur efface la base.

## Limites connues

- La lecture des partitions télécharge les sons d'instruments depuis le dépôt public d'abcjs : elle demande une connexion.
- L'écoute au micro demande l'autorisation du navigateur. Les liens vers un tune reconnu ouvrent sa page dans le même onglet, sauf pendant une écoute (nouvel onglet, pour ne pas l'interrompre).

## Pour les développeurs

### Base La Bède (dépôt de données)

- Dépôt de publication : réglage de chaque appareil (`meta.github_repo`, avec le jeton, ni publié ni sauvegardé ; un appareil qui avait déjà un jeton reçoit `la-bede/cadence-databases-data`). Dépôt de la Base La Bède : [`la-bede/cadence-databases-data`](https://github.com/la-bede/cadence-databases-data), publié par GitHub Pages sur `https://la-bede.github.io/cadence-databases-data/`. Il est entièrement écrit par le bouton « Publier » (`js/public-data.js`) : `cadence-databases.json` (base complète, format sauvegarde, lue par le site), `cadence-index.json`, `json/`, `csv/`, `extra/` (TheSession-data), `README.md`, `LICENSE` (ODbL), `.nojekyll`.
- Rien de personnel n'est publié : ni l'identifiant du navigateur, ni les jetons, ni les albums en attente, ni les réglages Spotify (liste blanche `PUBLIC_META`).
- Le site lit `cadence-databases.json` et non le format TheSession-data, qui ne restitue pas tout (les compteurs de numéros, par exemple).
- Publication : API Git Data de GitHub (un commit pour tous les fichiers), jeton *fine-grained* limité au dépôt de données (*Contents : Read and write*). Si la base a été publiée depuis un autre appareil depuis la dernière publication ou le dernier chargement de ce navigateur, la publication est refusée : il faut d'abord mettre Ma base à jour, pour ne jamais écraser une publication plus récente. Sur un appareil avec jeton, la date de la base publiée (lue en direct dans le dépôt, toutes les 5 minutes au plus et au retour dans l'appli) est comparée à celle de la dernière publication ou du dernier chargement de cet appareil : le bandeau propose alors la mise à jour (`newerPublished`).
- En Base La Bède, `model.readOnly()` est vrai : les éléments `.edit-only` sont masqués et toute écriture est refusée (`err.readOnly`).
- Pour tester avec une autre adresse de données : `localStorage.setItem('cdb.dataUrl', 'http://…/')` dans la console.

### Lancer en local

Prérequis : Python 3 (aucune autre installation, aucune étape de build).

```
python serve.py
```

- PC : <http://localhost:8000/cadence-databases/>
- Smartphone Android sur le même Wi-Fi : l'adresse `http://<IP-du-PC>:8000/cadence-databases/` affichée au démarrage.

`serve.py` reproduit le fonctionnement de GitHub Pages (site sous `/cadence-databases/`, toutes les routes servent l'application). Il fournit aussi un petit proxy en lecture seule, utilisé par les imports Bandcamp, Spotify et violoneux.fr. Attention : `localhost` et l'adresse IP du PC sont deux bases distinctes.

### Adresses des pages

- Tunes : `/tunes/{tune_id}`, settings ancrés `#setting{setting_id}` (numérotation globale, par ordre d'ajout) ; compositeurs : `/tunes/composers/{composer_id}`.
- Recordings : `/recordings/{record_id}`, `/recordings/artists/{artist_id}`, `/tunes/{tune_id}/recordings`.
- Synthèse : `/synthese` ; import : `/import` (albums à valider : `/import/albums`) ; export : `/export`.
- Un tune supprimé est servi avec `noindex`. GitHub Pages ne renvoie que des statuts 200 ou 404 : le « 410 » et la redirection après fusion sont gérés par l'application, et le fichier `extra/tombstones` de l'export les transmet aux outils qui lisent les données.
- L'identifiant de l'index pour Cadence et les numéros de tunes et de settings ne doivent jamais changer : les analyses de Cadence les enregistrent.

### Widget « Écouter » (Cadence embarqué)

`vendor/cadence-embed/` contient le widget de reconnaissance de Cadence (`TuneAnalyser/thesession-embed/`), compilé avec une modification : le paramètre `index=parent`, qui lui fait reconnaître l'index envoyé par la page (`js/listen.js`, à partir de `cadenceIndex()`) au lieu de celui de TheSession, et prendre le thème de la page. Le dépôt de Cadence n'est pas modifié : la modification est gardée dans `vendor/cadence-embed/cadence.patch`, et `SOURCE.md` donne le commit de Cadence utilisé.

Mettre à jour le moteur (Node.js requis, clone de Cadence dans `../Cadence`) :

```
git clone https://github.com/Batpapa/Cadence.git ../Cadence   # une seule fois
tools/update-cadence-embed.sh
```

Le script prend la dernière version de Cadence, réapplique le patch (il s'arrête en cas de conflit), lance les vérifications de Cadence (`tsc`, tests), compile, puis remplace les fichiers de `vendor/cadence-embed/` par ceux dont le widget a besoin. Pour travailler sur la modification elle-même : changer le code dans `../Cadence`, puis `tools/update-cadence-embed.sh --here`.

### Tests

Avec `python serve.py` lancé :

- tests unitaires : <http://localhost:8000/cadence-databases/tests/>
- scénario complet : `tests/e2e.html`. **Attention, ce scénario efface la base de l'adresse sur laquelle il tourne** : lancez-le sur un port dédié (`python serve.py 8765`, puis <http://localhost:8765/cadence-databases/tests/e2e.html>).
- widget « Écouter » seul, avec un index fixe de deux airs, dans chaque thème : <http://localhost:8000/cadence-databases/tests/listen-widget.html?theme=cadence-dark> (ne touche pas à la base).

### Licence

[AGPL-3.0](LICENSE). Bibliothèques embarquées, dans `vendor/` : [abcjs](https://abcjs.net) 6.7.3 (MIT), [fflate](https://github.com/101arrowz/fflate) 0.8 (MIT), et le widget de reconnaissance de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0), version modifiée (voir plus haut).

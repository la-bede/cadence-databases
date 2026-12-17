# cadence-databases

Votre recueil personnel de tunes en notation ABC, sur le modèle de [thesession.org](https://thesession.org), pour tous les répertoires (trad français, gallois, suédois, irlandais…).

**Ouvrir l'application : <https://la-bede.github.io/cadence-databases/>**

Aucun compte, aucune installation : l'application fonctionne entièrement dans votre navigateur, sur ordinateur comme sur smartphone.

## Votre base et les bases publiées

- **Ma base** (par défaut) : votre propre base, enregistrée dans votre navigateur. Vous y ajoutez, importez et modifiez vos tunes.
- **Bases publiées** : une base peut être publiée pour être lisible par tous. L'application permet de consulter la **Base La Bède**, en lecture seule : on passe de Ma base à la Base La Bède en bas de chaque page, une seule base étant affichée à la fois. Ses données sont sous licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) et téléchargeables sur [github.com/la-bede/cadence-databases-data](https://github.com/la-bede/cadence-databases-data).

Publier sa propre base demande un compte GitHub : voir [*Publier une base*](#publier-une-base).

## Ce que vous pouvez faire

### Retrouver un tune en l'écoutant

Sur l'accueil, sous la barre de recherche, appuyez sur **Écouter** : jouez ou faites écouter un tune au micro, et il est reconnu parmi les tunes de votre base. L'onglet **Fichier** analyse un enregistrement. Le nom du tune reconnu mène directement à sa page.

- La reconnaissance utilise le moteur de l'application [Cadence](https://batpapa.github.io/Cadence/).
- Elle ne cherche que dans votre base, et un tune que vous venez d'ajouter est reconnu tout de suite.
- Le son ne quitte pas votre appareil.

### Noter et jouer vos tunes

- **Pages de tunes** :
  - partition : lecture avec curseur, tempo modifiable, répétition, impression ;
  - texte ABC coloré, qui suit lui aussi la lecture ; téléchargement et copie ;
  - plusieurs versions (settings) par tune ;
  - titres alternatifs (avec « définir comme titre principal »), type, compositeur ;
  - commentaires, liés ou non à une version.
- **Éditeur ABC** :
  - texte coloré, aperçu de la partition en direct ;
  - lecture avec curseur, synchronisée sur la partition et dans le texte ;
  - titre (T:) et type (R:) remplis automatiquement ; mesure (M:) et durée de note (L:) proposées selon le type (type « Autre » : saisie libre).
- **Types** : une liste par défaut (Bourrée 3 temps en 3/4, Polka en 2/4…), noms jamais traduits. Vous pouvez en ajouter, depuis le formulaire ou les Préférences, avec leurs M: et L: par défaut.
- **Synthèse** : tous les settings par ordre d'ajout, articles reportés en fin de titre (« Filles de Montpellier, Les »).
- **Compositeurs** : une page par compositeur, renseigné depuis la page d'un tune ou par le champ C: à l'import.
- **Supprimer ou fusionner** :
  - un tune supprimé affiche « 410 — Gone » ; un tune fusionné renvoie vers celui qui le remplace ;
  - supprimer le dernier setting supprime le tune ;
  - un numéro de tune n'est jamais réattribué.

### Relier vos tunes aux enregistrements

- **Recordings** : une page par album, par artiste, et la liste des enregistrements de chaque tune.
- **Ajouter un recording** : à la main, ou en important sa tracklist (Bandcamp, Deezer, Spotify, Discogs, violoneux.fr, ou texte collé), puis en découpant les suites (`/`, ` - `, ` – `, ` — `, ` + `) avec un aperçu modifiable.
- **Associer une plage à un tune** : à la main, ou proposé puis validé lors de l'import d'un recueil. Le titre de la plage devient alors un titre alternatif du tune (sauf les rangs de suite, « (2/4) »).

### Importer un recueil ABC

**Importer** accepte un fichier `.abc` de plusieurs tunes, enregistré en une seule fois (tout ou rien) :

- L'ABC garde X, T, R, M, L, K, P et les lignes `%%`. Les T: suivants deviennent des titres alternatifs, C: le compositeur, la 1re ligne S: et les N: un commentaire.
- Option « X: = numéro du tune » : un X: répété ajoute un setting au même tune. Ces numéros doivent être libres dans la base.
- Une ligne `%redirect 67 5` en tête de fichier fait renvoyer le tune 67 vers le tune 5.
- Une ligne `%date 2020-12-25` dans un tune donne sa date d'ajout. Si le recueil est déjà importé, les dates peuvent être mises à jour seules.
- Les albums cités dans les S: sont ensuite proposés pour validation avant enregistrement.

### Exporter et partager

La page **Exporter** propose trois fichiers :

- **Sauvegarde complète** : toute la base en un seul fichier JSON, à restaurer sur un autre appareil ou après une perte de données (voir [*Vos données*](#vos-données)).
- **Export zip** au format de [TheSession-data](https://github.com/adactio/TheSession-data) : `tunes`, `aliases`, `recordings`, en JSON et CSV, plus des fichiers complémentaires (commentaires, artistes, compositeurs, albums, types, tunes supprimés ou fusionnés). Ce zip peut être réimporté.
- **Index pour Cadence**, avec le nom et l'identifiant de la base (Préférences) : un fichier au [format de reconnaissance de Cadence](https://github.com/Batpapa/Cadence/blob/main/docs/recognition-index-format.md), à ajouter dans les réglages de l'analyseur de l'application Cadence pour y reconnaître vos tunes.

### Préférences

Pseudo (repris dans les exports), tempo par défaut des tunes sans Q: (180 noires par minute), types, jeton Discogs, et purge de la base (après une sauvegarde). La langue (français ou anglais) et le thème d'affichage se choisissent en bas de chaque page.

## Vos données

- Ni compte ni e-mail : votre base vit dans votre navigateur. Un identifiant aléatoire est créé à la première visite et n'est jamais transmis.
- **Chaque navigateur a sa propre base** : celle de votre ordinateur et celle de votre smartphone sont distinctes. Pour passer de l'un à l'autre : **Exporter › Sauvegarde complète**, puis **Importer › Restaurer une base complète** sur l'autre appareil. La restauration remplace toute la base, après avoir téléchargé la base actuelle.
- Si vous publiez votre base, vos appareils se mettent à jour plus simplement à partir de la version publiée : voir [*Plusieurs appareils*](#plusieurs-appareils).
- **Faites des sauvegardes régulières** : effacer les données du navigateur efface la base.

## Limites connues

- La lecture des partitions télécharge les sons d'instruments depuis le dépôt public d'abcjs : elle demande une connexion.
- L'écoute au micro demande l'autorisation du navigateur. Les liens vers un tune reconnu ouvrent sa page dans le même onglet, sauf pendant une écoute (nouvel onglet, pour ne pas l'interrompre).

## Publier une base

N'importe qui peut publier sa base, pour la rendre lisible par tous. Une base publiée est un dépôt GitHub de données (par exemple `prenom/cadence-databases-data`), entièrement écrit par le bouton « Publier » de l'application, et dont GitHub Pages sert les fichiers (par exemple `https://prenom.github.io/cadence-databases-data/cadence-databases.json` pour la base complète).

Exemple : la Base La Bède est publiée dans le dépôt [`la-bede/cadence-databases-data`](https://github.com/la-bede/cadence-databases-data).

**À ce stade, on ne peut publier que sur GitHub** : ni Google Drive, ni site personnel, ni autre hébergeur. Les fichiers d'export peuvent toujours être déposés à la main ailleurs.

Une base publiée est sous licence [ODbL](https://opendatacommons.org/licenses/odbl/1-0/) : la publication écrit cette licence dans le dépôt.

### Mise en place

1. Créer le dépôt de données sur GitHub (par exemple `prenom/cadence-databases-data`) avec au moins un fichier, un README par exemple : la publication a besoin d'une branche `main` existante. Activer GitHub Pages sur cette branche, pour que ses fichiers soient lisibles en ligne.
2. Créer un jeton *fine-grained* limité à ce seul dépôt, avec le droit *Contents : Read and write* : [github.com/settings/personal-access-tokens/new](https://github.com/settings/personal-access-tokens/new) (ou *Settings › Developer settings › Personal access tokens › Fine-grained tokens*).
3. Dans les Préférences, donner à la base un **nom** (affiché par Cadence et à citer par ceux qui réutilisent ses données) et un **identifiant d'index Cadence**, obligatoire pour publier (par exemple `prenom-tunes` : lettres, chiffres, `.`, `-`, `_`). Deux index de même identifiant ne peuvent pas être installés ensemble dans Cadence, et les analyses de Cadence l'enregistrent : ne plus le changer ensuite. Nom et identifiant font partie de la base : ils sont publiés avec elle et récupérés par les autres appareils.
4. Sur chaque appareil qui publie, ouvrir [`preferences#publication`](https://la-bede.github.io/cadence-databases/preferences#publication) : les champs **Jeton GitHub** et **Dépôt de publication** (`propriétaire/nom`) n'apparaissent qu'à cette adresse, ou une fois un jeton enregistré. Jeton et dépôt restent dans ce navigateur : ils ne sont ni publiés ni mis dans les sauvegardes.

Les commandes de publication ne s'affichent qu'avec un jeton et un dépôt : les autres visiteurs ne les voient pas.

### Publier

Dans **Ma base**, le bouton **Publier** (page **Exporter**, section de publication) envoie la base dans le dépôt, en un seul commit : elle est en ligne une à deux minutes plus tard. Un bandeau signale les modifications non publiées, avec une page qui en donne le détail, pour les vérifier une par une et annuler celles qui ne doivent pas être publiées. Seul un compte autorisé sur le dépôt peut publier.

### Plusieurs appareils

Chaque appareil (PC, smartphone…) a son jeton. Quand la base a été publiée depuis un autre appareil, le bandeau le signale :

- si Ma base n'a pas changé sur cet appareil, **Mettre Ma base à jour** suffit ;
- sinon, le bandeau propose de voir les différences ou de remplacer Ma base par la version publiée, après une sauvegarde.

Tant que Ma base n'est pas à jour, l'appareil ne peut pas publier : une publication plus récente n'est jamais écrasée. Le bouton **Charger la base du dépôt …** (section de publication de la page **Exporter**) fait la même mise à jour à la main.

### Ce qui est publié

- Toute la base (tunes, settings, commentaires, recordings, artistes, compositeurs, types), au format de sauvegarde de l'application, plus les mêmes fichiers que l'export zip (TheSession-data) et l'index pour Cadence. Un README et la licence, au nom du dépôt, accompagnent les données.
- Rien de personnel : ni l'identifiant du navigateur, ni les jetons, ni les albums en attente, ni les réglages Spotify.

## Pour les développeurs

### Lancer en local

Prérequis : Python 3 (aucune autre installation, aucune étape de build).

```
python serve.py
```

- PC : <http://localhost:8000/cadence-databases/>
- Smartphone Android sur le même Wi-Fi : l'adresse `http://<IP-du-PC>:8000/cadence-databases/` affichée au démarrage.

`serve.py` reproduit le fonctionnement de GitHub Pages (site sous `/cadence-databases/`, toutes les routes servent l'application). Il fournit aussi un petit proxy en lecture seule, utilisé par les imports Bandcamp, Spotify et violoneux.fr. Attention : `localhost` et l'adresse IP du PC sont deux bases distinctes.

### Tests

Avec `python serve.py` lancé :

- tests unitaires : <http://localhost:8000/cadence-databases/tests/>
- scénario complet : `tests/e2e.html`. **Attention, ce scénario efface la base de l'adresse sur laquelle il tourne** : lancez-le sur un port dédié (`python serve.py 8765`, puis <http://localhost:8765/cadence-databases/tests/e2e.html>).
- widget « Écouter » seul, avec un index fixe de deux tunes, dans chaque thème : <http://localhost:8000/cadence-databases/tests/listen-widget.html?theme=cadence-dark> (ne touche pas à la base).

### Publication : fonctionnement

- Code : `js/public-data.js`. Fichiers écrits : `cadence-databases.json` (base complète, format sauvegarde, lue par l'application), `cadence-index.json`, `json/`, `csv/`, `extra/` (TheSession-data), `README.md`, `LICENSE` (ODbL), `.nojekyll`.
- Les données personnelles sont exclues par une liste blanche (`PUBLIC_META`).
- L'application lit `cadence-databases.json` et non le format TheSession-data, qui ne restitue pas tout (les compteurs de numéros, par exemple).
- Publication : API Git Data de GitHub (un commit pour tous les fichiers). Le dépôt de publication est un réglage de chaque appareil (`meta.github_repo`).
- Mise à jour entre appareils : la date de la base publiée, lue en direct dans le dépôt (toutes les 5 minutes au plus, et au retour dans l'application), est comparée à celle de la dernière publication ou du dernier chargement de l'appareil (`newerPublished`). Si elle diffère, le bandeau propose la mise à jour et la publication est refusée.
- En Base La Bède, `model.readOnly()` est vrai : les éléments `.edit-only` sont masqués et toute écriture est refusée (`err.readOnly`).
- Pour consulter une autre adresse de données à la place de la Base La Bède (tests) : `localStorage.setItem('cdb.dataUrl', 'http://…/')` dans la console.

### Adresses des pages

- Tunes : `/tunes/{tune_id}`, settings ancrés `#setting{setting_id}` (numérotation globale, par ordre d'ajout) ; compositeurs : `/tunes/composers/{composer_id}`.
- Recordings : `/recordings/{record_id}`, `/recordings/artists/{artist_id}`, `/tunes/{tune_id}/recordings`.
- Synthèse : `/synthese` ; import : `/import` (albums à valider : `/import/albums`) ; export : `/export`.
- Un tune supprimé est servi avec `noindex`. GitHub Pages ne renvoie que des statuts 200 ou 404 : le « 410 » et la redirection après fusion sont gérés par l'application, et le fichier `extra/tombstones` de l'export les transmet aux outils qui lisent les données.
- L'identifiant de l'index pour Cadence (`meta.index_id`, `cadence-databases` s'il n'est pas choisi) et les numéros de tunes et de settings ne doivent pas changer une fois des analyses faites : Cadence les enregistre.

### Widget « Écouter » (Cadence embarqué)

`vendor/cadence-embed/` contient le widget de reconnaissance de Cadence (`TuneAnalyser/thesession-embed/`), compilé avec deux modifications : le paramètre `index=parent`, qui lui fait reconnaître l'index envoyé par la page (`js/listen.js`, à partir de `cadenceIndex()`) au lieu de celui de TheSession, et prendre le thème de la page ; et les identifiants Google de Cadence (`GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY` dans `src/config.ts`) vidés, comme le demande le README de Cadence pour un redéploiement : le widget n'utilise pas Google Drive. Ces deux valeurs sont vidées par le script de compilation et non par le patch, pour que la clé n'apparaisse nulle part dans ce dépôt. Le dépôt de Cadence n'est pas modifié : la modification est gardée dans `vendor/cadence-embed/cadence.patch`, et `SOURCE.md` donne le commit de Cadence utilisé.

Mettre à jour le moteur (Node.js requis, clone de Cadence dans `../Cadence`) :

```
git clone https://github.com/Batpapa/Cadence.git ../Cadence   # une seule fois
tools/update-cadence-embed.sh
```

Le script prend la dernière version de Cadence, réapplique le patch (il s'arrête en cas de conflit), lance les vérifications de Cadence (`tsc`, tests), compile, puis remplace les fichiers de `vendor/cadence-embed/` par ceux dont le widget a besoin. Pour travailler sur la modification elle-même : changer le code dans `../Cadence`, puis `tools/update-cadence-embed.sh --here`.

### Licence

[AGPL-3.0](LICENSE). Bibliothèques embarquées, dans `vendor/` : [abcjs](https://abcjs.net) 6.7.3 (MIT), [fflate](https://github.com/101arrowz/fflate) 0.8 (MIT), et le widget de reconnaissance de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0), version modifiée (voir plus haut).

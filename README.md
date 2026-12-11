# cadence-databases

Base de données personnelle de tunes en notation ABC, sur le modèle de [thesession.org](https://thesession.org), généraliste (trad français, gallois, suédois, irlandais…).
Objectif à terme : fournir un index de reconnaissance à l'app [Cadence](https://batpapa.github.io/Cadence/).

Adresse : `https://la-bede.github.io/cadence-databases/`.

Licence : [AGPL-3.0](LICENSE). Bibliothèques embarquées : [abcjs](https://abcjs.net) 6.7.3 (MIT) et [fflate](https://github.com/101arrowz/fflate) 0.8 (MIT), dans `vendor/`. Widget de reconnaissance de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0), version modifiée, dans `vendor/cadence-embed/` (voir plus bas).

## Lancer en local

Prérequis : Python 3 (aucune autre installation, aucune étape de build).

```
python serve.py
```

- PC : <http://localhost:8000/cadence-databases/>
- Smartphone Android sur le même Wi-Fi : l'adresse `http://<IP-du-PC>:8000/cadence-databases/` affichée au démarrage.

`serve.py` reproduit le fonctionnement de GitHub Pages (site sous `/cadence-databases/`, toutes les routes servent l'application). Il fournit aussi un petit proxy en lecture seule, utilisé par les imports Bandcamp et Spotify.

## Identification et données (modèle « local-first »)

- Ni compte, ni e-mail. La base vit dans le navigateur (IndexedDB) ; un identifiant aléatoire (UUID) est créé à la première visite et n'est jamais transmis.
- Le pseudo (Préférences) alimente le champ `username` des exports.
- **Chaque navigateur et chaque adresse a sa propre base** : `localhost` et l'adresse IP du PC sont deux bases distinctes, et le smartphone a la sienne. Pour transférer une base, utilisez **Exporter › Sauvegarde complète**, puis **Importer › Restaurer une base complète** sur l'autre appareil.
- Faites des sauvegardes régulières : effacer les données du navigateur efface la base.

## Fonctions

- **Tunes** : `/tunes/{tune_id}`, settings ancrés `#setting{setting_id}` (numérotation globale, par ordre d'ajout). Onglets Partition (lecture avec tempo modifiable, curseur, impression) et ABC (télécharger, copier). Titres alternatifs (avec « définir comme titre principal »), type modifiable, commentaires liés aux settings (aller-retour par lien, modification, suppression).
- **Éditeur ABC** : coloration à la michaeleskin.com/abc, aperçu en direct, lecture/pause avec curseur synchronisé sur la partition et dans le texte. T: et R: sont gérés automatiquement, M: et L: sont proposés selon le type (type « Autre » : saisie manuelle).
- **Types** : table par défaut (Bourrée 3 temps 3/4, Polka 2/4…), noms jamais traduits. On peut en ajouter depuis le formulaire ou les Préférences, avec leurs M: et L: par défaut.
- **Suppression / fusion** : un tune supprimé affiche « 410 — Gone » (avec `noindex`) ; un tune fusionné redirige vers le tune cible. Supprimer le dernier setting supprime le tune. Un identifiant n'est jamais réattribué.
- **Recordings** : `/recordings/{record_id}`, `/recordings/artists/{artist_id}`, `/tunes/{tune_id}/recordings`. Saisie manuelle ou import (Bandcamp, Discogs, Deezer, Spotify, violoneux.fr, texte collé), avec boutons vers les sources, puis découpe des sets (`/`, ` - `, ` – `, ` — `, ` + `) avec aperçu modifiable. L'appairage piste → tune est manuel, ou proposé puis validé lors de l'import d'un recueil.
- **Titres d'albums** : quand une plage est associée à un tune, son titre devient un titre alternatif (sauf les rangs de suite, « (2/4) »).
- **Préférences** : tempo par défaut des tunes sans Q: (180 noires par minute), types, purge de la base (avec sauvegarde préalable).
- **Synthèse** (`/synthese`) : tous les settings par ordre chronologique, articles reportés en fin de titre (« Filles de Montpellier, Les »).
- **Compositeurs** : `/tunes/composers/{composer_id}`, définis depuis la page d'un tune ou par le champ C: à l'import.
- **Importer** (`/import`), partie 1 : restaure une sauvegarde `.json` ou un export `.zip` (remplace toute la base, après téléchargement de l'actuelle).
- **Importer** (`/import`), partie 2 : fichier `.abc` multi-tunes, importé en une seule fois (tout ou rien).
  - L'ABC garde X, T, R, M, L, K, P et les lignes `%%`. Les T: suivants deviennent des titres alternatifs, C: le compositeur, la 1re ligne S: et les N: un commentaire.
  - Option « X: = tune_id » : un X: répété ajoute un setting au même tune. Elle demande que ces numéros soient libres dans la base.
  - Une ligne `%redirect 67 5` en tête de fichier fait rediriger `/tunes/67` vers `/tunes/5`.
  - Une ligne `%date 2020-12-25` dans un tune donne sa date d'ajout. Si le recueil est déjà importé, les dates peuvent être mises à jour seules.
  - Les albums cités dans les S: sont ensuite proposés sur `/import/albums`, à valider avant enregistrement.
- **Exporter** (`/export`) : format [TheSession-data](https://github.com/adactio/TheSession-data) (`json/` et `csv/` : `tunes`, `aliases`, `recordings`), plus les fichiers complémentaires `extra/` (commentaires, artistes, compositeurs, métadonnées d'albums, types, tunes supprimés ou fusionnés). Ce zip peut aussi être réimporté.

- **Index pour Cadence** (`/export`, partie 2) : fichier au [format de reconnaissance de Cadence](https://github.com/Batpapa/Cadence/blob/main/docs/recognition-index-format.md). Son identifiant et les numéros de tunes et de settings ne doivent jamais changer.
- **Écouter** (accueil, sous la recherche) : le widget de reconnaissance de Cadence, limité aux tunes de la base. Un appui sur « Écouter » lance l'écoute du micro ; l'onglet « Fichier » analyse un enregistrement. L'index est calculé à partir de la base à chaque affichage de l'accueil : un tune ajouté est reconnu sans rien exporter, et l'index passe de la page au widget dans le navigateur, sans serveur.

### Imports de tracklists

| Source | En local (`serve.py`) | En ligne (GitHub Pages) |
|---|---|---|
| Bandcamp (album, ou page d'artiste/label pour choisir un album) | via le proxy | bookmarklet fourni + collage |
| Deezer | API publique | API publique |
| Spotify | via le proxy (page d'intégration publique) | connexion Spotify, avec un Client ID à créer sur developer.spotify.com |
| violoneux.fr | via le proxy | collage |
| Discogs | jeton personnel requis (Préférences) | idem |
| Texte collé | ✓ | ✓ |

## Widget Cadence embarqué

`vendor/cadence-embed/` contient le widget de reconnaissance de Cadence (`TuneAnalyser/thesession-embed/`), compilé avec une petite modification : le paramètre `index=parent`, qui lui fait reconnaître l'index envoyé par la page (`js/listen.js`) au lieu de celui de TheSession. Le dépôt de Cadence n'est pas modifié : la modification est gardée dans `vendor/cadence-embed/cadence.patch`, et `SOURCE.md` donne le commit de Cadence utilisé.

Mettre à jour le moteur (Node.js requis, clone de Cadence dans `../Cadence`) :

```
git clone https://github.com/Batpapa/Cadence.git ../Cadence   # une seule fois
tools/update-cadence-embed.sh
```

Le script prend la dernière version de Cadence, réapplique le patch (il s'arrête en cas de conflit), lance les vérifications de Cadence (`tsc`, tests), compile, puis remplace les fichiers de `vendor/cadence-embed/` par ceux dont le widget a besoin. Pour travailler sur la modification elle-même : changer le code dans `../Cadence`, puis `tools/update-cadence-embed.sh --here`.

## Tests

Avec `python serve.py` lancé :

- tests unitaires : <http://localhost:8000/cadence-databases/tests/>
- scénario complet : `tests/e2e.html`. **Attention, ce scénario efface la base de l'adresse sur laquelle il tourne** : lancez-le sur un port dédié (`python serve.py 8765`, puis <http://localhost:8765/cadence-databases/tests/e2e.html>).
- widget « Écouter » seul, avec un index fixe de deux airs, dans chaque thème : <http://localhost:8000/cadence-databases/tests/listen-widget.html?theme=cadence-dark> (ne touche pas à la base).

## Limites connues

- GitHub Pages ne peut renvoyer que des statuts 200 ou 404. Le « 410 » et la redirection après fusion sont donc gérés par l'application, et le fichier `extra/tombstones` les transmet aux outils qui lisent les données.
- La lecture audio télécharge les sons d'instruments depuis le dépôt public d'abcjs.

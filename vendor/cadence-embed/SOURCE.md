# Widget de reconnaissance Cadence (version modifiée)

Fichiers compilés à partir de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0-or-later),
commit `c333b34b8314d21b2525eee7b3b14f8d115702c1`, avec les modifications de `cadence.patch` (mode `index=parent` :
le widget reconnaît les tunes de l'index que lui envoie la page qui l'intègre).

Code source correspondant : le dépôt Cadence à ce commit, plus `cadence.patch`.

Reconstruire :

```
git clone https://github.com/Batpapa/Cadence.git ../Cadence
tools/update-cadence-embed.sh
```

# Pages de Cadence intégrées au site (version modifiée)

Fichiers compilés à partir de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0-or-later),
commit `c333b34b8314d21b2525eee7b3b14f8d115702c1`, avec les modifications de `cadence.patch` : le mode `index=parent` du widget de
reconnaissance (« Écouter » : il reconnaît les tunes de l'index que lui envoie la page qui l'intègre),
et une page de plus, `TuneAnalyser/play-along-embed/` (« Jouer avec » : la vue Play-along de Cadence
seule, `src/playAlongEmbed/`, sa page déclarée dans `webpack.config.js`). Les identifiants
Google de Cadence (`GOOGLE_CLIENT_ID`, `GOOGLE_API_KEY` dans `src/config.ts`) vidés : pas de Google Drive.

Code source correspondant : le dépôt Cadence à ce commit, plus `cadence.patch`, avec ces deux valeurs à `''`.

Reconstruire :

```
git clone https://github.com/Batpapa/Cadence.git ../Cadence
tools/update-cadence-embed.sh
```

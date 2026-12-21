#!/usr/bin/env bash
# cadence-databases — AGPL-3.0-or-later
# Rebuilds the Cadence pages served by cadence-databases (vendor/cadence-embed/): the
# recognition widget (« Écouter ») and the Play-along (« Jouer avec »), with the changes
# in vendor/cadence-embed/cadence.patch.
#
#   tools/update-cadence-embed.sh            Cadence's latest version (origin/main) + the patch
#   tools/update-cadence-embed.sh --here     the Cadence clone as it is (to work on the patch)
#
# The Cadence clone is ../Cadence (or $CADENCE_DIR). Nothing is ever committed
# or pushed there. Afterwards: check the site, then commit cadence-databases.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CADENCE="${CADENCE_DIR:-$ROOT/../Cadence}"
OUT="$ROOT/vendor/cadence-embed"
PATCH="$OUT/cadence.patch"
MODE="${1:-latest}"

[ -d "$CADENCE/.git" ] || { echo "No Cadence clone in $CADENCE (git clone https://github.com/Batpapa/Cadence.git)"; exit 1; }
cd "$CADENCE"

if [ "$MODE" != "--here" ]; then
  if ! git diff --quiet HEAD || [ -n "$(git ls-files --others --exclude-standard src webpack.config.js)" ]; then
    echo "The Cadence clone has changes: run with --here to build them, or set them aside first."
    exit 1
  fi
  git fetch --quiet origin
  git checkout --quiet --detach origin/main
  if [ -f "$PATCH" ]; then
    if ! git apply --3way "$PATCH"; then
      echo
      echo "The patch no longer applies cleanly to Cadence $(git rev-parse --short HEAD)."
      echo "Resolve the conflicts in $CADENCE, then run: tools/update-cadence-embed.sh --here"
      exit 1
    fi
    git reset --quiet   # --3way stages what it applies: back to a plain working tree
  fi
  npm ci
else
  [ -d node_modules ] || npm ci
fi

# Cadence's own Google identifiers (Drive sync, Drive links) are emptied, as its README asks of a
# redeployment: this build does not use Drive. Done here rather than in the patch, so that the
# patch never carries them (a key in a public repository raises a secret scanning alert).
sed -i -E "s/^(export const GOOGLE_(CLIENT_ID|API_KEY) = )'[^']*';/\1'';/" src/config.ts

npx tsc --noEmit
npm test
npm run build

# The changes, new files included, as the patch kept with the build: the sources, and the
# build's configuration for the Play-along's own page.
mkdir -p "$OUT"
git add --intent-to-add src
git diff HEAD -- src webpack.config.js ':!src/config.ts' > "$PATCH.tmp"
git reset --quiet
mv "$PATCH.tmp" "$PATCH"

node "$ROOT/tools/copy-cadence-embed.mjs" "$CADENCE/dist" "$OUT"

SHA="$(git rev-parse HEAD)"
cat > "$OUT/SOURCE.md" <<EOF
# Pages de Cadence intégrées au site (version modifiée)

Fichiers compilés à partir de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0-or-later),
commit \`$SHA\`, avec les modifications de \`cadence.patch\` : le mode \`index=parent\` du widget de
reconnaissance (« Écouter » : il reconnaît les tunes de l'index que lui envoie la page qui l'intègre),
et une page de plus, \`TuneAnalyser/play-along-embed/\` (« Jouer avec » : la vue Play-along de Cadence
seule, \`src/playAlongEmbed/\`, sa page déclarée dans \`webpack.config.js\`). Les identifiants
Google de Cadence (\`GOOGLE_CLIENT_ID\`, \`GOOGLE_API_KEY\` dans \`src/config.ts\`) vidés : pas de Google Drive.

Code source correspondant : le dépôt Cadence à ce commit, plus \`cadence.patch\`, avec ces deux valeurs à \`''\`.

Reconstruire :

\`\`\`
git clone https://github.com/Batpapa/Cadence.git ../Cadence
tools/update-cadence-embed.sh
\`\`\`
EOF

echo
echo "Done: Cadence $(git rev-parse --short HEAD) + patch -> vendor/cadence-embed/"

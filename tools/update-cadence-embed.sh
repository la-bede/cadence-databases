#!/usr/bin/env bash
# cadence-databases — AGPL-3.0-or-later
# Rebuilds the Cadence recognition widget served by cadence-databases
# (vendor/cadence-embed/), with the changes in vendor/cadence-embed/cadence.patch.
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
  if ! git diff --quiet HEAD || [ -n "$(git ls-files --others --exclude-standard src)" ]; then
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

npx tsc --noEmit
npm test
npm run build

# The changes, new files included, as the patch kept with the build.
mkdir -p "$OUT"
git add --intent-to-add src
git diff HEAD -- src > "$PATCH.tmp"
git reset --quiet
mv "$PATCH.tmp" "$PATCH"

node "$ROOT/tools/copy-cadence-embed.mjs" "$CADENCE/dist" "$OUT"

SHA="$(git rev-parse HEAD)"
cat > "$OUT/SOURCE.md" <<EOF
# Widget de reconnaissance Cadence (version modifiée)

Fichiers compilés à partir de [Cadence](https://github.com/Batpapa/Cadence) (AGPL-3.0-or-later),
commit \`$SHA\`, avec les modifications de \`cadence.patch\` (mode \`index=parent\` :
le widget reconnaît les tunes de l'index que lui envoie la page qui l'intègre).

Code source correspondant : le dépôt Cadence à ce commit, plus \`cadence.patch\`.

Reconstruire :

\`\`\`
git clone https://github.com/Batpapa/Cadence.git ../Cadence
tools/update-cadence-embed.sh
\`\`\`
EOF

echo
echo "Done: Cadence $(git rev-parse --short HEAD) + patch -> vendor/cadence-embed/"

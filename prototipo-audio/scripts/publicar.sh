#!/usr/bin/env bash
# Publica dist/ en la rama gh-pages, sin tocar la copia de trabajo. Ejecutar "npm run build" antes.
set -euo pipefail
cd "$(dirname "$0")/.."
G=(git -c credential.helper= -c 'credential.helper=!gh auth git-credential')
"${G[@]}" fetch -q origin gh-pages
touch dist/.nojekyll
export GIT_INDEX_FILE="$(mktemp -u)"
RAIZ="$(git rev-parse --absolute-git-dir)"
git --git-dir="$RAIZ" --work-tree=dist add -A -f .
ARBOL="$(git write-tree)"; rm -f "$GIT_INDEX_FILE"
C="$(git commit-tree "$ARBOL" -p FETCH_HEAD -m "${1:-Publicar prototipo de audio}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>")"
"${G[@]}" push origin "$C:refs/heads/gh-pages"

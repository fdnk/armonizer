#!/usr/bin/env bash
# Publica la app en la raíz de GitHub Pages y el prototipo de audio en /prototipo/. Compilar los dos antes.
set -euo pipefail
cd "$(dirname "$0")/../.."
G=(git -c credential.helper= -c 'credential.helper=!gh auth git-credential')
"${G[@]}" fetch -q origin gh-pages
RAIZ="$(git rev-parse --absolute-git-dir)"
export GIT_INDEX_FILE="$(mktemp -u)"
git --git-dir="$RAIZ" --work-tree=prototipo-audio/dist add -A -f .
PROTO="$(git write-tree)"; rm -f "$GIT_INDEX_FILE"
touch app/dist/.nojekyll
git --git-dir="$RAIZ" --work-tree=app/dist add -A -f .
git read-tree --prefix=prototipo/ "$PROTO"
ARBOL="$(git write-tree)"; rm -f "$GIT_INDEX_FILE"
C="$(git commit-tree "$ARBOL" -p FETCH_HEAD -m "${1:-Publicar Armonizer}" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>")"
"${G[@]}" push origin "$C:refs/heads/gh-pages"

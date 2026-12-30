#!/usr/bin/env bash
# Publica um commit fixo do GitHub em /srv/emannuel/versoes/<sha> e troca o link "atual".
# Uso (root no servidor): bash publicar.sh <SHA_COMPLETO>
set -euo pipefail
SHA="${1:?informe o SHA completo}"
[[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "SHA inválido"; exit 1; }
BASE=/srv/emannuel; DEST="$BASE/versoes/$SHA"
if [ ! -d "$DEST" ]; then
  TMP=$(mktemp -d)
  git clone --quiet https://github.com/iamnothuman7/emannuel-dev.git "$TMP/repo"
  git -C "$TMP/repo" checkout --quiet "$SHA"
  mkdir -p "$DEST"
  git -C "$TMP/repo" archive "$SHA" | tar -x -C "$DEST"
  rm -rf "$TMP"
  chown -R root:root "$DEST"; chmod -R a+rX "$DEST"
fi
node --check "$DEST/server.js"
for f in site/index.html painel/index.html shared/brand.css shared/logo.svg painel/app.webmanifest shared/icones/apple-180.png; do test -f "$DEST/$f" || { echo "faltando $f"; exit 1; }; done
ANTERIOR=$(readlink -f "$BASE/atual" 2>/dev/null || true)
ln -sfn "$DEST" "$BASE/atual.novo" && mv -Tf "$BASE/atual.novo" "$BASE/atual"
[ -n "$ANTERIOR" ] && [ "$ANTERIOR" != "$DEST" ] && echo "ln -sfn $ANTERIOR $BASE/atual && systemctl restart emannuel-tech" > "$BASE/rollback.txt"
systemctl restart emannuel-tech
sleep 1; systemctl is-active emannuel-tech
curl -fsS -o /dev/null -w "local:%{http_code}\n" http://127.0.0.1:18300/
echo "publicado $SHA"

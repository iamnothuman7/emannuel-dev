#!/usr/bin/env bash
# Cópia diária do banco e dos arquivos do painel. Guarda os últimos 30 dias.
# Instalado em /srv/emannuel/copia-diaria.sh, chamado por emannuel-copia.timer.
# Restaurar: parar o serviço, apagar emannuel.db-wal e emannuel.db-shm, copiar de volta
# o emannuel.db e a pasta marketing do dia escolhido (dono emannuel) e ligar o serviço.
set -euo pipefail
umask 077
DADOS=/srv/emannuel/dados; BASE=/srv/emannuel/copias/diarias; MANTER=30
HOJE=$(TZ=America/Fortaleza date +%F); NOVA="$BASE/.fazendo"
mkdir -p "$BASE"
exec 9> "$BASE/.trava"; flock -n 9 || { echo "já existe uma cópia em andamento"; exit 1; }
rm -rf -- "$NOVA"; mkdir "$NOVA"
export ORIGEM="$DADOS/emannuel.db" DESTINO="$NOVA/emannuel.db"
node --no-warnings -e '
const { DatabaseSync } = require("node:sqlite");
new DatabaseSync(process.env.ORIGEM, { readOnly: true }).exec("VACUUM INTO \x27" + process.env.DESTINO + "\x27");
const c = new DatabaseSync(process.env.DESTINO, { readOnly: true });
const r = c.prepare("PRAGMA integrity_check").get().integrity_check;
if (r !== "ok") { console.error("cópia do banco com defeito: " + r); process.exit(1); }
console.log("banco ok, " + c.prepare("SELECT count(*) n FROM lancamentos").get().n + " lançamentos");'
# arquivos iguais aos da cópia anterior são só ligados a ela, sem ocupar espaço de novo
ULTIMA=$(find "$BASE" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | tail -1)
rsync -a ${ULTIMA:+--link-dest="$ULTIMA/marketing"} "$DADOS/marketing/" "$NOVA/marketing/"
rm -rf -- "${BASE:?}/$HOJE"; mv -T "$NOVA" "$BASE/$HOJE"
# só depois de uma cópia boa as mais antigas saem
find "$BASE" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??' | sort | head -n -"$MANTER" | while read -r d; do rm -rf -- "$d"; done
echo "cópia $HOJE pronta, $(find "$BASE/$HOJE" -type f | wc -l) arquivos"

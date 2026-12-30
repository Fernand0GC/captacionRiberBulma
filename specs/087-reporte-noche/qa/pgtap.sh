#!/bin/bash
# Spec 087 · Corre pgTAP en paralelo, cada grupo en una copia desechable de t087_tpl (nunca en la base «postgres»).
# Uso: pgtap.sh <carpeta-salida> [migracion.sql ...] -- <prueba.sql ...>
C=supabase_db_riber-captacion; N=${N:-6}; OUT=$1; shift; mkdir -p "$OUT"; rm -f "$OUT"/*.tap
MIG=(); while [ $# -gt 0 ] && [ "$1" != "--" ]; do MIG+=("$1"); shift; done; shift
FILES=("$@"); q() { docker exec -i $C psql -U supabase_admin -v ON_ERROR_STOP=1 -q "$@"; }
q -d postgres -c "drop database if exists t087_src with (force)" -c "create database t087_src template t087_tpl owner postgres" || exit 1
for m in "${MIG[@]}"; do docker exec -i $C psql -U postgres -d t087_src -v ON_ERROR_STOP=1 -1 -q < "$m" || exit 1; done
for ((w=0; w<N; w++)); do q -d postgres -c "drop database if exists t087_w$w with (force)" -c "create database t087_w$w template t087_src owner postgres" || exit 1; done
for ((w=0; w<N; w++)); do (
  for ((i=w; i<${#FILES[@]}; i+=N)); do f=${FILES[$i]}
    docker exec -i $C psql -U postgres -d t087_w$w -At -q < "$f" > "$OUT/$(basename "$f" .sql).tap" 2>&1
  done ) & done; wait
for ((w=0; w<N; w++)); do q -d postgres -c "drop database if exists t087_w$w with (force)"; done
for f in "$OUT"/*.tap; do
  echo "$(basename "$f" .tap) plan=$(grep -oE '^1\.\.[0-9]+' "$f" | head -1 | cut -c4-) ok=$(grep -cE '^\|?ok ' "$f") mal=$(grep -cE '^\|?not ok ' "$f") error=$(grep -cE 'ERROR:' "$f")"
done | sort > "$OUT/resumen.txt"
awk '{for(i=2;i<=5;i++){split($i,a,"=");s[i]+=a[2]}} END{print NR" archivos · ok "s[3]" · mal "s[4]" · errores "s[5]}' "$OUT/resumen.txt"

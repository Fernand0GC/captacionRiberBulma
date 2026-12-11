#!/usr/bin/env bash
# Spec 062 · R2 · reproducción de concurrencia en org_upsert (SOLO base local).
#
# Escenario (D7: edición sin la clave goal_na y con meta vacía):
#   - La tarea X está guardada como captación N/C (goal null, goal_na true).
#   - Sesión B toma el candado del día y cambia X a meta 5 (goal_na false), sin confirmar.
#   - Sesión A llama org_upsert(X) sin goal_na y sin goal: lee X todavía N/C y espera el candado.
#   - B confirma. A sigue.
# Esperado (lo mismo que sin carrera): A se rechaza con invalid_input/goal, porque X ya no es N/C
#   y no mandó meta. X queda con goal 5.
# Bug R2: A usa la marca N/C vieja y guarda X como N/C, borrando la meta 5 sin error.
#
# Salida 0 = comportamiento correcto; 1 = R2 reproducido; 2 = error del script.
set -uo pipefail

DB=(docker exec -i supabase_db_riber-captacion psql -U postgres -d postgres -X -At -q -v ON_ERROR_STOP=1)
MANAGER='00000000-0000-4000-8000-000000000002'   # general_manager
ASSISTANT='00000000-0000-4000-8000-000000000004' # field_assistant, sucursal 5
ID='062e0000-0000-4000-8000-000000000002'
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cleanup() { "${DB[@]}" -c "delete from public.org_assignments where id = '$ID'" >/dev/null; }

DAY=$("${DB[@]}" -c "select ((now() at time zone 'America/La_Paz')::date + 30)::text")
LOCK="pg_advisory_xact_lock(hashtext('org_copy_day'), hashtext('5|$DAY'))"

cleanup
"${DB[@]}" >/dev/null <<SQL || { echo "ERROR: no se pudo preparar la tarea"; exit 2; }
insert into public.org_assignments (id, branch_id, work_date, shift, start_time, end_time, profile_id,
  strategy_id, channel_id, subchannel_id, goal, goal_na, share_goal)
select '$ID', 5, '$DAY', 'afternoon', '22:00', '22:30', '$ASSISTANT',
  (select id from public.org_strategies where name = 'Tienda'),
  (select id from public.org_channels where name = 'RRSS-Mensajería'),
  (select id from public.org_subchannels where name = 'Mensajería WhatsApp'),
  null, true, 10;
SQL

# Sesión B: toma el candado, pone meta 5 y espera 3 s antes de confirmar.
"${DB[@]}" >"$TMP/b.log" 2>&1 <<SQL &
begin;
select $LOCK;
update public.org_assignments set goal = 5, goal_na = false where id = '$ID';
select pg_sleep(3);
commit;
SQL
B=$!
sleep 1

# Sesión A: edición D7 (sin goal_na, sin goal) mientras B tiene el candado.
A_START=$SECONDS
"${DB[@]}" >"$TMP/a.log" 2>&1 <<SQL
begin;
select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', json_build_object('sub', '$MANAGER', 'role', 'authenticated')::text, true);
select public.org_save(jsonb_build_object(
  'id', '$ID', 'shift', 'afternoon', 'start_time', '22:00', 'end_time', '22:30',
  'profile_id', '$ASSISTANT',
  'strategy_id', (select id from public.org_strategies where name = 'Tienda'),
  'channel_id', (select id from public.org_channels where name = 'RRSS-Mensajería'),
  'subchannel_id', (select id from public.org_subchannels where name = 'Mensajería WhatsApp'),
  'share_goal', 10));
commit;
SQL
A_EXIT=$?; A_SECS=$((SECONDS - A_START))
wait $B; B_EXIT=$?

FINAL=$("${DB[@]}" -c "select coalesce(goal::text, 'null') || '|' || goal_na from public.org_assignments where id = '$ID'")
cleanup

echo "Sesión B (meta 5): salida $B_EXIT"
echo "Sesión A (D7 sin meta): salida $A_EXIT · esperó ${A_SECS}s · $(grep -o 'ERROR:.*' "$TMP/a.log" | head -1) $(grep -o 'DETAIL:.*' "$TMP/a.log" | head -1)"
echo "Tarea al final: goal|goal_na = $FINAL"

if [ "$B_EXIT" -ne 0 ]; then echo "ERROR: la sesión B falló"; cat "$TMP/b.log"; exit 2; fi
if [ "$A_EXIT" -ne 0 ] && grep -q 'DETAIL:  goal$' "$TMP/a.log" && [ "$A_SECS" -ge 2 ] && [ "$FINAL" = "5|false" ]; then
  echo "OK: A rechazada por meta faltante; la meta 5 de B se conserva."
  exit 0
fi
if [ "$A_EXIT" -eq 0 ] && [ "$FINAL" = "null|true" ]; then
  echo "R2 REPRODUCIDO: A guardó la tarea como N/C con el estado viejo y borró la meta 5."
  exit 1
fi
echo "ERROR: resultado inesperado"; cat "$TMP/a.log"; exit 2

#!/bin/bash
# Spec 086 · En copias desechables: 086 sobre 077, 077 sobre 086, permisos, carga repetida y reversión exacta.
set -u; D=$1; S=specs/086-estrategias-guia; C=supabase_db_riber-captacion; DB=t086_077
M1=supabase/migrations/20270102000100_strategy_guide.sql; M2=supabase/migrations/20270102000200_strategy_guide_seed.sql; M3=supabase/migrations/20270102000300_strategy_guide_fixes.sql
W=../captacion-077; adm() { docker exec -i $C psql -U supabase_admin -d postgres -q "$@" 2>/dev/null; }
P() { docker exec -i $C psql -U postgres -d $DB -v ON_ERROR_STOP=1 -q -At "$@"; }
T() { docker exec -i $C psql -U postgres -d $DB -q -At < "$1" 2>&1 | grep -oE '^(not ok|ok)|ERROR' | sort | uniq -c | tr '\n' ' '; echo; }
snap="select 'f', p.oid::regprocedure, md5(pg_get_functiondef(p.oid)), p.proacl from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' order by 2;
select 'c', table_name, column_name, data_type from information_schema.columns where table_schema='public' order by 2,3;
select 't', count(*), md5(string_agg(to_jsonb(a)::text, '' order by id)) from public.org_assignments a;
select 's', count(*), md5(string_agg(to_jsonb(a)::text, '' order by id)) from public.org_subchannels a"
adm -c "drop database if exists $DB with (force)" -c "create database $DB owner postgres"
docker exec $C bash -c "pg_restore -U supabase_admin -d $DB -j 4 /tmp/d086.dump >/dev/null 2>&1"
P -c "$snap" > $D/s0; wc -l < $D/s0
P -1 < $M1 > /dev/null || echo "FALLA 086 sobre 077"
P -c "$snap" > $D/s1
acl() { grep '^f' $1 | awk -F'|' '{print $2" @ "$4}' | sort; }
acl $D/s0 > $D/a0; acl $D/s1 > $D/a1; echo "Permisos: funciones de antes que cambiaron o faltan: $(comm -23 $D/a0 $D/a1 | wc -l)"; comm -23 $D/a0 $D/a1; echo "Funciones nuevas:"; comm -13 $D/a0 $D/a1
P -1 < $M2 2>&1 | grep -oE "086: [0-9]+ guías|ERROR.*"; P -1 < $M2 2>&1 | grep -oE "086: [0-9]+ guías|ERROR.*"
P -1 < $M3 > /dev/null || echo "FALLA correcciones"; P -1 < $M3 > /dev/null || echo "FALLA correcciones repetidas"
echo -n "086 con 077: "; T supabase/tests/strategy_guide_086_test.sql; echo -n "077 con 086: "; T $W/supabase/tests/plan_077_test.sql
P -1 < $S/reversion-086.sql > /dev/null || echo "FALLA reversión"
P -c "$snap" > $D/s2; diff $D/s0 $D/s2 | head -10 && cmp -s $D/s0 $D/s2 && echo "reversión exacta"
adm -c "drop database if exists $DB with (force)" -c "create database $DB template t086_tpl owner postgres"
P -1 < $M1 > /dev/null; P -1 < $W/supabase/migrations/20261225000100_org_plan.sql > /dev/null || echo "FALLA 077 sobre 086"
echo -n "orden inverso · 086: "; T supabase/tests/strategy_guide_086_test.sql; echo -n "orden inverso · 077: "; T $W/supabase/tests/plan_077_test.sql
adm -c "drop database if exists $DB with (force)"

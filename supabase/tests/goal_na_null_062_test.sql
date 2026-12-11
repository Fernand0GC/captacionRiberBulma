-- Spec 062 · RF-6202 (decisión 2026-12-11): una marca N/C en null vale lo mismo que la clave ausente.
-- Al crear: no marcada. Al editar: D7 (conserva la marca si la meta llega vacía; un número la apaga).
-- SOLO base de pruebas: termina en ROLLBACK.
begin;
select plan(12);

delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'RRSS-Mensajería') as mensajeria,
       (select id from public.org_subchannels where name = 'Mensajería WhatsApp') as whatsapp;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;

-- Pedido base (crear o, con 'id', editar); extra pisa claves.
create function pg_temp.p(p_start text, extra jsonb default '{}') returns jsonb
language sql as $$
  select jsonb_build_object('branch_id', 5, 'work_date', (select today from k), 'shift', 'morning',
    'start_time', p_start, 'end_time', (p_start::time + interval '30 minutes')::time::text,
    'profile_id', '00000000-0000-4000-8000-000000000004',
    'strategy_id', (select tienda from k), 'channel_id', (select mensajeria from k),
    'subchannel_id', (select whatsapp from k), 'goal', 10, 'share_goal', 10) || extra
$$;
grant execute on function pg_temp.p(text, jsonb) to authenticated;
create function pg_temp.row_of(p_name text) returns text
security definer set search_path = '' -- lee sin RLS: solo para comprobar
language sql as $$
  select coalesce(a.goal::text, 'null') || '|' || a.goal_na || '|' || coalesce(a.share_goal::text, 'null') || '|' || a.share_goal_na
  from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.row_of(text) to authenticated;

select tests.login_as('00000000-0000-4000-8000-000000000002');

-- Crear ---------------------------------------------------------------------------------------------------
insert into ids select 'c_null', public.org_save(pg_temp.p('06:00', '{"goal_na":null,"share_goal_na":null}'));
select is(pg_temp.row_of('c_null'), '10|false|10|false', 'Crear con marcas null y metas: queda sin N/C');

select throws_ok($$ select public.org_save(pg_temp.p('06:30', '{"goal":null,"goal_na":null}')) $$,
  'P0001', 'invalid_input', 'Crear con goal_na null y sin meta: se exige la meta, igual que sin la clave');

-- Editar: null conserva la marca si la meta llega vacía (D7) ----------------------------------------------
insert into ids select 'e_keep', public.org_save(pg_temp.p('07:00',
  '{"goal":null,"goal_na":true,"share_goal":null,"share_goal_na":true}'));
select lives_ok(format($$ select public.org_save(pg_temp.p('07:00', %L::jsonb)) $$,
  jsonb_build_object('id', (select id from ids where name = 'e_keep'),
    'goal', null, 'goal_na', null, 'share_goal', null, 'share_goal_na', null)),
  'Editar una tarea N/C con marcas null y metas vacías: se guarda sin error');
select is(pg_temp.row_of('e_keep'), 'null|true|null|true', 'D7 con null: las dos marcas N/C se conservan');

-- Editar: null con número apaga la marca ------------------------------------------------------------------
insert into ids select 'e_num', public.org_save(pg_temp.p('08:00',
  '{"goal":null,"goal_na":true,"share_goal":null,"share_goal_na":true}'));
select lives_ok(format($$ select public.org_save(pg_temp.p('08:00', %L::jsonb)) $$,
  jsonb_build_object('id', (select id from ids where name = 'e_num'),
    'goal', 7, 'goal_na', null, 'share_goal', 4, 'share_goal_na', null)),
  'Editar una tarea N/C con marcas null y metas numéricas: se guarda');
select is(pg_temp.row_of('e_num'), '7|false|4|false', 'D7 con null: un número apaga la marca');

-- Editar: null en una sola marca no toca la otra ---------------------------------------------------------
insert into ids select 'e_mix', public.org_save(pg_temp.p('09:00', '{"goal":null,"goal_na":true}'));
select lives_ok(format($$ select public.org_save(pg_temp.p('09:00', %L::jsonb)) $$,
  jsonb_build_object('id', (select id from ids where name = 'e_mix'), 'goal', null, 'goal_na', null)),
  'Editar con goal_na null y meta vacía, compartidas numéricas');
select is(pg_temp.row_of('e_mix'), 'null|true|10|false', 'Solo la captación sigue N/C; compartidas igual');

-- false explícito sigue apagando (sin cambio) -------------------------------------------------------------
select throws_ok(format($$ select public.org_save(pg_temp.p('09:00', %L::jsonb)) $$,
  jsonb_build_object('id', (select id from ids where name = 'e_mix'), 'goal', null, 'goal_na', false)),
  'P0001', 'invalid_input', 'false explícito apaga N/C y entonces exige la meta (sin cambio)');

-- Tipos inválidos siguen rechazados ----------------------------------------------------------------------
select throws_ok($$ select public.org_save(pg_temp.p('10:00', '{"goal_na":"si"}')) $$,
  'P0001', 'invalid_input', 'Texto en goal_na: rechazado');
select throws_ok($$ select public.org_save(pg_temp.p('10:00', '{"share_goal_na":1}')) $$,
  'P0001', 'invalid_input', 'Número en share_goal_na: rechazado');

-- Lote: el ítem sin marcas genera null y crea sin N/C ------------------------------------------------------
insert into ids select 'lote', x from unnest(public.org_save_many(pg_temp.p('11:00') || jsonb_build_object(
  'items', jsonb_build_array(jsonb_build_object('subchannel_id', (select whatsapp from k), 'goal', 3, 'share_goal', 2))))) x;
select is(pg_temp.row_of('lote'), '3|false|2|false', 'Lote con ítem sin marcas: crea sin N/C');

select * from finish();
rollback;

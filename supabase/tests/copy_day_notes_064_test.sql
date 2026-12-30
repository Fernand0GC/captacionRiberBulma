begin;
select plan(23);
-- Spec 086 (D13): la copia completa las indicaciones vacías con la guía; esta prueba mira la copia sin guías.
update public.org_subchannels set instructions = null where instructions is not null;

-- Spec 064: «Copiar del día» lleva las Indicaciones (org_assignments.notes) y completa las vacías del destino.
-- Usuarios del seed: 2 gerente (planifica), 4 aux.verdolago (sucursal 5, sin «Planificar»).
-- Catálogo: Tienda › Comentarios › Comentarios TikTok (sin metas: la prueba no depende de las reglas de metas).
-- Días futuros (hoy+40 → hoy+41): el cierre del día de la 032 no los mira.
delete from public.org_assignments where branch_id = 5;

create temp table k as
select (now() at time zone 'America/La_Paz')::date + 40 as d1,
       (now() at time zone 'America/La_Paz')::date + 41 as d2,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Comentarios') as comentarios,
       (select id from public.org_subchannels where name = 'Comentarios TikTok') as tiktok;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant all on ids to authenticated;
create temp table res (name text, r jsonb);
grant all on res to authenticated;

create function pg_temp.try(q text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end;
$$;
grant execute on function pg_temp.try(text) to authenticated;
create function pg_temp.id(p_name text) returns uuid
language sql as $$ select id from ids where name = p_name $$;

-- Tarea directa en la tabla (como postgres) para controlar notes, result_notes y created_at.
create function pg_temp.ins(p_name text, p_day date, p_start time, p_end time, p_notes text,
  p_result_notes text default null, p_created timestamptz default now()) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id,
      strategy_id, channel_id, subchannel_id, notes, result_notes, created_at)
    values (5, p_day, 'morning', p_start, p_end, '00000000-0000-4000-8000-000000000004',
      (select tienda from k), (select comentarios from k), (select tiktok from k), p_notes, p_result_notes, p_created)
    returning id)
  insert into ids select p_name, x.id from x
$$;

-- Filas del destino que empiezan a una hora: cuántas y sus Indicaciones.
create function pg_temp.dest(p_start time) returns text
language sql as $$
  select count(*)::text || '|' || coalesce(string_agg(coalesce(a.notes, 'null'), ',' order by a.created_at), '')
  from public.org_assignments a
  where a.branch_id = 5 and a.work_date = (select d2 from k) and a.start_time = p_start
$$;
create function pg_temp.res(p_name text, p_key text) returns text
language sql as $$ select r ->> p_key from res where name = p_name $$;

-- Origen (hoy+40) ---------------------------------------------------------------------------------------------------
select pg_temp.ins('o1', (select d1 from k), '08:00', '08:30', 'Sacar los productos afuera', 'Se hizo tarde');
select pg_temp.ins('o2', (select d1 from k), '08:30', '09:00', null);
select pg_temp.ins('o3', (select d1 from k), '09:00', '09:30', 'Indicación A');
select pg_temp.ins('o4', (select d1 from k), '09:30', '10:00', 'Indicación B');
select pg_temp.ins('o5', (select d1 from k), '10:00', '10:30', 'Indicación C');
select pg_temp.ins('o6', (select d1 from k), '10:30', '11:00', null);
select pg_temp.ins('o7', (select d1 from k), '11:00', '12:00', 'Indicación D');
select pg_temp.ins('o8a', (select d1 from k), '12:30', '13:00', null, null, now() - interval '1 hour');
select pg_temp.ins('o8b', (select d1 from k), '12:30', '13:00', 'Indicación E');
select pg_temp.ins('o9a', (select d1 from k), '13:00', '13:30', null, null, now() - interval '1 hour');
select pg_temp.ins('o9b', (select d1 from k), '13:00', '13:30', 'Indicación F');
select pg_temp.ins('o10a', (select d1 from k), '13:30', '14:00', 'Primera', null, now() - interval '2 hours');
select pg_temp.ins('o10b', (select d1 from k), '13:30', '14:00', 'Segunda', null, now() - interval '1 hour');

-- Destino (hoy+41): tareas que ya estaban -----------------------------------------------------------------------------
select pg_temp.ins('d3', (select d2 from k), '09:00', '09:30', null);
select pg_temp.ins('d4', (select d2 from k), '09:30', '10:00', 'Propia');
select pg_temp.ins('d5', (select d2 from k), '10:00', '10:30', '   ');
select pg_temp.ins('d6', (select d2 from k), '10:30', '11:00', null);
select pg_temp.ins('d7', (select d2 from k), '11:30', '12:30', null);
select pg_temp.ins('d8', (select d2 from k), '12:30', '13:00', null);
create temp table rv as
select i.name, a.review_version from ids i join public.org_assignments a on a.id = i.id where i.name like 'd%';

-- H1.4 · Permisos sin cambios ---------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.try(format('select public.org_copy_day_v2(5::smallint, %L, %L)', (select d1 from k), (select d2 from k))),
  'forbidden:', 'H1.4: el auxiliar no copia el día');

-- Copia del gerente ---------------------------------------------------------------------------------------------------
select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into res select 'c1', public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 from k));
reset role;

-- RF-6403 · Respuesta
select is(pg_temp.res('c1', 'copied'), '4', 'RF-6403: copia o1, o2, o9 y o10 (una por par igual)');
select is(pg_temp.res('c1', 'skipped'), '8', 'RF-6403: salta las 6 que ya estaban y los repetidos de o9/o10');
select is(pg_temp.res('c1', 'overlap'), '1', 'RF-6403: o7 se cruza con d7');
select is(pg_temp.res('c1', 'notes_filled'), '3', 'RF-6403/D5: completa d3, d5 y d8');

-- H1 · Copiar con Indicaciones
select is(pg_temp.dest('08:00'), '1|Sacar los productos afuera', 'H1.1: la copia lleva las Indicaciones');
select is((select result_notes from public.org_assignments
  where branch_id = 5 and work_date = (select d2 from k) and start_time = '08:00'), null,
  'H1.3/D6: el comentario del resultado no se copia');
select is(pg_temp.dest('08:30'), '1|null', 'H1.2: sin Indicaciones en el origen, la copia va sin Indicaciones');
select is(pg_temp.dest('13:00'), '1|Indicación F', 'D4: de dos iguales copia la primera con texto');
select is(pg_temp.dest('13:30'), '1|Primera', 'D4: con las dos con texto manda la más antigua');

-- H2 · Completar las que ya estaban
select is(pg_temp.dest('09:00'), '1|Indicación A', 'H2.1: la que estaba vacía se completa sin duplicarse');
select is(pg_temp.dest('09:30'), '1|Propia', 'H2.2: las Indicaciones propias no se pisan');
select is(pg_temp.dest('10:00'), '1|Indicación C', 'H2.3: solo espacios cuenta como vacía');
select is(pg_temp.dest('10:30'), '1|null', 'H2.4: sin texto en el origen, nada que completar');
select is((select a.review_version from public.org_assignments a where a.id = pg_temp.id('d6')),
  (select review_version from rv where name = 'd6'), 'H2.4: la que no cambió conserva su revisión');
select is(pg_temp.dest('12:30'), '1|Indicación E', 'D4: completa con la primera del origen que tiene texto');
select is((select a.review_version from public.org_assignments a where a.id = pg_temp.id('d3')),
  (select review_version + 1 from rv where name = 'd3'), 'H2.5: la completada pide «Visto» otra vez');
select is((select a.review_version from public.org_assignments a where a.id = pg_temp.id('d4')),
  (select review_version from rv where name = 'd4'), 'H2.2: la que tenía Indicaciones propias no cambia de revisión');
select is((select a.updated_by from public.org_assignments a where a.id = pg_temp.id('d3')),
  '00000000-0000-4000-8000-000000000002'::uuid, 'H2.5/D7: la completada queda a nombre de quien copió');
select is(pg_temp.dest('11:00'), '0|', 'H2.6/D3: la que se cruza no se copia');
select is(pg_temp.dest('11:30'), '1|null', 'H2.6/D3: ni completa la tarea con la que se cruza');
select is((select count(*)::int from public.org_assignments where branch_id = 5 and work_date = (select d2 from k)), 10,
  'Destino: 6 que estaban + 4 copiadas');

-- Copiar otra vez no repite ni completa nada.
select tests.login_as('00000000-0000-4000-8000-000000000002');
insert into res select 'c2', public.org_copy_day_v2(5::smallint, (select d1 from k), (select d2 from k));
reset role;
select is(pg_temp.res('c2', 'copied') || '/' || pg_temp.res('c2', 'notes_filled'), '0/0',
  'Repetir la copia no copia ni completa nada');

select * from finish();
rollback;

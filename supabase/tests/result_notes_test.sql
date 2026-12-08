begin;
select plan(40);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;
-- Spec 053: esta prueba usa a la encargada y al supervisor como planificadores; con «Planificar», todo como antes.
insert into public.profile_permissions (profile_id, permission) values
  ('00000000-0000-4000-8000-000000000003', 'plan'), ('00000000-0000-4000-8000-000000000005', 'plan'),
  ('00000000-0000-4000-8000-000000000007', 'plan')
  on conflict do nothing;

-- Spec 050: indicaciones (notes, la jefa al planificar) y comentario del resultado (result_notes), por separado; y el
-- arreglo de los datos existentes con audit_log (_org_split_result_notes).
-- Usuarios del seed: 3 enc.verdolago (5), 4 aux.verdolago (5). La sucursal 5 se vacía dentro de la transacción.
delete from public.org_assignments where branch_id = 5;
create or replace function public.org_day_close_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 30 $$;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant select on ids to authenticated;

-- Inserta directo (sin auditoría: audit_row es solo de update). created_by = la encargada.
create function pg_temp.put(p_name text, p_start time, p_notes text default null) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, goal, notes, created_by)
    values (5, (select today from k), 'morning', p_start, p_start + interval '30 minutes',
      '00000000-0000-4000-8000-000000000004', (select tienda from k), (select llamadas from k), (select pedidos from k),
      20, p_notes, '00000000-0000-4000-8000-000000000003')
    returning id)
  insert into ids select p_name, x.id from x
$$;

create function pg_temp.id(p_name text) returns uuid
language sql stable as $$ select id from ids where name = p_name $$;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.try(q text) returns text
language plpgsql as $$
declare v_detail text;
begin
  execute q;
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return sqlerrm || ':' || coalesce(v_detail, '');
end $$;
grant execute on function pg_temp.try(text) to authenticated;

create function pg_temp.report(p_name text, p_result text, p_notes text) returns text
language sql as $$
  select pg_temp.try(format('select public.org_report_result(%L::uuid, %s, null, null, %s)',
    pg_temp.id(p_name), p_result, coalesce(quote_literal(p_notes), 'null')))
$$;
grant execute on function pg_temp.report(text, text, text) to authenticated;

create function pg_temp.row(p_name text) returns public.org_assignments
language sql security definer as $$
  select a.* from public.org_assignments a where a.id = (select id from ids where name = p_name)
$$;
grant execute on function pg_temp.row(text) to authenticated;

-- Edita con org_save, con los datos actuales de la fila y las indicaciones dadas.
create function pg_temp.edit(p_name text, p_notes text) returns text
language sql as $$
  select pg_temp.try(format('select public.org_save(%L::jsonb)', (
    select jsonb_build_object('id', a.id, 'branch_id', a.branch_id, 'work_date', a.work_date, 'shift', a.shift,
      'start_time', to_char(a.start_time, 'HH24:MI'), 'end_time', to_char(a.end_time, 'HH24:MI'),
      'profile_id', a.profile_id, 'strategy_id', a.strategy_id, 'channel_id', a.channel_id,
      'subchannel_id', a.subchannel_id, 'goal', a.goal, 'notes', p_notes)
    from pg_temp.row(p_name) a)))
$$;
grant execute on function pg_temp.edit(text, text) to authenticated;

create function pg_temp.listed(p_name text, p_field text) returns text
language sql as $$
  select r ->> p_field
  from jsonb_array_elements(public.org_list((select today from k), (select today from k), array[5]::smallint[]) -> 'rows') r
  where r ->> 'id' = pg_temp.id(p_name)::text
$$;
grant execute on function pg_temp.listed(text, text) to authenticated;

-- Historial sintético: un cambio de notes hecho por p_actor (3 = encargada, 4 = auxiliar) hace p_min minutos.
create function pg_temp.hist(p_name text, p_actor int, p_old text, p_new text, p_min int) returns void
language sql as $$
  insert into public.audit_log (table_name, row_id, actor_id, at, old, new)
  values ('org_assignments', pg_temp.id(p_name), ('00000000-0000-4000-8000-00000000000' || p_actor)::uuid,
    now() - make_interval(mins => p_min), jsonb_build_object('notes', p_old), jsonb_build_object('notes', p_new))
$$;

-- ===================== Estructura ===================================================================================
select has_column('public', 'org_assignments', 'result_notes', 'RF-01: columna result_notes');
select has_column('public', 'org_assignments', 'result_notes_by', 'RF-01: columna result_notes_by');

select pg_temp.put('h1', '08:00', 'Llevar volantes');
select pg_temp.put('h2', '09:00', 'Usar el stand');

-- ===================== H1 · La auxiliar comenta sin borrar la indicación ===========================================
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.report('h1', '12', '  Llegaron pocos  '), 'ok', 'H1.1: la auxiliar registra con comentario');
select is((pg_temp.row('h1')).notes, 'Llevar volantes', 'H1.1: la indicación de la jefa no cambia');
select is((pg_temp.row('h1')).result_notes, 'Llegaron pocos', 'H1.1: el comentario va a result_notes (recortado)');
select is((pg_temp.row('h1')).result_notes_by, '00000000-0000-4000-8000-000000000004'::uuid, 'D4: queda quién comentó');
select is(pg_temp.report('h1', '12', quote_literal(repeat('x', 301))), 'invalid_input:notes',
  'H1.3: comentario de más de 300');
select is(pg_temp.listed('h1', 'notes'), 'Llevar volantes', 'RF-04: org_list devuelve las indicaciones');
select is(pg_temp.listed('h1', 'result_notes'), 'Llegaron pocos', 'RF-04: org_list devuelve el comentario');
select is(pg_temp.listed('h1', 'result_notes_by'), '00000000-0000-4000-8000-000000000004', 'RF-04: y quién comentó');
select is(pg_temp.listed('h1', 'result_notes_by_name'), 'Auxiliar Verdolago', 'RF-04: con su nombre');
select tests.logout();

-- ===================== H2 · La jefa corrige sin borrar el comentario ==============================================
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.report('h1', '10', 'Llegaron pocos'), 'ok', 'H2.1: la encargada corrige el número');
select is((pg_temp.row('h1')).result::int, 10, 'H2.1: el número cambia');
select is((pg_temp.row('h1')).result_notes_by, '00000000-0000-4000-8000-000000000004'::uuid,
  'H2.1: sin cambiar el texto, el comentario sigue siendo de la auxiliar');
select is(pg_temp.report('h1', '10', 'Eran 10, no 12'), 'ok', 'H2.2: la encargada cambia el comentario');
select is((pg_temp.row('h1')).result_notes_by, '00000000-0000-4000-8000-000000000003'::uuid, 'H2.2: ahora es suyo');
select is((pg_temp.row('h1')).notes, 'Llevar volantes', 'H2.2: las indicaciones siguen igual');
select is(pg_temp.edit('h1', 'Llevar volantes y banner'), 'ok', 'H2.3: la encargada edita las indicaciones');
select is((pg_temp.row('h1')).notes, 'Llevar volantes y banner', 'H2.3: cambian las indicaciones');
select is((pg_temp.row('h1')).result_notes, 'Eran 10, no 12', 'H2.3: el comentario no cambia');
select lives_ok(format('select public.org_set_result(%L::uuid, 9, %L, null)', pg_temp.id('h2'), 'Desde la app vieja'),
  'H2.4: org_set_result de 4 argumentos');
select is((pg_temp.row('h2')).result_notes, 'Desde la app vieja', 'H2.4: escribe el comentario');
select is((pg_temp.row('h2')).notes, 'Usar el stand', 'H2.4: no las indicaciones');
select lives_ok(format('select public.org_set_result(%L::uuid, 8, %L)', pg_temp.id('h2'), ''),
  'H2.4: org_set_result de 3 argumentos');
select ok((pg_temp.row('h2')).result_notes is null and (pg_temp.row('h2')).result_notes_by is null,
  'D4: comentario vacío = sin comentario ni autor');
select is((pg_temp.row('h2')).notes, 'Usar el stand', 'H2.4: las indicaciones siguen');
select tests.logout();

-- RF-05: cambiar el comentario hace caducar el visto (049).
create temp table v_h2 as select review_version as v from public.org_assignments where id = pg_temp.id('h2');
update public.org_assignments set result_notes = 'otro' where id = pg_temp.id('h2');
select is((pg_temp.row('h2')).review_version, (select v + 1 from v_h2), 'RF-05: el comentario sube review_version');

-- ===================== H4 · Arreglo de los datos existentes =========================================================
-- Estado final en notes (como quedó con la app vieja) + historial sintético en audit_log.
select pg_temp.put('pisada', '10:00', 'Llegaron pocos');
select pg_temp.hist('pisada', 4, 'Llevar volantes', 'Llegaron pocos', 60);
select pg_temp.put('solo_aux', '10:30', 'Todo bien');
select pg_temp.hist('solo_aux', 4, null, 'Todo bien', 60);
select pg_temp.put('cadena', '11:00', 'C');
select pg_temp.hist('cadena', 3, 'A0', 'A', 90);
select pg_temp.hist('cadena', 4, 'A', 'B', 60);
select pg_temp.hist('cadena', 4, 'B', 'C', 30);
select pg_temp.put('borrada', '11:30', 'B');
select pg_temp.hist('borrada', 3, 'A', null, 90);
select pg_temp.hist('borrada', 4, null, 'B', 60);
select pg_temp.put('de_jefa', '12:00', 'Indicación');
select pg_temp.put('jefa_ultima', '12:30', 'Jefa al final');
select pg_temp.hist('jefa_ultima', 4, 'X', 'Y', 90);
select pg_temp.hist('jefa_ultima', 3, 'Y', 'Jefa al final', 60);
create temp table v_before as select id, review_version from public.org_assignments where branch_id = 5;

select ok((public._org_split_result_notes() ->> 'moved')::int >= 4, 'RF-06: devuelve cuántas movió');
select ok((pg_temp.row('pisada')).notes = 'Llevar volantes' and (pg_temp.row('pisada')).result_notes = 'Llegaron pocos'
  and (pg_temp.row('pisada')).result_notes_by = '00000000-0000-4000-8000-000000000004',
  'H4.1: recupera la indicación pisada y mueve el comentario');
select ok((pg_temp.row('solo_aux')).notes is null and (pg_temp.row('solo_aux')).result_notes = 'Todo bien',
  'H4.2: comentario sin indicación: solo se mueve');
select ok((pg_temp.row('cadena')).notes = 'A' and (pg_temp.row('cadena')).result_notes = 'C',
  'H4.3: en una cadena, la última indicación de la jefa y el último comentario');
select ok((pg_temp.row('borrada')).notes is null and (pg_temp.row('borrada')).result_notes = 'B',
  'H4.4: si la jefa la había borrado, queda sin indicación');
select ok((pg_temp.row('de_jefa')).notes = 'Indicación' and (pg_temp.row('de_jefa')).result_notes is null,
  'H4.5: la indicación de la jefa no se toca');
select ok((pg_temp.row('jefa_ultima')).notes = 'Jefa al final' and (pg_temp.row('jefa_ultima')).result_notes is null,
  'H4.5: si la jefa escribió último, no se toca');
select ok((pg_temp.row('h1')).notes = 'Llevar volantes y banner' and (pg_temp.row('h1')).result_notes = 'Eran 10, no 12',
  'H4.5: lo ya separado con la regla nueva no se toca');
select ok(exists (select 1 from public.org_notes_backup_050 b where b.assignment_id = pg_temp.id('pisada')
  and b.notes = 'Llegaron pocos' and b.result_notes is null), 'H4.6: respaldo con los valores anteriores');
select ok(not exists (select 1 from public.org_notes_backup_050 b where b.assignment_id = pg_temp.id('de_jefa')),
  'H4.6: solo respalda lo que cambia');
select is((public._org_split_result_notes() ->> 'moved')::int, 0, 'H4.7: la segunda corrida no cambia nada');
select is((select count(*)::int from public.org_assignments a join v_before b using (id)
  where a.review_version <> b.review_version), 0, 'D6: el arreglo no hace caducar vistos');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.try('select public._org_split_result_notes()'),
  'permission denied for function _org_split_result_notes:', 'RF-06: la función es interna');
select tests.logout();

select * from finish();
rollback;

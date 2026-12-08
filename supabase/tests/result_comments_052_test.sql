begin;
select plan(13);
-- Spec 056 (D7): sin la marca «lista de llamadas», Llamadas pide la meta como antes; la transacción se deshace.
update public.org_channels set uses_call_list = false;
update public.org_subchannels set uses_call_list = false;

-- Tarea 052: lo escrito desde «Resultado» (la fila de audit_log trae también columnas del resultado) es comentario,
-- sea quien sea el autor. Usuarios: 3 enc.verdolago, 4 aux.verdolago (persona de las asignaciones), 5 sup.verdolago.
delete from public.org_assignments where branch_id = 5;

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Llamadas') as llamadas,
       (select id from public.org_subchannels where name = 'Llamadas a clientes de pedidos') as pedidos;
create temp table ids (name text, id uuid);

-- Inserta directo (sin auditoría): estado final de la fila. created_by = la encargada.
create function pg_temp.put(p_name text, p_start time, p_notes text, p_result_notes text default null) returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, goal, notes, result_notes, created_by)
    values (5, (select today from k), 'morning', p_start, p_start + interval '30 minutes',
      '00000000-0000-4000-8000-000000000004', (select tienda from k), (select llamadas from k), (select pedidos from k),
      20, p_notes, p_result_notes, '00000000-0000-4000-8000-000000000003')
    returning id)
  insert into ids select p_name, x.id from x
$$;
create function pg_temp.id(p_name text) returns uuid language sql stable as $$ select id from ids where name = p_name $$;
create function pg_temp.row(p_name text) returns public.org_assignments
language sql as $$ select a.* from public.org_assignments a where a.id = pg_temp.id(p_name) $$;

-- Cambio sintético de notes por p_actor hace p_min minutos. p_from: 'resultado' (con result_at), 'viejo' (solo
-- result, app anterior a la 039) o 'editar' (sin columnas del resultado).
create function pg_temp.hist(p_name text, p_actor int, p_old text, p_new text, p_min int, p_from text) returns void
language sql as $$
  insert into public.audit_log (table_name, row_id, actor_id, at, old, new)
  values ('org_assignments', pg_temp.id(p_name), ('00000000-0000-4000-8000-00000000000' || p_actor)::uuid,
    now() - make_interval(mins => p_min),
    jsonb_build_object('notes', p_old) || case p_from when 'resultado' then '{"result_at": null}'::jsonb
      when 'viejo' then '{"result": null}'::jsonb else '{}'::jsonb end,
    jsonb_build_object('notes', p_new) || case p_from when 'resultado' then jsonb_build_object('result_at', now())
      when 'viejo' then '{"result": 5}'::jsonb else '{}'::jsonb end)
$$;

select pg_temp.put('jefa_sola', '08:00', 'GRABO');
select pg_temp.hist('jefa_sola', 3, null, 'GRABO', 30, 'resultado');
select pg_temp.put('reemplaza', '08:30', 'SE REALIZO');
select pg_temp.hist('reemplaza', 3, 'Llevar volantes', 'SE REALIZO', 30, 'resultado');
select pg_temp.put('cadena', '09:00', 'B');
select pg_temp.hist('cadena', 3, null, 'A', 90, 'editar');
select pg_temp.hist('cadena', 5, 'A', 'B', 30, 'resultado');
select pg_temp.put('viejo', '09:30', '0 ventas');
select pg_temp.hist('viejo', 3, null, '0 ventas', 30, 'viejo');
select pg_temp.put('editar', '10:00', 'Usar el stand');
select pg_temp.hist('editar', 3, 'X', 'Y', 90, 'resultado');
select pg_temp.hist('editar', 3, 'Y', 'Usar el stand', 30, 'editar');
select pg_temp.put('separada', '10:30', 'Indicación', 'Comentario');
select pg_temp.hist('separada', 3, null, 'Indicación', 30, 'resultado');
select pg_temp.put('sin_historial', '11:00', 'Creada así');
create temp table v_before as select id, review_version from public.org_assignments where branch_id = 5;

select has_function('public', '_org_result_comments_052', 'RF-02: existe la función del arreglo');
select ok((public._org_result_comments_052() ->> 'moved')::int >= 4, 'RF-02: devuelve cuántas movió');
select ok((pg_temp.row('jefa_sola')).notes is null and (pg_temp.row('jefa_sola')).result_notes = 'GRABO'
  and (pg_temp.row('jefa_sola')).result_notes_by = '00000000-0000-4000-8000-000000000003',
  'C1: la jefa escribió desde Resultado sin nada antes: comentario a su nombre');
select ok((pg_temp.row('reemplaza')).notes = 'Llevar volantes' and (pg_temp.row('reemplaza')).result_notes = 'SE REALIZO',
  'C2: reemplazó una indicación desde Resultado: vuelve la indicación y su texto es comentario');
select ok((pg_temp.row('cadena')).notes = 'A' and (pg_temp.row('cadena')).result_notes = 'B'
  and (pg_temp.row('cadena')).result_notes_by = '00000000-0000-4000-8000-000000000005',
  'C2: la indicación de Editar vuelve y el comentario es de quien escribió desde Resultado');
select ok((pg_temp.row('viejo')).notes is null and (pg_temp.row('viejo')).result_notes = '0 ventas',
  'Regla: también cuenta la app anterior a la 039 (cambió result)');
select ok((pg_temp.row('editar')).notes = 'Usar el stand' and (pg_temp.row('editar')).result_notes is null,
  'C3: lo escrito por último desde Editar no se toca');
select ok((pg_temp.row('separada')).notes = 'Indicación' and (pg_temp.row('separada')).result_notes = 'Comentario',
  'C4: lo ya separado no se toca');
select ok((pg_temp.row('sin_historial')).notes = 'Creada así' and (pg_temp.row('sin_historial')).result_notes is null,
  'Regla: sin cambios de notes no se toca');
select ok(exists (select 1 from public.org_notes_backup_052 b where b.assignment_id = pg_temp.id('reemplaza')
  and b.notes = 'SE REALIZO' and b.result_notes is null), 'Respaldo con los valores anteriores');
select is((public._org_result_comments_052() ->> 'moved')::int, 0, 'C5: la segunda corrida no cambia nada');
select is((select count(*)::int from public.org_assignments a join v_before b using (id)
  where a.review_version <> b.review_version), 0, 'El arreglo no hace caducar vistos');
select ok(not has_function_privilege('authenticated', 'public._org_result_comments_052()', 'execute'),
  'La función es interna');

select * from finish();
rollback;

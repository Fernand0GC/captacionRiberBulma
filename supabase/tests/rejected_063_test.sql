-- Spec 063 · Resultado «Rechazado» en el seguimiento (morosos y otros), con motivo obligatorio.
begin;
select plan(25);

-- Spec 065: corre q como el usuario actual y lo deshace; devuelve 'ok' o el error.
create function pg_temp.r065(q text) returns text language plpgsql as $r065$
begin
  begin
    execute 'select (' || q || ')::text';
    raise exception 'r065_rollback';
  exception when others then
    return case when sqlerrm = 'r065_rollback' then 'ok' else sqlerrm end;
  end;
end $r065$;
grant execute on function pg_temp.r065(text) to authenticated;

-- Datos: 5 captaciones de la volantera Verdolago, asignadas a la auxiliar Verdolago
select tests.login_as('00000000-0000-4000-8000-000000000006');
select public.submit_capture('{"id":"01900000-0000-7000-8000-000000006301","full_name":"Rechazo Uno","phone":"77006301"}');
select public.submit_capture('{"id":"01900000-0000-7000-8000-000000006302","full_name":"Rechazo Dos","phone":"77006302"}');
select public.submit_capture('{"id":"01900000-0000-7000-8000-000000006303","full_name":"Rechazo Tres","phone":"77006303"}');
select public.submit_capture('{"id":"01900000-0000-7000-8000-000000006304","full_name":"Rechazo Cuatro","phone":"77006304"}');
select public.submit_capture('{"id":"01900000-0000-7000-8000-000000006305","full_name":"Rechazo Cinco","phone":"77006305"}');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.assign_prospects(array[
  '01900000-0000-7000-8000-000000006301','01900000-0000-7000-8000-000000006302','01900000-0000-7000-8000-000000006303',
  '01900000-0000-7000-8000-000000006304']::uuid[], '00000000-0000-4000-8000-000000000004');

-- 1 Catálogo de motivos de cierre
select tests.logout();
select is((select count(*) from public.lost_reasons where name in ('Rechazado: cliente moroso', 'Rechazado: otro'))::int, 2,
  'existen los motivos de cierre de rechazo');

-- 2 Validaciones (auxiliar con la ficha asignada)
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a301","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected"}') $$,
  'P0001', 'invalid_input', 'rechazado sin motivo: rechazado');
select throws_ok($$ select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a302","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected","reject_reason":"vecino"}') $$,
  'P0001', 'invalid_input', 'motivo desconocido: rechazado');
select throws_ok($$ select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a303","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected","reject_reason":"other"}') $$,
  'P0001', 'invalid_input', 'motivo «otro» sin observación: rechazado');
select throws_ok($$ select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a304","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected","reject_reason":"other","note":"   "}') $$,
  'P0001', 'invalid_input', 'motivo «otro» con observación en blanco: rechazado');
select is((select count(*) from public.followups where prospect_id = '01900000-0000-7000-8000-000000006301')::int, 0,
  'los intentos inválidos no guardan nada');

-- 3 Cliente moroso: cierra sin exigir observación
select is(public.add_followup('{"id":"01900000-0000-7000-8000-00000000a305","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected","reject_reason":"debtor","method":"whatsapp_call"}') ->> 'stage',
  'lost', 'moroso sin observación → cerrado');
select is(public.add_followup('{"id":"01900000-0000-7000-8000-00000000a305","prospect_id":"01900000-0000-7000-8000-000000006301","result":"rejected","reject_reason":"debtor","method":"whatsapp_call"}') ->> 'stage',
  'lost', 'idempotente por id');

-- 4 Otro: cierra con observación
select is(public.add_followup('{"id":"01900000-0000-7000-8000-00000000a306","prospect_id":"01900000-0000-7000-8000-000000006302","result":"rejected","reject_reason":"other","note":"Agresivo con el personal","method":"store"}') ->> 'stage',
  'lost', 'otro con observación → cerrado');

-- 5 Moroso con observación (opcional pero se guarda)
select is(public.add_followup('{"id":"01900000-0000-7000-8000-00000000a307","prospect_id":"01900000-0000-7000-8000-000000006303","result":"rejected","reject_reason":"debtor","note":"Debe 3 cuotas","method":"message"}') ->> 'stage',
  'lost', 'moroso con observación → cerrado');

-- 6 Lo guardado
select tests.logout();
select is((select l.name from public.prospects p join public.lost_reasons l on l.id = p.lost_reason_id where p.id = '01900000-0000-7000-8000-000000006301'),
  'Rechazado: cliente moroso', 'motivo de cierre: cliente moroso');
select is((select l.name from public.prospects p join public.lost_reasons l on l.id = p.lost_reason_id where p.id = '01900000-0000-7000-8000-000000006302'),
  'Rechazado: otro', 'motivo de cierre: otro');
select ok((select next_contact_at is null from public.prospects where id = '01900000-0000-7000-8000-000000006301'), 'sin próxima fecha de contacto');
select is((select count(*) from public.followups where prospect_id = '01900000-0000-7000-8000-000000006301')::int, 1, 'un solo seguimiento (idempotente)');
select ok((select effective from public.followups where id = '01900000-0000-7000-8000-00000000a305'), 'el rechazo cuenta como contacto efectivo');
select is((select reject_reason from public.followups where id = '01900000-0000-7000-8000-00000000a305'), 'debtor', 'el seguimiento guarda el motivo');
select is((select note from public.followups where id = '01900000-0000-7000-8000-00000000a306'), 'Agresivo con el personal', 'el seguimiento guarda la observación');

-- 7 La base exige el motivo aunque se escriba directo en la tabla
select throws_ok($$ insert into public.followups (id, prospect_id, result, effective, actor_id)
  values ('01900000-0000-7000-8000-00000000a3f1', '01900000-0000-7000-8000-000000006304', 'rejected', true, '00000000-0000-4000-8000-000000000004') $$,
  '23514', null, 'tabla: rechazado sin motivo viola el check');
select throws_ok($$ insert into public.followups (id, prospect_id, result, effective, actor_id, reject_reason)
  values ('01900000-0000-7000-8000-00000000a3f2', '01900000-0000-7000-8000-000000006304', 'rejected', true, '00000000-0000-4000-8000-000000000004', 'other') $$,
  '23514', null, 'tabla: «otro» sin observación viola el check');

-- 8 Un motivo de rechazo en otro resultado se ignora
select tests.login_as('00000000-0000-4000-8000-000000000004');
select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a308","prospect_id":"01900000-0000-7000-8000-000000006304","result":"looking_product","reject_reason":"debtor"}');
select tests.logout();
select ok((select reject_reason is null from public.followups where id = '01900000-0000-7000-8000-00000000a308'), 'otro resultado no guarda motivo de rechazo');

-- 9 Permisos
-- 6304 está asignada a la auxiliar: el supervisor no la trabaja (no administra la sucursal)
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.r065($q$public.add_followup('{"id":"01900000-0000-7000-8000-00000000a309","prospect_id":"01900000-0000-7000-8000-000000006304","result":"rejected","reject_reason":"debtor","cover_reason":"vacation"}')$q$),
  'ok', 'spec 065 D6: el supervisor trabaja una ficha ajena de su sucursal');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select throws_ok($$ select public.add_followup('{"id":"01900000-0000-7000-8000-00000000a310","prospect_id":"01900000-0000-7000-8000-000000006304","result":"rejected","reject_reason":"debtor"}') $$,
  'P0001', 'forbidden', 'encargado de otra sucursal: no rechaza');

-- 10 Se puede reabrir (ciclo nuevo, igual que «No le interesa»)
select tests.login_as('00000000-0000-4000-8000-000000000004');
select ok((select bool_or(x ->> 'id' = '01900000-0000-7000-8000-000000006301') from jsonb_array_elements(public.my_closed_contacts()) x),
  'el rechazado aparece en Ver cerrados anteriores');
select is(public.add_followup('{"id":"01900000-0000-7000-8000-00000000a311","prospect_id":"01900000-0000-7000-8000-000000006301","result":"very_interested"}') ->> 'stage',
  'interested', 'un rechazado se puede volver a contactar');

-- 11 Historial de la ficha
select is((select x -> 'data' ->> 'reject_reason' from jsonb_array_elements(public.get_prospect('01900000-0000-7000-8000-000000006303') -> 'timeline') x
           where x ->> 'type' = 'contact' and x -> 'data' ->> 'result' = 'rejected'),
  'debtor', 'historial: el contacto trae el motivo del rechazo');

select * from finish();
rollback;

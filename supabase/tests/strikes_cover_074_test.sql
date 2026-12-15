begin;
select * from no_plan();

-- Spec 074: strikes justos (solo llamadas, uno por día), «Esperando respuesta» para mensajes,
-- motivo al cubrir a un compañero y al reasignar.
-- Usuarios del seed: 3 enc.verdolago, 4 aux.verdolago, 5 sup.verdolago, 6 vol.verdolago (sucursal 5).
-- Clientes 01900000-0000-7000-8074-0000000001NN; la gestión fu('1NN') tiene id …-0000000002NN; teléfonos 7999xxxx.

-- Ejecuta q y devuelve su resultado como texto, o 'ERR:<mensaje>|<detalle>'. No deshace lo que escribe.
create function pg_temp.e074(q text) returns text language plpgsql as $f$
declare r text; m text; d text;
begin
  execute 'select (' || q || ')::text' into r;
  return coalesce(r, 'null');
exception when others then
  get stacked diagnostics m = message_text, d = pg_exception_detail;
  return 'ERR:' || m || '|' || coalesce(d, '');
end $f$;
grant execute on function pg_temp.e074(text) to authenticated;

-- Mueve una gestión N días atrás (followups es inmutable: se apaga ese trigger solo para esto).
create function pg_temp.backdate_074(p_id uuid, p_days int) returns void language plpgsql security definer as $b$
begin
  alter table public.followups disable trigger followups_immutable;
  update public.followups set created_at = created_at - make_interval(days => p_days),
                              contacted_at = contacted_at - make_interval(days => p_days) where id = p_id;
  alter table public.followups enable trigger followups_immutable;
end $b$;
grant execute on function pg_temp.backdate_074(uuid, int) to authenticated;

-- Arma el json de add_followup.
create function pg_temp.fu(p_id text, p_prospect text, p_result text, p_method text, p_extra jsonb default '{}')
returns text language sql as $f$
  select format('public.add_followup(%L::jsonb)', (jsonb_build_object(
    'id', '01900000-0000-7000-8074-000000000' || (p_id::int + 100), 'prospect_id', '01900000-0000-7000-8074-0000000001' || p_prospect,
    'result', p_result, 'method', p_method) || p_extra)::text);
$f$;
grant execute on function pg_temp.fu(text, text, text, text, jsonb) to authenticated;

create temp table k as select
  (((now() at time zone 'America/La_Paz')::date + 1)::timestamp + time '09:00') at time zone 'America/La_Paz' as tomorrow9;
grant select on k to authenticated;

-- ── Datos: 11 captaciones de la volantera (interés medio), repartidas por la encargada ──
select tests.login_as('00000000-0000-4000-8000-000000000006');
select public.submit_capture(jsonb_build_object('id', '01900000-0000-7000-8074-0000000001' || n,
  'full_name', 'Cliente 074 ' || n, 'phone', '799901' || n, 'interest', 'medium'))
from unnest(array['01','02','03','04','05','06','07','08','09','10','11']) n;

select tests.login_as('00000000-0000-4000-8000-000000000003');
select public.assign_prospects(array['01900000-0000-7000-8074-000000000101','01900000-0000-7000-8074-000000000102',
  '01900000-0000-7000-8074-000000000103','01900000-0000-7000-8074-000000000104','01900000-0000-7000-8074-000000000105',
  '01900000-0000-7000-8074-000000000108','01900000-0000-7000-8074-000000000110']::uuid[], '00000000-0000-4000-8000-000000000004');
select public.assign_prospects(array['01900000-0000-7000-8074-000000000106']::uuid[], '00000000-0000-4000-8000-000000000003');
-- 107 y 109 quedan sin responsable.

-- ── Estructura ──
select tests.logout();
select ok(exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
  where t.typname = 'contact_result' and e.enumlabel = 'awaiting_reply'), 'RF-7401: contact_result tiene awaiting_reply');
select has_column('public', 'followups', 'strike', 'RF-7402: followups.strike');
select has_column('public', 'followups', 'cover_reason', 'RF-7402: followups.cover_reason');
select has_column('public', 'assignment_events', 'reason', 'RF-7402: assignment_events.reason');
select has_column('public', 'assignment_events', 'note', 'RF-7402: assignment_events.note');
select has_function('public', 'assign_prospects', array['uuid[]', 'uuid', 'text', 'text'], 'RF-7404: assign_prospects con motivo');
select hasnt_function('public', 'assign_prospects', array['uuid[]', 'uuid'], 'RF-7404: sin la firma vieja de 2 argumentos');

-- ── H1 · Mensaje sin respuesta no quema al cliente ──
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(pg_temp.fu('101', '01', 'awaiting_reply', 'message') || ' ->> ''contact_attempts'''), '0', 'H1.1: esperando respuesta 1 → 0 strikes');
select is(pg_temp.e074(pg_temp.fu('102', '01', 'awaiting_reply', 'message') || ' ->> ''contact_attempts'''), '0', 'H1.1: esperando respuesta 2 → 0 strikes');
select is(pg_temp.e074(pg_temp.fu('103', '01', 'awaiting_reply', 'message') || ' ->> ''stage'''), 'recapture', 'H1.1: tras 3 mensajes sigue en Recaptación');
select tests.logout();
select is((select status::text || '/' || stage::text || '/' || contact_attempts from public.prospects
  where id = '01900000-0000-7000-8074-000000000101'), 'active/recapture/0', 'H1.1: el cliente sigue activo, sin strikes');
select is((select next_contact_at from public.prospects where id = '01900000-0000-7000-8074-000000000101'),
  (select tomorrow9 from k), 'H1.1 / D3: vuelve a tocar mañana 09:00 (Bolivia)');
select is(pg_temp.e074($$(select string_agg(result::text || ':' || effective || ':' || strike, ',' order by id)
  from public.followups where prospect_id = '01900000-0000-7000-8074-000000000101')$$),
  'awaiting_reply:false:false,awaiting_reply:false:false,awaiting_reply:false:false', 'H1.1: 3 gestiones no efectivas y sin strike');

select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(pg_temp.fu('104', '02', 'no_answer', 'message')), 'ERR:invalid_input|result', 'H1.4: no contestó por mensaje se rechaza');
select is(pg_temp.e074(pg_temp.fu('105', '02', 'no_answer', 'store')), 'ERR:invalid_input|result', 'H1.4: no contestó en tienda se rechaza');
select is(pg_temp.e074(pg_temp.fu('106', '02', 'awaiting_reply', 'whatsapp_call')), 'ERR:invalid_input|result', 'H1.4: esperando respuesta solo con mensaje');
select is(pg_temp.e074(pg_temp.fu('107', '02', 'awaiting_reply', 'store')), 'ERR:invalid_input|result', 'H1.4: esperando respuesta en tienda se rechaza');

-- H1.3 y H1.5: con 2 strikes, esperar respuesta los conserva; un contacto efectivo los reinicia.
select pg_temp.e074(pg_temp.fu('108', '10', 'no_answer', 'whatsapp_call'));
select pg_temp.backdate_074('01900000-0000-7000-8074-000000000208', 1);
select is(pg_temp.e074(pg_temp.fu('109', '10', 'no_answer', 'whatsapp_call') || ' ->> ''contact_attempts'''), '2', 'datos: 2 strikes en días distintos');
select is(pg_temp.e074(pg_temp.fu('110', '10', 'awaiting_reply', 'message') || ' ->> ''contact_attempts'''), '2', 'H1.3: esperando respuesta conserva los 2 strikes');
select is(pg_temp.e074(pg_temp.fu('111', '10', 'looking_product', 'whatsapp_call') || ' ->> ''contact_attempts'''), '0', 'H1.5: contacto efectivo reinicia a 0');

-- ── H2 · Un strike por día ──
select is(pg_temp.e074(pg_temp.fu('121', '02', 'no_answer', 'whatsapp_call') || ' ->> ''strike_counted'''), 'true', 'H2.1: el primer no contestó del día suma');
select is(pg_temp.e074(pg_temp.fu('122', '02', 'no_answer', 'whatsapp_call') || ' ->> ''strike_counted'''), 'false', 'H2.1: el segundo del mismo día no suma');
select is(pg_temp.e074(pg_temp.fu('123', '02', 'no_answer', 'whatsapp_call') || ' ->> ''strike_today'''), 'true', 'H2.5: la respuesta avisa que hoy ya contó');
select tests.logout();
select is((select status::text || '/' || stage::text || '/' || contact_attempts from public.prospects
  where id = '01900000-0000-7000-8074-000000000102'), 'active/recapture/1', 'H2.1: 3 llamadas el mismo día = 1 strike, sigue activo');
select is(pg_temp.e074($$(select string_agg(strike::text, ',' order by id) from public.followups
  where prospect_id = '01900000-0000-7000-8074-000000000102')$$), 'true,false,false', 'H2.1: solo la primera gestión es strike');
select is((select count(*)::int from public.followups where prospect_id = '01900000-0000-7000-8074-000000000102'), 3,
  'D2: las llamadas que no suman igual quedan registradas');

-- H2.2: 2 strikes, el último ayer → hoy el 3.º descarta.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select pg_temp.e074(pg_temp.fu('131', '03', 'no_answer', 'whatsapp_call'));
select pg_temp.backdate_074('01900000-0000-7000-8074-000000000231', 2);
select pg_temp.e074(pg_temp.fu('132', '03', 'no_answer', 'whatsapp_call'));
select pg_temp.backdate_074('01900000-0000-7000-8074-000000000232', 1);
select is(pg_temp.e074(pg_temp.fu('133', '03', 'no_answer', 'whatsapp_call') || ' ->> ''stage'''), 'lost', 'H2.2: 3 strikes en 3 días → Descartado');
select tests.logout();
select is((select l.name from public.prospects p join public.lost_reasons l on l.id = p.lost_reason_id
  where p.id = '01900000-0000-7000-8074-000000000103'), 'No contesta (3 intentos)', 'H2.2: motivo de siempre');

-- H2.4: reabrir el mismo día cuenta como strike 1 del ciclo nuevo.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(pg_temp.fu('134', '03', 'no_answer', 'whatsapp_call') || ' ->> ''contact_attempts'''), '1', 'H2.4: la reapertura reinicia y cuenta 1');
select tests.logout();
select is(pg_temp.e074($$(select strike::text from public.followups where id = '01900000-0000-7000-8074-000000000234')$$), 'true',
  'H2.4: la gestión de reapertura es strike');

-- H2.3: 2 strikes, el último hoy → otro hoy no descarta.
select tests.login_as('00000000-0000-4000-8000-000000000004');
select pg_temp.e074(pg_temp.fu('141', '04', 'no_answer', 'whatsapp_call'));
select pg_temp.backdate_074('01900000-0000-7000-8074-000000000241', 1);
select pg_temp.e074(pg_temp.fu('142', '04', 'no_answer', 'whatsapp_call'));
select is(pg_temp.e074(pg_temp.fu('143', '04', 'no_answer', 'whatsapp_call') || ' ->> ''stage'''), 'recapture', 'H2.3: el último strike fue hoy → no descarta');
select is(pg_temp.e074($$(select x ->> 'strike_today' from jsonb_array_elements(public.my_contacts()) x
  where x ->> 'id' = '01900000-0000-7000-8074-000000000104')$$), 'true', 'H2.5 / RF-7405: my_contacts trae strike_today');
select is(pg_temp.e074($$(select x ->> 'strike_today' from jsonb_array_elements(public.my_contacts()) x
  where x ->> 'id' = '01900000-0000-7000-8074-000000000101')$$), 'false', 'H2.5: sin strike hoy → false');
select is(pg_temp.e074($$public.get_prospect('01900000-0000-7000-8074-000000000104') ->> 'strike_today'$$), 'true',
  'H2.5 / RF-7405: get_prospect trae strike_today');
select tests.logout();
select is((select contact_attempts from public.prospects where id = '01900000-0000-7000-8074-000000000104')::int, 2, 'H2.3: sigue con 2 strikes');

-- ── H3 · Cubrir a un compañero con motivo ──
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.e074(pg_temp.fu('151', '05', 'looking_product', 'whatsapp_call')), 'ERR:invalid_input|cover_reason',
  'H3.6: la encargada sin motivo en cliente ajeno se rechaza');
select is(pg_temp.e074(pg_temp.fu('152', '05', 'looking_product', 'whatsapp_call', '{"cover_reason":"sick"}')),
  'ERR:invalid_input|cover_reason', 'H3.6: motivo fuera de la lista se rechaza');
select is(pg_temp.e074(pg_temp.fu('153', '05', 'looking_product', 'whatsapp_call', '{"cover_reason":"vacation"}') || ' ->> ''stage'''),
  'followup', 'H3.2: con motivo se guarda');
select is(pg_temp.e074(pg_temp.fu('154', '06', 'looking_product', 'whatsapp_call') || ' ->> ''stage'''), 'followup',
  'H3.4: en su propio cliente no se pide motivo');
select is(pg_temp.e074(pg_temp.fu('155', '07', 'looking_product', 'whatsapp_call') || ' ->> ''stage'''), 'followup',
  'H3.4: en un cliente sin responsable no se pide motivo');
select is(pg_temp.e074($$(select string_agg(e ->> 'data', '') from jsonb_array_elements(
    public.get_prospect('01900000-0000-7000-8074-000000000105') -> 'timeline') e
  where e ->> 'type' = 'contact' and (e -> 'data' ->> 'cover_reason') is not null)$$) ~ '"cover_for": "Auxiliar Verdolago"', true,
  'H3.3 / RF-7405: el historial dice a quién cubrió');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.e074(pg_temp.fu('156', '05', 'visit_store', 'whatsapp_call',
  jsonb_build_object('cover_reason', 'day_off', 'visit_at', now() + interval '1 day')) || ' ->> ''stage'''), 'followup',
  'H3.1: el supervisor también cubre con motivo');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(pg_temp.fu('157', '05', 'call_later', 'whatsapp_call',
  jsonb_build_object('cover_reason', 'vacation', 'callback_at', now() + interval '1 day')) || ' ->> ''stage'''), 'followup',
  'H3.6: la responsable que manda motivo no recibe error');
select is(pg_temp.e074(pg_temp.fu('158', '06', 'looking_product', 'whatsapp_call', '{"cover_reason":"vacation"}')),
  'ERR:forbidden|', 'H3.5: una auxiliar no atiende clientes ajenos');
select tests.logout();
select is(pg_temp.e074($$(select string_agg(id::text || '=' || coalesce(cover_reason, '-'), ',' order by id) from public.followups
  where id in ('01900000-0000-7000-8074-000000000253', '01900000-0000-7000-8074-000000000254', '01900000-0000-7000-8074-000000000255',
               '01900000-0000-7000-8074-000000000256', '01900000-0000-7000-8074-000000000257'))$$),
  '01900000-0000-7000-8074-000000000253=vacation,01900000-0000-7000-8074-000000000254=-,01900000-0000-7000-8074-000000000255=-,'
  || '01900000-0000-7000-8074-000000000256=day_off,01900000-0000-7000-8074-000000000257=-', 'H3.2/H3.4/H3.6: motivo guardado solo al cubrir');
select is((select assigned_to from public.prospects where id = '01900000-0000-7000-8074-000000000105'),
  '00000000-0000-4000-8000-000000000004'::uuid, 'H3.2: el cliente sigue asignado a la auxiliar');
select is((select assigned_to from public.prospects where id = '01900000-0000-7000-8074-000000000107'),
  '00000000-0000-4000-8000-000000000003'::uuid, 'H3.4: el cliente sin responsable queda para quien lo atendió (como hoy)');

-- ── H4 · Reasignar con motivo ──
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000108']::uuid[], '00000000-0000-4000-8000-000000000005')$$),
  'ERR:invalid_input|reason', 'H4.4: reasignar sin motivo se rechaza');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000108']::uuid[], '00000000-0000-4000-8000-000000000005', 'other', '  ')$$),
  'ERR:invalid_input|note', 'H4.4: «Otro» sin observación se rechaza');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000108','01900000-0000-7000-8074-000000000109']::uuid[], '00000000-0000-4000-8000-000000000005')$$),
  'ERR:invalid_input|reason', 'H4.4: selección mixta sin motivo se rechaza entera');
select tests.logout();
select is((select string_agg(coalesce(assigned_to::text, 'null'), ',' order by id) from public.prospects
  where id in ('01900000-0000-7000-8074-000000000108', '01900000-0000-7000-8074-000000000109')),
  '00000000-0000-4000-8000-000000000004,null', 'H4.4: todo o nada, no cambió ningún responsable');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000108','01900000-0000-7000-8074-000000000109']::uuid[], '00000000-0000-4000-8000-000000000005', 'vacation', null)$$),
  '2', 'H4.3: selección mixta con motivo');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000108']::uuid[], '00000000-0000-4000-8000-000000000004', 'other', ' equilibrar carga ')$$),
  '1', 'H4.1: «Otro» con observación');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000111']::uuid[], '00000000-0000-4000-8000-000000000004')$$),
  '1', 'H4.2: primera asignación sin motivo');
select is(pg_temp.e074($$(select string_agg(coalesce(e -> 'data' ->> 'reason', '-'), ',') from jsonb_array_elements(
    public.get_prospect('01900000-0000-7000-8074-000000000108') -> 'timeline') e where e ->> 'type' = 'assignment')$$) ~ 'vacation', true,
  'H4.1 / RF-7405: el historial de la ficha trae el motivo');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074($$public.assign_prospects(array['01900000-0000-7000-8074-000000000105']::uuid[], '00000000-0000-4000-8000-000000000004', 'vacation', null)$$),
  'ERR:forbidden|', 'H4.5: una auxiliar no reasigna');
select tests.logout();
select is(pg_temp.e074($$(select string_agg(prospect_id::text || '=' || coalesce(reason, '-') || '/' || coalesce(note, '-'), ',' order by prospect_id, id)
  from public.assignment_events where prospect_id in ('01900000-0000-7000-8074-000000000108', '01900000-0000-7000-8074-000000000109',
    '01900000-0000-7000-8074-000000000111') and actor_id = '00000000-0000-4000-8000-000000000003'
    and created_at >= now())$$),
  '01900000-0000-7000-8074-000000000108=-/-,01900000-0000-7000-8074-000000000108=vacation/-,01900000-0000-7000-8074-000000000108=other/equilibrar carga,'
  || '01900000-0000-7000-8074-000000000109=-/-,01900000-0000-7000-8074-000000000111=-/-',
  'H4.1–H4.3: motivo solo donde había otro responsable; observación recortada');

select * from finish();
rollback;

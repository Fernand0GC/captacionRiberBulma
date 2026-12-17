begin;
select * from no_plan();

-- Spec 074 (v2): strikes justos (solo llamadas, uno por día), «Esperando respuesta» para mensajes, un cliente = una
-- persona, reasignar suelto solo «Sin contactar +5 días» o lo recibido hoy, traspaso por ausencia y el acceso
-- «Sin contactar +5 días» de Seguimientos.
-- Usuarios del seed: 2 gerente, 3 enc.verdolago, 4 aux.verdolago, 5 sup.verdolago, 6 vol.verdolago (sucursal 5),
-- 7 enc.trinidad (7), 9 jefe de ventas. Propios (sucursal 5, auxiliares): a1 María, a2 Juan, a3 Retirada (se da de
-- baja a mitad de la prueba), a4 Se Va (la que se traspasa), a5 Olvido (dueña de los casos de H7).
-- Clientes 1NN: H1–H3 (creados con submit_capture). Clientes 3NN: H3 (D14), H4, H6, H7 (insertados con fechas).
-- La gestión fu('1NN') tiene id …-0000000002NN; las de 3NN usan fid('NN') = …-0000000004NN.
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

-- Personas propias
select tests.logout();
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', id::uuid, 'authenticated', 'authenticated', email, now(), now()
from (values
  ('00000000-0000-4000-8074-0000000000a1', 'aux.maria074@captacion.riberbulma.local'),
  ('00000000-0000-4000-8074-0000000000a2', 'aux.juan074@captacion.riberbulma.local'),
  ('00000000-0000-4000-8074-0000000000a3', 'aux.retirada074@captacion.riberbulma.local'),
  ('00000000-0000-4000-8074-0000000000a4', 'aux.seva074@captacion.riberbulma.local'),
  ('00000000-0000-4000-8074-0000000000a5', 'aux.olvido074@captacion.riberbulma.local')) as u(id, email);
insert into public.profiles (id, username, full_name, role, branch_id, contract_type, active, deactivated_at) values
  ('00000000-0000-4000-8074-0000000000a1', 'aux.maria074', 'Aux María 074', 'field_assistant', 5, 'permanent', true, null),
  ('00000000-0000-4000-8074-0000000000a2', 'aux.juan074', 'Aux Juan 074', 'field_assistant', 5, 'permanent', true, null),
  ('00000000-0000-4000-8074-0000000000a3', 'aux.retirada074', 'Aux Retirada 074', 'field_assistant', 5, 'permanent', true, null),
  ('00000000-0000-4000-8074-0000000000a4', 'aux.seva074', 'Aux Se Va 074', 'field_assistant', 5, 'permanent', true, null),
  ('00000000-0000-4000-8074-0000000000a5', 'aux.olvido074', 'Aux Olvido 074', 'field_assistant', 5, 'permanent', true, null);

create function pg_temp.u(p text) returns uuid language sql immutable as $$ select ('00000000-0000-4000-8074-0000000000' || p)::uuid $$;
create function pg_temp.pid3(n text) returns uuid language sql immutable as $$ select ('01900000-0000-7000-8074-0000000003' || n)::uuid $$;
create function pg_temp.fid(n text) returns uuid language sql immutable as $$ select ('01900000-0000-7000-8074-0000000004' || n)::uuid $$;
-- Hoy + d días a la hora h, en La Paz.
create function pg_temp.at(d integer, h text) returns timestamptz language sql as $$
  select (((now() at time zone 'America/La_Paz')::date + d)::timestamp + h::time) at time zone 'America/La_Paz'
$$;
-- Cliente 3NN de p_owner captado hace p_cap días; si p_asg no es nulo, evento de asignación hace p_asg días.
create function pg_temp.mk(n text, p_owner uuid, p_cap int, p_asg int, p_stage text default 'capture',
                           p_next timestamptz default null) returns void language plpgsql as $m$
begin
  insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, stage,
                                assigned_to, next_contact_at, lost_reason_id, product_id, sold_at)
  values (pg_temp.pid3(n), 'Cliente 074 v2 ' || n, '799703' || n, '799703' || n, 5, '00000000-0000-4000-8000-000000000006',
          pg_temp.at(-p_cap, '09:00'), 'morning', p_stage::public.prospect_stage, p_owner, p_next,
          case when p_stage = 'lost' then (select id from public.lost_reasons order by id limit 1) end,
          case when p_stage = 'sale' then (select id from public.products order by id limit 1) end,
          case when p_stage = 'sale' then now() end);
  if p_asg is not null then
    insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
    values (pg_temp.pid3(n), null, p_owner, '00000000-0000-4000-8000-000000000003', pg_temp.at(-p_asg, '10:00'));
  end if;
end $m$;
-- Gestión efectiva de la persona actual sobre el cliente 3NN (id fid(f)).
create function pg_temp.fu3(f text, n text) returns text language sql as $$
  select format('public.add_followup(%L::jsonb)', jsonb_build_object('id', pg_temp.fid(f), 'prospect_id', pg_temp.pid3(n),
    'result', 'looking_product', 'method', 'whatsapp_call')::text)
$$;
-- Resultado de e074 como jsonb ({"err": …} si falló).
create function pg_temp.j(q text) returns jsonb language plpgsql as $f$
declare v text := pg_temp.e074(q);
begin
  return case when v like 'ERR:%' then jsonb_build_object('err', v) else v::jsonb end;
end $f$;
-- Igual, pero un arreglo vacío si falló (para recorrerlo sin cortar la prueba).
create function pg_temp.ja(q text) returns jsonb language sql as $$
  select case jsonb_typeof(pg_temp.j(q)) when 'array' then pg_temp.j(q) else '[]'::jsonb end
$$;
create function pg_temp.asg(q text) returns text language sql as $$ select pg_temp.e074(q) $$;
create function pg_temp.owner3(n text) returns uuid language sql security definer as $$
  select assigned_to from public.prospects where id = pg_temp.pid3(n)
$$;
-- Seguimientos (H7) de a5 en los últimos 30 días.
create function pg_temp.lfs(extra jsonb) returns jsonb language sql as $$
  select pg_temp.j(format('public.list_followup_status(%L::jsonb, 50, 0)', (jsonb_build_object(
    'from', (now() at time zone 'America/La_Paz')::date - 30, 'to', (now() at time zone 'America/La_Paz')::date,
    'assigned', pg_temp.u('a5')) || extra)::text))
$$;
create function pg_temp.lrow(r jsonb, n text) returns jsonb language sql as $$
  select x from jsonb_array_elements(r -> 'rows') x where (x ->> 'id')::uuid = pg_temp.pid3(n)
$$;
grant execute on function pg_temp.u(text), pg_temp.pid3(text), pg_temp.fid(text), pg_temp.at(integer, text),
  pg_temp.mk(text, uuid, int, int, text, timestamptz), pg_temp.fu3(text, text), pg_temp.j(text), pg_temp.ja(text), pg_temp.asg(text),
  pg_temp.owner3(text), pg_temp.lfs(jsonb), pg_temp.lrow(jsonb, text) to authenticated;
create temp table res (k text primary key, v jsonb);
grant all on res to authenticated;

-- H3 / H4: clientes de a1 (María) salvo donde se indica.
select pg_temp.mk('01', pg_temp.u('a1'), 10, 8);    -- 8 días sin contactar → se reasigna suelto
select pg_temp.mk('02', pg_temp.u('a1'), 0, 0);     -- recibido hoy → corrección del mismo día
select pg_temp.mk('03', pg_temp.u('a1'), 3, 3);     -- 3 días → too_soon
select pg_temp.mk('04', pg_temp.u('a1'), 10, 10);   -- contactado por a1 → in_followup
select pg_temp.mk('05', pg_temp.u('a1'), 10, 8);    -- 8 días (selección mixta)
select pg_temp.mk('06', pg_temp.u('a1'), 10, 10);   -- a1 lo contactó; hace 2 días pasó a a2 → 2 días (D15)
select pg_temp.mk('08', pg_temp.u('a3'), 10, 10);   -- de a3, contactado; a3 se da de baja → pasa (D14)
select pg_temp.mk('09', null, 2, null);             -- sin responsable
select pg_temp.mk('10', pg_temp.u('a3'), 4, 4);     -- de a3 sin contactar: la encargada registra (D14)
select pg_temp.mk('19', pg_temp.u('a3'), 2, 2);     -- de a3: queda para transfer_pending
-- H6: clientes de a4 (Se Va). Orden de reparto esperado: 11, 12 (sin próximo contacto), 13, 14, 15.
select pg_temp.mk('11', pg_temp.u('a4'), 5, 5);
select pg_temp.mk('12', pg_temp.u('a4'), 3, 3);
select pg_temp.mk('13', pg_temp.u('a4'), 6, 6, 'recapture', pg_temp.at(-2, '09:00'));
select pg_temp.mk('14', pg_temp.u('a4'), 6, 6, 'recapture', pg_temp.at(1, '09:00'));
select pg_temp.mk('15', pg_temp.u('a4'), 6, 6, 'recapture', pg_temp.at(3, '09:00'));
select pg_temp.mk('16', pg_temp.u('a4'), 6, 6, 'sale');
select pg_temp.mk('17', pg_temp.u('a4'), 6, 6, 'lost');
-- H7: clientes de a5 (Olvido).
select pg_temp.mk('21', pg_temp.u('a5'), 6, 6);     -- 6 → aparece
select pg_temp.mk('22', pg_temp.u('a5'), 5, 5);     -- 5 → no
select pg_temp.mk('23', pg_temp.u('a5'), 8, 8);     -- contactado por a5 → no
select pg_temp.mk('24', pg_temp.u('a2'), 9, 9);     -- a2 lo contactó; hace 7 días pasó a a5 → 7, aparece
select pg_temp.mk('25', pg_temp.u('a5'), 10, 10, 'sale');  -- venta → no
select pg_temp.mk('26', pg_temp.u('a5'), 7, 7);     -- 7 → aparece hasta que a5 lo contacta
select pg_temp.mk('27', pg_temp.u('a5'), 12, null); -- sin evento: cuenta desde la captación → 12

-- Gestiones de los dueños, movidas al pasado.
select tests.login_as(pg_temp.u('a1'));
select pg_temp.e074(pg_temp.fu3('04', '04'));
select pg_temp.e074(pg_temp.fu3('06', '06'));
select tests.login_as(pg_temp.u('a3'));
select pg_temp.e074(pg_temp.fu3('08', '08'));
select tests.login_as(pg_temp.u('a5'));
select pg_temp.e074(pg_temp.fu3('23', '23'));
select tests.login_as(pg_temp.u('a2'));
select pg_temp.e074(pg_temp.fu3('24', '24'));
select tests.logout();
select pg_temp.backdate_074(pg_temp.fid('04'), 9), pg_temp.backdate_074(pg_temp.fid('06'), 9),
       pg_temp.backdate_074(pg_temp.fid('08'), 9), pg_temp.backdate_074(pg_temp.fid('23'), 7),
       pg_temp.backdate_074(pg_temp.fid('24'), 8);
select is((select count(*)::int from public.followups where id in (pg_temp.fid('04'), pg_temp.fid('06'), pg_temp.fid('08'),
  pg_temp.fid('23'), pg_temp.fid('24'))), 5, 'datos: 5 gestiones de los dueños en el pasado');
-- 06 pasa a a2 hace 2 días; 24 pasa a a5 hace 7 días.
update public.prospects set assigned_to = pg_temp.u('a2') where id = pg_temp.pid3('06');
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
values (pg_temp.pid3('06'), pg_temp.u('a1'), pg_temp.u('a2'), '00000000-0000-4000-8000-000000000003', pg_temp.at(-2, '10:00'));
update public.prospects set assigned_to = pg_temp.u('a5') where id = pg_temp.pid3('24');
insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, created_at)
values (pg_temp.pid3('24'), pg_temp.u('a2'), pg_temp.u('a5'), '00000000-0000-4000-8000-000000000003', pg_temp.at(-7, '10:00'));

-- ── Estructura ──
select ok(exists (select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid
  where t.typname = 'contact_result' and e.enumlabel = 'awaiting_reply'), 'RF-7401: contact_result tiene awaiting_reply');
select has_column('public', 'followups', 'strike', 'RF-7402: followups.strike');
select has_column('public', 'assignment_events', 'reason', 'RF-7402: assignment_events.reason');
select hasnt_column('public', 'followups', 'cover_reason', 'RF-7402: sin followups.cover_reason (v1)');
select hasnt_column('public', 'assignment_events', 'note', 'RF-7402: sin assignment_events.note (v1)');
select has_function('public', 'assign_prospects', array['uuid[]', 'uuid'], 'RF-7404: assign_prospects con la firma de producción');
select hasnt_function('public', 'assign_prospects', array['uuid[]', 'uuid', 'text', 'text'], 'RF-7404: sin la firma de 4 argumentos (v1)');
select has_function('public', 'transfer_preview', array['uuid'], 'RF-7411: transfer_preview');
select has_function('public', 'transfer_clients', array['uuid', 'text', 'jsonb', 'uuid[]'], 'RF-7411: transfer_clients');
select has_function('public', 'transfer_pending', array[]::text[], 'RF-7411: transfer_pending');
select has_function('public', '_uncontacted_days', array['uuid'], 'RF-7404: _uncontacted_days');
select is(pg_temp.e074($$has_function_privilege('authenticated', 'public._uncontacted_days(uuid)', 'execute')$$), 'false',
  'RF-7404: _uncontacted_days es interna (sin grant a authenticated)');
select throws_ok($$ insert into public.assignment_events (prospect_id, from_user, to_user, actor_id, reason)
  values ('01900000-0000-7000-8074-000000000301', null, '00000000-0000-4000-8000-000000000004',
          '00000000-0000-4000-8000-000000000003', 'other') $$,
  '23514', null, 'RF-7402 / D5: motivo fuera de la lista (sin «Otro») lo rechaza la base');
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

-- ── H3 · Un cliente, una persona ──
-- 105 es de la auxiliar (asignado hoy), 106 de la encargada, 107 sin responsable.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'can_register', 'false',
  'H3.2 / RF-7405: la encargada no puede registrar en un cliente de la auxiliar');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'assign_block', null,
  'H4.2 / RF-7405: recibido hoy y sin contactar → sin bloqueo para reasignar');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'can_assign', 'true',
  'H4.2: can_assign verdadero (corrección del mismo día)');
select is(pg_temp.e074(pg_temp.fu('151', '05', 'looking_product', 'whatsapp_call')), 'ERR:forbidden|', 'H3.1: encargada → forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.e074(pg_temp.fu('152', '05', 'looking_product', 'whatsapp_call')), 'ERR:forbidden|', 'H3.1: supervisor → forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.e074(pg_temp.fu('153', '05', 'looking_product', 'whatsapp_call')), 'ERR:forbidden|', 'H3.1: gerencia → forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.e074(pg_temp.fu('154', '05', 'looking_product', 'whatsapp_call')), 'ERR:forbidden|', 'H3.1: jefe de ventas → forbidden');
select tests.logout();
select is((select count(*)::int from public.followups where prospect_id = '01900000-0000-7000-8074-000000000105'), 0,
  'H3.1: no se registró nada');

select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000106')$$) ->> 'can_register', 'true',
  'H3.3: en su propio cliente sí puede');
select is(pg_temp.e074(pg_temp.fu('155', '06', 'looking_product', 'whatsapp_call') || ' ->> ''stage'''), 'followup',
  'H3.3: la encargada registra en su propio cliente');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000107')$$) ->> 'can_register', 'true',
  'H3.3: en un cliente sin responsable sí puede');
select is(pg_temp.e074(pg_temp.fu('156', '07', 'looking_product', 'whatsapp_call') || ' ->> ''stage'''), 'followup',
  'H3.3: la encargada registra en un cliente sin responsable');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(pg_temp.fu('157', '06', 'looking_product', 'whatsapp_call')), 'ERR:forbidden|',
  'H3.5: una auxiliar que no es la responsable → forbidden');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'can_register', 'true',
  'H3.5 / RF-7405: la responsable puede registrar');
select is(pg_temp.e074(pg_temp.fu('158', '05', 'looking_product', 'whatsapp_call') || ' ->> ''stage'''), 'followup',
  'H3.5: la responsable registra como siempre');
select tests.logout();
select is((select assigned_to from public.prospects where id = '01900000-0000-7000-8074-000000000107'),
  '00000000-0000-4000-8000-000000000003'::uuid, 'H3.3: el cliente sin responsable queda para quien lo registró (como hoy)');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'assign_block', 'in_followup',
  'H4.4 / RF-7405: contactado por su responsable → assign_block in_followup');
select is(pg_temp.j($$public.get_prospect('01900000-0000-7000-8074-000000000105')$$) ->> 'can_assign', 'false',
  'H4.8: can_assign falso');

-- D14: a3 se da de baja; la encargada registra en su cliente sin contactar y el cliente pasa a ella.
select tests.logout();
update public.profiles set active = false, deactivated_at = now() where id = pg_temp.u('a3');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('10'))) ->> 'can_register', 'true',
  'H3.4 / RF-7405: responsable dado de baja → el líder puede registrar');
select is(pg_temp.e074(pg_temp.fu3('10', '10') || ' ->> ''stage'''), 'followup', 'H3.4 / D14: la encargada registra');
select tests.logout();
select is(pg_temp.owner3('10'), '00000000-0000-4000-8000-000000000003'::uuid, 'H3.4 / D14: el cliente pasa a la encargada');
select is(pg_temp.e074(format($q$(select from_user::text || '>' || to_user::text || '/' || coalesce(reason, '-') from public.assignment_events
  where prospect_id = %L order by created_at desc, id desc limit 1)$q$, pg_temp.pid3('10'))),
  pg_temp.u('a3')::text || '>00000000-0000-4000-8000-000000000003/retired', 'H3.4 / D14: evento con motivo Retirado');

-- ── H4 · Reasignar suelto solo «Sin contactar +5 días» o lo recibido hoy ──
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('01'), pg_temp.u('a2'))), '1',
  'H4.1: 8 días sin contactar → se reasigna');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('02'), pg_temp.u('a2'))), '1',
  'H4.2: recibido hoy → corrección del mismo día');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('03'), pg_temp.u('a2'))),
  'ERR:invalid_input|too_soon', 'H4.3: 3 días sin contactar → too_soon');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('04'), pg_temp.u('a2'))),
  'ERR:invalid_input|in_followup', 'H4.4: ya contactado por su responsable → in_followup');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], null)', pg_temp.pid3('04'))),
  'ERR:invalid_input|in_followup', 'H4.4: quitarle el responsable tampoco');
select is(pg_temp.asg(format('public.assign_prospects(array[%L, %L]::uuid[], %L)', pg_temp.pid3('05'), pg_temp.pid3('03'), pg_temp.u('a2'))),
  'ERR:invalid_input|too_soon', 'H4.5: selección con uno dentro de los 5 días → too_soon');
select is(pg_temp.asg(format('public.assign_prospects(array[%L, %L, %L]::uuid[], %L)', pg_temp.pid3('05'), pg_temp.pid3('03'),
  pg_temp.pid3('04'), pg_temp.u('a2'))), 'ERR:invalid_input|in_followup', 'H4.5: si hay de los dos casos manda in_followup');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('06'), pg_temp.u('a1'))),
  'ERR:invalid_input|too_soon', 'H4.7 / D15: reasignado hace 2 días → cuenta desde que lo recibió, too_soon');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('08'), pg_temp.u('a2'))), '1',
  'H4.6 / D14: responsable dado de baja → se reasigna aunque lo haya contactado');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('09'), pg_temp.u('a2'))), '1',
  'H4.9: cliente sin responsable, sin cambio');
select is(pg_temp.asg(format('public.assign_prospects(array[%L]::uuid[], %L)', pg_temp.pid3('03'), pg_temp.u('a1'))), '0',
  'H4.9: repetir el mismo responsable, sin cambio');
select tests.logout();
select is((select string_agg(right(id::text, 2) || '=' || coalesce(right(assigned_to::text, 2), 'null'), ',' order by id)
  from public.prospects where id in (pg_temp.pid3('03'), pg_temp.pid3('04'), pg_temp.pid3('05'), pg_temp.pid3('06'))),
  '03=a1,04=a1,05=a1,06=a2', 'H4.5: todo o nada, no cambió ningún responsable rechazado');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('03'))) ->> 'assign_block', 'too_soon',
  'H4.8 / RF-7405: get_prospect · assign_block too_soon');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('03'))) ->> 'uncontacted_days', '3',
  'RF-7405: get_prospect · uncontacted_days');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('03'))) ->> 'can_assign', 'false', 'H4.8: can_assign falso');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('04'))) ->> 'uncontacted_days', null,
  'RF-7405: contactado por su responsable → uncontacted_days nulo');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('05'))) ->> 'uncontacted_days', '8', 'RF-7405: 8 días');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('05'))) ->> 'can_assign', 'true', 'H4.1: can_assign verdadero');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('06'))) ->> 'uncontacted_days', '2', 'H4.7 / D15: 2 días');
select tests.logout();
select is(pg_temp.e074(format('public._uncontacted_days(%L)', pg_temp.pid3('05'))), '8', 'RF-7404: _uncontacted_days = 8');
select is(pg_temp.e074(format('public._uncontacted_days(%L)', pg_temp.pid3('04'))), 'null', 'RF-7404: contactado → nulo');

-- ── H6 · Traspasar clientes por ausencia ──
select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into res select 'prev', pg_temp.j(format('public.transfer_preview(%L)', pg_temp.u('a4')));
select is((select v -> 'from' ->> 'full_name' from res where k = 'prev'), 'Aux Se Va 074', 'H6.1 / RF-7411: de quién se traspasa');
select is((select string_agg(right(c ->> 'id', 2), ',' order by o) from res, jsonb_array_elements(v -> 'clients') with ordinality c(c, o)
  where k = 'prev'), '11,12,13,14,15', 'H6.1 / D10: solo los 5 en proceso, en orden de reparto');
select is((select count(*)::int from res, jsonb_array_elements(v -> 'recipients') r
  where k = 'prev' and (r ->> 'id')::uuid in (pg_temp.u('a4'), pg_temp.u('a3'), '00000000-0000-4000-8000-000000000006',
    '00000000-0000-4000-8000-000000000007')), 0, 'H6.8: no reciben quien se va, inactivos, volanteras ni otra sucursal');
select is((select count(*)::int from res, jsonb_array_elements(v -> 'recipients') r
  where k = 'prev' and (r ->> 'id')::uuid in (pg_temp.u('a2'), '00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000003')),
  3, 'H6.8: reciben auxiliares, supervisor y encargada activos de la sucursal');
select tests.logout();
select is((select (r ->> 'load')::int from res, jsonb_array_elements(v -> 'recipients') r where k = 'prev' and (r ->> 'id')::uuid = pg_temp.u('a2')),
  (select count(*)::int from public.prospects where assigned_to = pg_temp.u('a2') and status = 'active' and stage not in ('sale', 'lost')),
  'H6.1 / RF-7411: load = clientes en proceso de quien recibe');

select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.e074(format('public.transfer_preview(%L)', pg_temp.u('a4'))), 'ERR:forbidden|', 'H6.8: auxiliar → forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is(pg_temp.e074(format('public.transfer_preview(%L)', pg_temp.u('a4'))), 'ERR:forbidden|', 'H6.8: otra sucursal → forbidden');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.e074($$public.transfer_preview('00000000-0000-4000-8074-0000000000ff')$$), 'ERR:not_found|', 'RF-7411: persona inexistente');

create function pg_temp.tc(p_reason text, p_quotas jsonb, p_exclude text[] default '{}') returns text language sql as $$
  select pg_temp.e074(format('public.transfer_clients(%L, %L, %L::jsonb, %L::uuid[])', pg_temp.u('a4'), p_reason, p_quotas,
    (select coalesce(array_agg(pg_temp.pid3(x)), '{}') from unnest(p_exclude) x)))
$$;
grant execute on function pg_temp.tc(text, jsonb, text[]) to authenticated;
select is(pg_temp.tc('other', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 5))),
  'ERR:invalid_input|reason', 'H6.9: motivo fuera de la lista');
select is(pg_temp.tc('vacation', jsonb_build_array(jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000006', 'n', 5))),
  'ERR:invalid_input|to_user', 'H6.9: volantera no recibe');
select is(pg_temp.tc('vacation', jsonb_build_array(jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000007', 'n', 5))),
  'ERR:invalid_input|to_user', 'H6.9: otra sucursal no recibe');
select is(pg_temp.tc('vacation', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a4'), 'n', 5))),
  'ERR:invalid_input|to_user', 'H6.9: quien se va no recibe');
-- Spec 080: la suma menor al total solo se rechaza con «Retirado»; con cualquier motivo, 0 o más de los que hay se rechaza.
select is(pg_temp.tc('retired', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 3))),
  'ERR:invalid_input|quotas', '080 C3: con Retirado la suma debe dar el total');
select is(pg_temp.tc('vacation', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 4),
  jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000005', 'n', 1)), array['15']),
  'ERR:invalid_input|quotas', '080 C4: con uno destildado no se pueden pedir 5 de 4');
select is(pg_temp.tc('day_off', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 0))),
  'ERR:invalid_input|quotas', '080 C4: suma 0 → quotas');
select is(pg_temp.tc('day_off', '[]'::jsonb), 'ERR:invalid_input|quotas', '080 C4: sin receptores → quotas');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.tc('vacation', jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 5))),
  'ERR:forbidden|', 'H6.8: auxiliar no traspasa');
select tests.logout();
select is((select count(*)::int from public.prospects where assigned_to = pg_temp.u('a4')), 7, 'H6.9: nada se movió');

-- ── Spec 080 · traspaso parcial (dentro de un savepoint: lo de abajo sigue con los 7 de a4) ──
-- Urgencia de a4: 11 y 12 sin próximo contacto, 13 atrasado (-2 días), 14 (+1), 15 (+3).
savepoint p080;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j(format('public.transfer_clients(%L, %L, %L::jsonb)', pg_temp.u('a4'), 'day_off',
  jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 3)))) ->> 'moved', '3',
  '080 C1/C2: Libre con 3 de 5 → se mueven 3');
select tests.logout();
select is((select string_agg(right(id::text, 2), ',' order by id) from public.prospects where assigned_to = pg_temp.u('a2')
  and id in (pg_temp.pid3('11'), pg_temp.pid3('12'), pg_temp.pid3('13'), pg_temp.pid3('14'), pg_temp.pid3('15'))),
  '11,12,13', '080 C2: se mueven los 3 más urgentes');
select is((select string_agg(right(id::text, 2), ',' order by id) from public.prospects where assigned_to = pg_temp.u('a4')),
  '14,15,16,17', '080 C2: los menos urgentes (y la venta y el descartado) se quedan con quien se va');
select is(pg_temp.e074(format($q$(select count(*) from public.assignment_events where from_user = %L and reason = 'day_off')$q$,
  pg_temp.u('a4'))), '3', '080 C2: un evento por cliente movido, ninguno por los que se quedan');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j(format('public.transfer_clients(%L, %L, %L::jsonb)', pg_temp.u('a4'), 'vacation',
  jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 1),
                    jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000005', 'n', 0)))) ->> 'moved', '1',
  '080 C2: Vacaciones también acepta una parte; un receptor con 0 no estorba');
select is(pg_temp.owner3('14'), pg_temp.u('a2'), '080 C2: el siguiente más urgente (14) va al único receptor con cupo');
select tests.logout();
rollback to savepoint p080;
select is((select count(*)::int from public.prospects where assigned_to = pg_temp.u('a4')), 7, '080: el savepoint dejó todo como estaba');

select tests.login_as('00000000-0000-4000-8000-000000000003');
insert into res select 'tc', pg_temp.j(format('public.transfer_clients(%L, %L, %L::jsonb, %L::uuid[])', pg_temp.u('a4'), 'vacation',
  jsonb_build_array(jsonb_build_object('to_user', pg_temp.u('a2'), 'n', 2),
                    jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000005', 'n', 2)), array[pg_temp.pid3('15')]));
select is((select v ->> 'moved' from res where k = 'tc'), '4', 'H6.4: se traspasan 4');
select is((select (v -> 'by_user' ->> pg_temp.u('a2')::text) || '/' || (v -> 'by_user' ->> '00000000-0000-4000-8000-000000000005')
  from res where k = 'tc'), '2/2', 'H6.4 / RF-7411: by_user');
select tests.logout();
select ok(pg_temp.owner3('11') = pg_temp.owner3('13') and pg_temp.owner3('12') = pg_temp.owner3('14')
  and pg_temp.owner3('11') <> pg_temp.owner3('12')
  and array[pg_temp.owner3('11'), pg_temp.owner3('12')] <@ array[pg_temp.u('a2'), '00000000-0000-4000-8000-000000000005'::uuid],
  'H6.4 / D10: intercalados por urgencia, uno a cada persona por turno');
select is((select string_agg(right(id::text, 2), ',' order by id) from public.prospects where assigned_to = pg_temp.u('a4')),
  '15,16,17', 'H6.3: el destildado, la venta y el descartado se quedan con quien se va');
select is(pg_temp.e074(format($q$(select count(*) from public.assignment_events where from_user = %L and reason = 'vacation'
  and actor_id = '00000000-0000-4000-8000-000000000003')$q$, pg_temp.u('a4'))), '4', 'H6.4: un evento por cliente con motivo y quién traspasó');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((select string_agg(coalesce(e -> 'data' ->> 'reason', '-'), ',') from jsonb_array_elements(
    pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('11'))) -> 'timeline') e where e ->> 'type' = 'assignment') ~ 'vacation', true,
  'RF-7405 / RF-7407: el historial de la ficha trae el motivo');

-- D13: personas dadas de baja con clientes en proceso (a3 tiene 19).
select is((select e ->> 'clients' from jsonb_array_elements(pg_temp.ja('public.transfer_pending()')) e
  where (e ->> 'id')::uuid = pg_temp.u('a3')), '1', 'H6.7 / RF-7411: transfer_pending lista a la persona dada de baja');
select is((select count(*)::int from jsonb_array_elements(pg_temp.ja('public.transfer_pending()')) e
  where (e ->> 'id')::uuid = pg_temp.u('a4')), 0, 'H6.7: las personas activas no aparecen');
select tests.login_as('00000000-0000-4000-8000-000000000007');
select is((select count(*)::int from jsonb_array_elements(pg_temp.ja('public.transfer_pending()')) e
  where (e ->> 'id')::uuid = pg_temp.u('a3')), 0, 'H6.7: el líder de otra sucursal no la ve');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.j(format('public.transfer_clients(%L, %L, %L::jsonb)', pg_temp.u('a3'), 'retired',
  jsonb_build_array(jsonb_build_object('to_user', '00000000-0000-4000-8000-000000000003', 'n', 1)))) ->> 'moved', '1',
  'H6.6 / D13: traspaso de quien se retiró');
select is((select count(*)::int from jsonb_array_elements(pg_temp.ja('public.transfer_pending()')) e
  where (e ->> 'id')::uuid = pg_temp.u('a3')), 0, 'H6.7: ya no tiene clientes en proceso → sale del aviso');

-- ── H7 · Seguimientos: «Sin contactar +5 días» ──
select is(pg_temp.lfs('{}') ->> 'uncontacted_total', '4', 'H7.1 / RF-7412: cantidad con el interruptor apagado');
select is((select string_agg(right(x ->> 'id', 2) || '=' || coalesce(x ->> 'uncontacted_days', 'null'), ',' order by x ->> 'id')
  from jsonb_array_elements(pg_temp.lfs('{}') -> 'rows') x),
  '21=6,22=5,23=null,24=7,25=null,26=7,27=12', 'H7.3 / H7.4 / D15: uncontacted_days por fila');
select is(pg_temp.lfs('{"uncontacted": true}') ->> 'total', '4', 'H7.2: encendido muestra solo los +5 días');
select is((select string_agg(right(x ->> 'id', 2), ',' order by x ->> 'id') from jsonb_array_elements(pg_temp.lfs('{"uncontacted": true}') -> 'rows') x),
  '21,24,26,27', 'H7.2 / H7.3 / H7.4: 6.º día sí, 5.º no; contactado por otro antes sí cuenta');
select is(right(pg_temp.lfs('{"uncontacted": true}') -> 'rows' -> 0 ->> 'id', 2), '27', 'H7.2: de más a menos días');
select is(pg_temp.lfs('{"uncontacted": ""}') ->> 'total', '7', 'H7.7: vacío = apagado');
select is(pg_temp.j(format('public.get_prospect(%L)', pg_temp.pid3('21'))) ->> 'uncontacted_days', '6', 'RF-7405: misma cuenta en la ficha');
select tests.login_as(pg_temp.u('a5'));
select is(pg_temp.e074(pg_temp.fu3('26', '26') || ' ->> ''stage'''), 'followup', 'H7.3: la responsable contacta a 26');
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.lfs('{}') ->> 'uncontacted_total', '3', 'H7.3: al contactarlo sale de la lista');
select is(pg_temp.asg(format('public.assign_prospects(array[%L, %L]::uuid[], %L)', pg_temp.pid3('21'), pg_temp.pid3('27'), pg_temp.u('a2'))),
  '2', 'H7.5: los de la lista se reasignan sin rechazo');

select * from finish();
rollback;

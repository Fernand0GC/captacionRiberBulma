begin;
select plan(48);

-- Spec 045: salidas de volanteras (horario, pago, zona y estrategia) con resumen en Mi equipo.
-- Usuarios del seed: 1 admin, 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5),
-- 6 vol.verdolago (5), 7 enc.trinidad (7), 8 vol.trinidad (7), 9 jefe.ventas (5 y 7).
-- Las captaciones de prueba van en 2025-06-10 para no chocar con datos de demo.

-- RF-01: tabla solo por RPC y canal de volanteo marcado.
select has_table('public', 'volunteer_outings', 'RF-01: existe volunteer_outings');
select ok((select relrowsecurity from pg_class where oid = 'public.volunteer_outings'::regclass), 'RF-01: volunteer_outings con RLS');
select ok(exists (select 1 from public.org_channels where volunteer_outings and lower(replace(name, ' ', '')) = 'volantes'),
  'RF-01/D1: el canal Volantes queda marcado');

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (now() at time zone 'America/La_Paz')::date - 1 as yesterday,
       (now() at time zone 'America/La_Paz')::date + 1 as tomorrow,
       (select s.id from public.org_subchannels s join public.org_channels c on c.id = s.channel_id
        where c.volunteer_outings and c.active and s.active order by s.sort, s.name limit 1) as strat,
       (select s.id from public.org_subchannels s join public.org_channels c on c.id = s.channel_id
        where not c.volunteer_outings and s.active order by s.id limit 1) as other_strat;
grant select on k to authenticated;

create function pg_temp.outing(p_vol text, p_day date, p_start text, p_end text, p_paid numeric, p_zone text, p_strat smallint,
                               p_id uuid default null) returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('id', p_id, 'volunteer_id', ('00000000-0000-4000-8000-0000000000' || p_vol)::uuid,
    'work_date', p_day, 'start_time', p_start, 'end_time', p_end, 'paid', p_paid, 'zone', p_zone, 'subchannel_id', p_strat));
$$;
grant execute on function pg_temp.outing(text, date, text, text, numeric, text, smallint, uuid) to authenticated;

create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- audit_log y volunteer_outings están cerradas para authenticated: la prueba las lee como postgres.
create function pg_temp.audits(p_id uuid, p_kind text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where table_name = 'volunteer_outings' and row_id = p_id
    and case p_kind when 'insert' then old is null when 'delete' then new is null else old is not null and new is not null end;
$$;
create function pg_temp.paid_of(p_id uuid) returns numeric language sql security definer as $$
  select paid from public.volunteer_outings where id = p_id;
$$;
grant execute on function pg_temp.audits(uuid, text), pg_temp.paid_of(uuid) to authenticated;

-- H1: la encargada registra la salida de hoy de su volantera.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select lives_ok($$ insert into ids select 'a', public.volunteer_outing_save(
  pg_temp.outing('06', (select today from k), '08:00', '12:30', 50, '  Plaza   principal ', (select strat from k))) $$,
  'H1.1: encargada registra la salida de hoy');
select is((select count(*)::int from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'outings')),
  1, 'RF-04: sale en la lista del día');
select is((select o - 'id' - 'volunteer_id' - 'volunteer_name' - 'subchannel_id' - 'subchannel_name' - 'updated_by_name' - 'work_date'
           from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'outings') o),
  '{"start_time":"08:00","end_time":"12:30","minutes":270,"paid":50,"zone":"Plaza principal","captures":0,"can_edit":true}'::jsonb,
  'RF-04: horario HH:MM, minutos, pago, zona sin espacios sobrantes y can_edit');
select is((select o ->> 'volunteer_name' from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'outings') o),
  (select full_name from public.profiles where id = '00000000-0000-4000-8000-000000000006'), 'RF-04: nombre de la volantera');
select ok((select (o ->> 'subchannel_name') is not null from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'outings') o),
  'RF-04: nombre de la estrategia');
select ok(exists (select 1 from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'strategies') s
                  where (s ->> 'id')::smallint = (select strat from k)), 'RF-04: strategies trae los subcanales de Volantes');
select ok(not exists (select 1 from jsonb_array_elements(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'strategies') s
                      where (s ->> 'id')::smallint = (select other_strat from k)), 'RF-04: strategies no trae subcanales de otros canales');
select is(public.volunteer_outings(5::smallint, (select today from k), (select today from k)) -> 'zones', '["Plaza principal"]'::jsonb, 'D2: zones sugiere las zonas usadas');
select is((public.volunteer_outings(5::smallint, (select today from k), (select today from k)) ->> 'can_edit_past')::boolean, false, 'H4.3: la encargada no corrige días pasados');
select is(pg_temp.audits((select id from ids where name = 'a'), 'insert'),
  1, 'D9: el alta queda en audit_log');

-- RF-02: validaciones, en orden.
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('04', (select today from k), '08:00', '09:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'RF-02.3: una auxiliar no es volantera');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('08', (select today from k), '08:00', '09:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'forbidden', 'H1.7: volantera de otra sucursal');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select tomorrow from k), '08:00', '09:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'RF-02.5: fecha futura');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select yesterday from k), '08:00', '09:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'day_closed', 'H4.3: la encargada no registra ayer');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '13:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.4: fin antes del inicio');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '14:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.4: fin igual al inicio');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', -1, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.5: pago negativo');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', 10.555, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.5: pago con 3 decimales');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', 10000, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.5: pago mayor a 9999.99');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', null, 'Centro', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.5: pago vacío');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', 10, ' X ', (select strat from k))) $$,
  'P0001', 'invalid_input', 'H1.5: zona de una letra');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '14:00', '16:00', 10, 'Centro', (select other_strat from k))) $$,
  'P0001', 'invalid_input', 'D1: estrategia que no es de Volantes');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '12:00', '15:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'outing_overlap', 'D8: se cruza con la salida de 08:00 a 12:30');
select lives_ok($$ insert into ids select 'b', public.volunteer_outing_save(
  pg_temp.outing('06', (select today from k), '12:30', '15:00', 0, 'Mercado Campesino', (select strat from k))) $$,
  'D8/D4: salida pegada a la anterior y sin pago se acepta');

-- Editar: la encargada corrige la de hoy; no puede cambiar de volantera.
select lives_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '08:00', '12:00', 55.5, 'Plaza principal',
  (select strat from k), (select id from ids where name = 'a'))) $$, 'H4.2: encargada corrige la salida de hoy');
select is(pg_temp.paid_of((select id from ids where name = 'a')), 55.50::numeric, 'H4.2: el pago corregido se guarda');
select is(pg_temp.audits((select id from ids where name = 'a'), 'update'), 1, 'D9: el cambio queda en audit_log con antes y después');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('08', (select today from k), '08:00', '12:00', 50, 'Plaza principal',
  (select strat from k), (select id from ids where name = 'a'))) $$, 'P0001', 'invalid_input', 'RF-02.3: no se cambia la volantera al editar');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '08:00', '12:00', 50, 'Plaza principal',
  (select strat from k), '00000000-0000-4000-8000-0000000045ff')) $$, 'P0001', 'not_found', 'RF-02.2: id que no existe');

-- Supervisor, auxiliar y volantera no registran ni leen.
select tests.login_as('00000000-0000-4000-8000-000000000005');
select throws_ok($$ select public.volunteer_outings(5::smallint, (select today from k), (select today from k)) $$, 'P0001', 'forbidden', 'D3: supervisor no ve salidas');
select tests.login_as('00000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '16:00', '17:00', 10, 'Centro', (select strat from k))) $$,
  'P0001', 'forbidden', 'D3: auxiliar no registra');
select tests.login_as('00000000-0000-4000-8000-000000000006');
select throws_ok($$ select public.volunteer_outings(5::smallint, (select today from k), (select today from k)) $$, 'P0001', 'forbidden', 'D3: volantera no ve montos');

-- Gerente: días pasados, y conteo de captados dentro del horario (D7).
select tests.login_as('00000000-0000-4000-8000-000000000002');
select lives_ok($$ insert into ids select 'old', public.volunteer_outing_save(
  pg_temp.outing('06', '2025-06-10', '09:00', '11:00', 40, 'Plaza principal', (select strat from k))) $$, 'H4.3: gerente registra un día pasado');
select tests.logout();
insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, shift, status)
values
  ('01900000-0000-7000-8000-000000045001', 'Sal Cliente 1', '79450001', '79450001', 5, '00000000-0000-4000-8000-000000000006', '2025-06-10 09:00:00-04', 'morning', 'active'),
  ('01900000-0000-7000-8000-000000045002', 'Sal Cliente 2', '79450002', '79450002', 5, '00000000-0000-4000-8000-000000000006', '2025-06-10 11:00:59-04', 'morning', 'active'),
  ('01900000-0000-7000-8000-000000045003', 'Sal Cliente 3', '79450003', '79450003', 5, '00000000-0000-4000-8000-000000000006', '2025-06-10 11:01:00-04', 'morning', 'active'),
  ('01900000-0000-7000-8000-000000045004', 'Sal Cliente 4', '79450004', '79450004', 5, '00000000-0000-4000-8000-000000000006', '2025-06-10 08:59:59-04', 'morning', 'active'),
  ('01900000-0000-7000-8000-000000045005', 'Sal Cliente 5', '79450005', '79450005', 5, '00000000-0000-4000-8000-000000000006', '2025-06-10 10:00:00-04', 'morning', 'active'),
  ('01900000-0000-7000-8000-000000045006', 'Sal Cliente 6', '79450006', '79450006', 5, '00000000-0000-4000-8000-000000000004', '2025-06-10 10:00:00-04', 'morning', 'active');
-- El 5 pasa a duplicado rechazado (exige duplicate_of).
update public.prospects set status = 'duplicate_rejected', duplicate_of = '01900000-0000-7000-8000-000000045001'
where id = '01900000-0000-7000-8000-000000045005';
select tests.login_as('00000000-0000-4000-8000-000000000002');
select is((select (o ->> 'captures')::int from jsonb_array_elements(public.volunteer_outings(5::smallint, '2025-06-10', '2025-06-10') -> 'outings') o),
  2, 'D7: cuenta 09:00 y 11:00:59; no 08:59, 11:01, duplicados ni lo de otra persona');
select is((select (o ->> 'can_edit')::boolean from jsonb_array_elements(public.volunteer_outings(5::smallint, '2025-06-10', '2025-06-10') -> 'outings') o),
  true, 'H4.3: el gerente puede corregir días pasados');
select throws_ok($$ select public.volunteer_outings(5::smallint, '2025-06-10', '2025-06-01') $$, 'P0001', 'invalid_input', 'RF-04: rango al revés');
select throws_ok($$ select public.volunteer_outings(5::smallint, '2024-01-01', '2025-06-10') $$, 'P0001', 'invalid_input', 'RF-04: rango de más de 366 días');
select throws_ok($$ select public.volunteer_outings(null, '2025-06-10', '2025-06-10') $$, 'P0001', 'invalid_input', 'RF-04: gerencia tiene que elegir sucursal');

-- La encargada ve la salida pasada pero no la corrige ni la quita.
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is((select (o ->> 'can_edit')::boolean from jsonb_array_elements(public.volunteer_outings(5::smallint, '2025-06-10', '2025-06-10') -> 'outings') o),
  false, 'H4.3: la encargada ve el día pasado como solo lectura');
select throws_ok($$ select public.volunteer_outing_delete((select id from ids where name = 'old')) $$, 'P0001', 'day_closed', 'H4.3: encargada no quita un día pasado');
select throws_ok($$ select public.volunteer_outing_save(pg_temp.outing('06', (select today from k), '07:00', '07:30', 10, 'Centro',
  (select strat from k), (select id from ids where name = 'old'))) $$, 'P0001', 'day_closed', 'RF-02.6: no mueve una salida pasada a hoy');

-- Quitar la de hoy deja rastro.
select lives_ok($$ select public.volunteer_outing_delete((select id from ids where name = 'b')) $$, 'H4.2: encargada quita la salida de hoy');
select is(pg_temp.audits((select id from ids where name = 'b'), 'delete'),
  1, 'D9: la baja queda en audit_log');

-- Jefe de ventas: sus sucursales sí, las demás no.
select tests.login_as('00000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.volunteer_outing_save(pg_temp.outing('08', (select yesterday from k), '15:00', '18:00', 45, 'Centro', (select strat from k))) $$,
  'H4.3: jefe de ventas registra ayer en Trinidad');
select throws_ok($$ select public.volunteer_outings(1::smallint, (select today from k), (select today from k)) $$, 'P0001', 'forbidden', 'D3: jefe de ventas fuera de sus sucursales');

select * from finish();
rollback;

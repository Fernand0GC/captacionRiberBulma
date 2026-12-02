begin;
select plan(34);

-- Spec 046: calendario de calle. org_calendar lee org_assignments solo de estrategias con in_calendar (D1); en días
-- pasados solo las hechas (D2, D3); permisos como org_list (H2). _calendar_rows es interna (solo service_role).
-- Usuarios del seed: 2 gerente, 3 enc.verdolago (5), 4 aux.verdolago (5), 5 sup.verdolago (5), 6 vol.verdolago (5),
-- 7 enc.trinidad (7), 9 jefe.ventas (5 y 7), 10 cobros. Sucursales 5 y 7 se vacían dentro de la transacción.
-- Los ayudantes usan SQL dinámico para que, sin la migración, cada prueba falle sola (y no aborte el archivo).
delete from public.org_assignments where branch_id in (5, 7);

create temp table k as
select (now() at time zone 'America/La_Paz')::date as today,
       (select id from public.org_strategies where name = 'Calle') as calle,
       (select id from public.org_strategies where name = 'Tienda') as tienda,
       (select id from public.org_channels where name = 'Volantes') as volantes,
       (select sc.id from public.org_subchannels sc join public.org_channels c on c.id = sc.channel_id
         where c.name = 'Volantes' order by sc.sort, sc.id limit 1) as volantes_sub,
       (select c.id from public.org_channels c join public.org_strategies s on s.id = c.strategy_id
         where s.name = 'Tienda' and c.name = 'Tareas administrativas') as tienda_channel;
grant select on k to authenticated;
create temp table ids (name text, id uuid);
grant select on ids to authenticated;

-- Inserta directo (como dato que ya existía). Solo se usa sin sesión.
create function pg_temp.put(p_name text, p_branch smallint, p_day_offset int, p_start time, p_owner uuid,
  p_tienda boolean default false, p_done boolean default null, p_result int default null, p_share int default null)
returns void
language sql as $$
  with x as (
    insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
      channel_id, subchannel_id, place, goal, result, share_result, done, created_by)
    values (p_branch, (select today from k) + p_day_offset, case when p_start < '13:00' then 'morning' else 'afternoon' end::public.shift,
      p_start, p_start + interval '2 hours', p_owner,
      case when p_tienda then (select tienda from k) else (select calle from k) end,
      case when p_tienda then (select tienda_channel from k) else (select volantes from k) end,
      case when p_tienda then null else (select volantes_sub from k) end,
      case when p_tienda then null else 'Plaza principal' end,
      case when p_tienda then null else 20 end, p_result, p_share, p_done,
      '00000000-0000-4000-8000-000000000003')
    returning id)
  insert into ids select p_name, x.id from x
$$;

-- Llama a org_calendar(hoy + desde, hoy + hasta, sucursal) y devuelve el jsonb o {"error": "mensaje:detalle"}.
create function pg_temp.cal(p_from int, p_to int, p_branch text default 'null') returns jsonb
language plpgsql as $$
declare v jsonb; v_detail text;
begin
  execute format('select public.org_calendar(%s, %s, %s)',
    case when p_from is null then 'null::date' else quote_literal((select today from k) + p_from) || '::date' end,
    case when p_to is null then 'null::date' else quote_literal((select today from k) + p_to) || '::date' end,
    p_branch || '::smallint') into v;
  return v;
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return jsonb_build_object('error', sqlerrm || ':' || coalesce(v_detail, ''));
end $$;
grant execute on function pg_temp.cal(int, int, text) to authenticated;

-- Nombres (de esta prueba) de las filas devueltas, en el orden en que llegan; o el error.
create function pg_temp.seq(p jsonb) returns text
language sql as $$
  select coalesce(p ->> 'error', (
    select coalesce(string_agg(i.name, ',' order by r.n), '')
    from jsonb_array_elements(p -> 'rows') with ordinality r(v, n) join ids i on i.id::text = r.v ->> 'id'))
$$;
grant execute on function pg_temp.seq(jsonb) to authenticated;

-- Los mismos nombres ordenados alfabéticamente (para comparar conjuntos).
create function pg_temp.names(p_from int, p_to int, p_branch text default 'null') returns text
language sql as $$
  select coalesce(p ->> 'error', (
    select coalesce(string_agg(i.name, ',' order by i.name), '')
    from jsonb_array_elements(p -> 'rows') r join ids i on i.id::text = r ->> 'id'))
  from (select pg_temp.cal(p_from, p_to, p_branch) as p) x
$$;
grant execute on function pg_temp.names(int, int, text) to authenticated;

-- Campo de una fila en org_calendar(hoy - 2, hoy + 1).
create function pg_temp.field(p_name text, p_field text) returns text
language sql as $$
  select r ->> p_field from jsonb_array_elements(pg_temp.cal(-2, 1) -> 'rows') r
  where r ->> 'id' = (select id::text from ids where name = p_name)
$$;
grant execute on function pg_temp.field(text, text) to authenticated;

-- _calendar_rows (interna) llamada sin sesión, con o sin persona.
create function pg_temp.internal(p_profile text) returns text
language plpgsql as $$
declare v jsonb;
begin
  execute format('select public._calendar_rows(%L::date, %L::date, array[5]::smallint[], %s)',
    (select today from k), (select today from k), p_profile) into v;
  return pg_temp.seq(jsonb_build_object('rows', v));
exception when others then
  return 'error:' || sqlerrm;
end $$;

-- Datos: sucursal 5 (Verdolago) salvo «c_trinidad».
select pg_temp.put('c_today',        5::smallint,  0, '15:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('c_today_sup',    5::smallint,  0, '09:00', '00000000-0000-4000-8000-000000000005');
select pg_temp.put('t_today',        5::smallint,  0, '10:00', '00000000-0000-4000-8000-000000000004', true);
select pg_temp.put('c_past_done',    5::smallint, -1, '08:00', '00000000-0000-4000-8000-000000000004', false, true);
select pg_temp.put('c_past_notdone', 5::smallint, -1, '09:00', '00000000-0000-4000-8000-000000000004', false, false);
select pg_temp.put('c_past_zero',    5::smallint, -1, '10:00', '00000000-0000-4000-8000-000000000004', false, null, 0);
select pg_temp.put('c_past_nd_num',  5::smallint, -1, '11:00', '00000000-0000-4000-8000-000000000004', false, false, 4);
select pg_temp.put('c_past_empty',   5::smallint, -1, '14:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('c_past_share',   5::smallint, -2, '08:00', '00000000-0000-4000-8000-000000000004', false, null, null, 3);
select pg_temp.put('c_future',       5::smallint,  1, '08:00', '00000000-0000-4000-8000-000000000004');
select pg_temp.put('c_trinidad',     7::smallint,  0, '08:00', '00000000-0000-4000-8000-000000000007');

-- ===================== RF-01 · Marca del catálogo (D1) ============================================================
select has_column('public', 'org_strategies', 'in_calendar', 'RF-01: org_strategies.in_calendar existe');
select is((select to_jsonb(s) ->> 'in_calendar' from public.org_strategies s where s.id = (select calle from k)),
  'true', 'RF-01: la migración marca Calle');
select is((select to_jsonb(s) ->> 'in_calendar' from public.org_strategies s where s.id = (select tienda from k)),
  'false', 'RF-01: Tienda no va al calendario');

-- ===================== RF-02 · Función interna ====================================================================
select ok(coalesce((select bool_and(has_function_privilege('service_role', p.oid, 'execute'))
  from pg_proc p where p.proname = '_calendar_rows' and p.pronamespace = 'public'::regnamespace), false),
  'RF-02: service_role puede usar _calendar_rows');
select ok(coalesce((select bool_and(not has_function_privilege('authenticated', p.oid, 'execute')
    and not has_function_privilege('anon', p.oid, 'execute'))
  from pg_proc p where p.proname = '_calendar_rows' and p.pronamespace = 'public'::regnamespace), false),
  'RF-02: authenticated y anon no pueden usar _calendar_rows');
select is(pg_temp.internal('null'), 'c_today_sup,c_today', 'RF-02: _calendar_rows de hoy en Verdolago, por hora, sin Tienda');
select is(pg_temp.internal(quote_literal('00000000-0000-4000-8000-000000000005') || '::uuid'), 'c_today_sup',
  'RF-02: _calendar_rows filtra por persona');

-- ===================== H1 · Qué se ve (encargado) =================================================================
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.names(-2, 1), 'c_future,c_past_done,c_past_nd_num,c_past_share,c_past_zero,c_today,c_today_sup',
  'H1.2–H1.5: sin Tienda; en días pasados solo las hechas; hoy y mañana todo');
select is(pg_temp.seq(pg_temp.cal(-2, 1)), 'c_past_share,c_past_done,c_past_zero,c_past_nd_num,c_today_sup,c_today,c_future',
  'RF-02: ordenado por día y hora');
select is(pg_temp.cal(0, 0) ->> 'today', (select today::text from k), 'RF-03: devuelve hoy en La Paz');
select is(pg_temp.field('c_today', 'start_time'), '15:00', 'RF-02: start_time HH:MM');
select is(pg_temp.field('c_today', 'end_time'), '17:00', 'RF-02: end_time HH:MM');
select is(pg_temp.field('c_today', 'person'), 'Auxiliar Verdolago', 'RF-02: nombre de la persona');
select is(pg_temp.field('c_today', 'channel'), 'Volantes', 'RF-02: canal');
select is(pg_temp.field('c_today', 'place'), 'Plaza principal', 'RF-02: lugar');
select is(pg_temp.field('c_today', 'branch'), 'VERDOLAGO', 'RF-02: sucursal');
select is(pg_temp.field('c_today', 'is_done'), 'false', 'D2: programada sin resultado no es hecha');
select is(pg_temp.field('c_past_done', 'is_done'), 'true', 'D2: «Hecho» es hecha');
select is(pg_temp.field('c_past_zero', 'is_done'), 'true', 'H1.4/D2: 0 captados registrados es hecha');
select is(pg_temp.field('c_past_share', 'is_done'), 'true', 'D2: compartidas registradas es hecha');
select is(pg_temp.field('c_past_nd_num', 'is_done'), 'true', 'D2 (047 D5): «No hecho» con número es hecha: el número manda');
select is(pg_temp.field('c_past_notdone', 'is_done'), null, 'D2: «No hecho» sin número no aparece en días pasados');
select is(pg_temp.names(0, 0, '7'), 'forbidden:', 'H2.2: el encargado no ve otra sucursal');
select is(pg_temp.names(1, 0), 'invalid_input:range', 'H2.5: rango al revés');
select is(pg_temp.names(null, 0), 'invalid_input:range', 'H2.5: rango vacío');
select is(pg_temp.names(0, 42), 'invalid_input:range', 'H2.5/D9: más de 42 días');
select is(pg_temp.names(-41, 0), 'c_past_done,c_past_nd_num,c_past_share,c_past_zero,c_today,c_today_sup', 'D9: 42 días se aceptan');
select tests.logout();

-- ===================== H2 · Quién ve qué ==========================================================================
select tests.login_as('00000000-0000-4000-8000-000000000004');
select is(pg_temp.names(-2, 1), 'c_future,c_past_done,c_past_nd_num,c_past_share,c_past_zero,c_today', 'H2.1: el auxiliar ve solo lo suyo');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000005');
select is(pg_temp.names(0, 0), 'c_today,c_today_sup', 'H2.2: el supervisor ve su sucursal');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000006');
select is(pg_temp.names(0, 0), 'forbidden:', 'H2.4: la volantera no');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000010');
select is(pg_temp.names(0, 0), 'forbidden:', 'H2.4: Cobros no');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000009');
select is(pg_temp.names(0, 0), 'c_today,c_today_sup,c_trinidad', 'H2.3: el jefe de ventas ve sus sucursales');
select tests.logout();

select tests.login_as('00000000-0000-4000-8000-000000000002');
select is(pg_temp.names(0, 0, '7'), 'c_trinidad', 'H2.3: el gerente elige una sucursal');
select tests.logout();

-- ===================== D1 · La marca manda, no el nombre ==========================================================
do $$ begin
  execute format('update public.org_strategies set in_calendar = true where id = %s', (select tienda from k));
exception when others then null;
end $$;
select tests.login_as('00000000-0000-4000-8000-000000000003');
select is(pg_temp.names(0, 0), 'c_today,c_today_sup,t_today', 'D1: marcar Tienda la suma al calendario');
select tests.logout();

select * from finish();
rollback;

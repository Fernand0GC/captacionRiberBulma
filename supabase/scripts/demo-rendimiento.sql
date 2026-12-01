-- DEMO de la spec 043 (SOLO base local): simula ~45 días de Planificación y captaciones ya "maduras" en Verdolago y
-- Trinidad, para ver el tablero Rendimiento como se verá cuando los datos sean confiables.
-- Uso:    docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/scripts/demo-rendimiento.sql
-- Quitar: docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/scripts/demo-rendimiento-quitar.sql
-- Marca: tareas con place = 'DEMO 043', clientes con nombre 'DEMO043 …', metas mensuales con updated_by = admin del seed.
-- Además adelanta capture_task_since() a hoy − 45 (el «quitar» la devuelve a 2026-12-01).
begin;

-- Seguro: solo corre si están los usuarios del seed local (no existen en producción).
do $$ begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-000000000003' and username = 'enc.verdolago') then
    raise exception 'demo-rendimiento: esta base no es la local de prueba; no se ejecuta.';
  end if;
end $$;

-- Limpia demos anteriores y los datos de QA de la spec 043.
delete from public.prospects where full_name like 'DEMO043 %' or full_name like 'QA043 %';
delete from public.org_assignments where place in ('DEMO 043', 'QA 043');

-- La atribución «rige» desde hace 45 días: el tablero ya está maduro (45 > 30).
create or replace function public.capture_task_since() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/La_Paz')::date - 45 $$;
revoke execute on function public.capture_task_since() from public, anon, authenticated;

select setseed(0.43);

-- Patrones de actividad. days = días atrás en que se hizo; per_task = captados por tarea; rate = prob. de venta.
create temp table pattern (
  branch smallint, who uuid, flyers uuid[], strategy text, channel text, subchannel text, shift public.shift,
  days int[], per_task int, rate numeric, product int);
insert into pattern values
  -- VERDOLAGO
  -- Vende muy bien pero se dejó de hacer hace 10 días → «se abandona».
  (5, '00000000-0000-4000-8000-000000000004', array['00000000-0000-4000-8000-000000000006'::uuid], 'Calle', 'Volantes', 'Volanteras semáforos',
   'morning', array(select generate_series(44, 10, -2)), 8, 0.20, 1),
  -- Mucho esfuerzo, ninguna venta.
  (5, '00000000-0000-4000-8000-000000000005', '{}', 'Calle', 'Activación', 'Activaciones en plazas',
   'afternoon', array(select generate_series(44, 2, -2)), 10, 0.0, 5),
  -- Dejando de usarse: 6 veces en las 2 semanas anteriores, 1 en las últimas.
  (5, '00000000-0000-4000-8000-000000000005', '{}', 'Calle', 'Negociación', 'Negociaciones puerta a puerta',
   'morning', array[40, 37, 34, 31, 27, 25, 22, 20, 17, 15, 5], 5, 0.08, 2),
  -- Parejo y bueno: todos los días.
  (5, '00000000-0000-4000-8000-000000000004', '{}', 'Tienda', 'Llamadas', 'Llamadas a clientes de pedidos',
   'afternoon', array(select generate_series(44, 1, -1)), 3, 0.12, 1),
  -- Vende poco (y comparte la mañana con Volantes: la auxiliar reparte el turno).
  (5, '00000000-0000-4000-8000-000000000004', '{}', 'Tienda', 'RRSS-Mensajería', 'Mensajería WhatsApp',
   'morning', array(select generate_series(44, 2, -2)), 4, 0.05, 3),
  -- TRINIDAD (comparación)
  -- Activación vende bien en Trinidad (en Verdolago no).
  (7, '00000000-0000-4000-8000-000000000007', array['00000000-0000-4000-8000-000000000008'::uuid], 'Calle', 'Activación', 'Activaciones mercados',
   'morning', array(select generate_series(44, 1, -2)), 9, 0.15, 5),
  (7, '00000000-0000-4000-8000-000000000007', '{}', 'Calle', 'Volantes', 'Volanteras barrios',
   'afternoon', array(select generate_series(43, 1, -3)), 6, 0.03, 1),
  (7, '00000000-0000-4000-8000-000000000007', '{}', 'Tienda', 'Llamadas', 'Llamadas a clientes de recompra - planillas sistemas',
   'afternoon', array(select generate_series(42, 2, -2)), 2, 0.25, 1);

-- Tareas (una por día del patrón), con meta = captados + 2 y resultado = captados.
create temp table task as
select gen_random_uuid() as id, p.*, d as days_ago, ((now() at time zone 'America/La_Paz')::date - d) as work_date
from pattern p, unnest(p.days) d;

insert into public.org_assignments (id, branch_id, work_date, shift, profile_id, strategy_id, channel_id, subchannel_id, flyer_ids,
                                    place, goal, result)
select t.id, t.branch, t.work_date, t.shift, t.who, s.id, c.id, sc.id, t.flyers, 'DEMO 043', t.per_task + 2, t.per_task
from task t
join public.org_strategies s on s.name = t.strategy
join public.org_channels c on c.name = t.channel and c.strategy_id = s.id
join public.org_subchannels sc on sc.name = t.subchannel and sc.channel_id = c.id;

-- Captaciones de cada tarea (las registra la dueña o, si hay, la volantera), a las 10:00 o 16:00 de ese día.
create temp table cap as
select gen_random_uuid() as id, t.id as task_id, t.branch, t.work_date, t.shift, t.rate, t.product,
       coalesce(t.flyers[1 + (g % greatest(cardinality(t.flyers), 1))], t.who) as who,
       ((t.work_date + case when t.shift = 'morning' then time '10:00' else time '16:00' end) at time zone 'America/La_Paz')
         + (g * interval '3 minutes') as created,
       random() as r, 1 + floor(random() * 12)::int as days_to_sale,
       row_number() over () as n
from task t, generate_series(1, t.per_task) g;

insert into public.prospects (id, full_name, phone_raw, phone_norm, branch_id, created_by, client_created_at, received_at, shift,
                              assignment_id, stage, sold_at, product_id)
select c.id, 'DEMO043 ' || c.n, '694' || lpad(c.n::text, 5, '0'), '694' || lpad(c.n::text, 5, '0'), c.branch, c.who, c.created, c.created, c.shift, c.task_id,
       case when c.r < c.rate and c.created + c.days_to_sale * interval '1 day' < now() then 'sale'::public.prospect_stage
            else 'capture'::public.prospect_stage end,
       case when c.r < c.rate and c.created + c.days_to_sale * interval '1 day' < now() then c.created + c.days_to_sale * interval '1 day' end,
       case when c.r < c.rate and c.created + c.days_to_sale * interval '1 day' < now() then c.product end
from cap c;

-- Metas mensuales del mes (para la alerta «ritmo de la meta»), solo si no hay.
insert into public.monthly_goals (branch_id, line, month, units, updated_by, updated_at)
select b, l::public.product_line, date_trunc('month', now() at time zone 'America/La_Paz')::date, u,
       '00000000-0000-4000-8000-000000000001', now()
from (values (5::smallint, 'phones', 60), (5::smallint, 'appliances', 80), (5::smallint, 'small_appliances', 20),
             (7::smallint, 'phones', 40), (7::smallint, 'appliances', 50), (7::smallint, 'small_appliances', 10)) v(b, l, u)
on conflict do nothing;

select (select count(*) from public.org_assignments where place = 'DEMO 043') || ' tareas, ' ||
       (select count(*) from public.prospects where full_name like 'DEMO043 %') || ' captados, ' ||
       (select count(*) from public.prospects where full_name like 'DEMO043 %' and stage = 'sale') || ' ventas (demo 043)';
commit;

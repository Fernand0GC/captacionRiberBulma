-- Datos locales de QA de la spec 071 (hoy y ayer). Tareas marcadas con notes = 'QA071'.
-- Las ventas de hoy y de ayer no existían antes en la base local; limpiar-qa071.sql las borra.
-- Uso: docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -1 < datos-qa071.sql
with p as (select username, id from public.profiles where username in ('seed.v1', 'seed.v2', 'seed.t1', 'seed.r1')),
k as (select (now() at time zone 'America/La_Paz')::date as t)
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id, channel_id,
  goal, goal_na, result, done, notes)
select b, k.t - dd, s::public.shift, st::time, et::time, p.id, e, c, g, coalesce(na, false), r, dn, 'QA071'
from k, (values
  (5, 0, 'morning', '09:00', '12:00', 'seed.v1', 1, 3, 10, null::boolean, 6, null::boolean),
  (5, 0, 'afternoon', '15:00', '18:00', 'seed.v2', 1, 3, 10, null, null, null),
  (5, 0, 'morning', '08:30', '12:30', 'seed.v2', 2, 4, 5, null, 3, null),
  (5, 0, 'afternoon', '14:00', '18:00', 'seed.v1', 2, 7, 20, null, 12, null),
  (5, 0, 'afternoon', '14:00', '18:00', 'seed.v2', 2, 7, 20, null, null, null),
  (5, 0, 'morning', '08:00', '09:00', 'seed.v1', 2, 32, null, null, null, true),
  (5, 0, 'afternoon', null, null, 'seed.v2', 2, 11, null, null, null, false),
  (5, 0, 'morning', '10:00', '12:00', 'seed.v1', 2, 15, null, true, 5, null),
  (7, 0, 'morning', '09:00', '12:00', 'seed.t1', 1, 1, 8, null, 4, null),
  (7, 0, 'afternoon', '15:00', '18:00', 'seed.t1', 1, 1, 8, null, null, null),
  (1, 0, 'morning', '09:00', '12:00', 'seed.r1', 1, 2, 10, null, 9, null),
  (5, 1, 'morning', '09:00', '12:00', 'seed.v1', 1, 3, 10, null, 2, null),
  (5, 1, 'afternoon', '15:00', '18:00', 'seed.v2', 1, 3, null, null, null, null)
) v(b, dd, s, st, et, who, e, c, g, na, r, dn)
join p on p.username = v.who;

insert into public.daily_sales (branch_id, day, shift, line, payment, units, created_by, updated_by)
select b, (now() at time zone 'America/La_Paz')::date - dd, s, l::public.product_line, pay, u,
       (select id from public.profiles where username = 'enc.verdolago'), (select id from public.profiles where username = 'enc.verdolago')
from (values (5, 0, 'morning', 'phones', 'credit', 7), (5, 0, 'afternoon', 'appliances', 'cash', 3),
             (7, 0, 'morning', 'phones', 'cash', 4), (1, 0, 'morning', 'phones', 'credit', 6),
             (5, 1, 'morning', 'phones', 'cash', 2)) v(b, dd, s, l, pay, u);
insert into public.daily_sales_channels (branch_id, day, shift, line, payment, channel_id, units)
select b, (now() at time zone 'America/La_Paz')::date - dd, s, l::public.product_line, pay, c, u
from (values (5, 0, 'morning', 'phones', 'credit', 3, 2), (5, 0, 'morning', 'phones', 'credit', 28, 5),
             (5, 0, 'afternoon', 'appliances', 'cash', 28, 3),
             (7, 0, 'morning', 'phones', 'cash', 5, 1), (7, 0, 'morning', 'phones', 'cash', 11, 1),
             (1, 0, 'morning', 'phones', 'credit', 26, 6),
             (5, 1, 'morning', 'phones', 'cash', 3, 2)) v(b, dd, s, l, pay, c, u);

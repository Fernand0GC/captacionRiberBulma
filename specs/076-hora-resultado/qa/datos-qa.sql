-- QA navegador 076 (base local). Tareas de AYER en la sucursal 5 con result_at a horas fijas de La Paz.
-- Borrar con: delete from public.org_assignments where place like 'QA076%';
delete from public.org_assignments where place like 'QA076%';
with k as (select (now() at time zone 'America/La_Paz')::date - 1 d,
  (select id from public.org_strategies where name='Calle') s, (select id from public.org_channels where name='Activación') c,
  (select id from public.org_subchannels where name='Activaciones en barrios') sc)
insert into public.org_assignments (id, branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id, channel_id,
  subchannel_id, place, done, result_by, result_at, created_by)
select v.id::uuid, 5, k.d, 'afternoon', v.st::time, v.en::time, ('00000000-0000-4000-8000-00000000000'||v.p)::uuid,
  k.s, k.c, k.sc, v.place, case when v.rb is null then null else true end,
  case when v.rb is null then null else ('00000000-0000-4000-8000-00000000000'||v.rb)::uuid end,
  case when v.at is null then null else ((k.d + v.dd) + v.at::time) at time zone 'America/La_Paz' end,
  '00000000-0000-4000-8000-000000000009'
from k, (values
  ('00000000-0000-4000-8076-000000000001', '15:30', '16:00', '4', 'QA076 A TIEMPO',      '4', 0, '15:50'),
  ('00000000-0000-4000-8076-000000000002', '16:30', '17:00', '4', 'QA076 NOCHE',         '4', 0, '22:00'),
  ('00000000-0000-4000-8076-000000000003', '17:30', '18:00', '4', 'QA076 OTRO DIA',      '4', 1, '09:15'),
  ('00000000-0000-4000-8076-000000000004', '15:30', '16:00', '6', 'QA076 SUPERVISOR',    '5', 0, '22:00'),
  ('00000000-0000-4000-8076-000000000005', null,    null,    '4', 'QA076 SIN HORARIO',   '4', 0, '23:00'),
  ('00000000-0000-4000-8076-000000000006', '18:00', '18:30', '6', 'QA076 PENDIENTE',     null, 0, null),
  ('00000000-0000-4000-8076-000000000007', '19:00', '19:30', '6', 'QA076 ANTES',         '6', 0, '18:40')
) v(id, st, en, p, place, rb, dd, at);
select place, start_time, end_time, to_char(result_at at time zone 'America/La_Paz','DD/MM HH24:MI') from public.org_assignments where place like 'QA076%' order by place;

-- QA navegador 075 (base local). Borrar con datos-qa-borrar.sql.
delete from public.org_assignments where place like 'QA075%';
with k as (select (now() at time zone 'America/La_Paz')::date d,
  (select id from public.org_strategies where name='Calle') s, (select id from public.org_channels where name='Activación') c,
  (select id from public.org_subchannels where name='Activaciones en barrios') sc)
insert into public.org_assignments (id, branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id, channel_id,
  subchannel_id, place, goal, result, result_by, result_at, created_by)
select v.id::uuid, 5, k.d + v.o, 'afternoon', v.t::time, v.t::time + interval '1 hour', ('00000000-0000-4000-8000-00000000000'||v.p)::uuid,
  k.s, k.c, k.sc, v.place, 15, v.r, case when v.rb is null then null else ('00000000-0000-4000-8000-00000000000'||v.rb)::uuid end,
  case when v.r is null then null else now() end, '00000000-0000-4000-8000-000000000009'
from k, (values
  ('00000000-0000-4000-8075-000000000001', 0, '17:00', '6', 'QA075 VOL HOY', null::int, null),
  ('00000000-0000-4000-8075-000000000002', -1, '17:00', '6', 'QA075 VOL AYER', null, null),
  ('00000000-0000-4000-8075-000000000003', 0, '18:00', '4', 'QA075 AUX HOY', 5, '4'),
  ('00000000-0000-4000-8075-000000000004', 0, '19:00', '4', 'QA075 JEFE CORRIGIO', 9, '9'),
  ('00000000-0000-4000-8075-000000000005', -2, '17:00', '6', 'QA075 VOL ANTEAYER', null, null)
) v(id, o, t, p, place, r, rb);

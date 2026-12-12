-- QA navegador 064 · Verdolago (5), aux.verdolago, Tienda › Comentarios › Comentarios TikTok. Días hoy+50 → hoy+51.
-- Limpieza: delete from public.org_assignments where branch_id = 5 and work_date in (hoy+50, hoy+51).
begin;
delete from public.org_assignments where branch_id = 5
  and work_date in ((now() at time zone 'America/La_Paz')::date + 50, (now() at time zone 'America/La_Paz')::date + 51);
insert into public.org_assignments (branch_id, work_date, shift, start_time, end_time, profile_id, strategy_id,
  channel_id, subchannel_id, notes, result_notes)
select 5, (now() at time zone 'America/La_Paz')::date + v.d, 'morning', v.s::time, v.e::time,
  '00000000-0000-4000-8000-000000000004',
  (select id from public.org_strategies where name = 'Tienda'),
  (select id from public.org_channels where name = 'Comentarios'),
  (select id from public.org_subchannels where name = 'Comentarios TikTok'), v.n, v.r
from (values
  (50, '08:00', '08:30', 'QA064 sacar los productos afuera', 'QA064 comentario que no se copia'),
  (50, '09:00', '09:30', 'QA064 indicacion para completar', null),
  (50, '10:00', '10:30', 'QA064 no pisar', null),
  (51, '09:00', '09:30', null, null),
  (51, '10:00', '10:30', 'QA064 propia del destino', null)
) v(d, s, e, n, r);
commit;

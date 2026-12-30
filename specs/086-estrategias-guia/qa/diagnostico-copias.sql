-- Spec 086 · SOLO LECTURA. Cuántas tareas de diciembre repiten una igual de los 3 días anteriores, y tareas en subcanales pausados.
with t as (select a.*, nullif(btrim(a.notes), '') n from public.org_assignments a where a.work_date >= '2026-12-01'),
m as (select t.id, t.n, p.n pn, p.id pid from t left join lateral (
  select a.id, nullif(btrim(a.notes), '') n from public.org_assignments a
  where a.branch_id = t.branch_id and a.profile_id = t.profile_id and a.shift = t.shift and a.start_time = t.start_time
    and a.end_time = t.end_time and a.channel_id = t.channel_id and a.subchannel_id is not distinct from t.subchannel_id
    and a.work_date between t.work_date - 3 and t.work_date - 1 order by a.work_date desc limit 1) p on true)
select count(*) tareas, count(pid) repetidas, count(*) filter (where pid is not null and n = pn) repetidas_mismo_texto,
  (select count(*) from t join public.org_subchannels s on s.id = t.subchannel_id where not s.active) en_pausados,
  (select count(*) from public.org_assignments a join public.org_subchannels s on s.id = a.subchannel_id where not s.active and a.work_date >= current_date) futuras_en_pausados,
  md5(pg_get_functiondef('public.org_save_many(jsonb)'::regprocedure)) md5_save_many,
  md5(pg_get_functiondef('public.org_copy_day_v2(smallint,date,date)'::regprocedure)) md5_copy
from m;

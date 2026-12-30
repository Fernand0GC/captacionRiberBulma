-- Spec 086 · Antes del pase. Solo lectura. Todo debe decir ok.
with f(name, md5) as (
  select p.proname::text, md5(pg_get_functiondef(p.oid)) from pg_proc p
  where p.pronamespace = 'public'::regnamespace and p.proname in ('org_upsert','org_list','org_save_many','org_copy_day_v2')
)
select 'función ' || name as punto, md5 as valor,
  case when name = 'org_save_many' and md5 <> '9a51d6332d6cf3695448170f0876a22d' then 'DISTINTA: revisar'
       when name = 'org_copy_day_v2' and md5 <> '5c59503d54a88adbd948f0c3b1d3549f' then 'DISTINTA: revisar'
       when name = 'org_upsert' and md5 <> 'eb48fcc73712d474a8cdf9aee74c00c8' then 'DISTINTA: revisar'
       when name = 'org_list' and md5 <> '660774c21a7aaa8568ad9d683d85581a' then 'DISTINTA: revisar'
       else 'ok' end as estado from f
union all
select 'la 086 no está aplicada', count(*)::text, case when count(*) = 0 then 'ok' else 'YA APLICADA' end
from information_schema.columns where table_schema = 'public' and table_name = 'org_subchannels' and column_name = 'instructions'
union all
select 'subcanales activos', count(*) filter (where active)::text || ' de ' || count(*), 'informativo' from public.org_subchannels
union all
select 'asignaciones', count(*)::text, 'informativo' from public.org_assignments
order by 1;

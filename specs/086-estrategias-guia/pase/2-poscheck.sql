-- Spec 086 · Después del pase. Solo lectura.
select 'guías cargadas' as punto, count(*) filter (where instructions is not null)::text as valor,
  case when count(*) filter (where instructions is not null) >= 141 then 'ok' else 'REVISAR: se esperaban 141' end as estado from public.org_subchannels
union all
select 'asignaciones (igual que en el precheck)', count(*)::text, 'comparar' from public.org_assignments
union all
select 'asignaciones con campos automáticos', count(*) filter (where auto_fields <> '{}')::text, 'informativo' from public.org_assignments
union all
select 'historial sin acceso directo', has_table_privilege('authenticated','public.org_subchannel_history','select')::text,
  case when has_table_privilege('authenticated','public.org_subchannel_history','select') then 'REVISAR' else 'ok' end
union all
select 'anon no guarda', has_function_privilege('anon','public.org_strategy_save(jsonb)','execute')::text,
  case when has_function_privilege('anon','public.org_strategy_save(jsonb)','execute') then 'REVISAR' else 'ok' end
union all
select 'D19 · Preparacion de formularios', count(*)::text, case when count(*) = 1 then 'ok' else 'REVISAR' end from public.org_subchannels
where name = 'Preparacion de formularios' and instructions like 'Imprimir y alistar los formularios%' and result_example like 'Formularios: listos%'
union all
select 'D19 · SEGUIMIENTO A LA WEB sin compartidas', count(*)::text, case when count(*) = 1 then 'ok' else 'REVISAR' end from public.org_subchannels
where name = 'SEGUIMIENTO A LA WEB' and not uses_share_goal and uses_call_list and list_per_hour = 20 and goal_per_hour = 10
order by 1;

-- 087 · 5A · Solo lectura. Todo «ok» debe ser true después del pase.
select 'función instalada' as control, to_regprocedure('public.night_summary(date,smallint)') is not null as ok
union all select 'con sesión sí, anon no', has_function_privilege('authenticated', 'public.night_summary(date,smallint)', 'execute') and not has_function_privilege('anon', 'public.night_summary(date,smallint)', 'execute')
union all select 'en el catálogo, de lectura', count(*) = 1 from public.mcp_catalog where fn = 'night_summary' and kind = 'read';

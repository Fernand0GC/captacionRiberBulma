-- Spec 086 · SOLO LECTURA. Catálogo completo con marcas y uso, y hábitos de carga desde el 2026-12-01.
-- No devuelve personas ni datos de clientes.
select jsonb_build_object(
  'catalogo', (select jsonb_agg(jsonb_build_object(
      'e', s.name, 'c', c.name, 's', sc.name, 'id', sc.id, 'on', sc.active and c.active and s.active,
      'goal', sc.uses_goal, 'share', sc.uses_share_goal, 'calls', sc.uses_call_list,
      'ventas', sc.added_by is not null, 'added', sc.added_at::date,
      'horario', sc.morning_start is not null or sc.afternoon_start is not null,
      'tareas', (select count(*) from public.org_assignments a where a.subchannel_id = sc.id),
      'dic', (select count(*) from public.org_assignments a where a.subchannel_id = sc.id and a.work_date >= '2026-12-01')
    ) order by s.sort, c.sort, sc.sort)
    from public.org_subchannels sc join public.org_channels c on c.id = sc.channel_id
    join public.org_strategies s on s.id = c.strategy_id),
  'canales_sin_sub', (select jsonb_agg(c.name) from public.org_channels c where c.active
      and not exists (select 1 from public.org_subchannels sc where sc.channel_id = c.id and sc.active)),
  'habitos', (select jsonb_build_object(
      'tareas', count(*), 'sin_indicacion', count(*) filter (where nullif(btrim(a.notes), '') is null),
      'calle', count(*) filter (where s.uses_place),
      'calle_sin_lugar', count(*) filter (where s.uses_place and nullif(btrim(a.place), '') is null),
      'sin_subcanal', count(*) filter (where a.subchannel_id is null),
      'min_mediana', percentile_cont(0.5) within group (order by extract(epoch from a.end_time - a.start_time) / 60))
    from public.org_assignments a join public.org_strategies s on s.id = a.strategy_id where a.work_date >= '2026-12-01'),
  'bloques', (select jsonb_build_object('bloques', count(*), 'con_varios', count(*) filter (where n > 1),
      'con_varios_medidos', count(*) filter (where m > 1), 'max', max(n))
    from (select count(*) n, count(*) filter (where a.goal is not null or a.share_goal is not null) m
      from public.org_assignments a where a.work_date >= '2026-12-01'
      group by a.branch_id, a.work_date, a.profile_id, a.shift, a.start_time, a.end_time) x),
  'migraciones', (select jsonb_agg(version order by version) from supabase_migrations.schema_migrations where version >= '20261224'),
  'tabla_077', to_regclass('public.org_plan_items') is not null
) as r;

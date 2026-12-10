-- Deshacer: restaurar solo _daily_sales_check_channels desde
-- specs/059-medio-obligatorio/codex/vigentes.sql y repetir el REVOKE.
CREATE OR REPLACE FUNCTION public._daily_sales_check_channels(p_branch smallint, p_day date, p_shift text, p_units jsonb, p_channels jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_key text;
  v_cell jsonb;
  v_id text;
  v_value jsonb;
  v_sum numeric;
begin
  if p_channels is null then
    if exists (
      select 1 from public.daily_sales_channels d
      where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
      group by d.line, d.payment
      having sum(d.units) > coalesce((p_units ->> (d.line || '_' || d.payment))::numeric, 0)
    ) then raise exception 'channel_split'; end if;
    if exists (
      select 1 from jsonb_each_text(p_units) u
      where u.value::numeric > 0 and u.value::numeric <> (
        select coalesce(sum(d.units), 0) from public.daily_sales_channels d
        where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
          and d.line || '_' || d.payment = u.key
      )
    ) then raise exception 'channel_required'; end if;
    return;
  end if;
  if jsonb_typeof(p_channels) <> 'object' then raise exception 'channel_split'; end if;
  for v_key, v_cell in select key, value from jsonb_each(p_channels) loop
    if v_key not in ('phones_credit', 'phones_cash', 'appliances_credit', 'appliances_cash',
                     'small_appliances_credit', 'small_appliances_cash') then
      raise exception 'channel_split';
    end if;
    if jsonb_typeof(v_cell) <> 'object' then raise exception 'channel_split'; end if;
    v_sum := 0;
    for v_id, v_value in select key, value from jsonb_each(v_cell) loop
      if jsonb_typeof(v_value) <> 'number' then raise exception 'channel_split'; end if;
      if v_value::numeric <> trunc(v_value::numeric) or v_value::numeric not between 0 and 9999 then
        raise exception 'channel_split';
      end if;
      if v_value::numeric = 0 then continue; end if;
      -- Comparar como texto evita casts de ids malformados o fuera de rango.
      if not exists (
        select 1 from public.channels c where c.id::text = v_id
          and (c.active or exists (
            select 1 from public.daily_sales_channels d
            where d.branch_id = p_branch and d.day = p_day and d.shift = p_shift
              and d.line || '_' || d.payment = v_key and d.channel_id = c.id
          ))
      ) then raise exception 'channel_split'; end if;
      v_sum := v_sum + v_value::numeric;
    end loop;
    if v_sum > coalesce((p_units ->> v_key)::numeric, 0) then raise exception 'channel_split'; end if;
  end loop;
  -- Todos los errores channel_split se comprueban antes de exigir cobertura.
  if exists (
    select 1 from jsonb_each_text(p_units) u
    where u.value::numeric > 0 and u.value::numeric <> (
      select coalesce(sum(v.value::numeric), 0)
      from jsonb_each(p_channels -> u.key) v
      where v.value::numeric > 0
    )
  ) then raise exception 'channel_required'; end if;
end;
$$
;

revoke execute on function public._daily_sales_check_channels(smallint, date, text, jsonb, jsonb) from public, anon, authenticated;

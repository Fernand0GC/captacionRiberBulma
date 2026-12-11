-- Spec 061: sales media mapped to planning channels.
alter table public.channels add column org_channel_id smallint
  references public.org_channels(id) on delete set null;
create index channels_org_channel_id_idx on public.channels(org_channel_id);

update public.channels c set org_channel_id = oc.id
from (values
  ('Negociación', 'Calle', 'Negociación'),
  ('Activación', 'Calle', 'Activación'),
  ('Volanteo', 'Calle', 'Volantes'),
  ('Freelance o personal', 'Tienda', 'Freelancers'),
  ('Tienda', 'Tienda', 'Atención en tienda y venta'),
  ('Facebook', 'Tienda', 'RRSS-Mensajería'),
  ('Messenger', 'Tienda', 'RRSS-Mensajería'),
  ('WhatsApp', 'Tienda', 'RRSS-Mensajería'),
  ('TikTok', 'Tienda', 'RRSS-Mensajería'),
  ('Marketplace', 'Tienda', 'RRSS-Mensajería')
) m(media, strategy, channel)
join public.org_strategies s on s.name = m.strategy
join public.org_channels oc on oc.strategy_id = s.id and oc.name = m.channel
where c.name = m.media;

create or replace function public.strategy_day(p_day date default null, p_branch smallint default null)
returns jsonb language plpgsql stable security definer set search_path = ''
as $function$
declare
  v_today date := (now() at time zone 'America/La_Paz')::date;
  v_day date := coalesce(p_day, v_today);
  v_branches smallint[];
begin
  if not public.app_is_active() or not public.is_manager() then raise exception 'forbidden'; end if;
  v_branches := public.scoped_branches(p_branch);
  if v_day > v_today then raise exception 'invalid_input'; end if;
  return (
    with tasks as (
      select a.channel_id, count(*) as tasks,
        count(*) filter (where a.result is not null or a.share_result is not null or a.done = true) as done,
        sum(a.result) as captures
      from public.org_assignments a
      where a.work_date = v_day and (v_branches is null or a.branch_id = any(v_branches))
      group by a.channel_id
    ), sales as (
      select d.channel_id, sum(d.units) as units
      from public.daily_sales_channels d
      where d.day = v_day and (v_branches is null or d.branch_id = any(v_branches))
      group by d.channel_id
    ), media as (
      select c.org_channel_id,
        jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name) as media,
        coalesce(sum(s.units), 0) as sales
      from public.channels c left join sales s on s.channel_id = c.id
      where c.active and c.org_channel_id is not null
      group by c.org_channel_id
    ), channels as (
      select c.id, c.name, c.strategy_id, c.sort,
        coalesce(t.tasks, 0) as tasks, coalesce(t.done, 0) as done, t.captures,
        coalesce(m.media, '[]'::jsonb) as media, m.sales,
        ((m.org_channel_id is not null and (coalesce(t.tasks, 0) > 0 or m.sales > 0))
          or (m.org_channel_id is null and t.captures is not null)) as visible
      from public.org_channels c
      left join tasks t on t.channel_id = c.id
      left join media m on m.org_channel_id = c.id
    ), strategies as (
      select s.id, s.name, s.sort,
        jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'tasks', c.tasks,
          'done', c.done, 'captures', c.captures, 'media', c.media, 'sales', c.sales)
          order by c.sort, c.name, c.id) as channels
      from public.org_strategies s join channels c on c.strategy_id = s.id and c.visible
      group by s.id, s.name, s.sort
    )
    select jsonb_build_object(
      'day', v_day,
      'strategies', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'channels', s.channels) order by s.sort, s.name, s.id), '[]'::jsonb)
        from strategies s),
      'support', (select jsonb_build_object('channels', count(*), 'tasks', coalesce(sum(c.tasks), 0))
        from channels c where not c.visible and c.tasks > 0),
      'unmapped', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'units', s.units) order by s.units desc, c.name), '[]'::jsonb)
        from sales s join public.channels c on c.id = s.channel_id
        where c.org_channel_id is null and s.units > 0),
      'sales_total', (select coalesce(sum(d.units), 0) from public.daily_sales d
        where d.day = v_day and (v_branches is null or d.branch_id = any(v_branches))),
      'with_channel', (select coalesce(sum(s.units), 0) from sales s)
    )
  );
end;
$function$;
revoke execute on function public.strategy_day(date, smallint) from public, anon;
grant execute on function public.strategy_day(date, smallint) to authenticated;

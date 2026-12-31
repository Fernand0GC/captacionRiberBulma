begin;
do $$
begin
  if to_regclass('public.mcp_catalog') is not null then
    delete from public.mcp_catalog where fn='night_summary' and kind='read' and area='noche';
  end if;
end $$;
drop function public.night_summary(date,smallint);
commit;

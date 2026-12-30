-- Detener la sincronización y respaldar lecturas y cargas de En cobros antes de revertir.
begin;
do $$
begin
  if to_regclass('public.mcp_catalog') is not null then
    delete from public.mcp_catalog where kind='read' and area='noche'
      and fn in ('night_report','night_comparison','night_kardex','shipments_list');
  end if;
end $$;
drop function public.night_report(date,smallint), public.night_comparison(date,smallint), public.night_kardex(date,smallint),
  public.held_units_get(smallint,date), public.held_units_save(smallint,date,int,int);
drop function public._night_scope(date,smallint), public._night_sales(smallint[],date[],date),
  public.riber_sync_plan(), public.riber_sync_save(jsonb), public.kardex_sync_save(jsonb);
drop table public.riber_sales_daily, public.riber_stock_daily, public.riber_warranty_daily, public.riber_top_monthly,
  public.riber_reads, public.riber_months, public.held_units, public.kardex_daily;
commit;

-- Solo base LOCAL: borra toda la lectura inventada. Nunca correr en producción.
begin;
truncate public.riber_sales_daily, public.riber_stock_daily, public.riber_warranty_daily, public.riber_top_monthly, public.riber_reads, public.riber_months, public.held_units, public.kardex_daily;
commit;

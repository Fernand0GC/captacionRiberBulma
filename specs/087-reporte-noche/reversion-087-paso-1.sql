-- Revertir primero la app y respaldar los envíos. PostgreSQL no permite quitar
-- un valor del enum app_role: purchasing queda sin uso.
begin;
lock table public.profiles in share row exclusive mode;
do $$
declare
  sig text;
  f text;
  guard text := 'if public.app_role() = ''purchasing'' or ';
begin
  if exists (select 1 from public.profiles where role='purchasing') then
    raise exception '087: todavía hay cuentas de Compras';
  end if;
  foreach sig in array array[
    'public.phone_available(text)', 'public.my_captures(date,date)', 'public.my_rejections(timestamptz)',
    'public.my_capture_stats()', 'public.agenda_day(smallint,date)'
  ] loop
    f := pg_get_functiondef(sig::regprocedure);
    if strpos(f, guard) = 0 then raise exception '087: revisar % antes de revertir', sig; end if;
    execute replace(f, guard, 'if ');
  end loop;
end $$;
alter policy referrers_read on public.referrers using (public.app_is_active());
drop trigger prospects_block_purchasing on public.prospects;
drop function public.prospects_block_purchasing();
alter table public.profiles drop constraint profiles_branch_required;
alter table public.profiles add constraint profiles_branch_required check (
  role in ('general_manager','admin','sales_lead','collections') or branch_id is not null
);
drop function public.shipments_list(date), public.shipment_history(uuid), public.shipment_save(jsonb),
  public.shipment_arrive(uuid,int,date), public.shipment_void(uuid,int,text), public.shipment_day_save(jsonb);
drop function public.shipment_stock(jsonb), public.shipment_record(public.shipments,text), public.shipment_access(boolean);
drop table public.shipment_events, public.shipment_days, public.shipments, public.riber_branches;
commit;

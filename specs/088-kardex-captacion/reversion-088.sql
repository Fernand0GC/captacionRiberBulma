-- Primero volver a la versión anterior de la app.
begin;
-- 088 · Respaldar conteos e historial antes de revertir.
do $$
begin
  if to_regclass('public.mcp_catalog') is not null then
    delete from public.mcp_catalog where fn='kardex_get';
  end if;
end $$;

create or replace function public.night_kardex(p_day date,p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  ids smallint[] := public._night_scope(p_day,p_branch);
begin
  return (select jsonb_build_object('day',p_day,'rows',coalesce(jsonb_agg(jsonb_build_object(
    'branch_id',b.id,'name',b.name,'status',coalesce(k.status,'not_read'),'closed_by',k.closed_by,
    'closed_at',k.closed_at,'reopens',k.reopens,'mismatches',k.mismatches,'classes',k.classes,
    'read_at',k.read_at,'failed_at',k.failed_at,'items',case when p_branch is not null then k.items end) order by rb.sort),'[]'))
    from public.riber_branches rb join public.branches b on b.id=rb.branch_id
    left join public.kardex_daily k on k.branch_id=b.id and k.day=p_day where b.id=any(ids));
end $$;

drop function public._kardex_classes(jsonb);
drop function public.kardex_reopen(smallint,date,int,text);
drop function public.kardex_close(smallint,date,int,jsonb,text);
drop function public.kardex_save(smallint,date,int,jsonb,text);
drop function public._kardex_write(smallint,date,int,jsonb,text,boolean);
drop function public._kardex_check(jsonb,jsonb);
drop function public._kardex_clean(smallint,jsonb);
drop function public._kardex_lock(smallint,date,int,boolean);
drop function public.kardex_catalog(smallint);
drop function public.kardex_get(smallint,date);
drop function public._kardex_balance_changed(jsonb,jsonb);
drop function public._kardex_previous(smallint,date);
drop function public._kardex_totals(jsonb);
drop function public._kardex_pick(smallint,date,text);
drop function public._kardex_report_items(jsonb);
drop function public._kardex_term(date,int);
drop function public._kardex_scope(smallint,date,boolean);
drop function public._kardex_text(text);
drop function public.kardex_key(text);
drop table public.kardex_entry_events, public.kardex_entries;

commit;

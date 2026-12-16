-- Reverso de la spec 075 · Restaurar los permisos anteriores de las dos RPC.

begin;

create or replace function pg_temp.unpatch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then
    raise exception 'unpatch_function: no se encontró el texto en %: %', p_sig, p_old;
  end if;
  if position(p_old in substr(d, position(p_old in d) + length(p_old))) > 0 then
    raise exception 'unpatch_function: texto ambiguo en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

select pg_temp.unpatch_function('public.org_list(date, date, smallint[])',
  $old$            and (a.result_by is null or a.result_by = auth.uid()))
          or (public.org_lead_result_scope(a.branch_id, a.work_date)
            and not public.org_result_by_boss(a.result_by))$old$,
  $new$            and (a.result_by is null or a.result_by = auth.uid()))$new$);

select pg_temp.unpatch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$  v_lead_scope := public.org_lead_result_scope(v_branch, v_day);
  if not v_manager and not v_own and not v_lead_scope then raise exception 'forbidden'; end if;
  if not v_manager and v_result_by is not null and v_result_by <> auth.uid()
    and (not v_lead_scope or public.org_result_by_boss(v_result_by)) then$old$,
  $new$  if not v_manager and not v_own then raise exception 'forbidden'; end if;
  if not v_manager and v_result_by is not null and v_result_by <> auth.uid() then$new$);

select pg_temp.unpatch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$    into v_branch, v_day, v_profile, v_result_by, v_call_list
  from public.org_assignments where id = p_id for update;$old$,
  $new$    into v_branch, v_day, v_profile, v_result_by, v_call_list
  from public.org_assignments where id = p_id;$new$);

select pg_temp.unpatch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$  v_own boolean;
  v_lead_scope boolean;$old$,
  $new$  v_own boolean;$new$);

drop function public.org_result_by_boss(uuid);
drop function public.org_lead_result_scope(smallint, date);

commit;

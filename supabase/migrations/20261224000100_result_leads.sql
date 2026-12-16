-- spec 075 · El supervisor y la encargada registran resultados de su sucursal de hoy y ayer.
create function public.org_lead_result_scope(p_branch smallint, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    public.app_is_active()
    and public.app_role() in ('field_supervisor', 'branch_manager')
    and public.app_branch() = p_branch
    and p_day between (now() at time zone 'America/La_Paz')::date - 1
                  and (now() at time zone 'America/La_Paz')::date,
    false)
$$;

-- spec 075 · El rol del autor protege el resultado aunque su cuenta esté desactivada.
create function public.org_result_by_boss(p_result_by uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p
    where p.id = p_result_by and p.role in ('sales_lead', 'general_manager', 'admin')
  )
$$;

revoke execute on function public.org_lead_result_scope(smallint, date),
  public.org_result_by_boss(uuid) from public, anon, authenticated;

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then
    raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old;
  end if;
  if position(p_old in substr(d, position(p_old in d) + length(p_old))) > 0 then
    raise exception 'patch_function: texto ambiguo en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

select pg_temp.patch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$  v_own boolean;$old$,
  $new$  v_own boolean;
  v_lead_scope boolean;$new$);

select pg_temp.patch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$    into v_branch, v_day, v_profile, v_result_by, v_call_list
  from public.org_assignments where id = p_id;$old$,
  $new$    into v_branch, v_day, v_profile, v_result_by, v_call_list
  from public.org_assignments where id = p_id for update;$new$);

select pg_temp.patch_function('public.org_report_result(uuid, integer, integer, boolean, text, integer)',
  $old$  if not v_manager and not v_own then raise exception 'forbidden'; end if;
  if not v_manager and v_result_by is not null and v_result_by <> auth.uid() then$old$,
  $new$  v_lead_scope := public.org_lead_result_scope(v_branch, v_day);
  if not v_manager and not v_own and not v_lead_scope then raise exception 'forbidden'; end if;
  if not v_manager and v_result_by is not null and v_result_by <> auth.uid()
    and (not v_lead_scope or public.org_result_by_boss(v_result_by)) then$new$);

select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  $old$            and (a.result_by is null or a.result_by = auth.uid()))$old$,
  $new$            and (a.result_by is null or a.result_by = auth.uid()))
          or (public.org_lead_result_scope(a.branch_id, a.work_date)
            and not public.org_result_by_boss(a.result_by))$new$);

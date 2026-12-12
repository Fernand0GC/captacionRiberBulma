-- Spec 067. Planificación muestra las gerentes nacionales activas de cada sucursal.
-- Para revertir, restaurar 'lead', l.full_name y el LEFT JOIN public.profiles l ON l.id = a.lead_id
-- en public.org_list. Después ejecutar DROP FUNCTION public.branch_lead_names(smallint).
create function public.branch_lead_names(p_branch smallint) returns text
language sql stable security definer set search_path = '' as $$
  select string_agg(p.full_name, ' · ' order by p.full_name, p.id)
  from public.profile_branches pb
  join public.profiles p on p.id = pb.profile_id
  where pb.branch_id = p_branch and p.role = 'sales_lead' and p.active
$$;

revoke execute on function public.branch_lead_names(smallint) from public, anon, authenticated;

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

select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  $old$'lead', l.full_name$old$, $new$'lead', public.branch_lead_names(a.branch_id)$new$);
select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  $old$      left join public.profiles l on l.id = a.lead_id
$old$, '');

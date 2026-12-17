-- Spec 079 · Permiso por persona «Reglas».
-- Deshacer: revertir primero la app; borrar las concesiones nuevas con
--   delete from public.profile_permissions where permission = 'rulebook';
-- restaurar permission_applies, permission_set y permissions_list de las migraciones 053/048,
-- rulebook_can de la 078, y restablecer el check a ('plan', 'replan_past', 'referrals').
-- Aplicar esta migración no modifica concesiones, versiones ni reglas existentes.

alter table public.profile_permissions drop constraint profile_permissions_permission_check;
alter table public.profile_permissions add constraint profile_permissions_permission_check
  check (permission in ('plan', 'replan_past', 'referrals', 'rulebook'));

create or replace function public.permission_applies(p_permission text, p_role text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_permission
    when 'plan' then p_role in ('branch_manager', 'field_supervisor')
    when 'referrals' then p_role in ('branch_manager', 'field_supervisor')
    when 'replan_past' then p_role = 'branch_manager'
    when 'rulebook' then p_role in ('sales_lead', 'branch_manager', 'field_supervisor')
    else false
  end
$$;
revoke execute on function public.permission_applies(text, text) from public, anon, authenticated;

-- El control especial va antes de consultar a la persona: un jefe nunca puede conceder Reglas.
-- Se conserva el resto de validaciones, alcance y auditoría de la 048/053.
create or replace function public.permission_set(p_profile uuid, p_permission text, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_admin uuid := public.acting_admin();
  v_global boolean := v_admin is not null or (public.app_is_active() and public.app_role() in ('admin', 'general_manager'));
  v_t public.profiles;
  v_changed boolean;
begin
  if not v_global and not (public.app_is_active() and public.app_role() = 'sales_lead') then
    raise exception 'forbidden';
  end if;
  if p_permission = 'rulebook' and not v_global then raise exception 'forbidden'; end if;
  if p_permission is null or p_permission not in ('plan', 'replan_past', 'referrals', 'rulebook') or p_on is null then
    raise exception 'invalid_input' using detail = 'permission';
  end if;
  select * into v_t from public.profiles where id = p_profile;
  if not found then raise exception 'invalid_input' using detail = 'profile'; end if;
  if not v_global and not public.manages_branch(v_t.branch_id) then raise exception 'forbidden'; end if;
  if p_on then
    if not public.permission_applies(p_permission, v_t.role::text) then
      raise exception 'invalid_input' using detail = 'role';
    end if;
    if not v_t.active then raise exception 'invalid_input' using detail = 'inactive'; end if;
    insert into public.profile_permissions (profile_id, permission, granted_by)
    values (p_profile, p_permission, coalesce(v_admin, auth.uid()))
    on conflict do nothing;
  else
    delete from public.profile_permissions where profile_id = p_profile and permission = p_permission;
  end if;
  v_changed := found;

  if v_changed then
    insert into public.audit_log (table_name, row_id, actor_id, old, new)
    values ('profile_permissions', p_profile, auth.uid(),
            case when p_on then null else jsonb_build_object('permission', p_permission) end,
            case when p_on then jsonb_build_object('permission', p_permission) else null end);
  end if;
  return jsonb_build_object('changed', v_changed);
end;
$$;

-- Solo quien puede conceder Reglas ve a los jefes; su branch_id es nulo.
create or replace function public.permissions_list(p_branch smallint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_global boolean := public.acting_admin() is not null
    or (public.app_is_active() and public.app_role() in ('admin', 'general_manager'));
begin
  if not v_global and not (public.app_is_active() and public.app_role() = 'sales_lead') then
    raise exception 'forbidden';
  end if;
  if p_branch is not null and not v_global and not public.manages_branch(p_branch) then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id, 'full_name', x.full_name, 'username', x.username, 'role', x.role,
             'branch_id', x.branch_id, 'branch_name', x.branch_name,
             'permissions', coalesce((select jsonb_agg(pp.permission order by pp.permission)
                                      from public.profile_permissions pp where pp.profile_id = x.id), '[]'::jsonb))
           order by x.sort_group, x.sort_branch, x.sort_role, x.full_name)
    from (
      select p.id, p.full_name, p.username, p.role, p.branch_id, b.name as branch_name,
             1 as sort_group, b.name as sort_branch, p.role <> 'branch_manager' as sort_role
      from public.profiles p join public.branches b on b.id = p.branch_id
      where p.active and p.role in ('branch_manager', 'field_supervisor')
        and (p_branch is null or p.branch_id = p_branch)
        and (v_global or public.manages_branch(p.branch_id))
      union all
      select p.id, p.full_name, p.username, p.role, null::smallint,
             coalesce((select string_agg(b.name, ', ' order by b.name)
                       from public.profile_branches pb join public.branches b on b.id = pb.branch_id
                       where pb.profile_id = p.id), ''),
             0, ''::text, false
      from public.profiles p
      where v_global and p.active and p.role = 'sales_lead'
        and (p_branch is null or exists (
          select 1 from public.profile_branches pb
          where pb.profile_id = p.id and pb.branch_id = p_branch))
    ) x
  ), '[]'::jsonb);
end;
$$;

-- has_permission de la 048 ya comprueba permission_applies contra el rol actual.
create or replace function public.rulebook_can() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.app_is_active() and
    (public.app_role() in ('general_manager', 'admin') or public.has_permission('rulebook')), false)
$$;
revoke execute on function public.rulebook_can() from public, anon;
grant execute on function public.rulebook_can() to authenticated;

-- Spec 048 · El permiso «Referidos» también para el supervisor (2026-12-05).
-- Hasta ahora los permisos por persona (spec 029) solo valían para la encargada. Desde acá:
--   referrals   · encargada y supervisor, siempre en su sucursal.
--   replan_past · solo encargada (sin cambios).
-- El supervisor no entra en manages_branch, así que el alcance de Referidos pasa a «su sucursal» (app_branch) y la
-- asignación de «Cargar» deja de pasar por assign_prospects (que exige is_manager) para no abrirle reasignar en toda
-- la app. Para encargada, jefe, gerente y Sistemas el resultado es el mismo de antes.
--
-- Deshacer: primero revertir la app (deploy anterior); después borrar los permisos de supervisores
--   delete from public.profile_permissions pp using public.profiles p
--   where p.id = pp.profile_id and p.role <> 'branch_manager';
-- y volver a ejecutar las definiciones de has_permission, permission_set, permissions_list y can_see_referrals de
-- 20261126000100_profile_permissions.sql. Con el supervisor sin permisos, lo parcheado en referral_batch_save y
-- referral_phone_check da el mismo resultado que antes para todos, así que puede quedar; para quitarlo igual, aplicar
-- los parches 6 y 7 al revés. Al final: drop function public.permission_applies(text, text);

-- 1) Qué permiso vale para qué rol: una sola regla para has_permission, permission_set y permissions_list. -------
create or replace function public.permission_applies(p_permission text, p_role text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_permission
    when 'referrals' then p_role in ('branch_manager', 'field_supervisor')
    when 'replan_past' then p_role = 'branch_manager'
    else false
  end
$$;
revoke execute on function public.permission_applies(text, text) from public, anon, authenticated; -- interna

-- 2) ¿Tiene el permiso? Solo si está activa y su rol actual admite ese permiso. ----------------------------------
create or replace function public.has_permission(p_permission text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.app_is_active() and public.permission_applies(p_permission, public.app_role()::text) and exists (
    select 1 from public.profile_permissions pp where pp.profile_id = auth.uid() and pp.permission = p_permission
  ), false)
$$;

-- 3) Otorgar o quitar: igual que la 029, salvo la regla de rol. ------------------------------------------------
create or replace function public.permission_set(p_profile uuid, p_permission text, p_on boolean) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_admin uuid := public.acting_admin();
  -- Sistemas y Gerente: cualquier persona. Sistemas actuando como otro, también.
  v_global boolean := v_admin is not null or (public.app_is_active() and public.app_role() in ('admin', 'general_manager'));
  v_t public.profiles;
  v_changed boolean;
begin
  -- El jefe de ventas tiene ambos permisos por su rol, así que puede darlos (solo en sus sucursales, abajo).
  if not v_global and not (public.app_is_active() and public.app_role() = 'sales_lead') then
    raise exception 'forbidden';
  end if;
  if p_permission is null or p_permission not in ('replan_past', 'referrals') or p_on is null then
    raise exception 'invalid_input' using detail = 'permission';
  end if;
  select * into v_t from public.profiles where id = p_profile;
  if not found then raise exception 'invalid_input' using detail = 'profile'; end if;
  -- Primero el alcance: a un jefe no se le dice nada de personas de sucursales ajenas.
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

  -- Solo lo que cambió. actor_id = quien aparece en la sesión; acting_by (por defecto) = el admin real si actúa.
  if v_changed then
    insert into public.audit_log (table_name, row_id, actor_id, old, new)
    values ('profile_permissions', p_profile, auth.uid(),
            case when p_on then null else jsonb_build_object('permission', p_permission) end,
            case when p_on then jsonb_build_object('permission', p_permission) else null end);
  end if;
  return jsonb_build_object('changed', v_changed);
end;
$$;

-- 4) Lista para «Permisos»: encargadas y supervisores activos que la persona puede gestionar, con su rol. --------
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
             'id', p.id, 'full_name', p.full_name, 'username', p.username, 'role', p.role,
             'branch_id', p.branch_id, 'branch_name', b.name,
             'permissions', coalesce((select jsonb_agg(pp.permission order by pp.permission)
                                      from public.profile_permissions pp where pp.profile_id = p.id), '[]'::jsonb))
           -- Por sucursal, la encargada primero y después los supervisores.
           order by b.name, p.role <> 'branch_manager', p.full_name)
    from public.profiles p join public.branches b on b.id = p.branch_id
    where p.active and p.role in ('branch_manager', 'field_supervisor')
      and (p_branch is null or p.branch_id = p_branch)
      and (v_global or public.manages_branch(p.branch_id))
  ), '[]'::jsonb);
end;
$$;

-- 5) Referidos: con el permiso, su sucursal (la encargada y el supervisor tienen una sola). ---------------------
create or replace function public.can_see_referrals(p_branch smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.app_is_active() and (
    public.is_global()
    or (public.app_role() = 'sales_lead' and public.manages_branch(p_branch))
    or (public.has_permission('referrals') and public.app_branch() = p_branch)
  ), false)
$$;
-- referral_branches no cambia: con el permiso ya devuelve array[app_branch()].

-- 6 y 7) referral_phone_check y referral_batch_save se parchean por partes (como en la 017): así se conservan los
-- parches anteriores (p. ej. «Pasó contactos» automático) y lo que tenga producción. Si un texto no está, aborta.
create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d) = 0 then
    raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

-- 6) Duplicados (D5): el nombre y el responsable se ven si la persona ve Referidos de esa sucursal.
select pg_temp.patch_function('public.referral_phone_check(smallint, text[])',
  'public.manages_branch(p.branch_id)', 'public.can_see_referrals(p.branch_id)');
select pg_temp.patch_function('public.referral_batch_save(jsonb)',
  'public.manages_branch(o.branch_id)', 'public.can_see_referrals(o.branch_id)');

-- 7) Cargar (D4): asigna por dentro lo recién cargado, en vez de assign_prospects (que exige is_manager).
select pg_temp.patch_function('public.referral_batch_save(jsonb)',
  '  v_to uuid;',
  '  v_to uuid;
  v_id uuid;
  v_prev uuid;');
select pg_temp.patch_function('public.referral_batch_save(jsonb)',
  '      if v_to is not null then perform public.assign_prospects(array[(v_res ->> ''id'')::uuid], v_to); end if;',
  '      if v_to is not null then
        -- Lo mismo que assign_prospects, solo para este cliente: tiene que ser de la sucursal que se está cargando.
        -- La persona ya se validó arriba (activa, de la sucursal y con rol que recibe clientes).
        v_id := (v_res ->> ''id'')::uuid;
        select pr.assigned_to into v_prev from public.prospects pr where pr.id = v_id and pr.branch_id = v_branch for update;
        if not found then raise exception ''forbidden''; end if;
        if v_prev is distinct from v_to then
          update public.prospects set assigned_to = v_to, updated_at = now(), updated_by = v_uid where id = v_id;
          insert into public.assignment_events (prospect_id, from_user, to_user, actor_id) values (v_id, v_prev, v_to, v_uid);
        end if;
      end if;');

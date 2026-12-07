-- Spec 053 · Planificación solo para gerentes (permiso por persona «plan»).
-- Deshacer: revertir primero la app; aplicar los parches de abajo al revés (p_old ↔ p_new),
-- restaurar manages_org de la 003 y permission_applies de 20261205000100_referrals_supervisor.sql.
-- Después de restaurar las funciones de revisión, drop function public.reviews_org(smallint).
-- Eliminar únicamente las concesiones nuevas: delete from public.profile_permissions where permission = 'plan';
-- y restablecer profile_permissions_permission_check a permission in ('replan_past', 'referrals').
-- No se modifican tareas, resultados, revisiones ni permisos existentes al aplicar esta migración.

-- 1) El permiso nuevo empieza sin concesiones.
alter table public.profile_permissions drop constraint profile_permissions_permission_check;
alter table public.profile_permissions add constraint profile_permissions_permission_check
  check (permission in ('plan', 'replan_past', 'referrals'));

-- 2) Roles que admiten cada permiso; has_permission y permissions_list no tienen otra lista fija.
create or replace function public.permission_applies(p_permission text, p_role text) returns boolean
language sql immutable set search_path = '' as $$
  select case p_permission
    when 'plan' then p_role in ('branch_manager', 'field_supervisor')
    when 'referrals' then p_role in ('branch_manager', 'field_supervisor')
    when 'replan_past' then p_role = 'branch_manager'
    else false
  end
$$;
revoke execute on function public.permission_applies(text, text) from public, anon, authenticated;

-- Las funciones grandes conservan los parches de producción; si falta el texto esperado, abortar.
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

-- 3) Otorgar/quitar plan usa las mismas validaciones, alcance y auditoría que los demás permisos.
select pg_temp.patch_function('public.permission_set(uuid, text, boolean)',
  'not in (''replan_past'', ''referrals'')',
  'not in (''plan'', ''replan_past'', ''referrals'')');

-- 4) D1 y D4: manages_branch por sí sola ya no habilita a la encargada.
-- org_can_replan empieza por manages_org: replan_past sin plan no concede acceso.
create or replace function public.manages_org(p_branch smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.app_is_active() and (
    public.app_role() in ('admin', 'general_manager')
    or (public.app_role() = 'sales_lead' and public.manages_branch(p_branch))
    or (public.app_role() in ('branch_manager', 'field_supervisor')
      and public.app_branch() = p_branch and public.has_permission('plan'))
  ), false)
$$;

-- 5) D2: revisar la sucursal no necesita planificar. Firmar la propia tarea sigue prohibido en la RPC.
create or replace function public.reviews_org(p_branch smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.manages_org(p_branch) or coalesce(public.app_is_active()
    and public.app_role() in ('branch_manager', 'field_supervisor')
    and public.app_branch() = p_branch, false)
$$;
revoke execute on function public.reviews_org(smallint) from public, anon;
grant execute on function public.reviews_org(smallint) to authenticated;

select pg_temp.patch_function('public.org_review_sign(uuid, integer, uuid, text)',
  'public.manages_org(', 'public.reviews_org(');
-- Reemplaza tanto can_sign como el filtro de visibilidad.
select pg_temp.patch_function('public.org_review_summary(uuid[])',
  'public.manages_org(', 'public.reviews_org(');
select pg_temp.patch_function('public.org_review_thread(uuid)',
  'public.manages_org(', 'public.reviews_org(');
select pg_temp.patch_function('public.org_review_inbox()',
  'public.manages_org(', 'public.reviews_org(');
-- org_review_sign_many delega en org_review_sign; conserva validación y atomicidad.
-- org_review_reply conserva la autorización de la persona asignada (D5).

-- 6) D3: resultado propio de hoy para los tres roles; no cambia result_locked ni la autoría.
select pg_temp.patch_function('public.org_report_result(uuid, integer, integer, boolean, text)',
  'public.app_role() = ''field_assistant''',
  'public.app_role() in (''field_assistant'', ''field_supervisor'', ''branch_manager'')');
select pg_temp.patch_function('public.org_list(date, date, smallint[])',
  'v_role = ''field_assistant'' and a.profile_id = auth.uid()',
  'v_role in (''field_assistant'', ''field_supervisor'', ''branch_manager'') and a.profile_id = auth.uid()');
-- v_own_only queda intacto: encargada y supervisor ven toda su sucursal.

-- Spec 065: seguimiento, reparto y salidas en la sucursal del supervisor activo.
create function public.supervises_branch(b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.app_is_active() and public.app_role() = 'field_supervisor' and public.app_branch() = b
$$;

create function public.leads_branch(b smallint) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.manages_branch(b) or public.supervises_branch(b)
$$;

create function public.is_branch_lead() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_manager() or (public.app_is_active() and public.app_role() = 'field_supervisor')
$$;

revoke execute on function public.supervises_branch(smallint), public.leads_branch(smallint),
  public.is_branch_lead() from public, anon;
grant execute on function public.supervises_branch(smallint), public.leads_branch(smallint),
  public.is_branch_lead() to authenticated;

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

-- D5: ambos CASE son de PL/pgSQL. La misma rama valida la sucursal pedida y resuelve NULL.
select pg_temp.patch_function(sig, $old$when 'branch_manager' then$old$,
  $new$when 'branch_manager', 'field_supervisor' then$new$)
from (values ('public.scoped_branch(smallint)'), ('public.scoped_branches(smallint)')) as f(sig);

-- Guardas de entrada. Se conserva la comprobación de actividad de cada RPC.
select pg_temp.patch_function(sig, 'not public.app_is_active() or not public.is_manager()',
  'not public.app_is_active() or not public.is_branch_lead()')
from (values
  ('public.list_prospects(jsonb, integer, integer)'),
  ('public.staff_options()'),
  ('public.assign_prospects(uuid[], uuid)'),
  ('public.list_followup_status(jsonb, integer, integer)'),
  ('public.agent_activity(jsonb)'),
  ('public.daily_report(jsonb)'),
  ('public.recontact_agenda(jsonb)'),
  ('public.list_agent_assigned(jsonb)'),
  ('public.list_agent_contacts(jsonb, integer, integer)'),
  ('public.set_assigned_hidden(uuid, uuid[], boolean)'),
  ('public.hide_assigned_contacted(jsonb)'),
  ('public.set_contact_priority(uuid, uuid[], boolean)'),
  -- Validación interna compartida por las tres operaciones anteriores.
  ('public.assigned_hidden_check(uuid[])'),
  ('public.dashboard_metrics(jsonb)'),
  ('public.daily_sales_by_channel(date, date, smallint)'),
  ('public.data_quality_alerts(date, date, smallint)'),
  ('public.strategy_day(date, smallint)'),
  -- Lecturas del Panel que ya usan scoped_branches (D5).
  ('public.goals_for_day(smallint, date)'),
  ('public.monthly_goals_progress(date, smallint)')
) as f(sig);

select pg_temp.patch_function(sig, 'not public.is_manager() or not public.app_is_active()',
  'not public.is_branch_lead() or not public.app_is_active()')
from (values
  ('public.team_members(smallint)'),
  ('public.volunteer_outings(smallint, date, date)'),
  ('public.volunteer_outing_save(jsonb)'),
  ('public.volunteer_outing_delete(uuid)')
) as f(sig);

-- Guardas y filtros por sucursal. El permiso de editar salidas pasadas se calcula aparte.
select pg_temp.patch_function(sig, 'public.manages_branch(p_branch)', 'public.leads_branch(p_branch)')
from (values
  ('public.assignee_options(smallint)'),
  ('public.distribution_preview(smallint, date, date, boolean)'),
  ('public.distribute_prospects(smallint, date, date, boolean, jsonb)'),
  ('public.distribution_dates_summary(smallint, integer, integer)')
) as f(sig);

select pg_temp.patch_function(sig, 'public.manages_branch(p.branch_id)', 'public.leads_branch(p.branch_id)')
from (values ('public.staff_options()'), ('public.assigned_hidden_check(uuid[])')) as f(sig);

-- La guarda comprueba la sucursal del cliente. La función ya valida al destinatario.
select pg_temp.patch_function('public.assign_prospects(uuid[], uuid)',
  'not public.manages_branch(r.branch_id)',
  'not public.leads_branch(r.branch_id)');

-- D6: el supervisor trabaja los clientes de su sucursal y los que tiene asignados.
-- Un cliente sin responsable no otorga acceso por asignación (NULL en un IF no rechaza).
select pg_temp.patch_function('public.can_work_prospect(smallint, uuid)',
  $old$public.manages_branch(p_branch) or (p_assigned = auth.uid() and public.can_follow_up())$old$,
  $new$public.leads_branch(p_branch) or (p_assigned is not null and p_assigned = auth.uid() and public.can_follow_up())$new$);

-- D3: can_work_prospect incluye leads_branch; v_manage queda reservado a can_edit.
select pg_temp.patch_function('public.get_prospect(uuid)',
  'not (v_manage or public.can_work_prospect(v.branch_id, v.assigned_to))',
  'not public.can_work_prospect(v.branch_id, v.assigned_to)');
select pg_temp.patch_function('public.get_prospect(uuid)',
  $old$v.status <> 'active' and not v_manage$old$,
  $new$v.status <> 'active' and not public.leads_branch(v.branch_id)$new$);

-- D8: la ficha distingue reasignar un cliente activo de editar sus datos.
select pg_temp.patch_function('public.get_prospect(uuid)',
  $old$'can_edit', v_manage and v.status = 'active',$old$,
  $new$'can_edit', v_manage and v.status = 'active',
    'can_assign', public.leads_branch(v.branch_id) and v.status = 'active',$new$);

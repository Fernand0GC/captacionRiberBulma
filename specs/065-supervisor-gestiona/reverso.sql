-- Spec 065 · Volver atrás la migración 20261214000100_supervisor_branch_lead.sql.
-- Uso: psql … -v ON_ERROR_STOP=1 -1 -f reverso.sql  (todo o nada). Deja las funciones como estaban antes de la 065
-- (salvo parches que producción haya hecho después: por eso revierte por fragmentos, como la migración).
create or replace function pg_temp.unpatch(p_sig text, p_new text, p_old text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_new in d) = 0 then raise exception 'reverso 065: no se encontró en %: %', p_sig, p_new; end if;
  if position(p_new in substr(d, position(p_new in d) + length(p_new))) > 0 then
    raise exception 'reverso 065: texto ambiguo en % (¿parche posterior?): %', p_sig, p_new;
  end if;
  execute replace(d, p_new, p_old);
end $$;

select pg_temp.unpatch(sig, $n$when 'branch_manager', 'field_supervisor' then$n$, $o$when 'branch_manager' then$o$)
from (values ('public.scoped_branch(smallint)'), ('public.scoped_branches(smallint)')) f(sig);

select pg_temp.unpatch('public.get_prospect(uuid)',
  $n$'can_edit', v_manage and v.status = 'active',
    'can_assign', public.leads_branch(v.branch_id) and v.status = 'active',$n$,
  $o$'can_edit', v_manage and v.status = 'active',$o$);
select pg_temp.unpatch('public.get_prospect(uuid)',
  'not public.can_work_prospect(v.branch_id, v.assigned_to)',
  'not (v_manage or public.can_work_prospect(v.branch_id, v.assigned_to))');
select pg_temp.unpatch('public.get_prospect(uuid)',
  $n$v.status <> 'active' and not public.leads_branch(v.branch_id)$n$,
  $o$v.status <> 'active' and not v_manage$o$);
select pg_temp.unpatch('public.can_work_prospect(smallint, uuid)',
  $n$public.leads_branch(p_branch) or (p_assigned is not null and p_assigned = auth.uid() and public.can_follow_up())$n$,
  $o$public.manages_branch(p_branch) or (p_assigned = auth.uid() and public.can_follow_up())$o$);

select pg_temp.unpatch(sig, 'public.is_branch_lead()', 'public.is_manager()')
from (values
  ('public.list_prospects(jsonb, integer, integer)'), ('public.staff_options()'), ('public.assign_prospects(uuid[], uuid)'),
  ('public.list_followup_status(jsonb, integer, integer)'), ('public.agent_activity(jsonb)'), ('public.daily_report(jsonb)'),
  ('public.recontact_agenda(jsonb)'), ('public.list_agent_assigned(jsonb)'), ('public.list_agent_contacts(jsonb, integer, integer)'),
  ('public.set_assigned_hidden(uuid, uuid[], boolean)'), ('public.hide_assigned_contacted(jsonb)'),
  ('public.set_contact_priority(uuid, uuid[], boolean)'), ('public.assigned_hidden_check(uuid[])'),
  ('public.dashboard_metrics(jsonb)'), ('public.daily_sales_by_channel(date, date, smallint)'),
  ('public.data_quality_alerts(date, date, smallint)'), ('public.strategy_day(date, smallint)'),
  ('public.goals_for_day(smallint, date)'), ('public.monthly_goals_progress(date, smallint)'),
  ('public.team_members(smallint)'), ('public.volunteer_outings(smallint, date, date)'),
  ('public.volunteer_outing_save(jsonb)'), ('public.volunteer_outing_delete(uuid)')) f(sig);

select pg_temp.unpatch(sig, 'public.leads_branch(p_branch)', 'public.manages_branch(p_branch)')
from (values ('public.assignee_options(smallint)'), ('public.distribution_preview(smallint, date, date, boolean)'),
  ('public.distribute_prospects(smallint, date, date, boolean, jsonb)'),
  ('public.distribution_dates_summary(smallint, integer, integer)')) f(sig);
select pg_temp.unpatch(sig, 'public.leads_branch(p.branch_id)', 'public.manages_branch(p.branch_id)')
from (values ('public.staff_options()'), ('public.assigned_hidden_check(uuid[])')) f(sig);
select pg_temp.unpatch('public.assign_prospects(uuid[], uuid)', 'not public.leads_branch(r.branch_id)',
  'not public.manages_branch(r.branch_id)');

-- Ninguna función debe seguir usando los ayudantes antes de borrarlos.
do $$ begin
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
             and proname not in ('leads_branch', 'is_branch_lead', 'supervises_branch')
             and prosrc ~ '(leads_branch|is_branch_lead|supervises_branch)\(') then
    raise exception 'reverso 065: quedan funciones que usan los ayudantes';
  end if;
end $$;
drop function public.is_branch_lead();
drop function public.leads_branch(smallint);
drop function public.supervises_branch(smallint);
notify pgrst, 'reload schema';

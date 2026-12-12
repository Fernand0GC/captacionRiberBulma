CREATE OR REPLACE FUNCTION public.get_prospect(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v public.prospects;
  v_manage boolean;
begin
  select * into v from public.prospects where id = p_id;
  if not found then raise exception 'not_found'; end if;
  v_manage := public.manages_branch(v.branch_id);
  if not (v_manage or public.can_work_prospect(v.branch_id, v.assigned_to)) then raise exception 'forbidden'; end if;
  if v.status <> 'active' and not v_manage then raise exception 'not_found'; end if;

  return jsonb_build_object(
    'prospect', (
      select jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'phone_raw', p.phone_raw, 'phone_norm', p.phone_norm,
        'product_id', p.product_id, 'product_name', pr.name, 'product_group', pr.product_group,
        'channel_id', p.channel_id, 'channel_name', c.name, 'channel_detail', p.channel_detail, 'referrer_id', p.referrer_id, 'referrer', rf.name, 'interest', p.interest,
        'occupation', p.occupation, 'address', p.address, 'branch_id', p.branch_id, 'branch_name', b.name,
        'created_by_name', a.full_name, 'created_by_role', a.role, 'client_created_at', p.client_created_at, 'shift', p.shift,
        'stage', p.stage, 'stage_changed_at', p.stage_changed_at, 'lost_reason', lr.name, 'sold_at', p.sold_at,
        'assigned_to', p.assigned_to, 'assigned_to_name', s.full_name, 'contact_attempts', p.contact_attempts,
        'next_contact_at', p.next_contact_at, 'visit_at', p.visit_at, 'status', p.status,
        'void_reason', p.void_reason, 'voided_at', p.voided_at, 'late_after_deactivation', p.late_after_deactivation)
      from public.prospects p
      join public.branches b on b.id = p.branch_id
      join public.profiles a on a.id = p.created_by
      left join public.products pr on pr.id = p.product_id
      left join public.channels c on c.id = p.channel_id
      left join public.profiles s on s.id = p.assigned_to
      left join public.lost_reasons lr on lr.id = p.lost_reason_id
      left join public.referrers rf on rf.id = p.referrer_id
      where p.id = p_id
    ),
    'can_edit', v_manage and v.status = 'active',
    'can_void', public.app_is_active() and public.app_role() = 'admin' and v.status = 'active',
    'can_contact', v.status = 'active' and v.stage not in ('sale', 'lost') or public.can_recapture(v),
    'timeline', coalesce((
      select jsonb_agg(t order by t.at desc, t.ord desc) from (
        -- captación
        select 0 as ord, p.client_created_at as at, 'capture' as type, a.full_name as actor,
               jsonb_build_object('channel', c.name, 'detail', p.channel_detail) as data
        from public.prospects p join public.profiles a on a.id = p.created_by left join public.channels c on c.id = p.channel_id
        where p.id = p_id
        union all
        -- asignaciones
        select 1, e.created_at, 'assignment', x.full_name, jsonb_build_object('to', t.full_name, 'from', f.full_name)
        from public.assignment_events e join public.profiles x on x.id = e.actor_id
        left join public.profiles t on t.id = e.to_user left join public.profiles f on f.id = e.from_user
        where e.prospect_id = p_id
        union all
        -- contactos
        select 3, fu.contacted_at, 'contact', x.full_name,
               jsonb_build_object('result', fu.result, 'method', fu.method, 'note', fu.note, 'visit_at', fu.visit_at, 'callback_at', fu.callback_at)
        from public.followups fu join public.profiles x on x.id = fu.actor_id
        where fu.prospect_id = p_id
        union all
        -- cambios de etapa (el inicial "captación" ya está arriba)
        select 2, e.created_at, 'stage', x.full_name, jsonb_build_object('from', e.from_stage, 'to', e.to_stage, 'reason', lr.name, 'note', e.note)
        from public.stage_events e join public.profiles x on x.id = e.actor_id left join public.lost_reasons lr on lr.id = e.lost_reason_id
        where e.prospect_id = p_id and e.from_stage is not null
        union all
        -- ediciones de datos
        select 4, l.at, 'edit', x.full_name, jsonb_build_object('old', e.old, 'new', e.new)
        from public.audit_log l left join public.profiles x on x.id = l.actor_id
        cross join lateral (
          select jsonb_object_agg(k, case when k = 'referrer_id'
                   then to_jsonb((select r.name from public.referrers r where r.id = (l.old ->> k)::smallint))
                   else l.old -> k end) as old,
                 jsonb_object_agg(k, case when k = 'referrer_id'
                   then to_jsonb((select r.name from public.referrers r where r.id = (l.new ->> k)::smallint))
                   else l.new -> k end) as new
          from jsonb_object_keys(l.new) k
          where k in ('full_name', 'phone_raw', 'product_id', 'channel_id', 'channel_detail', 'interest', 'occupation', 'address', 'referrer_id')
        ) e
        where l.table_name = 'prospects' and l.row_id = p_id and e.new is not null
        union all
        -- intentos de registrar el mismo teléfono (rechazados por duplicado)
        select 5, d.received_at, 'duplicate', x.full_name, jsonb_build_object('name', d.full_name, 'branch', b.name)
        from public.prospects d join public.profiles x on x.id = d.created_by join public.branches b on b.id = d.branch_id
        where d.duplicate_of = p_id
      ) t
    ), '[]'::jsonb)
  );
end;
$function$


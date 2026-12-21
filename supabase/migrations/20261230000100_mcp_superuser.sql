-- Spec 083 · Superuser MCP. Existing keys keep their read-only scope.
alter table public.mcp_tokens add column scope text not null default 'reader'
  check (scope in ('reader', 'superuser'));
alter table public.mcp_calls add column fn text, add column args jsonb;

create table public.mcp_catalog (
  fn text primary key,
  kind text not null check (kind in ('read', 'write')),
  area text not null,
  summary text not null
);

create table public.mcp_pending (
  id uuid primary key default gen_random_uuid(),
  token_id uuid not null references public.mcp_tokens(id),
  digest text unique not null,
  fn text not null references public.mcp_catalog(fn),
  args jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at timestamptz
);

alter table public.mcp_catalog enable row level security;
alter table public.mcp_pending enable row level security;
revoke all on public.mcp_catalog, public.mcp_pending from public, anon, authenticated, service_role;

insert into public.mcp_catalog(fn, kind, area, summary) values
  ('dashboard_metrics', 'read', 'panel', 'Resume los indicadores de captación y ventas para gerencia.'),
  ('daily_sales_by_channel', 'read', 'panel', 'Desglosa las ventas oficiales por medio para el equipo comercial.'),
  ('daily_sales_overview', 'read', 'panel', 'Compara las ventas y metas diarias de las sucursales a cargo.'),
  ('daily_sales_get', 'read', 'panel', 'Consulta las ventas cargadas por turno de una sucursal.'),
  ('strategy_day', 'read', 'panel', 'Muestra tareas, captaciones y ventas del día por estrategia para gerencia.'),
  ('strategy_report', 'read', 'panel', 'Compara los resultados de las estrategias del equipo comercial.'),
  ('strategy_pending_tasks', 'read', 'panel', 'Lista las tareas sin resolver por estrategia para los responsables.'),
  ('channel_performance', 'read', 'panel', 'Compara el rendimiento de los canales de captación del equipo.'),
  ('data_quality_alerts', 'read', 'panel', 'Detecta faltantes en los registros de las sucursales a cargo.'),
  ('monthly_goals_progress', 'read', 'metas', 'Muestra a gerencia el avance mensual de cada sucursal frente a sus metas.'),
  ('goals_for_day', 'read', 'metas', 'Consulta las metas del día y el avance de la sucursal.'),
  ('daily_goals_config', 'read', 'metas', 'Muestra a los responsables la configuración de metas diarias.'),
  ('list_prospects', 'read', 'clientes', 'Busca clientes de las sucursales a cargo con filtros de captación.'),
  ('get_prospect', 'read', 'clientes', 'Abre la ficha del cliente con sus datos de contacto e historial.'),
  ('staff_options', 'read', 'clientes', 'Lista el personal disponible para filtrar los clientes del equipo.'),
  ('assignee_options', 'read', 'clientes', 'Lista las personas que pueden recibir clientes de la sucursal.'),
  ('phone_available', 'read', 'clientes', 'Comprueba si el equipo puede registrar un teléfono.'),
  ('list_followup_status', 'read', 'seguimiento', 'Lista clientes por estado de seguimiento para los responsables de ventas.'),
  ('recontact_agenda', 'read', 'seguimiento', 'Muestra recontactos y pendientes de cada integrante del equipo.'),
  ('agent_activity', 'read', 'seguimiento', 'Resume las asignaciones y contactos por persona para supervisión.'),
  ('list_agent_assigned', 'read', 'seguimiento', 'Detalla los clientes asignados a una persona y su estado.'),
  ('list_agent_contacts', 'read', 'seguimiento', 'Lista los contactos realizados por una persona del equipo.'),
  ('daily_report', 'read', 'seguimiento', 'Resume las altas y seguimientos del día para los responsables de sucursal.'),
  ('distribution_preview', 'read', 'reparto', 'Anticipa el reparto de clientes entre los integrantes del equipo.'),
  ('distribution_dates_summary', 'read', 'reparto', 'Resume por fecha los clientes disponibles para repartir en la sucursal.'),
  ('transfer_pending', 'read', 'reparto', 'Muestra a los responsables los traspasos pendientes.'),
  ('transfer_preview', 'read', 'reparto', 'Anticipa qué clientes pasarían de una persona a otra.'),
  ('org_list', 'read', 'organizacion', 'Lista las asignaciones del plan comercial de las sucursales a cargo.'),
  ('org_staff', 'read', 'organizacion', 'Consulta el personal disponible para planificar tareas en la sucursal.'),
  ('org_calendar', 'read', 'organizacion', 'Muestra al equipo el calendario de estrategias de calle.'),
  ('org_share_list', 'read', 'organizacion', 'Lista las compartidas del equipo para su verificación por Cobros.'),
  ('org_review_summary', 'read', 'organizacion', 'Resume las revisiones del plan para los responsables de ventas.'),
  ('org_review_thread', 'read', 'organizacion', 'Consulta los comentarios de una revisión entre responsables del plan.'),
  ('org_review_inbox', 'read', 'organizacion', 'Muestra la bandeja de revisiones de planificación del usuario.'),
  ('agenda_day', 'read', 'organizacion', 'Consulta las actividades de la agenda diaria del equipo.'),
  ('referral_assignees', 'read', 'referidos', 'Lista las personas que pueden recibir referidos en la sucursal.'),
  ('referral_phone_check', 'read', 'referidos', 'Comprueba teléfonos de referidos antes de que el equipo los registre.'),
  ('referral_report', 'read', 'referidos', 'Resume los referidos de la sucursal para los responsables de ventas.'),
  ('referral_report_range', 'read', 'referidos', 'Compara referidos por período y sucursal para los responsables de ventas.'),
  ('referrer_followup', 'read', 'referidos', 'Muestra al equipo a qué referidores debe volver a contactar.'),
  ('referrer_history', 'read', 'referidos', 'Consulta el historial de pedidos y cargas de un referidor.'),
  ('freelancer_lookup', 'read', 'referidos', 'Busca freelancers para que el equipo identifique a la persona correcta.'),
  ('freelancer_list', 'read', 'referidos', 'Lista freelancers y su situación por sucursal para los responsables.'),
  ('freelancer_get', 'read', 'referidos', 'Abre la ficha de un freelancer y sus vínculos con sucursales.'),
  ('team_members', 'read', 'equipo', 'Consulta los integrantes del equipo de la sucursal.'),
  ('volunteer_outings', 'read', 'equipo', 'Lista las salidas y resultados de las volanteras del equipo.'),
  ('duty_list', 'read', 'equipo', 'Consulta los turnos programados para los jefes de ventas.'),
  ('duty_today', 'read', 'equipo', 'Identifica al responsable del turno de hoy.'),
  ('permissions_list', 'read', 'equipo', 'Muestra los permisos individuales del personal a cargo.'),
  ('my_branches', 'read', 'equipo', 'Lista los identificadores de las sucursales del usuario.'),
  ('rulebook_current', 'read', 'reglamento', 'Consulta el reglamento vigente para el equipo.'),
  ('rulebook_versions', 'read', 'reglamento', 'Lista las versiones del reglamento para sus responsables.'),
  ('rulebook_version', 'read', 'reglamento', 'Abre una versión del reglamento para revisar sus reglas.'),
  ('submit_capture', 'write', 'clientes', 'Registra una captación de cliente para el equipo de ventas.'),
  ('update_prospect', 'write', 'clientes', 'Corrige los datos de un cliente de las sucursales a cargo.'),
  ('void_prospect', 'write', 'clientes', 'Anula una captación con motivo registrado, solo para Sistemas.'),
  ('assign_prospects', 'write', 'clientes', 'Asigna o reasigna clientes a una persona del equipo.'),
  ('add_followup', 'write', 'clientes', 'Registra el seguimiento de un cliente y actualiza su etapa.'),
  ('set_contact_priority', 'write', 'seguimiento', 'Marca o desmarca clientes prioritarios para el responsable de hoy.'),
  ('set_assigned_hidden', 'write', 'seguimiento', 'Oculta o vuelve a mostrar clientes en la lista de una persona.'),
  ('hide_assigned_contacted', 'write', 'seguimiento', 'Oculta los clientes ya contactados en la lista de una persona.'),
  ('distribute_prospects', 'write', 'reparto', 'Reparte clientes entre las personas seleccionadas del equipo.'),
  ('transfer_clients', 'write', 'reparto', 'Traspasa clientes de un responsable a otro.'),
  ('set_daily_base', 'write', 'metas', 'Fija las metas diarias habituales de una sucursal.'),
  ('set_daily_override', 'write', 'metas', 'Ajusta las metas de una sucursal para una fecha concreta.'),
  ('set_monthly_goal', 'write', 'metas', 'Establece la meta mensual de una sucursal.'),
  ('daily_sales_save', 'write', 'metas', 'Guarda las ventas de un turno de la sucursal.'),
  ('daily_sales_save_full_day', 'write', 'metas', 'Guarda las ventas de la jornada completa de una sucursal.'),
  ('org_save', 'write', 'organizacion', 'Crea o edita una asignación del plan comercial del equipo.'),
  ('org_save_many', 'write', 'organizacion', 'Guarda varias asignaciones del plan comercial del equipo.'),
  ('org_report_result', 'write', 'organizacion', 'Registra el resultado de una tarea asignada al personal.'),
  ('org_add_subchannel', 'write', 'organizacion', 'Agrega un subcanal para planificar las tareas del equipo.'),
  ('org_add_freelancer', 'write', 'organizacion', 'Agrega un freelancer para las asignaciones de la sucursal.'),
  ('org_delete', 'write', 'organizacion', 'Quita una asignación del plan comercial del equipo.'),
  ('org_copy_day_v2', 'write', 'organizacion', 'Copia las asignaciones del equipo a otro día.'),
  ('org_review_sign', 'write', 'organizacion', 'Firma una revisión del plan como responsable.'),
  ('org_review_sign_many', 'write', 'organizacion', 'Firma varias revisiones del plan como responsable.'),
  ('org_review_reply', 'write', 'organizacion', 'Responde a una revisión del plan del equipo.'),
  ('org_verify_shares', 'write', 'organizacion', 'Registra la verificación de compartidas del equipo por Cobros.'),
  ('save_activity', 'write', 'organizacion', 'Crea o edita una actividad en la agenda del equipo.'),
  ('set_activity_result', 'write', 'organizacion', 'Registra el resultado de una actividad de la agenda del equipo.'),
  ('delete_activity', 'write', 'organizacion', 'Quita una actividad de la agenda del equipo.'),
  ('copy_agenda', 'write', 'organizacion', 'Copia las actividades de la agenda del equipo a otra fecha.'),
  ('referral_batch_save', 'write', 'referidos', 'Carga referidos en lote y los asigna al personal de la sucursal.'),
  ('referral_goals_save', 'write', 'referidos', 'Guarda las metas de referidos para la sucursal.'),
  ('referrer_ask_save', 'write', 'referidos', 'Anota el pedido de nuevos contactos a un referidor.'),
  ('referrer_save', 'write', 'referidos', 'Crea o actualiza la ficha de un referidor del equipo.'),
  ('referrer_merge', 'write', 'referidos', 'Une dos fichas del mismo referidor y reúne sus referidos.'),
  ('freelancer_save', 'write', 'referidos', 'Guarda los datos de un freelancer para el equipo comercial.'),
  ('freelancer_branch_add', 'write', 'referidos', 'Vincula a un freelancer con una sucursal.'),
  ('freelancer_branch_remove', 'write', 'referidos', 'Retira a un freelancer de una sucursal.'),
  ('freelancer_branch_reactivate', 'write', 'referidos', 'Reactiva el vínculo de un freelancer con una sucursal.'),
  ('freelancer_block', 'write', 'referidos', 'Bloquea a un freelancer para el equipo comercial.'),
  ('freelancer_unblock', 'write', 'referidos', 'Levanta el bloqueo de un freelancer para el equipo comercial.'),
  ('freelancer_mark_reviewed', 'write', 'referidos', 'Marca como revisado el registro del freelancer para la sucursal.'),
  ('duty_set', 'write', 'equipo', 'Asigna el turno de una fecha a un jefe de ventas.'),
  ('duty_clear', 'write', 'equipo', 'Quita el turno asignado al jefe de ventas en una fecha.'),
  ('permission_set', 'write', 'equipo', 'Activa o desactiva un permiso individual del personal.'),
  ('admin_set_collections', 'write', 'equipo', 'Define las sucursales que puede verificar una persona de Cobros.'),
  ('volunteer_outing_save', 'write', 'equipo', 'Guarda horario, zona y pago de una salida de volantera.'),
  ('volunteer_outing_delete', 'write', 'equipo', 'Elimina una salida registrada para una volantera.'),
  ('rulebook_draft', 'write', 'reglamento', 'Abre un borrador del reglamento para sus responsables.'),
  ('rulebook_rule_save', 'write', 'reglamento', 'Agrega o edita una regla del borrador para el equipo.'),
  ('rulebook_rule_remove', 'write', 'reglamento', 'Quita una regla del borrador del reglamento del equipo.'),
  ('rulebook_publish', 'write', 'reglamento', 'Publica una versión del reglamento para el equipo.'),
  ('rulebook_draft_discard', 'write', 'reglamento', 'Descarta el borrador del reglamento de los responsables.');

create function public.mcp_issue_superuser_token(p_email text, p_digest text, p_label text) returns uuid
language sql security definer set search_path = '' as $$
  insert into public.mcp_tokens(profile_id, digest, label, scope)
  select p.id, p_digest, p_label, 'superuser'
  from public.profiles p join auth.users u on u.id = p.id
  where lower(u.email) = lower(p_email) and p.active and p.role in ('general_manager', 'admin')
  returning id
$$;

create function public.mcp_superuser_owner(p_digest text) returns uuid
language sql security definer set search_path = '' as $$
  update public.mcp_tokens t set last_used_at = now()
  from public.profiles p
  where t.digest = p_digest and t.scope = 'superuser' and t.revoked_at is null and p.id = t.profile_id
    and p.active and p.role in ('general_manager', 'admin')
  returning t.profile_id
$$;

create function public.mcp_catalog_list(p_area text default null, p_search text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', c.fn, 'kind', c.kind, 'area', c.area, 'summary', c.summary,
    'params', (select coalesce(jsonb_agg(jsonb_build_object(
      'name', p.proargnames[i], 'type', format_type(p.proargtypes[i - 1], null),
      'has_default', i > p.pronargs - p.pronargdefaults
    ) order by i), '[]') from generate_series(1, p.pronargs) i)
  ) order by c.area, c.fn, p.pronargs, p.oid), '[]')
  from public.mcp_catalog c
  join pg_proc p on p.pronamespace = 'public'::regnamespace and p.proname = c.fn and p.prokind = 'f'
  where (p_area is null or c.area = p_area)
    and (p_search is null or c.fn ilike '%' || p_search || '%' or c.summary ilike '%' || p_search || '%')
$$;

create function public.mcp_call(p_actor uuid, p_fn text, p_args jsonb, p_kind text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  kind_found text;
  keys_given text[];
  bad_key text;
  signature pg_proc%rowtype;
  param text;
  type_name text;
  expression text;
  arguments text[] := '{}';
  result jsonb;
begin
  select kind into kind_found from public.mcp_catalog where fn = p_fn;
  if kind_found = 'write' and p_kind = 'read' then raise exception 'use_prepare'; end if;
  if not found or kind_found is distinct from p_kind then raise exception 'not_enabled'; end if;
  if jsonb_typeof(p_args) is distinct from 'object' then raise exception 'invalid_input'; end if;

  keys_given := array(select jsonb_object_keys(p_args));
  begin
    select p.* into strict signature from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.proname = p_fn and p.prokind = 'f'
      and keys_given <@ coalesce(p.proargnames[1:p.pronargs], '{}'::text[]);
  exception
    when too_many_rows then raise exception 'ambiguous_call';
    when no_data_found then
      select k into bad_key from unnest(keys_given) k
      where not exists (
        select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = p_fn
          and p.prokind = 'f' and k = any(p.proargnames[1:p.pronargs])
      ) limit 1;
      if found then raise exception 'unknown_param:%', bad_key; end if;
      raise exception 'not_enabled';
  end;

  -- proargnames starts at 1, the oidvector proargtypes starts at 0.
  for i in 1..signature.pronargs loop
    param := signature.proargnames[i];
    if not (p_args ? param) then
      if i <= signature.pronargs - signature.pronargdefaults then raise exception 'invalid_input'; end if;
      continue;
    end if;
    type_name := format_type(signature.proargtypes[i - 1], null);
    if type_name = 'jsonb' then
      expression := format('($1 -> %L)', param);
    elsif right(type_name, 2) = '[]' then
      expression := format('array(select jsonb_array_elements_text($1 -> %L))::%s', param, type_name);
    else
      expression := format('(($1 -> %L) #>> ''{}'')::%s', param, type_name);
    end if;
    arguments := array_append(arguments, format('%I => %s', param, expression));
  end loop;

  perform public.mcp_as(p_actor);
  if signature.prorettype = 'void'::regtype then
    execute format('select public.%I(%s)', p_fn, array_to_string(arguments, ', ')) using p_args;
    return null;
  end if;
  execute format('select to_jsonb(public.%I(%s))', p_fn, array_to_string(arguments, ', '))
    into result using p_args;
  return result;
end;
$$;

create function public.mcp_read(p_actor uuid, p_fn text, p_args jsonb) returns jsonb
language sql security definer set search_path = '' as $$
  select public.mcp_call(p_actor, p_fn, p_args, 'read')
$$;

create function public.mcp_prepare(p_token uuid, p_actor uuid, p_fn text, p_args jsonb, p_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  preview jsonb;
  expiry timestamptz;
begin
  if not exists (select 1 from public.mcp_tokens where id = p_token and profile_id = p_actor
                 and scope = 'superuser' and revoked_at is null) then
    raise exception 'forbidden';
  end if;
  -- Only catch the deliberate rollback. Business errors propagate unchanged.
  begin
    preview := public.mcp_call(p_actor, p_fn, p_args, 'write');
    raise sqlstate 'MCP83' using message = 'rollback_preview';
  exception when sqlstate 'MCP83' then
    null;
  end;
  insert into public.mcp_pending(token_id, digest, fn, args) values (p_token, p_digest, p_fn, p_args)
    returning expires_at into expiry;
  return jsonb_build_object('preview', preview, 'expires_at',
    to_char(expiry at time zone 'America/La_Paz', 'YYYY-MM-DD"T"HH24:MI:SS.US') || '-04:00');
end;
$$;

create function public.mcp_confirm(p_token uuid, p_actor uuid, p_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pending public.mcp_pending%rowtype;
  response jsonb;
  succeeded boolean := false;
begin
  -- Claim the code atomically, outside the block that can roll back.
  update public.mcp_pending set used_at = now()
  where token_id = p_token and digest = p_digest and used_at is null and expires_at > now()
    and exists (select 1 from public.mcp_tokens where id = p_token and profile_id = p_actor
                and scope = 'superuser' and revoked_at is null)
  returning * into pending;
  if not found then raise exception 'invalid_code'; end if;

  begin
    response := jsonb_build_object('ok', true, 'result', public.mcp_call(p_actor, pending.fn, pending.args, 'write'));
    succeeded := true;
  exception when others then
    response := jsonb_build_object('ok', false, 'error', sqlerrm);
  end;
  insert into public.mcp_calls(token_id, tool, fn, args, ok)
    values (p_token, 'confirm', pending.fn, pending.args, succeeded);
  return response;
end;
$$;

create function public.mcp_log_superuser_call(p_token uuid, p_tool text, p_fn text, p_ok boolean) returns void
language sql security definer set search_path = '' as $$
  insert into public.mcp_calls(token_id, tool, fn, ok) values (p_token, p_tool, p_fn, p_ok)
$$;

revoke all on function public.mcp_call(uuid,text,jsonb,text) from public, anon, authenticated, service_role;

revoke all on function
  public.mcp_issue_superuser_token(text,text,text), public.mcp_superuser_owner(text),
  public.mcp_catalog_list(text,text), public.mcp_read(uuid,text,jsonb),
  public.mcp_prepare(uuid,uuid,text,jsonb,text), public.mcp_confirm(uuid,uuid,text),
  public.mcp_log_superuser_call(uuid,text,text,boolean)
from public, anon, authenticated;

grant execute on function
  public.mcp_issue_superuser_token(text,text,text), public.mcp_superuser_owner(text),
  public.mcp_catalog_list(text,text), public.mcp_read(uuid,text,jsonb),
  public.mcp_prepare(uuid,uuid,text,jsonb,text), public.mcp_confirm(uuid,uuid,text),
  public.mcp_log_superuser_call(uuid,text,text,boolean)
to service_role;

do $$
declare
  missing text;
begin
  select string_agg(c.fn, ', ' order by c.fn) into missing from public.mcp_catalog c
  where not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                    and p.proname = c.fn and p.prokind = 'f');
  if missing is not null then raise exception 'Missing public functions: %', missing; end if;
end;
$$;

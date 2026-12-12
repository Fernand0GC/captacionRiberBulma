-- Spec 066: llamadas por turno en Actividad usando public.shift_for y settings.shift_cutoff.
-- Deshacer: aplicar los tres parches con p_old/p_new invertidos (sin la guarda calls_morning).
-- Solo agrega conteos; conserva permisos, alcance, período, security definer y search_path.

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

do $patch$
begin
  if position('calls_morning' in pg_get_functiondef('public.agent_activity(jsonb)'::regprocedure)) > 0 then
    raise notice 'agent_activity ya tiene llamadas por turno: no se cambia';
    return;
  end if;

  perform pg_temp.patch_function('public.agent_activity(jsonb)',
    $old$select fu.id, fu.actor_id, fu.prospect_id, p.branch_id, fu.method, fu.result, fu.effective,$old$,
    $new$select fu.id, fu.actor_id, fu.prospect_id, p.branch_id, fu.method, fu.result, fu.effective, fu.contacted_at,$new$);

  perform pg_temp.patch_function('public.agent_activity(jsonb)',
    $old$  agg as (
    select pr.id as actor_id, pr.full_name, pr.role, pr.active,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call')) as calls,$old$,
    $new$  agg as (
    select pr.id as actor_id, pr.full_name, pr.role, pr.active,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call')) as calls,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call') and public.shift_for(c.contacted_at) = 'morning') as calls_morning,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call') and public.shift_for(c.contacted_at) = 'afternoon') as calls_afternoon,$new$);

  perform pg_temp.patch_function('public.agent_activity(jsonb)',
    $old$  br as (
    select b.id as branch_id, b.name,
           (select count(*) from public.profiles pr
             where pr.active and pr.role in ('field_assistant', 'field_supervisor', 'branch_manager') and pr.branch_id = b.id) as staff,
           count(distinct c.actor_id) as actors,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call')) as calls,$old$,
    $new$  br as (
    select b.id as branch_id, b.name,
           (select count(*) from public.profiles pr
             where pr.active and pr.role in ('field_assistant', 'field_supervisor', 'branch_manager') and pr.branch_id = b.id) as staff,
           count(distinct c.actor_id) as actors,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call')) as calls,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call') and public.shift_for(c.contacted_at) = 'morning') as calls_morning,
           count(c.id) filter (where c.method in ('call', 'whatsapp_call') and public.shift_for(c.contacted_at) = 'afternoon') as calls_afternoon,$new$);
end;
$patch$;

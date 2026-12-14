-- Spec 068. Los Sin interés salen de «Todos» y se ocultan automáticamente en Clientes asignados.
-- No se borra ni modifica ninguna ficha, contacto, historial ni marca manual; las métricas no cambian.
-- El ocultado masivo no crea marcas para lost, para que reaparezcan al reabrirse.
-- Para deshacer: aplicar estos cuatro parches en sentido inverso (intercambiar old/new),
-- o restaurar las tres definiciones de specs/068-ocultar-sin-interes/codex/vigente-*.sql.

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

select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
$old$    select * from filtered s where v_stages is null or s.stage = any (v_stages)$old$,
$new$    select * from filtered s where (v_tab is null and s.stage <> 'lost') or s.stage = any (v_stages)$new$);

select pg_temp.patch_function('public.list_followup_status(jsonb, integer, integer)',
$old$            'todos', count(*)) from filtered)$old$,
$new$            'todos', count(*) filter (where stage <> 'lost')) from filtered)$new$);

select pg_temp.patch_function('public.list_agent_assigned(jsonb)',
$old$           exists (select 1 from public.assigned_hidden h
                   where h.prospect_id = a.prospect_id and h.agent_id = v_actor) as hidden,$old$,
$new$           (p.stage = 'lost') as auto_hidden,
           (p.stage = 'lost' or exists (select 1 from public.assigned_hidden h
                   where h.prospect_id = a.prospect_id and h.agent_id = v_actor)) as hidden,$new$);

select pg_temp.patch_function('public.hide_assigned_contacted(jsonb)',
$old$    where ae.to_user = v_actor and p.status = 'active'$old$,
$new$    where ae.to_user = v_actor and p.status = 'active' and p.stage <> 'lost'$new$);

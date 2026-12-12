-- Spec 069: clientes por turno en Actividad. agent_activity suma clients_morning y clients_afternoon (public.shift_for).
-- Deshacer: aplicar el parche con p_old/p_new invertidos (sin la guarda clients_morning).
-- Solo agrega conteos; conserva permisos, alcance, período, security definer y search_path.

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
  occurrences integer;
begin
  occurrences := (length(d) - length(replace(d, p_old, ''))) / length(p_old);
  if occurrences <> 2 then
    raise exception 'patch_function: se esperaban 2 coincidencias en %, se encontraron %: %', p_sig, occurrences, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

do $patch$
begin
  if position('clients_morning' in pg_get_functiondef('public.agent_activity(jsonb)'::regprocedure)) > 0 then
    raise notice 'agent_activity ya tiene clientes por turno: no se cambia';
    return;
  end if;

  perform pg_temp.patch_function('public.agent_activity(jsonb)',
    $old$count(distinct c.prospect_id) as clients,$old$,
    $new$count(distinct c.prospect_id) as clients,
           count(distinct c.prospect_id) filter (where public.shift_for(c.contacted_at) = 'morning') as clients_morning,
           count(distinct c.prospect_id) filter (where public.shift_for(c.contacted_at) = 'afternoon') as clients_afternoon,$new$);
end;
$patch$;

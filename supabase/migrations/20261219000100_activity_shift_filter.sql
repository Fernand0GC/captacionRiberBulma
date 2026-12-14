-- Spec 070: filtro de turno en Actividad y su detalle. Asignados e historia de recontacto no cambian.
-- Deshacer: invertir p_old/p_new de los tres parches para ambas funciones, sin la guarda v_shift.
-- Conserva permisos, security definer, search_path y los campos de desglose de 066/069.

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
declare
  sig text;
begin
  foreach sig in array array['public.agent_activity(jsonb)', 'public.list_agent_contacts(jsonb, integer, integer)'] loop
    if position('v_shift' in pg_get_functiondef(sig::regprocedure)) > 0 then
      raise notice '% ya tiene filtro de turno: no se cambia', sig;
      continue;
    end if;

    perform pg_temp.patch_function(sig,
      $old$  v_to date;$old$,
      $new$  v_to date;
  v_shift public.shift;$new$);

    -- Validar como texto antes del cast al enum y después de la guarda de permisos (065).
    perform pg_temp.patch_function(sig,
      $old$  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);$old$,
      $new$  v_branch := public.scoped_branch(nullif(f ->> 'branch_id', '')::smallint);
  if nullif(f ->> 'shift', '') is not null and f ->> 'shift' not in ('morning', 'afternoon') then
    raise exception 'invalid_input' using detail = 'shift';
  end if;
  v_shift := nullif(f ->> 'shift', '')::public.shift;$new$);

    -- Ancla única en contacts. asg usa ae.created_at; recontact consulta toda la historia con f0.
    perform pg_temp.patch_function(sig,
      $old$      and fu.contacted_at < ((v_to + 1)::timestamp at time zone tz)$old$,
      $new$      and fu.contacted_at < ((v_to + 1)::timestamp at time zone tz)
      and (v_shift is null or public.shift_for(fu.contacted_at) = v_shift)$new$);
  end loop;
end;
$patch$;

-- Tarea 054: valida la hora de inicio según el turno, después de permisos y horario.
-- Deshacer: quitar la línea agregada usando patch_function con p_old/p_new invertidos;
-- luego drop function public.org_shift_fits(public.shift, time).
-- No cambia datos históricos ni org_copy_day_v2.
create or replace function public.org_shift_fits(p_shift public.shift, p_start time) returns boolean
language sql immutable set search_path = '' as $$
  select p_start is null or case p_shift
    when 'morning' then p_start >= time '05:00' and p_start < time '18:00'
    when 'afternoon' then p_start >= time '12:00'
    else false
  end
$$;
revoke execute on function public.org_shift_fits(public.shift, time) from public, anon, authenticated;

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


do $patch$
declare
  anchor text := $old$  if v_start is null or v_end is null or v_end <= v_start then
    raise exception 'invalid_input' using detail = 'time';
  end if;$old$;
  addition text := $new$
  if not public.org_shift_fits(v_shift, v_start) then raise exception 'shift_time'; end if;$new$;
begin
  if position(addition in pg_get_functiondef('public.org_upsert(jsonb, uuid)'::regprocedure)) = 0 then
    perform pg_temp.patch_function('public.org_upsert(jsonb, uuid)', anchor, anchor || addition);
  end if;
end;
$patch$;

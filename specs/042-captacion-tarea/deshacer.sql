-- Deshacer la spec 042: revertir los parches y retirar sus objetos en una sola transacción.

begin;

create or replace function pg_temp.patch_function(p_sig text, p_old text, p_new text) returns void
language plpgsql as $$
declare
  d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_new in d) > 0 and (length(p_new) > length(p_old) or position(p_old in d) = 0) then
    return;
  end if;
  if position(p_old in d) = 0 then
    raise exception 'patch_function: no se encontró el texto en %: %', p_sig, p_old;
  end if;
  execute replace(d, p_old, p_new);
end;
$$;

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$v_dup, v_late, v_uid, v_referrer, v_task$old$,
$new$v_dup, v_late, v_uid, v_referrer$new$);

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$late_after_deactivation, updated_by, referrer_id, assignment_id$old$,
$new$late_after_deactivation, updated_by, referrer_id$new$);

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  -- Spec 042: «Ninguna de estas» tiene prioridad sobre la tarea y la inferencia.
  declare
    v_no_task boolean;
  begin
    begin
      v_no_task := coalesce((p ->> 'no_task')::boolean, false);
    exception when others then
      v_no_task := false;
    end;
    if v_no_task then
      v_task := null;
    else
      begin
        v_task := nullif(p ->> 'assignment_id', '')::uuid;
      exception when others then
        v_task := null;
      end;
      v_task := public._capture_task(v_uid, v_branch, v_client, nullif(p ->> 'channel_id', '')::smallint, v_task);
    end if;
  end;

  v_norm := public.normalize_phone(v_phone);$old$,
$new$  v_norm := public.normalize_phone(v_phone);$new$);

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  v_branch smallint;
  v_task uuid;$old$,
$new$  v_branch smallint;$new$);

drop function public.data_quality_alerts(date, date, smallint);
drop function public.my_tasks_today();
drop function public._capture_task(uuid, smallint, timestamptz, smallint, uuid);
drop function public.capture_task_since();
drop table public.channel_org_map;
alter table public.prospects drop column assignment_id; -- también elimina el índice parcial

commit;

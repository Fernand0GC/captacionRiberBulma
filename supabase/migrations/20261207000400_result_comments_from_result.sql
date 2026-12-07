-- Tarea 052: lo escrito desde «Resultado» es comentario del resultado (arreglo de datos).
create table if not exists public.org_notes_backup_052 (
  assignment_id uuid,
  notes text,
  result_notes text,
  result_notes_by uuid,
  backed_at timestamptz default now()
);
alter table public.org_notes_backup_052 enable row level security;
revoke all on public.org_notes_backup_052 from public, anon, authenticated;

create or replace function public._org_result_comments_052() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_row record;
  v_moved integer := 0;
  v_restored integer := 0;
begin
  -- El bloqueo dura hasta el fin de la transacción; la auditoría permanece activa.
  -- Si falla el arreglo, la transacción revierte también la desactivación.
  alter table public.org_assignments disable trigger org_assignments_review_version;
  for v_row in
    select a.id, a.notes, a.result_notes, a.result_notes_by, last_change.actor_id,
      case when indication.id is not null then indication.new ->> 'notes'
        else first_change.old ->> 'notes' end as indication
    from public.org_assignments a
    left join lateral (
      select h.id, h.actor_id,
        h.old ? 'notes' and h.new ?| array['result','share_result','done','result_at','result_by'] as from_result
      from public.audit_log h
      where h.table_name = 'org_assignments' and h.row_id = a.id and h.old ? 'notes'
      order by h.at desc, h.id desc limit 1
    ) last_change on true
    left join lateral (
      select h.id, h.new from public.audit_log h
      where h.table_name = 'org_assignments' and h.row_id = a.id and h.old ? 'notes'
        and not (h.old ? 'notes' and h.new ?| array['result','share_result','done','result_at','result_by'])
      order by h.at desc, h.id desc limit 1
    ) indication on true
    left join lateral (
      select h.old from public.audit_log h
      where h.table_name = 'org_assignments' and h.row_id = a.id and h.old ? 'notes'
      order by h.at, h.id limit 1
    ) first_change on true
    where a.notes is not null and a.result_notes is null and last_change.from_result
  loop
    insert into public.org_notes_backup_052 (assignment_id, notes, result_notes, result_notes_by)
    values (v_row.id, v_row.notes, v_row.result_notes, v_row.result_notes_by);
    update public.org_assignments
    set notes = v_row.indication, result_notes = v_row.notes, result_notes_by = v_row.actor_id
    where id = v_row.id;
    v_moved := v_moved + 1;
    if v_row.indication is not null then v_restored := v_restored + 1; end if;
  end loop;
  alter table public.org_assignments enable trigger org_assignments_review_version;
  return jsonb_build_object('moved', v_moved, 'restored', v_restored);
end;
$$;
revoke all on function public._org_result_comments_052() from public, anon, authenticated;

select public._org_result_comments_052();

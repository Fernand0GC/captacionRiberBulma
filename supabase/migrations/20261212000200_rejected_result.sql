-- Reversión: quitar los tres checks y la columna followups.reject_reason, y volver a
-- parchar add_followup y get_prospect para retirar la validación, la rama y las referencias
-- a reject_reason. El valor rejected del enum queda sin uso; conservar el historial de cierres.

insert into public.lost_reasons (name) values
  ('Rechazado: cliente moroso'), ('Rechazado: otro')
on conflict (name) do nothing;

alter table public.followups
  add column reject_reason text,
  add constraint followups_reject_reason check (reject_reason in ('debtor', 'other')),
  add constraint followups_rejected check (result <> 'rejected' or reject_reason is not null),
  add constraint followups_reject_note check (reject_reason is distinct from 'other' or nullif(btrim(note), '') is not null);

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

select pg_temp.patch_function('public.add_followup(jsonb)',
$old$  v_reason text;$old$,
$new$  v_reason text;
  v_reject_reason text := p ->> 'reject_reason';$new$);

select pg_temp.patch_function('public.add_followup(jsonb)',
$old$  v_attempts := 0;  -- todo contacto efectivo reinicia los intentos$old$,
$new$  if v_result = 'rejected' then
    if v_reject_reason is null or v_reject_reason not in ('debtor', 'other') then
      raise exception 'invalid_input' using detail = 'reject_reason';
    end if;
    if v_reject_reason = 'other' and v_note is null then
      raise exception 'invalid_input' using detail = 'note';
    end if;
  else
    v_reject_reason := null;
  end if;

  v_attempts := 0;  -- todo contacto efectivo reinicia los intentos$new$);

select pg_temp.patch_function('public.add_followup(jsonb)',
$old$    when 'wrong_number' then v_target := 'lost'; v_reason := 'Número equivocado';$old$,
$new$    when 'wrong_number' then v_target := 'lost'; v_reason := 'Número equivocado';
    when 'rejected' then
      v_target := 'lost';
      v_reason := case v_reject_reason when 'debtor' then 'Rechazado: cliente moroso' else 'Rechazado: otro' end;$new$);

select pg_temp.patch_function('public.add_followup(jsonb)',
$old$  insert into public.followups (id, prospect_id, result, method, effective, note, visit_at, callback_at, actor_id)
  values (v_id, v_pr.id, v_result, v_method, v_result <> 'no_answer', v_note,$old$,
$new$  insert into public.followups (id, prospect_id, result, method, effective, note, reject_reason, visit_at, callback_at, actor_id)
  values (v_id, v_pr.id, v_result, v_method, v_result <> 'no_answer', v_note, v_reject_reason,$new$);

select pg_temp.patch_function('public.get_prospect(uuid)',
$old$jsonb_build_object('result', fu.result, 'method', fu.method, 'note', fu.note,$old$,
$new$jsonb_build_object('result', fu.result, 'reject_reason', fu.reject_reason, 'method', fu.method, 'note', fu.note,$new$);

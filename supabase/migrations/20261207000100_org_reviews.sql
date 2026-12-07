-- Spec 049: historial de vistos, observaciones y respuestas.
-- Modelo: Seguimiento, tarea_revision (20261125040939_revision_en_tareas.sql).
alter table public.org_assignments add column if not exists review_version integer not null default 0;

create or replace function public.org_review_version() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- La auditoría existente es AFTER UPDATE; updated_at lo escriben las RPC.
  -- Solo estas columnas invalidan la revisión, independientemente de otros metadatos.
  new.review_version := old.review_version;
  if row(new.work_date, new.shift, new.start_time, new.end_time, new.profile_id,
    new.strategy_id, new.channel_id, new.subchannel_id, new.place, new.goal, new.share_goal,
    new.result, new.share_result, new.done, new.notes, new.flyer_ids, new.freelancer_ids)
    is distinct from row(old.work_date, old.shift, old.start_time, old.end_time, old.profile_id,
    old.strategy_id, old.channel_id, old.subchannel_id, old.place, old.goal, old.share_goal,
    old.result, old.share_result, old.done, old.notes, old.flyer_ids, old.freelancer_ids) then
    new.review_version := old.review_version + 1;
  end if;
  return new;
end;
$$;
revoke all on function public.org_review_version() from public, anon, authenticated;
drop trigger if exists org_assignments_review_version on public.org_assignments;
create trigger org_assignments_review_version before update on public.org_assignments
for each row execute function public.org_review_version();

create table if not exists public.org_assignment_reviews (
  id uuid primary key,
  assignment_id uuid not null references public.org_assignments(id) on delete cascade,
  kind text not null check (kind in ('seen', 'observation', 'reply')),
  author_id uuid not null references public.profiles(id),
  author_name text not null,
  created_at timestamptz not null default clock_timestamp(),
  version integer not null,
  text text,
  reply_to uuid references public.org_assignment_reviews(id),
  check ((kind = 'seen' and text is null) or
    (kind in ('observation', 'reply') and text is not null and length(btrim(text)) > 0 and length(text) <= 300)),
  check ((kind = 'reply' and reply_to is not null) or (kind <> 'reply' and reply_to is null))
);
create index if not exists org_reviews_assignment_time on public.org_assignment_reviews(assignment_id, created_at);
create index if not exists org_reviews_author_time on public.org_assignment_reviews(author_id, created_at);
alter table public.org_assignment_reviews enable row level security;
revoke all on public.org_assignment_reviews from public, anon, authenticated;

create or replace function public.org_review_sign(
  p_id uuid, p_version integer, p_request uuid, p_text text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_a public.org_assignments%rowtype;
  v_existing public.org_assignment_reviews%rowtype;
  v_id uuid;
  v_text text := nullif(btrim(p_text), '');
begin
  select * into v_a from public.org_assignments where id = p_id for update;
  if not found then raise exception 'not_found'; end if;
  if not public.app_is_active() or not public.manages_org(v_a.branch_id) or v_a.profile_id = auth.uid() then
    raise exception 'forbidden';
  end if;
  select * into v_existing from public.org_assignment_reviews where id = p_request;
  if found then
    if v_existing.author_id <> auth.uid() or v_existing.assignment_id <> p_id
      or v_existing.kind = 'reply' then raise exception 'forbidden'; end if;
    return v_existing.id;
  end if;
  if p_version is distinct from v_a.review_version then raise exception 'review_changed'; end if;
  if length(v_text) > 300 then raise exception 'invalid_input' using detail = 'text'; end if;
  if p_request is null then raise exception 'invalid_input' using detail = 'request'; end if;
  if v_text is null then
    select id into v_id from public.org_assignment_reviews
    where assignment_id = p_id and author_id = auth.uid() and kind in ('seen', 'observation')
      and version = v_a.review_version order by created_at desc, id limit 1;
    if found then return v_id; end if;
  end if;
  insert into public.org_assignment_reviews(id, assignment_id, kind, author_id, author_name, version, text)
  values (p_request, p_id, case when v_text is null then 'seen' else 'observation' end,
    auth.uid(), (select full_name from public.profiles where id = auth.uid()), v_a.review_version, v_text);
  return p_request;
end;
$$;

create or replace function public.org_review_sign_many(p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_item record;
  v_count integer := 0;
  v_request uuid;
  v_id uuid;
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid_input' using detail = 'items';
  end if;
  if jsonb_array_length(p_items) > 50 then raise exception 'invalid_input' using detail = 'items'; end if;
  -- Validar antes de convertir; orden estable de bloqueos para grupos concurrentes.
  if exists (select 1 from jsonb_array_elements(p_items) e
    where jsonb_typeof(e) <> 'object' or e ->> 'id' is null or e ->> 'version' is null
      or jsonb_typeof(e -> 'version') <> 'number' or (e ->> 'version') !~ '^-?[0-9]+$') then
    raise exception 'invalid_input' using detail = 'items';
  end if;
  for v_item in select (e ->> 'id')::uuid as id, (e ->> 'version')::integer as version
    from jsonb_array_elements(p_items) e order by (e ->> 'id')::uuid
  loop
    v_request := gen_random_uuid();
    v_id := public.org_review_sign(v_item.id, v_item.version, v_request);
    if v_id = v_request then v_count := v_count + 1; end if;
  end loop;
  return v_count;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid_input' using detail = 'items';
end;
$$;

create or replace function public.org_review_reply(p_reply_to uuid, p_request uuid, p_text text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_parent public.org_assignment_reviews%rowtype;
  v_a public.org_assignments%rowtype;
  v_existing public.org_assignment_reviews%rowtype;
  v_text text := nullif(btrim(p_text), '');
begin
  select * into v_parent from public.org_assignment_reviews where id = p_reply_to;
  if not found then raise exception 'not_found'; end if;
  if v_parent.kind <> 'observation' then raise exception 'invalid_input' using detail = 'reply_to'; end if;
  select * into v_a from public.org_assignments where id = v_parent.assignment_id for update;
  if not found then raise exception 'not_found'; end if;
  if not public.app_is_active() or v_a.profile_id <> auth.uid() then raise exception 'forbidden'; end if;
  select * into v_existing from public.org_assignment_reviews where id = p_request;
  if found then
    if v_existing.author_id <> auth.uid() or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'forbidden';
    end if;
    return v_existing.id;
  end if;
  if v_text is null or length(v_text) > 300 then raise exception 'invalid_input' using detail = 'text'; end if;
  if p_request is null then raise exception 'invalid_input' using detail = 'request'; end if;
  insert into public.org_assignment_reviews(id, assignment_id, kind, author_id, author_name, version, text, reply_to)
  values (p_request, v_a.id, 'reply', auth.uid(), (select full_name from public.profiles where id = auth.uid()),
    v_a.review_version, v_text, p_reply_to);
  return p_request;
end;
$$;

create or replace function public.org_review_summary(p_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if cardinality(p_ids) > 1000 then raise exception 'invalid_input' using detail = 'ids'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', a.id, 'version', a.review_version,
    'observations', (select count(*) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind = 'observation'),
    'signers', (select count(distinct r.author_id) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind in ('seen', 'observation')),
    'my_version', (select max(r.version) from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.author_id = auth.uid() and r.kind in ('seen', 'observation')),
    'can_sign', public.manages_org(a.branch_id) and a.profile_id <> auth.uid(),
    'can_reply', a.profile_id = auth.uid() and exists (select 1 from public.org_assignment_reviews r
      where r.assignment_id = a.id and r.kind = 'observation')
  ) order by a.id) from public.org_assignments a
  where a.id = any(p_ids) and public.app_is_active()
    and (a.profile_id = auth.uid() or public.manages_org(a.branch_id))), '[]'::jsonb);
end;
$$;

create or replace function public.org_review_thread(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_a public.org_assignments%rowtype;
begin
  select * into v_a from public.org_assignments where id = p_id;
  if not found then raise exception 'not_found'; end if;
  if not public.app_is_active() or not (v_a.profile_id = auth.uid() or public.manages_org(v_a.branch_id)) then
    raise exception 'forbidden';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'author_id', r.author_id, 'author_name', r.author_name,
    'created_at', r.created_at, 'version', r.version, 'text', r.text, 'reply_to', r.reply_to
  ) order by r.created_at, r.id) from public.org_assignment_reviews r where r.assignment_id = p_id), '[]'::jsonb);
end;
$$;

create or replace function public.org_review_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.app_is_active() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc, x.id) from (
    select r.id, r.kind, r.assignment_id, a.work_date, b.name as branch,
      coalesce(s.name, c.name) as activity, r.author_name, r.text, r.created_at
    from public.org_assignment_reviews r
    join public.org_assignments a on a.id = r.assignment_id
    join public.branches b on b.id = a.branch_id
    join public.org_channels c on c.id = a.channel_id
    left join public.org_subchannels s on s.id = a.subchannel_id
    left join public.org_assignment_reviews parent on parent.id = r.reply_to
    where r.created_at >= now() - interval '7 days' and r.author_id <> auth.uid()
      and (a.profile_id = auth.uid() or public.manages_org(a.branch_id))
      and ((r.kind = 'observation' and a.profile_id = auth.uid())
        or (r.kind = 'reply' and parent.author_id = auth.uid()))
    order by r.created_at desc, r.id limit 50
  ) x), '[]'::jsonb);
end;
$$;

revoke all on function public.org_review_sign(uuid, integer, uuid, text) from public, anon;
revoke all on function public.org_review_sign_many(jsonb) from public, anon;
revoke all on function public.org_review_reply(uuid, uuid, text) from public, anon;
revoke all on function public.org_review_summary(uuid[]) from public, anon;
revoke all on function public.org_review_thread(uuid) from public, anon;
revoke all on function public.org_review_inbox() from public, anon;
grant execute on function public.org_review_sign(uuid, integer, uuid, text) to authenticated;
grant execute on function public.org_review_sign_many(jsonb) to authenticated;
grant execute on function public.org_review_reply(uuid, uuid, text) to authenticated;
grant execute on function public.org_review_summary(uuid[]) to authenticated;
grant execute on function public.org_review_thread(uuid) to authenticated;
grant execute on function public.org_review_inbox() to authenticated;

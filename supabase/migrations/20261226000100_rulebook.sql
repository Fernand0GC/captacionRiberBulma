-- Spec 078: management rulebook, accessible only through RPC.
create table public.rulebook_versions (
 id uuid primary key default gen_random_uuid(),
 number integer not null unique check (number > 0),
 status text not null check (status in ('draft','published')),
 effective_from date,
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 published_by uuid references public.profiles(id),
 published_at timestamptz,
 check ((status = 'draft' and effective_from is null and published_by is null and published_at is null)
   or (status = 'published' and effective_from is not null and published_by is not null and published_at is not null))
);
create unique index rulebook_one_draft on public.rulebook_versions(status) where status = 'draft';
create unique index rulebook_published_date on public.rulebook_versions(effective_from) where status = 'published';
alter table public.rulebook_versions enable row level security;
revoke all on public.rulebook_versions from anon, authenticated;

create table public.rulebook_rules (
 id uuid primary key default gen_random_uuid(),
 version_id uuid not null references public.rulebook_versions(id) on delete cascade,
 rule_key uuid not null,
 group_key text not null check (group_key in ('capture','followup','planning','results','goals','team','general')),
 title text not null check (char_length(title) between 3 and 120),
 body text not null check (char_length(body) between 5 and 4000),
 position integer not null check (position > 0),
 updated_by uuid not null references public.profiles(id),
 updated_at timestamptz not null default now(),
 unique (version_id, rule_key)
);
create index rulebook_rules_order on public.rulebook_rules(version_id, group_key, position);
alter table public.rulebook_rules enable row level security;
revoke all on public.rulebook_rules from anon, authenticated;
create trigger rulebook_rules_audit after update on public.rulebook_rules
 for each row execute function public.audit_row();

create function public.rulebook_can() returns boolean
language sql stable security definer set search_path = '' as $$
 select coalesce(public.app_is_active() and public.app_role() in ('general_manager', 'admin'), false)
$$;

create function public.rulebook_current(p_on date default (now() at time zone 'America/La_Paz')::date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.rulebook_versions%rowtype;
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 select * into v from public.rulebook_versions
  where status = 'published' and effective_from <= p_on order by effective_from desc limit 1;
 return jsonb_build_object(
  'version', (select jsonb_build_object('id', v.id, 'number', v.number,
   'effective_from', v.effective_from, 'published_at', v.published_at,
   'published_by_name', p.full_name) from public.profiles p where p.id = v.published_by),
  'rules', coalesce((select jsonb_agg(jsonb_build_object('rule_key', r.rule_key,
   'group_key', r.group_key, 'title', r.title, 'body', r.body, 'position', r.position)
   order by r.position, r.id) from public.rulebook_rules r where r.version_id = v.id), '[]'::jsonb),
  'scheduled', (select jsonb_build_object('id', s.id, 'number', s.number,
   'effective_from', s.effective_from) from public.rulebook_versions s
   where s.status = 'published' and s.effective_from > p_on order by s.effective_from limit 1),
  'draft', (select jsonb_build_object('id', d.id, 'number', d.number)
   from public.rulebook_versions d where d.status = 'draft'),
  'system', jsonb_build_object('shift_cutoff', coalesce((select left(s.value #>> '{}', 5)
   from public.settings s where s.key = 'shift_cutoff'), '13:00')));
end $$;

create function public.rulebook_versions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 return jsonb_build_object(
  'versions', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'number', v.number,
   'status', v.status, 'effective_from', v.effective_from, 'published_at', v.published_at,
   'published_by_name', p.full_name, 'rules_count',
   (select count(*) from public.rulebook_rules r where r.version_id = v.id))
   order by v.number desc) from public.rulebook_versions v
   left join public.profiles p on p.id = v.published_by where v.status = 'published'), '[]'::jsonb),
  'draft', (select jsonb_build_object('id', d.id, 'number', d.number)
   from public.rulebook_versions d where d.status = 'draft'));
end $$;

create function public.rulebook_version(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.rulebook_versions%rowtype;
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 select * into v from public.rulebook_versions where id = p_id;
 if not found then raise exception 'not_found'; end if;
 return jsonb_build_object('id', v.id, 'number', v.number, 'status', v.status,
  'effective_from', v.effective_from, 'published_at', v.published_at,
  'published_by_name', (select p.full_name from public.profiles p where p.id = v.published_by),
  'rules', coalesce((select jsonb_agg(jsonb_build_object('rule_key', r.rule_key,
   'group_key', r.group_key, 'title', r.title, 'body', r.body, 'position', r.position,
   'updated_at', r.updated_at, 'updated_by_name', p.full_name)
   order by r.position, r.id) from public.rulebook_rules r
   left join public.profiles p on p.id = r.updated_by where r.version_id = v.id), '[]'::jsonb));
end $$;

create function public.rulebook_draft() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_number integer; v_source uuid;
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(780001);
 select id into v_id from public.rulebook_versions where status = 'draft';
 if found then return v_id; end if;
 select coalesce(max(number), 0) + 1 into v_number from public.rulebook_versions;
 select id into v_source from public.rulebook_versions where status = 'published' order by number desc limit 1;
 insert into public.rulebook_versions(number, status, created_by)
  values (v_number, 'draft', auth.uid()) returning id into v_id;
 insert into public.rulebook_rules(version_id, rule_key, group_key, title, body, position, updated_by, updated_at)
  select v_id, rule_key, group_key, title, body, position, updated_by, updated_at
  from public.rulebook_rules where version_id = v_source;
 return v_id;
end $$;

create function public.rulebook_rule_save(p_version uuid, p_rule jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_key uuid; v_group text; v_title text; v_body text; v_position integer;
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(780001);
 if not exists (select 1 from public.rulebook_versions where id = p_version and status = 'draft') then
  raise exception 'invalid_input' using detail = 'rulebook_not_draft';
 end if;
 begin
  v_key := coalesce((p_rule ->> 'rule_key')::uuid, gen_random_uuid());
  v_position := (p_rule ->> 'position')::integer;
 exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid_input' using detail = 'rulebook_position';
 end;
 v_group := trim(p_rule ->> 'group_key');
 v_title := trim(p_rule ->> 'title');
 v_body := trim(p_rule ->> 'body');
 if v_group is null or v_group not in ('capture','followup','planning','results','goals','team','general') then
  raise exception 'invalid_input' using detail = 'rulebook_group';
 end if;
 if v_title is null or char_length(v_title) not between 3 and 120 then
  raise exception 'invalid_input' using detail = 'rulebook_title';
 end if;
 if v_body is null or char_length(v_body) not between 5 and 4000 then
  raise exception 'invalid_input' using detail = 'rulebook_body';
 end if;
 if v_position is null then
  select coalesce(max(position), 0) + 1 into v_position from public.rulebook_rules
   where version_id = p_version and group_key = v_group;
 end if;
 if v_position < 1 then raise exception 'invalid_input' using detail = 'rulebook_position'; end if;
 insert into public.rulebook_rules(version_id, rule_key, group_key, title, body, position, updated_by)
  values (p_version, v_key, v_group, v_title, v_body, v_position, auth.uid())
  on conflict (version_id, rule_key) do update set group_key = excluded.group_key,
   title = excluded.title, body = excluded.body, position = excluded.position,
   updated_by = excluded.updated_by, updated_at = now();
 return v_key;
end $$;

create function public.rulebook_rule_remove(p_version uuid, p_rule_key uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(780001);
 if not exists (select 1 from public.rulebook_versions where id = p_version and status = 'draft') then
  raise exception 'invalid_input' using detail = 'rulebook_not_draft';
 end if;
 delete from public.rulebook_rules where version_id = p_version and rule_key = p_rule_key;
 if not found then raise exception 'not_found'; end if;
end $$;

create function public.rulebook_publish(p_version uuid, p_effective_from date) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(780001);
 if not exists (select 1 from public.rulebook_versions where id = p_version and status = 'draft') then
  raise exception 'invalid_input' using detail = 'rulebook_not_draft';
 end if;
 if p_effective_from is null or not isfinite(p_effective_from)
  or p_effective_from < (now() at time zone 'America/La_Paz')::date
  or p_effective_from <= (select max(effective_from) from public.rulebook_versions where status = 'published') then
  raise exception 'invalid_input' using detail = 'rulebook_effective_from';
 end if;
 if not exists (select 1 from public.rulebook_rules where version_id = p_version) then
  raise exception 'invalid_input' using detail = 'rulebook_empty';
 end if;
 update public.rulebook_versions set status = 'published', effective_from = p_effective_from,
  published_by = auth.uid(), published_at = now() where id = p_version;
end $$;

create function public.rulebook_draft_discard(p_version uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 if not public.rulebook_can() then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(780001);
 if not exists (select 1 from public.rulebook_versions where id = p_version and status = 'draft') then
  raise exception 'invalid_input' using detail = 'rulebook_not_draft';
 end if;
 delete from public.rulebook_versions where id = p_version;
end $$;

revoke execute on function public.rulebook_can() from public, anon;
revoke execute on function public.rulebook_current(date) from public, anon;
revoke execute on function public.rulebook_versions() from public, anon;
revoke execute on function public.rulebook_version(uuid) from public, anon;
revoke execute on function public.rulebook_draft() from public, anon;
revoke execute on function public.rulebook_rule_save(uuid, jsonb) from public, anon;
revoke execute on function public.rulebook_rule_remove(uuid, uuid) from public, anon;
revoke execute on function public.rulebook_publish(uuid, date) from public, anon;
revoke execute on function public.rulebook_draft_discard(uuid) from public, anon;
grant execute on function public.rulebook_can() to authenticated;
grant execute on function public.rulebook_current(date) to authenticated;
grant execute on function public.rulebook_versions() to authenticated;
grant execute on function public.rulebook_version(uuid) to authenticated;
grant execute on function public.rulebook_draft() to authenticated;
grant execute on function public.rulebook_rule_save(uuid, jsonb) to authenticated;
grant execute on function public.rulebook_rule_remove(uuid, uuid) to authenticated;
grant execute on function public.rulebook_publish(uuid, date) to authenticated;
grant execute on function public.rulebook_draft_discard(uuid) to authenticated;

-- Spec 073: persona única por CI, con pertenencia e historial por sucursal.
-- Deshacer: volver primero a la app anterior; invertir los parches de este archivo
-- con pg_temp.patch_function. Exportar freelancers y freelancer_events antes de
-- eliminar funciones nuevas, columnas añadidas a referrers y ambas tablas.
-- Conservar org_add_freelancer(smallint,text) y todos los referidores y sus metas.

create table public.freelancers (
  id integer generated always as identity primary key,
  full_name text not null check (length(full_name) between 2 and 60),
  ci text not null,
  ci_key text not null unique,
  phone text check (phone is null or phone ~ '^[0-9]{8}$'),
  joined_on date not null default (now() at time zone 'America/La_Paz')::date,
  blocked_at timestamptz, blocked_by uuid references public.profiles,
  block_reason text, block_note text,
  created_by uuid references public.profiles default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid references public.profiles default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.referrers
  add column freelancer_id integer references public.freelancers,
  add column deactivated_at timestamptz,
  add column deactivated_by uuid references public.profiles,
  add column deactivation_reason text,
  add column deactivation_note text,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references public.profiles;
create unique index referrers_freelancer_branch on public.referrers(freelancer_id, branch_id)
  where freelancer_id is not null;
create table public.freelancer_events (
  id bigint generated always as identity primary key,
  freelancer_id integer references public.freelancers,
  referrer_id smallint references public.referrers,
  branch_id smallint references public.branches,
  action text not null check (action in ('created','branch_added','branch_removed','branch_reactivated',
    'blocked','unblocked','edited','ci_completed','reviewed')),
  reason text, note text,
  "by" uuid references public.profiles default auth.uid(),
  at timestamptz not null default now()
);
create index freelancer_events_person on public.freelancer_events(freelancer_id, at);
alter table public.freelancers enable row level security;
alter table public.freelancer_events enable row level security;
revoke all on public.freelancers, public.freelancer_events from anon, authenticated;

create function public.freelancer_ci_key(p text) returns text
language sql immutable security definer set search_path = '' as $$
  select case when k ~ '^[0-9]{4,10}(-[0-9A-Z]{2})?$' then k end
  from (select regexp_replace(regexp_replace(upper(p), '[[:space:].]', '', 'g'),
    '(LP|SC|CB|OR|PT|CH|TJ|BE|PD|EXT)$', '') k) s
$$;

create function public._freelancer_admin() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not coalesce(public.app_is_active() and public.app_role() = 'admin', false) then
    raise exception 'forbidden';
  end if;
end $$;

create function public.freelancer_lookup(p_branch smallint, p_ci text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.freelancers; r public.referrers; k text := public.freelancer_ci_key(p_ci);
begin
  if not coalesce(public.app_is_active() and public.app_role() <> 'collections'
    and (public.manages_branch(p_branch) or public.app_branch() = p_branch), false) then
    raise exception 'forbidden';
  end if;
  if k is null then return jsonb_build_object('status','invalid'); end if;
  select * into f from public.freelancers where ci_key = k;
  if not found then return jsonb_build_object('status','new'); end if;
  select * into r from public.referrers where freelancer_id = f.id and branch_id = p_branch;
  return jsonb_build_object('status', case when f.blocked_at is not null then 'blocked'
    when r.id is not null and not r.active then 'removed_here'
    when r.id is not null then 'here' else 'elsewhere' end, 'name',f.full_name,
    'branches',coalesce((select jsonb_agg(b.name order by b.name) from public.referrers x
      join public.branches b on b.id=x.branch_id where x.freelancer_id=f.id and x.active), '[]'::jsonb));
end $$;

-- Serializar altas por CI y por sucursal; la resolución no es una puerta pública.
-- NULL al alcanzar el tope significa guardar la captación sin referidor (spec 010).
create function public._freelancer_resolve(p_branch smallint, p_name text, p_ci text, p_source text)
returns smallint language plpgsql security definer set search_path = '' as $$
declare
  k text := public.freelancer_ci_key(p_ci);
  n text := regexp_replace(trim(p_name), '\s+', ' ', 'g');
  f public.freelancers; r public.referrers; fresh boolean := false;
begin
  if k is null then raise exception 'invalid_input' using detail='referrer_ci'; end if;
  perform pg_advisory_xact_lock(730, hashtext(k));
  select * into f from public.freelancers where ci_key=k for update;
  if f.blocked_at is not null then raise exception 'invalid_input' using detail='referrer_blocked'; end if;
  if f.id is not null then
    select * into r from public.referrers where freelancer_id=f.id and branch_id=p_branch for update;
    if r.id is not null then
      if not r.active then raise exception 'invalid_input' using detail='referrer_inactive'; end if;
      return r.id;
    end if;
    n := f.full_name;
  end if;
  if n is null or length(n) not between 2 and 60 then raise exception 'invalid_input' using detail='name'; end if;
  perform pg_advisory_xact_lock(731, p_branch::integer);
  select * into r from public.referrers where branch_id=p_branch and public.referrer_key(name)=public.referrer_key(n) for update;
  if r.id is not null then
    if r.kind <> 'freelance' or r.freelancer_id is not null or r.merged_into is not null then
      raise exception 'invalid_input' using detail='referrer_name_taken';
    end if;
    if not r.active then raise exception 'invalid_input' using detail='referrer_inactive'; end if;
  end if;
  if f.id is null then
    if p_source = 'capture' and r.id is null then
      perform pg_advisory_xact_lock(732, hashtext(auth.uid()::text));
      if (select count(*) from public.referrers x where x.created_by=auth.uid() and x.source='capture'
        and (x.freelancer_id is null or exists(select 1 from public.freelancer_events e
          where e.referrer_id=x.id and e.action='created'))
        and x.created_at >= (((now() at time zone 'America/La_Paz')::date)::timestamp at time zone 'America/La_Paz')) >= 10 then
        return null;
      end if;
    end if;
    insert into public.freelancers(full_name,ci,ci_key) values(n,trim(p_ci),k) returning * into f;
    fresh := true;
    insert into public.freelancer_events(freelancer_id,action) values(f.id,'created');
  end if;
  if r.id is null then
    insert into public.referrers(branch_id,name,kind,source,created_by,freelancer_id)
    values(p_branch,f.full_name,'freelance',p_source,auth.uid(),f.id) returning * into r;
    if not fresh then
      insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action)
      values(f.id,r.id,p_branch,'branch_added');
    end if;
  else
    update public.referrers set freelancer_id=f.id, name=f.full_name where id=r.id;
    insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action)
    values(f.id,r.id,p_branch,'ci_completed');
  end if;
  if fresh then
    update public.freelancer_events set referrer_id=r.id,branch_id=p_branch
      where freelancer_id=f.id and action='created';
  end if;
  return r.id;
exception when unique_violation then raise exception 'invalid_input' using detail='referrer_name_taken';
end $$;

create function public.org_add_freelancer(p_branch smallint,p_name text,p_ci text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r smallint; existed boolean; added_from jsonb;
begin
  if not public.manages_org(p_branch) then raise exception 'forbidden'; end if;
  select exists(select 1 from public.referrers x join public.freelancers f on f.id=x.freelancer_id
    where f.ci_key=public.freelancer_ci_key(p_ci) and x.branch_id=p_branch) into existed;
  select jsonb_agg(b.name order by b.name) into added_from from public.referrers x
    join public.freelancers f on f.id=x.freelancer_id join public.branches b on b.id=x.branch_id
    where f.ci_key=public.freelancer_ci_key(p_ci) and x.active and x.branch_id<>p_branch;
  r := public._freelancer_resolve(p_branch,p_name,p_ci,'manager');
  return jsonb_build_object('id',r,'existed',existed,'added_from',coalesce(added_from,'[]'::jsonb));
end $$;

create function public.freelancer_list() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public._freelancer_admin();
  return coalesce((select jsonb_agg(item order by item->>'name') from (
    select jsonb_build_object('key','p'||f.id,'freelancer_id',f.id,'referrer_id',null,
      'name',f.full_name,'ci',f.ci,'phone',f.phone,'joined_on',f.joined_on,
      'status',case when f.blocked_at is not null then 'blocked' when exists(select 1 from public.referrers r
        where r.freelancer_id=f.id and r.active and r.merged_into is null) then 'active' else 'no_branch' end,
      'needs_review',exists(select 1 from public.referrers r where r.freelancer_id=f.id and r.reviewed_at is null and r.merged_into is null),
      'branches',coalesce((select jsonb_agg(jsonb_build_object('referrer_id',r.id,'branch_id',r.branch_id,
        'branch_name',b.name,'active',r.active,'reason',r.deactivation_reason,'needs_review',r.reviewed_at is null) order by b.name)
        from public.referrers r join public.branches b on b.id=r.branch_id
        where r.freelancer_id=f.id and r.merged_into is null),'[]'::jsonb)) item from public.freelancers f
    union all
    select jsonb_build_object('key','r'||r.id,'freelancer_id',null,'referrer_id',r.id,
      'name',r.name,'ci',null,'phone',(select ph.phone from public.referrer_phones ph where ph.referrer_id=r.id),'joined_on',null,'status','missing_ci',
      'needs_review',r.source='capture' and r.reviewed_at is null,
      'events',coalesce((select jsonb_agg(jsonb_build_object('at',e.at,'by_name',p.full_name,
        'action',e.action,'branch_name',b.name,'reason',e.reason,'note',e.note) order by e.at desc,e.id desc)
        from public.freelancer_events e left join public.profiles p on p.id=e."by"
        where e.referrer_id=r.id),'[]'::jsonb),
      'branches',jsonb_build_array(jsonb_build_object('referrer_id',r.id,'branch_id',r.branch_id,
        'branch_name',b.name,'active',r.active,'reason',r.deactivation_reason,
        'needs_review',r.source='capture' and r.reviewed_at is null)))
      from public.referrers r join public.branches b on b.id=r.branch_id
      where r.kind='freelance' and r.freelancer_id is null and r.merged_into is null
  ) s),'[]'::jsonb);
end $$;

create function public.freelancer_get(p_id integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform public._freelancer_admin();
  select x into v from jsonb_array_elements(public.freelancer_list()) x where (x->>'freelancer_id')::integer=p_id;
  if v is null then raise exception 'not_found'; end if;
  return v || jsonb_build_object('events',coalesce((select jsonb_agg(jsonb_build_object(
    'at',e.at,'by_name',p.full_name,'action',e.action,'branch_name',b.name,'reason',e.reason,'note',e.note) order by e.at desc,e.id desc)
    from public.freelancer_events e left join public.profiles p on p.id=e."by"
    left join public.branches b on b.id=e.branch_id where e.freelancer_id=p_id),'[]'::jsonb));
end $$;

create function public.freelancer_save(p jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  f public.freelancers; r public.referrers; target public.referrers;
  k text := public.freelancer_ci_key(p->>'ci');
  n text := regexp_replace(trim(coalesce(p->>'full_name','')), '\s+', ' ', 'g');
  ph text; joined date; clash text; completing boolean := p->>'referrer_id' is not null;
begin
  perform public._freelancer_admin();
  if length(n) not between 2 and 60 then raise exception 'invalid_input' using detail='name'; end if;
  if k is null then raise exception 'invalid_input' using detail='ci'; end if;
  if p ? 'phone' then
    ph := nullif(regexp_replace(p->>'phone','[^0-9]','','g'),'');
    if ph is not null and length(ph)<>8 then raise exception 'invalid_input' using detail='phone'; end if;
  end if;
  begin joined := coalesce(nullif(p->>'joined_on','')::date,(now() at time zone 'America/La_Paz')::date);
  exception when others then raise exception 'invalid_input' using detail='joined_on'; end;
  if joined > (now() at time zone 'America/La_Paz')::date then raise exception 'invalid_input' using detail='joined_on'; end if;
  perform pg_advisory_xact_lock(730,hashtext(k));
  if completing then
    select * into r from public.referrers where id=(p->>'referrer_id')::smallint for update;
    if r.id is null then raise exception 'not_found'; end if;
    if r.kind<>'freelance' or r.freelancer_id is not null or r.merged_into is not null then
      raise exception 'invalid_input' using detail='referrer_id';
    end if;
    select * into f from public.freelancers where ci_key=k for update;
    if f.id is not null then
      select * into target from public.referrers where freelancer_id=f.id and branch_id=r.branch_id;
      if target.id is not null then raise exception 'invalid_input' using detail='same_branch',hint=target.name; end if;
      if f.blocked_at is not null then raise exception 'invalid_input' using detail='blocked'; end if;
      n := f.full_name;
    end if;
  elsif p->>'id' is not null then
    select * into f from public.freelancers where id=(p->>'id')::integer for update;
    if f.id is null then raise exception 'not_found'; end if;
  end if;
  if exists(select 1 from public.freelancers where ci_key=k and id is distinct from f.id) then
    raise exception 'invalid_input' using detail='ci_taken';
  end if;
  select b.name into clash from public.referrers x join public.branches b on b.id=x.branch_id
    where public.referrer_key(x.name)=public.referrer_key(n) and (f.id is null or x.freelancer_id is distinct from f.id)
      and x.id is distinct from r.id and (x.branch_id=r.branch_id or exists(select 1 from public.referrers own
        where own.freelancer_id=f.id and own.branch_id=x.branch_id)) limit 1;
  if clash is not null then raise exception 'invalid_input' using detail='name_taken',hint=clash; end if;
  if f.id is null then
    insert into public.freelancers(full_name,ci,ci_key,phone,joined_on) values(n,trim(p->>'ci'),k,ph,joined) returning * into f;
    insert into public.freelancer_events(freelancer_id,action) values(f.id,'created');
  elsif not completing then
    update public.freelancers set full_name=n,ci=trim(p->>'ci'),ci_key=k,
      phone=case when p ? 'phone' then ph else phone end,
      joined_on=case when p ? 'joined_on' then joined else joined_on end,
      updated_at=now(),updated_by=auth.uid() where id=f.id;
    update public.referrers set name=n where freelancer_id=f.id;
    insert into public.freelancer_events(freelancer_id,action) values(f.id,'edited');
  end if;
  if completing then
    update public.referrers set freelancer_id=f.id,name=f.full_name where id=r.id;
    insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action)
    values(f.id,r.id,r.branch_id,'ci_completed');
    -- Recoge también la historia anterior a completar el CI.
    update public.freelancer_events set freelancer_id=f.id where referrer_id=r.id and freelancer_id is null;
  end if;
  return f.id;
exception when unique_violation then raise exception 'invalid_input' using detail='name_taken';
end $$;

create function public.freelancer_branch_reactivate(p_referrer smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrers;
begin
  perform public._freelancer_admin();
  perform 1 from public.freelancers where id=(select freelancer_id from public.referrers where id=p_referrer) for update;
  select * into r from public.referrers where id=p_referrer and kind='freelance' and merged_into is null for update;
  if r.id is null then raise exception 'not_found'; end if;
  if exists(select 1 from public.freelancers where id=r.freelancer_id and blocked_at is not null) then
    raise exception 'invalid_input' using detail='blocked';
  end if;
  update public.referrers set active=true,deactivated_at=null,deactivated_by=null,
    deactivation_reason=null,deactivation_note=null where id=r.id;
  insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action)
  values(r.freelancer_id,r.id,r.branch_id,'branch_reactivated');
end $$;

create function public.freelancer_branch_add(p_freelancer integer,p_branch smallint) returns smallint
language plpgsql security definer set search_path = '' as $$
declare f public.freelancers; r smallint;
begin
  perform public._freelancer_admin();
  select * into f from public.freelancers where id=p_freelancer;
  perform pg_advisory_xact_lock(730,hashtext(f.ci_key));
  select * into f from public.freelancers where id=p_freelancer for update;
  if f.id is null then raise exception 'not_found'; end if;
  if f.blocked_at is not null then raise exception 'invalid_input' using detail='blocked'; end if;
  if not exists(select 1 from public.branches where id=p_branch and active) then
    raise exception 'invalid_input' using detail='branch_id';
  end if;
  select id into r from public.referrers where freelancer_id=f.id and branch_id=p_branch and merged_into is null;
  if r is not null then
    perform public.freelancer_branch_reactivate(r);
  else
    r := public._freelancer_resolve(p_branch,f.full_name,f.ci,'manager');
    update public.referrers set reviewed_at=now(),reviewed_by=auth.uid() where id=r;
  end if;
  return r;
end $$;

create function public.freelancer_branch_remove(p_referrer smallint,p_reason text,p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrers;
begin
  perform public._freelancer_admin();
  if p_reason is null or p_reason not in ('quit','inactive','performance','left_branch','other') then
    raise exception 'invalid_input' using detail='reason';
  end if;
  if p_reason='other' and nullif(trim(p_note),'') is null then raise exception 'invalid_input' using detail='note'; end if;
  select * into r from public.referrers where id=p_referrer and kind='freelance' and merged_into is null for update;
  if r.id is null then raise exception 'not_found'; end if;
  update public.referrers set active=false,deactivated_at=now(),deactivated_by=auth.uid(),
    deactivation_reason=p_reason,deactivation_note=nullif(trim(p_note),'') where id=r.id;
  insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action,reason,note)
  values(r.freelancer_id,r.id,r.branch_id,'branch_removed',p_reason,nullif(trim(p_note),''));
end $$;

create function public.freelancer_block(p_freelancer integer,p_reason text,p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrers;
begin
  perform public._freelancer_admin();
  if p_reason is null or p_reason not in ('performance','fraud','quit_final','other') then
    raise exception 'invalid_input' using detail='reason';
  end if;
  if p_reason='other' and nullif(trim(p_note),'') is null then raise exception 'invalid_input' using detail='note'; end if;
  update public.freelancers set blocked_at=now(),blocked_by=auth.uid(),block_reason=p_reason,
    block_note=nullif(trim(p_note),''),updated_at=now(),updated_by=auth.uid() where id=p_freelancer;
  if not found then raise exception 'not_found'; end if;
  for r in update public.referrers set active=false,deactivated_at=now(),deactivated_by=auth.uid(),
    deactivation_reason='blocked',deactivation_note=nullif(trim(p_note),'')
    where freelancer_id=p_freelancer and active returning * loop
    insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action,reason,note)
    values(p_freelancer,r.id,r.branch_id,'branch_removed','blocked',nullif(trim(p_note),''));
  end loop;
  insert into public.freelancer_events(freelancer_id,action,reason,note)
  values(p_freelancer,'blocked',p_reason,nullif(trim(p_note),''));
end $$;

create function public.freelancer_unblock(p_freelancer integer,p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public._freelancer_admin();
  if nullif(trim(p_note),'') is null then raise exception 'invalid_input' using detail='note'; end if;
  update public.freelancers set blocked_at=null,blocked_by=null,block_reason=null,block_note=null,
    updated_at=now(),updated_by=auth.uid() where id=p_freelancer;
  if not found then raise exception 'not_found'; end if;
  insert into public.freelancer_events(freelancer_id,action,note) values(p_freelancer,'unblocked',trim(p_note));
end $$;

create function public.freelancer_mark_reviewed(p_referrer smallint) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.referrers;
begin
  perform public._freelancer_admin();
  update public.referrers set reviewed_at=now(),reviewed_by=auth.uid()
    where id=p_referrer and kind='freelance' and merged_into is null returning * into r;
  if not found then raise exception 'not_found'; end if;
  insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action)
  values(r.freelancer_id,r.id,r.branch_id,'reviewed');
end $$;

-- Permisos explícitos, sin acceso directo a tablas ni a resolución interna.
revoke execute on function public._freelancer_admin() from public, anon, authenticated;
revoke execute on function public._freelancer_resolve(smallint,text,text,text) from public, anon, authenticated;
revoke execute on function public.freelancer_ci_key(text) from public, anon;
grant execute on function public.freelancer_ci_key(text) to authenticated;
revoke execute on function public.freelancer_lookup(smallint,text) from public, anon;
grant execute on function public.freelancer_lookup(smallint,text) to authenticated;
revoke execute on function public.org_add_freelancer(smallint,text,text) from public, anon;
grant execute on function public.org_add_freelancer(smallint,text,text) to authenticated;
revoke execute on function public.freelancer_list() from public, anon;
grant execute on function public.freelancer_list() to authenticated;
revoke execute on function public.freelancer_get(integer) from public, anon;
grant execute on function public.freelancer_get(integer) to authenticated;
revoke execute on function public.freelancer_save(jsonb) from public, anon;
grant execute on function public.freelancer_save(jsonb) to authenticated;
revoke execute on function public.freelancer_branch_add(integer,smallint) from public, anon;
grant execute on function public.freelancer_branch_add(integer,smallint) to authenticated;
revoke execute on function public.freelancer_branch_remove(smallint,text,text) from public, anon;
grant execute on function public.freelancer_branch_remove(smallint,text,text) to authenticated;
revoke execute on function public.freelancer_branch_reactivate(smallint) from public, anon;
grant execute on function public.freelancer_branch_reactivate(smallint) to authenticated;
revoke execute on function public.freelancer_block(integer,text,text) from public, anon;
grant execute on function public.freelancer_block(integer,text,text) to authenticated;
revoke execute on function public.freelancer_unblock(integer,text) from public, anon;
grant execute on function public.freelancer_unblock(integer,text) to authenticated;
revoke execute on function public.freelancer_mark_reviewed(smallint) from public, anon;
grant execute on function public.freelancer_mark_reviewed(smallint) to authenticated;

create or replace function pg_temp.patch_function(p_sig text,p_old text,p_new text) returns void
language plpgsql as $$
declare d text := pg_get_functiondef(p_sig::regprocedure);
begin
  if position(p_old in d)=0 then raise exception 'patch_function: no se encontró el texto en %: %',p_sig,p_old; end if;
  execute replace(d,p_old,p_new);
end $$;

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  if v_referrer is null and jsonb_typeof(p -> 'referrer_new') = 'object' then$old$,
$new$  -- Spec 073: CI resuelto antes de la ruta compatible sin CI.
  if v_referrer is null and p #>> '{referrer_new,kind}' = 'freelance'
    and p #>> '{referrer_new,ci}' is not null then
    v_referrer := public._freelancer_resolve(v_branch,p #>> '{referrer_new,name}',p #>> '{referrer_new,ci}','capture');
    v_ref_skipped := v_referrer is null;
  end if;
  if v_referrer is null and not v_ref_skipped and jsonb_typeof(p -> 'referrer_new') = 'object' then$new$);

select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$    if v_referrer is null then
      raise exception 'invalid_input' using detail = 'referrer';$old$,
$new$    if v_referrer is null and not v_ref_skipped then
      raise exception 'invalid_input' using detail = 'referrer';$new$);

select pg_temp.patch_function('public.referral_batch_save(jsonb)',
$old$  elsif jsonb_typeof(p -> 'referrer_new') = 'object' then$old$,
$new$  elsif p #>> '{referrer_new,kind}' = 'freelance' and p #>> '{referrer_new,ci}' is not null then
    v_referrer := public._freelancer_resolve(v_branch,p #>> '{referrer_new,name}',p #>> '{referrer_new,ci}','manager');
  elsif jsonb_typeof(p -> 'referrer_new') = 'object' then$new$);

select pg_temp.patch_function('public.referrer_save(jsonb)',
$old$  if not public.can_see_referrals(v_branch) then raise exception 'forbidden'; end if;$old$,
$new$  if not public.can_see_referrals(v_branch) then raise exception 'forbidden'; end if;
  if (v_kind='freelance' or v_old.kind='freelance') and public.app_role()<>'admin' then
    raise exception 'forbidden';
  end if;$new$);

select pg_temp.patch_function('public.referrer_merge(jsonb)',
$old$  if not public.can_see_referrals(v_from.branch_id) then raise exception 'forbidden'; end if;$old$,
$new$  if not public.can_see_referrals(v_from.branch_id) then raise exception 'forbidden'; end if;
  if (v_from.kind='freelance' or v_into.kind='freelance') and public.app_role()<>'admin' then
    raise exception 'forbidden';
  end if;$new$);

-- Las pertenencias añadidas para una persona existente tampoco consumen el tope
-- cuando la siguiente captación usa la ruta antigua (sin CI u otro tipo).
select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$where r.created_by = v_uid and r.source = 'capture'$old$,
$new$where r.created_by = v_uid and r.source = 'capture'
              and (r.freelancer_id is null or exists(select 1 from public.freelancer_events e
                where e.referrer_id=r.id and e.action='created'))$new$);

-- También una selección del catálogo guardada sin señal respeta una baja posterior.
select pg_temp.patch_function('public.submit_capture(jsonb)',
$old$  v_norm := public.normalize_phone(v_phone);$old$,
$new$  if exists(select 1 from public.referrers r join public.freelancers f on f.id=r.freelancer_id
    where r.id=v_referrer and f.blocked_at is not null) then
    raise exception 'invalid_input' using detail='referrer_blocked';
  end if;
  if exists(select 1 from public.referrers r where r.id=v_referrer and r.kind='freelance'
    and not r.active and (r.freelancer_id is not null or r.deactivated_at is not null)) then
    raise exception 'invalid_input' using detail='referrer_inactive';
  end if;
  v_norm := public.normalize_phone(v_phone);$new$);

-- Al unir un «Falta CI», su historial previo queda visible en la persona destino.
select pg_temp.patch_function('public.referrer_merge(jsonb)',
$old$  update public.referrers set active = false, merged_into = v_into_id where id = v_from_id;$old$,
$new$  update public.referrers set active = false, merged_into = v_into_id where id = v_from_id;
  if v_from.kind='freelance' or v_into.kind='freelance' then
    update public.freelancer_events set freelancer_id=v_into.freelancer_id
      where referrer_id=v_from.id and freelancer_id is null;
    insert into public.freelancer_events(freelancer_id,referrer_id,branch_id,action,note)
    values(v_into.freelancer_id,v_into.id,v_into.branch_id,'edited','Unido: '||v_from.name);
  end if;$new$);

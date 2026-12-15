-- Borra los datos de QA de la 074 v2 (solo base local). Las tablas de historial son inmutables: se apagan sus bloqueos.
begin;
alter table public.followups disable trigger followups_immutable;
alter table public.assignment_events disable trigger assignment_events_immutable;
delete from public.followups where prospect_id::text like '00000000-0000-4000-8074-0000000001%';
delete from public.assignment_events where prospect_id::text like '00000000-0000-4000-8074-0000000001%';
delete from public.stage_events where prospect_id::text like '00000000-0000-4000-8074-0000000001%';
delete from public.contact_priorities where prospect_id::text like '00000000-0000-4000-8074-0000000001%';
delete from public.prospects where id::text like '00000000-0000-4000-8074-0000000001%';
alter table public.followups enable trigger followups_immutable;
alter table public.assignment_events enable trigger assignment_events_immutable;
delete from public.profiles where id in ('00000000-0000-4000-8074-0000000000b1', '00000000-0000-4000-8074-0000000000b2');
delete from auth.users where id in ('00000000-0000-4000-8074-0000000000b1', '00000000-0000-4000-8074-0000000000b2');
commit;

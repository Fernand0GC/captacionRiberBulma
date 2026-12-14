-- Borra los datos de QA de la spec 073 en la base LOCAL (prefijo QA073). Nunca en producción.
-- docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -1 < qa073-limpiar.sql
create temp table qa_f as select id from public.freelancers where full_name like 'QA073 %' or full_name like 'QA073%';
insert into qa_f select distinct r.freelancer_id from public.referrers r
where r.name like 'QA073 %' and r.freelancer_id is not null and r.freelancer_id not in (select id from qa_f);
create temp table qa_r as select id from public.referrers where name like 'QA073 %' or freelancer_id in (select id from qa_f);
create temp table qa_p as select id from public.prospects where full_name like 'QA073 %' or referrer_id in (select id from qa_r);

alter table public.followups disable trigger followups_immutable;
alter table public.assignment_events disable trigger assignment_events_immutable;
alter table public.stage_events disable trigger stage_events_immutable;
delete from public.assignment_events where prospect_id in (select id from qa_p);
delete from public.stage_events where prospect_id in (select id from qa_p);
delete from public.followups where prospect_id in (select id from qa_p);
alter table public.followups enable trigger followups_immutable;
alter table public.assignment_events enable trigger assignment_events_immutable;
alter table public.stage_events enable trigger stage_events_immutable;
delete from public.contact_priorities where prospect_id in (select id from qa_p);
delete from public.assigned_hidden where prospect_id in (select id from qa_p);
update public.prospects set duplicate_of = null where duplicate_of in (select id from qa_p);
delete from public.prospects where id in (select id from qa_p);
delete from public.freelancer_events where freelancer_id in (select id from qa_f) or referrer_id in (select id from qa_r);
delete from public.referrer_goals where referrer_id in (select id from qa_r);
delete from public.referrer_asks where referrer_id in (select id from qa_r);
delete from public.referrer_phones where referrer_id in (select id from qa_r);
update public.referrers set merged_into = null where merged_into in (select id from qa_r);
delete from public.referrers where id in (select id from qa_r);
delete from public.freelancers where id in (select id from qa_f);

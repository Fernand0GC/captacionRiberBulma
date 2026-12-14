-- Limpia SOLO datos de prueba de la base LOCAL: captaciones, contactos, asignaciones, eventos y los usuarios
-- que crean las pruebas E2E (vol.e2e…). NO toca catálogos (canales, productos, sucursales, motivos) ni los usuarios del seed.
-- Uso: pnpm db:clean   (nunca contra producción)
-- Las tablas de historial son inmutables (constitución III); aquí se desactiva la protección solo durante la limpieza local.
begin;
alter table public.followups disable trigger followups_immutable;
alter table public.assignment_events disable trigger assignment_events_immutable;
alter table public.stage_events disable trigger stage_events_immutable;
alter table public.audit_log disable trigger audit_log_immutable;
delete from public.followups;
delete from public.assignment_events;
delete from public.stage_events;
delete from public.audit_log where table_name in ('prospects', 'profiles');
alter table public.followups enable trigger followups_immutable;
alter table public.assignment_events enable trigger assignment_events_immutable;
alter table public.stage_events enable trigger stage_events_immutable;
alter table public.audit_log enable trigger audit_log_immutable;
update public.prospects set duplicate_of = null where duplicate_of is not null;
delete from public.prospects;
-- Referidores que crean las pruebas E2E (spec 005); los reales de cada sucursal se conservan.
delete from public.referrer_goals where referrer_id in (select id from public.referrers where name like 'E2E %');
-- Spec 017: pedidos y celulares de esos referidores.
delete from public.referrer_asks where referrer_id in (select id from public.referrers where name like 'E2E %');
delete from public.referrer_phones where referrer_id in (select id from public.referrers where name like 'E2E %');
-- Spec 073: personas freelancer de esos referidores (y su historial). Las personas reales se conservan.
create temp table e2e_freelancers as
  select distinct freelancer_id as id from public.referrers where name like 'E2E %' and freelancer_id is not null;
delete from public.freelancer_events where referrer_id in (select id from public.referrers where name like 'E2E %')
  or freelancer_id in (select id from e2e_freelancers);
delete from public.referrers where name like 'E2E %';
delete from public.freelancers f where f.id in (select id from e2e_freelancers)
  and not exists (select 1 from public.referrers r where r.freelancer_id = f.id);
delete from public.rate_limits;
delete from public.profiles where username like 'vol.e2e%';
delete from auth.users where email like 'vol.e2e%@captacion.riberbulma.local';
commit;
select 'captaciones: ' || (select count(*) from public.prospects) || ' · usuarios: ' || (select count(*) from public.profiles)
       || ' · canales: ' || (select count(*) from public.channels where active) as estado;

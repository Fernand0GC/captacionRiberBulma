-- Quita el DEMO de la spec 043 (SOLO base local) y devuelve capture_task_since() a la fecha en que se aplicó la 042.
-- Uso: docker exec -i supabase_db_riber-captacion psql -U postgres -v ON_ERROR_STOP=1 -q < supabase/scripts/demo-rendimiento-quitar.sql
begin;
do $$ begin
  if not exists (select 1 from public.profiles where id = '00000000-0000-4000-8000-000000000003' and username = 'enc.verdolago') then
    raise exception 'demo-rendimiento-quitar: esta base no es la local de prueba; no se ejecuta.';
  end if;
end $$;
delete from public.prospects where full_name like 'DEMO043 %';
delete from public.org_assignments where place = 'DEMO 043';
delete from public.monthly_goals
where branch_id in (5, 7) and month = date_trunc('month', now() at time zone 'America/La_Paz')::date
  and updated_by = '00000000-0000-4000-8000-000000000001';
create or replace function public.capture_task_since() returns date
language sql immutable set search_path = '' as $$ select '2026-12-01'::date $$;
revoke execute on function public.capture_task_since() from public, anon, authenticated;
select 'demo 043 quitado';
commit;

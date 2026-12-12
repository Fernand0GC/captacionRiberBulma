-- Spec 067 · poscheck (solo lectura). Correr en producción DESPUÉS de la migración.
-- branch_lead_names es interna (sin execute para el rol de lectura): se verifica por texto y dueño.
select (select count(*) from pg_proc where proname = 'branch_lead_names') = 1 as funcion_creada,
  position('branch_lead_names(a.branch_id)' in pg_get_functiondef('public.org_list(date, date, smallint[])'::regprocedure)) > 0 as org_list_parcheada,
  position('l.id = a.lead_id' in pg_get_functiondef('public.org_list(date, date, smallint[])'::regprocedure)) = 0 as join_quitado,
  (select pg_get_userbyid(proowner) = 'postgres' and prosecdef from pg_proc where proname = 'org_list') as org_list_definer_postgres;

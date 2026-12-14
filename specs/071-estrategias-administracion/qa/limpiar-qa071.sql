-- Borra los datos de QA de la spec 071 (ver datos-qa071.sql). Las ventas de los días de QA no existían antes.
delete from public.org_assignments where notes = 'QA071';
delete from public.daily_sales where branch_id in (1, 5, 7)
  and day in ((now() at time zone 'America/La_Paz')::date, (now() at time zone 'America/La_Paz')::date - 1);

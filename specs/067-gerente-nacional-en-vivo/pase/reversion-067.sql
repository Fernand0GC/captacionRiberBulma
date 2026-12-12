-- Spec 067 · volver atrás: org_list vuelve a leer el lead_id guardado.
begin;
do $$
declare d text := pg_get_functiondef('public.org_list(date, date, smallint[])'::regprocedure);
begin
  d := replace(d, $x$'lead', public.branch_lead_names(a.branch_id)$x$, $x$'lead', l.full_name$x$);
  d := replace(d, 'left join public.org_subchannels sc on sc.id = a.subchannel_id',
    E'left join public.org_subchannels sc on sc.id = a.subchannel_id\n      left join public.profiles l on l.id = a.lead_id');
  execute d;
end $$;
drop function public.branch_lead_names(smallint);
commit;

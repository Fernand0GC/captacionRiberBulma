-- Spec 067 · precheck (solo lectura). Correr en producción ANTES de la migración.
-- 1) org_list contiene exactamente una vez cada ancla que parchea la migración (debe dar 1 y 1).
select (length(d) - length(replace(d, $a$'lead', l.full_name$a$, ''))) / length($a$'lead', l.full_name$a$) as ancla_lead,
       (length(d) - length(replace(d, 'left join public.profiles l on l.id = a.lead_id', '')))
         / length('left join public.profiles l on l.id = a.lead_id') as ancla_join
from (select pg_get_functiondef('public.org_list(date, date, smallint[])'::regprocedure) d) f;
-- 2) La función nueva todavía no existe (debe dar 0).
select count(*) as ya_existe from pg_proc where proname = 'branch_lead_names';
-- 3) Nacional(es) activa(s) por sucursal tal como se van a mostrar (revisar contra la tabla de la spec).
select b.id, b.name sucursal,
  coalesce(string_agg(p.full_name, ' · ' order by p.full_name) filter (where p.id is not null), 'Sin gerente') gerente
from public.branches b
left join public.profile_branches pb on pb.branch_id = b.id
left join public.profiles p on p.id = pb.profile_id and p.role = 'sales_lead' and p.active
group by b.id, b.name order by b.id;

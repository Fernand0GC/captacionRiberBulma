begin transaction read only;
select jsonb_build_object(
 'sucursales',(select jsonb_agg(jsonb_build_object('id',id,'n',name,'on',active) order by id) from public.branches),
 'metas_dic',(select jsonb_agg(jsonb_build_object('b',branch_id,'l',line,'u',units) order by branch_id,line) from public.monthly_goals where month=date '2026-12-01'),
 'v29',(select jsonb_agg(x) from (select branch_id b,line l,payment p,sum(units) u from public.daily_sales where day=date '2026-12-29' group by 1,2,3 having sum(units)>0 order by 1,2,3) x),
 'dic_1_29',(select jsonb_agg(x) from (select branch_id b,line l,payment p,sum(units) u from public.daily_sales where day between date '2026-12-01' and date '2026-12-29' group by 1,2,3 order by 1,2,3) x),
 'dias_cargados',(select jsonb_agg(x) from (select branch_id b,count(distinct day) d from public.daily_sales where day between date '2026-12-01' and date '2026-12-29' group by 1 order by 1) x),
 'roles',(select jsonb_object_agg(role,n) from (select role::text,count(*) n from public.profiles where active group by 1) r),
 'cron',(select count(*) from pg_extension where extname in ('pg_cron','pg_net')),
 'mcp_catalog',to_regclass('public.mcp_catalog') is not null);
commit;

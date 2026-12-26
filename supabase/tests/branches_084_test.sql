begin;
select plan(4);
-- Spec 084: alta de CABAÑA RB y RIBER CINEMA.
select results_eq(
  $$select id::int, code, name, active from public.branches where id in (13, 14) order by id$$,
  $$values (13, 'CABANARB', 'CABAÑA RB', true), (14, 'RIBERCINEMA', 'RIBER CINEMA', true)$$,
  'las dos sucursales existen y están activas');
select is((select count(*)::int from public.branches where code in ('CABANARB', 'RIBERCINEMA')), 2, 'sin duplicados');

-- Usuario real que no es Sistemas: puede leer, no crear.
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and role = 'branch_manager' order by id limit 1))::text, true);
set local role authenticated;
select ok((select count(*) from public.branches where id in (13, 14)) = 2, 'un encargado las ve');
select throws_ok(
  $$insert into public.branches (id, code, name) values (99, 'PRUEBA', 'PRUEBA')$$,
  '42501', null, 'un encargado no puede crear sucursales');
select * from finish();
rollback;

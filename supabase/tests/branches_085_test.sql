begin;
select plan(2);
-- Spec 085: nombres nuevos; un encargado no puede cambiarlos (RLS: el update no alcanza ninguna fila).
select results_eq(
  $$select id::int, code, name, active from public.branches where id in (10, 12) order by id$$,
  $$values (10, 'SANTACRUZ', 'SANTA CRUZ ROCA Y CORONADO', true), (12, 'SANTACRUZCONTADO', 'SANTA CRUZ MUTUALISTA', true)$$,
  'nombres nuevos, mismo id y code');
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub',
  (select id from public.profiles where active and role = 'branch_manager' order by id limit 1))::text, true);
set local role authenticated;
update public.branches set name = 'HACKEADA' where id = 10;
reset role;
select is((select name from public.branches where id = 10), 'SANTA CRUZ ROCA Y CORONADO', 'un encargado no cambia el nombre');
select * from finish();
rollback;

-- Alta de CABAÑA RB y RIBER CINEMA para que aparezcan en las listas de la app.
-- Los ids se asignan a mano. Validamos ambos pares antes de dar de alta las sucursales faltantes.
-- Deshacer solo si nadie las usó todavía
-- delete from public.branches where (id, code) in ((13, 'CABANARB'), (14, 'RIBERCINEMA'));
-- Si ya tienen registros, desactivarlas con active = false.
do $$
declare
  v_branch record;
begin
  for v_branch in
    select id, code from public.branches
    where id in (13, 14) or code in ('CABANARB', 'RIBERCINEMA')
  loop
    if (v_branch.id, v_branch.code) not in ((13, 'CABANARB'), (14, 'RIBERCINEMA')) then
      raise exception 'branch conflict: id % is already assigned to code %', v_branch.id, v_branch.code;
    end if;
  end loop;

  insert into public.branches (id, code, name)
  select b.id, b.code, b.name
  from (values (13, 'CABANARB', 'CABAÑA RB'), (14, 'RIBERCINEMA', 'RIBER CINEMA')) as b(id, code, name)
  where not exists (select 1 from public.branches where id = b.id);
end $$;

-- Distinguir las sucursales de Santa Cruz por ubicación sin cambiar los códigos usados por las volanteras.
-- Deshacer invirtiendo los nombres de cada update en el SET y en el WHERE.
do $$
begin
  perform 1 from public.branches
  where id = 10 and code = 'SANTACRUZ' and name in ('SANTA CRUZ', 'SANTA CRUZ ROCA Y CORONADO')
  for update;
  if not found then
    raise exception 'Sucursal 10 (SANTACRUZ) ausente o con código o nombre inesperado';
  end if;

  perform 1 from public.branches
  where id = 12 and code = 'SANTACRUZCONTADO' and name in ('SANTA CRUZ CONTADO', 'SANTA CRUZ MUTUALISTA')
  for update;
  if not found then
    raise exception 'Sucursal 12 (SANTACRUZCONTADO) ausente o con código o nombre inesperado';
  end if;

  update public.branches set name = 'SANTA CRUZ ROCA Y CORONADO'
  where id = 10 and code = 'SANTACRUZ' and name = 'SANTA CRUZ';

  update public.branches set name = 'SANTA CRUZ MUTUALISTA'
  where id = 12 and code = 'SANTACRUZCONTADO' and name = 'SANTA CRUZ CONTADO';
end $$;

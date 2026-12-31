-- 088, D21 · Solo consulta, pero necesita el usuario dueño (sin --read-only): usa una función interna.
-- Saldo con que abre mañana cada sucursal. «ok» debe ser true.
select b.branch_id, p->>'day' as cierre, p->>'source' as origen, count(i) as equipos,
  sum((i->>'warranty')::int) as garantia, sum((i->>'loaned')::int) as prestados,
  coalesce(bool_and(i ? 'warranty' and i ? 'loaned'), true) as ok
from public.riber_branches b
cross join lateral public._kardex_previous(b.branch_id::smallint, (now() at time zone 'America/La_Paz')::date + 1) p
left join lateral jsonb_array_elements(p->'items') i on true
group by 1, 2, 3 order by 1;

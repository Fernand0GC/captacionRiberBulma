-- La 083 puede instalarse por separado.
do $$
begin
  if to_regclass('public.mcp_catalog') is not null then
    insert into public.mcp_catalog(fn, kind, area, summary) values
      ('night_report','read','noche','Consulta ventas, existencias, metas y hora de lectura por sucursal.'),
      ('night_comparison','read','noche','Compara ventas del mes con julio y noviembre de 2026.'),
      ('night_kardex','read','noche','Consulta cierres y diferencias del kárdex y los equipos de una sucursal.'),
      ('shipments_list','read','noche','Lista los envíos de mercadería y el parte de Compras del día.')
    on conflict (fn) do nothing;
  end if;
end $$;

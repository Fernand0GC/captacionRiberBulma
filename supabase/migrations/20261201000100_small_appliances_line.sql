-- Spec 041: línea «Electro menor» (small_appliances) para las metas mensuales y las ventas del día.
-- Va sola: un valor nuevo de enum no se puede usar en la misma transacción en que se agrega.
alter type public.product_line add value if not exists 'small_appliances';

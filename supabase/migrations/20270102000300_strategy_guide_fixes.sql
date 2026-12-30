-- Spec 086 · D19: corregir la carga solo si se conservan las instrucciones originales
-- o, para el seguimiento web, si no se configuró una meta de compartidos.
do $fixes$
declare
  v_id smallint;
begin
  select sc.id into v_id
  from public.org_strategies st
  join public.org_channels ch on ch.strategy_id = st.id
  join public.org_subchannels sc on sc.channel_id = ch.id
  where st.name = 'Tienda' and ch.name = 'Acomodo de tienda'
    and sc.name = 'Preparacion de formularios';

  if not found then
    raise notice '086: sin coincidencia para Tienda / Acomodo de tienda / Preparacion de formularios';
  else
    update public.org_subchannels
    set instructions = 'Imprimir y alistar los formularios para las ventas, las verificaciones en calle y las negociaciones del día. Preparar también los equipos que se llevan a negociación.',
        result_example = 'Formularios: listos. Equipos para negociación: listos.'
    where id = v_id
      and instructions = 'Dejar los productos limpios, ordenados y con precio visible. Revisar que lo exhibido esté disponible para la venta y reponer lo que falte.';
  end if;

  select sc.id into v_id
  from public.org_strategies st
  join public.org_channels ch on ch.strategy_id = st.id
  join public.org_subchannels sc on sc.channel_id = ch.id
  where st.name = 'Tienda' and ch.name = 'Seguimiento de contactos de la app'
    and sc.name = 'SEGUIMIENTO A LA WEB';

  if not found then
    raise notice '086: sin coincidencia para Tienda / Seguimiento de contactos de la app / SEGUIMIENTO A LA WEB';
  else
    update public.org_subchannels
    set uses_share_goal = false
    where id = v_id and share_per_hour is null and share_fixed is null
      and uses_share_goal is distinct from false;
  end if;
end;
$fixes$;

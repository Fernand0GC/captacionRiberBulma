# 079 · Permiso por persona «Reglas»

Pedido del usuario (2026-12-17): lo habilitado para Maya (Gerencia) en «Reglas» (spec 078) se da también a las
gerentes de ventas como Jessica (`jefe.jessica`, rol `sales_lead`), **por permiso**, para poder dárselo más adelante a otros.

## Decisiones (aprobadas por el usuario 2026-12-17)
- D1. Permiso nuevo `rulebook` («Reglas») en `profile_permissions`. Da lo mismo que tiene Gerencia: ver, editar
  borrador, publicar con «rige desde», historial.
- D2. Lo pueden recibir: jefe de ventas (`sales_lead`), encargada (`branch_manager`) y supervisor (`field_supervisor`).
  Nunca auxiliar, volantero ni Cobros.
- D3. Lo otorgan y quitan **solo Gerencia y Sistemas** (también Sistemas actuando como otro). Un jefe de ventas no
  lo ve ni lo puede cambiar, aunque sí sigue otorgando los otros permisos en sus sucursales.
- D4. Gerencia y Sistemas conservan el acceso por rol, sin la casilla.
- D5. La pantalla «Permisos» lista también a los jefes de ventas activos, **solo para Gerencia y Sistemas**, con sus
  sucursales (`profile_branches`).

## Criterios de aceptación
- C1. Gerencia/Sistemas en Permisos: casilla «Reglas» para cada jefe de ventas, encargada y supervisor activos,
  desmarcada al inicio; los jefes de ventas aparecen con sus sucursales.
- C2. Con la casilla, Jessica ve «Reglas» en el menú, lee vigente e historial, edita el borrador y publica, como Maya;
  la auditoría registra su nombre.
- C3. Sin la casilla (jefe, encargada, supervisor): no ve el menú, `/reglas` no entra y la base responde `forbidden`
  en leer, editar y publicar.
- C4. Un jefe de ventas en Permisos no ve la columna «Reglas» ni a otros jefes; `permission_set(..., 'rulebook', ...)`
  le responde `forbidden` y no cambia nada. Sus otras casillas siguen igual.
- C5. Auxiliar, volantero y Cobros: sin casilla; la base rechaza dársela (`invalid_input`, detail `role`).
- C6. Al quitar la casilla, el acceso se corta en el siguiente pedido a la base; el menú, al recargar. Lo publicado
  no se toca.
- C7. Si cambia el rol a uno que no aplica, el permiso guardado deja de valer.
- C8. Si falla guardar la casilla, vuelve a como estaba y avisa (comportamiento actual de Permisos).
- C9. Maya y Sistemas siguen entrando por rol; pruebas de Permisos y 078 siguen en verde.

## Fuera de alcance
- «Verificar compartidas» (sigue solo Gerencia, Sistemas y Cobros).
- Separar «ver» de «editar».

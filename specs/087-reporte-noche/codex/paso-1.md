# Encargo para Codex · Spec 087, paso 1: rol Compras y mercadería en tránsito

## Dónde trabajas
- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-087`, rama `feat/087-reporte-noche`. Solo este worktree.
- Lee `specs/087-reporte-noche/spec.md` (manda): D5, D6, D9, D11, H1, RF-8701 a RF-8704, RF-8713, RF-8715 y RF-8716. **Solo el paso 1.**
- Contratos exactos: `supabase/tests/shipments_087_test.sql` y `tests/unit/transit087.test.ts`. No los cambies: si uno parece mal, dilo.
- Estilo SQL: `supabase/migrations/20261227000100_rulebook_permission.sql` y `20261221000100_duty_shifts.sql`. Estilo de pantalla:
  `src/features/verification/`, `src/features/monitoring/xlsx.ts`, `src/ui/`.

## Base
1. `20270103000100_purchasing_role.sql`: solo `alter type public.app_role add value if not exists 'purchasing'` (un valor nuevo no se usa en la
   misma transacción).
2. `20270103000200_shipments.sql`:
   - `profiles_branch_required` admite `purchasing` sin sucursal.
   - `riber_branches (branch_id, riber_key, sort)`. Orden: Cobija, Trinidad, Rurre, Guayaramerín, Verdolago, San José, San Borja, Reyes, San
     Ignacio, Santa Cruz Roca y Coronado, Mutualista. Ids: 2, 7, 1, 4, 5, 6, 9, 3, 8, 10, 12. No falles si una sucursal no existe en la base local.
   - `shipments`, `shipment_events`, `shipment_days`: RLS activa, sin privilegios directos, checks, FK e índices por sucursal y por fechas.
     Obligatorios solo sucursal, línea (`phones`/`appliances`) y cantidad (1–5000). Textos hasta 120, nota hasta 300.
   - Funciones de RF-8704 y `shipment_history(p_id uuid) returns jsonb` (del más nuevo al más viejo: `action` create/edit/arrive/undo/void,
     `actor`, `at`, `data`). `security definer`, `search_path = ''`, revoke/grant explícitos, comentario en español.
   - Quién: cargan Compras, `general_manager` y `admin`. La jefa (`manages_branch`, incluye turno) y la encargada ven los suyos y marcan la
     llegada. Los demás roles y las cuentas inactivas, `forbidden`. **No uses `scoped_branch(es)`**: para un rol desconocido dan todas.
   - `shipments_list(p_day)` devuelve `{day, today, can_edit, branches, shipments, sheet}`. `shipments`: los que ya estaban cargados ese día y
     están en tránsito, o llegaron o se anularon en los últimos 62 días; con `branch`, `in_transit` y `late` calculados para `p_day`,
     `updated_by_name`, `expected_time` como `HH:MM`. `sheet` (solo quien carga): `revision` (0 si no hay), `ready_at`, `ready_by_name`,
     `note_phones`, `note_appliances`, `stock_phones`, `stock_appliances` (arreglos de ids ordenados). `p_day` futuro → `invalid_input`/`day`.
   - Sin `revision` crea. Si el id existe con los mismos datos, devuelve lo que hay sin escribir; con otros, `stale_revision`. Con `revision`,
     corrige. Bloquea la fila antes de comparar; dos altas simultáneas del mismo id no deben dar error crudo de clave duplicada.
   - Detalles de `invalid_input`: `id`, `branch`, `line`, `units`, `supplier`, `origin_city`, `dates`, `expected_time`, `tracking`, `carrier`,
     `contact`, `note`, `closed`, `arrived_on`, `reason`, `day`, `stock`. Nunca un error de conversión crudo. Fechas: a un año de hoy como
     máximo; llegada estimada no anterior a la salida. Llegada real: entre `coalesce(sent_on, loaded_on)` y hoy; null deshace.
   - Orden: permiso → existe → alcance → revisión → cerrado → datos.
   - `shipment_day_save` guarda solo el parte de hoy (hora de La Paz). Alta, corrección, llegada, deshacer y anulación de un envío quitan
     «Listo» del parte de hoy y suben su `revision`.
   - Compras no llega a clientes: la política `referrers_read` la excluye; `phone_available` responde `forbidden` (parche que falle en voz
     alta si el texto no está, sin copiar la función entera); y `prospects_block_purchasing`, disparador `before insert` en `prospects`.
     Nada cambia para los demás roles.
3. `specs/087-reporte-noche/reversion-087-paso-1.sql`: deja todo como antes. El valor del enum no se puede quitar: dilo en un comentario, y que
   falle si todavía hay cuentas de Compras.

## App
4. Rol: `types.ts` (`purchasing`, «Compras», `homePath`), `access.ts` (`canManageTransit`, `canSeeTransit`), `UserForm.tsx` y
   `supabase/functions/admin-users/index.ts` (se crea sin sucursal, solo desde Sistemas).
5. `src/features/transit/`: `logic.ts` (puro, según la prueba), `api.ts`, `TransitPage.tsx`, formulario en `Dialog`, `exportTransit.ts` (Excel con
   `exceljs` por import dinámico, dos tablas y total) y la imagen PNG con canvas, sin dependencias nuevas.
6. Pantalla `/transito`, ruta con carga diferida, en el grupo «Día a día» después de «Captaciones», y sola para Compras:
   - Arriba: día, celulares en camino, electro en camino y atrasados.
   - Tabla de envíos con buscador, filtro por columna (`ColumnFilter`), orden y filtros en la URL. Estados: En camino, Atrasado, Llegó, Anulado,
     con texto además de color. A 360 px se lee sin desborde de la página.
   - «Nuevo envío», «Corregir», «Llegó» (pide el día, hoy por defecto), «Deshacer llegada», «Anular» (motivo y confirmación), «Historial».
   - Proveedor, ciudad, transporte y contacto sugieren lo ya usado (`datalist`).
   - Parte del día (solo quien carga): sucursales que enviaron stock por línea, notas y «Marcar listo».
   - «Descargar Excel» y «Descargar imagen», solo para quien carga.
   - `stale_revision`: «Otra persona cambió este envío. Vuelve a abrirlo.», y lo escrito no se pierde.
   - Si no se puede leer, se dice; nunca un cero en su lugar.
7. Constitución 1.4.0 (RF-8716): solo autorízala como dice la spec y anota el motivo; suma Compras a la lista de roles.

## Límites
- UI en español, código en inglés, TypeScript estricto sin `any`, `async/await`. Sin dependencias nuevas. JS inicial ≤ 170 KB.
- No toques Planificación, Estrategias, Metas ni el Panel. En `nav.tsx` y `router.tsx`, cambios mínimos: la 086 también los edita.
- Sin commit, push, `config.toml` ni `.env*`. No tienes Docker: QA corre la base. Relee el SQL entero.
- Corre `npx vitest run`, `npx tsc -b` y `npx eslint` de lo que tocaste.

## Qué entregar
Resumen corto: archivos, dónde se resuelve cada requisito, resultado de las pruebas, decisiones propias y dudas.

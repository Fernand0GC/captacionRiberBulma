# Encargo · 087 paso 1 · Correcciones de QA

Lee `../spec.md` (H1) y `paso-1.md`. Mismos límites: sin commit, sin push, sin tocar pruebas existentes ni otras pantallas.
Estado: pgTAP 92/92, Vitest 1117/1117, tsc y lint correctos, navegador 43/43. No rompas nada de eso.

## A · Pantalla (`src/features/transit/`)
1. **Fechas en día/mes/año** en todo texto visible: descripción de los diálogos (hoy `2026-12-30`) e historial (salida, llegada, «Llegó el»).
   Usa un solo formateador compartido por la página y el diálogo.
2. **Horas en 24 h y sin segundos** (spec 054): `when()` muestra hoy «1:44:09 p. m.»; debe ser `30/12/2026 13:44`.
   En el historial, `15:30:00` debe ser `15:30`.
3. **Hora estimada con `Time24Field`**, el campo de la spec 054, en vez de `type="time"`. Vacía sigue siendo válida y no pierde una hora
   guardada fuera de los múltiplos de 5. Sigue enviándose como `expected_time` en formato `HH:MM` o vacío.
4. **Historial que diga qué cambió**: el alta muestra todos los datos; cada evento posterior muestra solo los campos que difieren del
   anterior visible, como «Cantidad · 4 → 5». Un campo vacío se lee «Pendiente». Función pura `eventChanges(anterior, nuevo, branches)` en `logic.ts`,
   junto a `formatDay` y `formatWhen`. Contrato: `tests/unit/transit087_history.test.ts` (ya en rojo; no lo cambies).
5. **Columna «Detalle y acciones»** más ancha desde `xl`, y más angostas Línea, Cantidad y Estado, para que el detalle no se parta en
   renglones de dos palabras. Sin desplazamiento horizontal a 1366 px ni a 360 px.
6. Zona táctil de «Marcar listo» de al menos 40 px, como las demás casillas del parte.
7. Hora estimada sin fecha: la tabla muestra «Pendiente · 15:30» en vez de ocultar la hora.
8. Historial y parte: si `acting_by` / `ready_acting_by` viene con nombre, muestra «Admin Prueba como Gerente Prueba».
9. Comprueba que la app no llame `my_rejections`, `my_capture_stats` ni `my_captures` con una cuenta de Compras; si lo hace, evítalo.

## B · Base (edita `20270103000200_shipments.sql`; todavía no se publicó)
Contrato: `supabase/tests/shipments_087_test.sql`, actualizado por QA. No lo cambies.
1. **Compras no ve clientes aunque la cuenta ya los haya registrado.** Igual que `phone_available`: parche sobre la definición vigente, que
   falle en voz alta si la guarda no está. `my_captures`, `my_rejections`, `my_capture_stats` y `agenda_day` responden `forbidden` a Compras.
   Nada cambia para los demás roles. `my_rejections` hoy solo exige sesión: no le agregues otra exigencia para los demás.
2. **El primer «Listo» no tapa un envío no visto.** `shipment_record` crea la fila de hoy si falta (`insert … on conflict do update`), con
   revisión 1 y sin «Listo». Así un parte abierto con revisión 0 da `stale_revision`. Corrige el comentario que afirma que ya protegía.
3. **«Actuar como» (spec 027).** `shipment_events.acting_by` y `shipment_days.ready_acting_by`, uuid a `profiles`, con
   `public.acting_actor()`. `shipment_history` devuelve `acting_by` (nombre o null) y `shipments_list.sheet`, `ready_acting_by` (nombre o null).
   Al quitar «Listo» también se limpia. Nombra las columnas en el `insert` de eventos.
4. `shipment_day_save` revisa el día antes que la revisión.
5. Actualiza `reversion-087-paso-1.sql`: deja las cuatro funciones de B1 exactamente como estaban.

## Entrega
Corre `npx vitest run`, `npx tsc -b`, `npx eslint src tests` y `npx vite build`. Resumen corto: qué cambió, resultados y dudas.

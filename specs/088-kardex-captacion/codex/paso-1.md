# Encargo para Codex · Spec 088, kárdex que se llena en Captación

## Dónde trabajas
- Solo este worktree: `/Users/daniel/Documents/RB-union/worktrees/captacion-087`, rama `feat/088-kardex-captacion`.
- Lee `specs/088-kardex-captacion/spec.md`: manda. Contratos exactos, no los cambies (si uno parece mal, dilo): `supabase/tests/kardex_088_test.sql`,
  `tests/unit/kardex088.test.ts`, `tests/unit/kardex088_autosave.test.ts`, `tests/unit/nav_groups_081.test.ts`.
- **No edites** migraciones anteriores a `20270105000100_kardex_entry.sql`: están en producción.

## 1 · Base: `supabase/migrations/20270105000100_kardex_entry.sql`
- Sigue el estilo de `20270104000100_night_report.sql` y `20270103000200_shipments.sql`: `security definer`, `search_path=''`, revoke/grant explícitos (también a `service_role`), comentarios en español.
- Permisos con `_daily_sales_access`; plazo D5 en una sola función interna. Orden de los rechazos: `forbidden`, `invalid_input/branch` (no está en `riber_branches`; en `kardex_get`, solo si la sucursal no existe),
  `invalid_input/day`, `already_closed`, `day_closed`, `stale_revision`, contenido.
- Bloquea sucursal y día antes de comparar la revisión: dos primeros guardados a la vez no pueden pasar los dos.
- La elección D2 (cerrado gana, empate Captación) y el «último cerrado» (D8; `reopen_requested` cuenta como cerrado) viven en una sola función interna que usan `night_kardex` y `kardex_get`.
- Al guardar normaliza: solo las claves del contrato, nombre y motivos recortados y sin espacios repetidos. `from_branch`/`to_branch`: id existente y distinto de la propia sucursal.
- `kardex_get` no escribe. `previous.items` agrupa por clase y `kardex_key`, suma y omite saldos en cero. `incoming`: envíos de hoy en `kardex_entries` de otras sucursales con `to_branch` = esta. `arrived`: `shipments` no anulados con `arrived_on` = día.
- `night_kardex`: mismas claves de hoy más `source` y `differs`; para Captación `closed_by` es el nombre, `read_at` es `updated_at`, `failed_at` null, `mismatches` cuenta los finales negativos, `classes` lleva las cinco clases con los diez conteos.
  `differs` compara vendidos y saldo (final + garantía + prestados) por clase y `kardex_key`.
- `kardex_reopen` y `kardex_close` escriben `kardex_entry_events` con la copia. Guarda `acting_actor()` siempre.
- `mcp_catalog`: solo si existe, agrega `kardex_get` como `read`, área `noche` (mira 20270104000200). Las que escriben, no.
- Reversión en `specs/088-kardex-captacion/reversion-088.sql`: devuelve `night_kardex` a su versión anterior y quita lo nuevo.

## 2 · Lógica: `src/features/kardex/{logic,autosave}.ts`
Pura y con las firmas de las pruebas. `problems` devuelve `{code, class?, name?, message}` con el texto en español para la persona. Reutiliza `classes` y `labels` de `night/logic.ts` solo si no arrastra ese módulo a la carga
inicial; si conviene, muévelos a un archivo chico compartido.

## 3 · Pantalla: `/kardex`, «Kárdex», grupo «Día a día», después de Captaciones; `canFillKardex` en `access.ts`; carga diferida
Se usa sobre todo en un celular de 360 px, de noche, con hasta 92 equipos. Un solo diseño para celular y escritorio.
- Arriba: día (parámetro `dia`), sucursal (solo quien tiene varias, parámetro `sucursal`), estado («Sin empezar», «En borrador», «Cerrado · quién · hora») y el guardado («Guardando…», «Guardado 19:05», «Sin guardar · reintentando», «Otra persona lo cambió · Recargar»).
- Avisos de H1.6, cortos, solo si hay algo que decir. Ejemplo: «Santa Cruz te envió hoy 2 SPARK 3 4-128».
- Cinco secciones plegables, con «Vendidos: 3 · Sistema: 4 · Falta 1» y la hora de lectura del sistema. Sin lectura: «Sin dato».
- Cada sección es una tabla: Equipo, Inicial, Ingresos, Vendidos, Otras salidas, Final. Cada columna con filtro y orden como `ColumnFilter`, más un buscador general, «Limpiar filtros» y el filtro «Solo con movimiento». A 360 px no debe
  desbordar la página; la tabla puede desplazarse por dentro con el equipo fijo.
- Tocar un equipo abre debajo sus campos con etiqueta (usa `NUMERIC_INPUT` y `digits`): inicial y motivo si cambió; de proveedor o de cobros según D10; de otra sucursal y cuál; vendidos; enviados y a cuál; ajuste y motivo; garantía; prestados; final en
  vivo, en rojo si es negativo. Campo vacío = 0. Áreas táctiles de 44 px. «Quitar» solo si el equipo no tenía saldo anterior.
- «Agregar equipo» en cada sección: buscador con el catálogo, o escribir uno nuevo. Si ya está, abre ese; si hay parecidos, los muestra y deja elegir «Es otro equipo».
- Observación del día, hasta 500 letras.
- «Cerrar kárdex»: primero `flush`; si hay problemas los lista y cada uno abre su equipo; si las ventas no coinciden, un diálogo las muestra y pide confirmar. Usa `Dialog` y `Button` de `src/ui`.
- «Reabrir» con motivo si `can_reopen`. Cerrado o sin permiso: los mismos datos, solo lectura.
- Salir de la pantalla, cambiar de día o de sucursal con algo pendiente: guarda antes de irse; si no puede, pregunta. También `beforeunload`. Nunca mezcles el borrador de una sucursal o un día con otro. Una relectura en segundo plano no pisa lo que se está escribiendo.
- Mensajes de error en español, sin códigos.
- Reporte de la noche › Kárdex: columna «Llenado en» y aviso si `differs`.

## Límites
TypeScript estricto sin `any`, `async/await`, sin dependencias nuevas, componentes chicos, estilo del repo. JS inicial ≤170 KB gzip. Sin commit, push, `.env*` ni red. No tienes Docker: QA corre la base, así que relee el SQL entero contra la prueba.
Corre `npx vitest run`, `npx tsc -b`, `npx eslint src tests` y `npx vite build`.

## Qué entregar
Resumen corto: archivos, resultado de las pruebas, decisiones propias y dudas.

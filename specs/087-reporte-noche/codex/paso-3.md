# Encargo para Codex · Spec 087, pasos 2 a 4, parte B: pantallas

Mismo worktree y límites que `paso-2.md` (ya hecho y verde: pgTAP 104/104, Vitest 1158). Lee `../spec.md` H2, H3, H4 y D2, D3, D4. **No edites** `20270103*`. No cambies
pruebas; las de menú (`nav_groups_081`) y lectura (`riber087`) ya traen el cambio esperado y están en rojo.

## 1 · Corrección
`readSales`: si entra una venta mientras se lee, el conteo final cambia y hoy se descarta la sucursal. Acepta el resultado si lo leído está entre el conteo anterior y
el posterior, ambos incluidos. Fuera de ese rango sigue siendo una falla.

## 2 · Pantalla `/reporte-noche` (`src/features/night/`)
Carga diferida, `canSeeNight`, menú «Reporte de la noche» en «Día a día» después de «Captaciones». Todo cálculo sale de `logic.ts`; la pantalla no suma.
- Arriba: día (`dia` en la URL, hasta hoy), sucursal (`sucursal`, «Todas» o las del alcance), «Actualizar» y pestañas `Reporte`, `Comparativas`, `Kárdex` (`vista`).
- Con el día de hoy se vuelve a consultar cada 5 minutos. Dice «Leído a las HH:MM» (24 h, La Paz; si difiere entre sucursales, la más vieja). Si la última lectura falló: «No se pudo
  actualizar a las HH:MM. Se muestra lo anterior.»
- Estados: cargando; error con «Reintentar»; un día sin ninguna lectura: «No se guardó el reporte de ese día.» (hoy: «Todavía no hay lectura de hoy.»); después del 14/01/2027:
  «Falta conectar el sistema nuevo.», conservando lo guardado. **«Sin dato» escrito, nunca cero ni vacío.**
- Las tablas llevan buscador, embudo por columna (`ColumnFilter`), orden y todo en la URL, como `TransitPage`. Sucursal fija a la izquierda, desplazamiento dentro de su recuadro, fila «Total» al
  final fuera del orden y del filtro: el total es siempre el del alcance elegido y lo dice («Total de 11 sucursales»). Encabezados cortos y agrupados. A 360 px la página no se desborda.

**Reporte**, en este orden: tarjetas (vendidos hoy: celulares, electro, menor; en tránsito; en cobros); ventas del día por clase, crédito y contado, con la columna «Cargado a mano» cuando difiere del
sistema (los dos números, con aviso de texto); existencias, en tránsito, en cobros y garantía; acumulado del mes y mes anterior; metas (celulares y electro: meta, lleva, falta, % y las cuatro semanas,
con la semana en curso marcada). «Sin meta: …» nombra las sucursales. Si Compras no marcó «Listo», lo dice junto a «En tránsito». «En cobros» sin dato: «Sin dato · último 27/12».
«Descargar Excel» con `reportSheet` y `exceljs` diferido: encabezado fijo, total y nombre `reporte-noche-AAAA-MM-DD.xlsx`; horas en 24 h y fechas día/mes/año.

**Comparativas**: tabla del mes contra julio y noviembre al mismo día (crédito, contado, total y variación en %, con signo y texto, no solo color); días de stock con menos de 7 en rojo y «Bajo»;
gráfico de tres líneas en SVG propio (sin dependencia), con selector de línea y «Acumulado / Solo ese día», leyenda, ejes, valores al pasar o enfocar, y una tabla equivalente desplegable para
lector de pantalla; el mes del reporte resaltado y los otros en tonos más suaves; más vendidos del mes por modelo, marca o tipo, los 10 primeros con «Ver todos».

**Kárdex**: una fila por sucursal: estado («Cerrado» con quién y hora, «En borrador», «Pide reabrir», «Falta», «No se pudo leer», «Sin lectura»), reaperturas, equipos que no cuadran, y diferencia de
ventas y existencias finales con el sistema por clase (solo si hay los dos datos; el cálculo, puro y en `logic.ts`). «Ver detalle» pide `night_kardex` con esa sucursal: equipos
con inicial, ingresos, vendidos, enviados, ajustes, garantía, prestados y final; los que no cuadran primero; y aparte, garantías y prestados. No corrige nada: dilo en una línea.

## 3 · «En cobros» en Metas › Ventas del día (`DailySalesTab.tsx`)
Un recuadro «En cobros» con dos casillas (Celulares, Electro), quién y cuándo lo cargó, y «Guardar». Usa `held_units_get/save`. Solo lectura si `can_edit` es falso. Vacío no es cero: sin cargar, las casillas
van vacías y dice «Sin cargar». Explica en una línea: «Equipos que Cobros tiene en custodia al cierre del día.» No cambies nada más de esa pantalla.

## 4 · Preguntas (RF-8714): `supabase/migrations/20270104000200_night_mcp.sql`
Solo si existe `public.mcp_catalog`: agrega las lecturas `night_report`, `night_comparison`, `night_kardex` y `shipments_list`. La forma de la tabla está en el worktree
`../captacion-083/supabase/migrations/` (solo lectura). Idempotente; si la tabla no existe, no hace nada. No la modifiques. Súmalo a la reversión.

## Entrega
Español en la UI, nombres de rol y textos claros para quien vende. Reutiliza `src/ui`, `TransitPage` (extrae lo común solo si simplifica) y `src/features/monitoring/xlsx.ts`. JS inicial ≤ 170 KB.
Corre Vitest, `tsc -b`, ESLint y `vite build`. Resumen corto: archivos, resultados, decisiones y dudas.

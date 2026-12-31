# Especificación: el Reporte de la noche lee del sistema nuevo (v3)

**Rama**: `feat/089-fuente-v3` (worktree `RB-union/worktrees/captacion-union-mcp`) · **Creada**: 2026-12-31 ·
**Estado**: Paso 1 implementado en local (2026-12-31): base 38/38, lógica 1.246/1.246, navegador 13/13 y repetición de 087 y 088 (51/51 cada una), ensayo de pase y reversión correcto. **Falta el sí del usuario para producción** (`pase/README.md`). **v3 en pausa por decisión del usuario (2026-12-31): por ahora solo las fuentes de hoy.** Vigente: paso 1.

**Origen**: riesgo «14/01/2027» de la spec 087. Pedido del usuario, 2026-12-31.

## Qué resuelve

Riber Bulma se muda de Firestore y Supabase v2 a Supabase v3 en una noche. Desde ese momento lo que Captación lee queda congelado.
Gerencia y jefas deben seguir viendo cada noche ventas, existencias y kárdex, sin un día vacío ni con datos viejos.

## Evidencia (2026-12-31, código y documentos de `riber-bulma-app`, `origin/main` `fbe78e11`; no se consultó v3)

- **El corte se adelanta: será antes del 14/01, sin día definido** (CAMBIOS-AL-PLAN 2.223, 31/12).
- **Captación tiene escrito `2027-01-14` en dos funciones** (`riber_sync_plan`, `night_report`). Si el corte es antes, hasta el 14 seguiría
  leyendo la base congelada: mostraría ventas en cero con hora de lectura reciente. Es el riesgo mayor.
- v3 ya recibe una copia continua de Firestore y de v2: se puede leer antes del corte y comparar.
- Dónde queda cada dato:

| Dato | Hoy | En v3 |
|---|---|---|
| Ventas | Firestore `sells` | `core.sales` (`created_at`, `sale_type`, `state`) con `core.v_sale_product` (`is_semi_new`, `brand`, `model`, `product_snapshot`) |
| Existencias nuevas | `inventory.quantity` | `core.inventory_lots` (`stock_quantity`, `reverted_at is null`) |
| Semi nuevos y prestados | `returned` | `core.semi_new_items.status` (`available`, `loaned`) |
| Garantías abiertas | `guarantee.warrantyStatus` | `core.guarantees.status` en `garantia`, `en_tienda`, `enviado` |
| Kárdex | v2 `kardex_reports` | `public.kardex_reports`, misma forma |
| Sucursal | clave de Firestore | `public."branchOffices".firebase_doc_id` |

- En v3, `anon` ya no lee `public`: **la llave pública con que hoy se lee el kárdex no servirá**.
- Diferencia conocida: unas pocas fichas de Firestore no coinciden con sus lotes (Rurrenabaque, Cobija y Trinidad en diciembre). v3 usa los lotes.
- La Puerta ya tiene bases SQL de solo lectura con usuario propio y columnas cerradas (`rb-mcp`, specs 015 y 016). Devuelve hasta 200 filas.

## Decisiones propuestas

- **D0 · v3 no se usa todavía** (usuario, 2026-12-31: «no podemos ocupar aún la v3, solo la v2»). Captación sigue leyendo lo de hoy: Firestore por la Puerta y
  el kárdex de v2. No se piden accesos, no se consulta ni se prueba contra v3. Los pasos 2 a 5 esperan su autorización.
- **D1 · Cuando se autorice, conectar antes del corte y comparar** (en pausa). Razón: la copia ya existe y la noche del corte solo se cambiaría un interruptor.
- **D2 · Por la Puerta, con una base nueva `comercial`** y usuario `mcp_comercial`, de solo lectura. Razón: mantiene D8 de la 087 y repite un patrón ya probado.
- **D3 · Solo las columnas necesarias**: ni precios, ni clientes, ni series. Cumple D9 de la 087.
- **D4 · Se suma en SQL**, no fila por fila: una consulta trae el mes de todas las sucursales en vez de cientos de páginas.
- **D5 · El día del corte es un ajuste guardado**, no una fecha en el código. Sin día, rige el 14/01/2027. La fuente `v3` se agrega recién con el paso 3.
- **D6 · Después del corte nunca se guarda una lectura de `firestore`.** El reporte dice «Falta conectar el sistema nuevo» y conserva lo guardado.
- **D7 · Venta válida**: `state` distinto de `annulled` y `returned`. Equivale a descartar `deleted` y `cancel`.
- **D8 · Un producto sin clase reconocible no se adivina**: se cuenta aparte y se avisa en la comparación.
- **D9 · Los meses cerrados no se releen**: julio, noviembre y diciembre quedan como se guardaron.

## Historias

**H1 · Protección (P1, no depende de nadie).**
1. **Dado** un corte guardado para el 09/01, **cuando** corre la lectura el 10/01 con fuente `firestore`, **entonces** no lee ni guarda nada.
2. **Entonces** el reporte del 10/01 avisa que falta conectar, y el del 09/01 se ve completo.
3. Solo Gerencia general y Sistemas cambian el ajuste, desde el Reporte de la noche; queda quién y cuándo.
4. **Dado** que la fecha se anota tarde, **entonces** lo ya guardado de días posteriores al corte no se muestra ni suma: dice «sin dato», nunca cero. No se borra: si la
   fecha estaba mal, se corrige y vuelve.
5. El kárdex llenado en Captación sigue igual después del corte, y no avisa diferencias contra ventas que ya no llegan.
6. «Día del corte» es el **último día** con datos del sistema actual.

**H2 · Lectura desde v3 (en pausa, D0).**
1. **Cuando** la fuente es `v3`, **entonces** guarda ventas, existencias, garantías y kárdex con la misma forma de hoy; las pantallas no cambian.
2. **Dada** una sucursal que falta en la respuesta, **entonces** queda como fallida y conserva lo anterior. Nunca cero.
3. **Dada** una respuesta recortada por la Puerta, **entonces** no se guarda.

**H3 · Comparación en paralelo (en pausa, D0).**
1. **Cuando** se pide comparar, **entonces** lista por sucursal y clase las diferencias entre las dos fuentes y no guarda nada en el reporte.
2. Se pasa a `v3` con tres días iguales o con cada diferencia explicada.

**H4 · Noche del corte (en pausa, D0).** Se guarda la última lectura, se cambia la fuente y se comprueba la primera lectura. Volver atrás es cambiar el ajuste.

## Requisitos

- **RF-8901** `night_source` (una fila): `source` (solo `firestore` en el paso 1), `cutover_day date`, `updated_by`, `updated_at`. RLS y sin acceso directo.
- **RF-8908** `night_report`, `night_comparison`, `night_kardex` y `kardex_get` ignoran lecturas de Riber Bulma posteriores al corte. `night_summary` lo hereda.
- **RF-8902** `night_cutover_set(p_cutover_day date) returns jsonb`: `general_manager` y `admin`. Errores: `forbidden`, `invalid_input`.
- **RF-8903** `riber_sync_plan()` suma `source`; `last_day` sale del ajuste: el día del corte.
- **RF-8904** `riber_sync_save` y `kardex_sync_save` rechazan un día posterior al corte si la fuente es `firestore`, aunque la función publicada sea la vieja.
- **RF-8905** `night_report` toma `last_day` del ajuste. `disconnected` solo si la fuente es `firestore` y ya pasó el corte.
- **RF-8906** (en pausa) Lector `v3` en `supabase/functions/riber-sync/source.ts` y reglas puras en `_shared/riber.ts`. No cambia lo que se guarda.
- **RF-8907** (en pausa) Puerta: base `comercial`, variable `COMERCIAL_BD_URL`, solo en la llave de Captación. Es una spec corta de `rb-mcp`.

## Plan y tareas

Cada paso: pruebas en rojo → Codex → QA → refactor solo si hace falta → QA de nuevo → revisión independiente.

| Paso | Tareas | Depende de |
|---|---|---|
| 1 Protección | T1 pgTAP de RF-8901 a 8905 · T2 Vitest del aviso y del plan · T3 migración y función · T4 QA y pase | Nadie |
| 2 Acceso (en pausa) | T5 `acceso.sql`, `comprobar.sql` y `revertir.sql` · T6 base `comercial` en la Puerta · T7 crear el usuario en v3 | Sí del usuario y de Sistemas |
| 3 Lector v3 (en pausa) | T8 Vitest con respuestas simuladas: clases, estados, sucursal ausente, recorte · T9 lector · T10 comparación | Paso 2 para probar con datos reales |
| 4 En paralelo (en pausa) | T11 comparar tres días y explicar diferencias | Paso 3 |
| 5 Corte (en pausa) | T12 cambiar la fuente · T13 comprobar la primera lectura · T14 retirar la llave vieja del kárdex | Sistemas |

**Si el corte llega antes de autorizar v3**, el paso 1 evita datos falsos: desde ese día no hay ventas ni existencias nuevas, el reporte avisa y el kárdex se sigue llenando en Captación (088).

## Criterios de éxito

- Ninguna noche con ventas en cero por leer una base congelada.
- Tres días comparados con diferencias en cero o explicadas antes de cambiar la fuente.

## Preguntas para Sistemas

Ahora solo hace falta la 1. Las demás, cuando se autorice v3.

1. ¿Qué día es el corte? Avisar apenas se defina; hoy figura «antes del 14/01».
2. ¿Autorizan un usuario de solo lectura en v3 con las tablas de arriba, sin precios ni clientes? ¿Quién lo crea?
3. Las ventas nuevas hechas en v3, ¿usan `annulled` y `returned` igual que las copiadas?
4. Una venta copiada sin lote ni semi nuevo, ¿dónde guarda la categoría del producto?
5. La noche del corte, ¿hay que apagar este usuario, como `mcp_planillas`, y cuándo se vuelve a encender?
6. ¿El kárdex diario se seguirá escribiendo en `public.kardex_reports` desde la primera mañana?

## Fuera de alcance

Escribir en v3, pagos, cartera, clientes y las otras lecturas de la Puerta que cambian con el corte (`bd_riber__*` de Visión).

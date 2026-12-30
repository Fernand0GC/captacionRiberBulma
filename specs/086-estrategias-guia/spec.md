# Especificación: Planificación · Estrategias con guía, meta y autollenado

**Rama**: `feat/086-estrategias-guia` (sale de `origin/main` `0bd3a07`, worktree `RB-union/worktrees/captacion-086`) ·
**Creada**: 2026-12-30 · **Estado**: Implementada en local (2026-12-30): Vitest 1104, pgTAP 84, navegador 48. Sin commit, push ni producción.

**Origen**: artefacto «Estrategias y simulacro de asignación» (`d0ec7878-bd93-4503-a541-08ad980dce1a`, versión
`1798571408-4ed4`), pestaña «Para Sistemas». Su base de datos está vacía: el contenido vigente es el de su código, copiado en
`insumo-estrategias.json` (141). Extiende el catálogo de la 003/004, «+ Agregar otro» (004), la copia del día (007/064), la
lista de llamadas (056) y «No corresponde» (062).

## Qué resuelve

Quien planifica escribe a mano la meta y las indicaciones de cada tarea, o las deja vacías. Con esta spec cada subcanal guarda
cómo se realiza, su meta y un ejemplo de resultado; al asignar, esos campos se llenan solos y se pueden corregir. Gerencia y
jefe de ventas mantienen ese contenido sin pedir un cambio a Sistemas.

## Evidencia (producción, solo lectura, 2026-12-30)

Consultas: `qa/diagnostico-catalogo.sql` y `qa/diagnostico-copias.sql`. Tareas desde el 2026-12-01.

- 145 subcanales, 141 activos. Las 141 del artefacto existen con nombre idéntico, activas, y coinciden en contactos / lista /
  compartidas / sin meta, con una salvedad: un subcanal de lista de llamadas pide **además** compartidas (ver «Por validar»).
- 8.257 tareas: 3.791 (46 %) sin indicaciones. De 507 de Calle, 57 (11 %) sin lugar.
- Duración mediana de una tarea: 30 minutos.
- 5.161 bloques persona+horario: 1.291 (25 %) con varios subcanales; 394 con más de uno con meta; máximo 9.
- 3.775 tareas (46 %) repiten una igual de los 3 días anteriores; 1.314 con el mismo texto.
- Ninguna tarea en subcanales pausados. La 077 no está en producción.

## Cómo encaja en el sistema

- **Se extiende**: `org_subchannels` (una «estrategia» de la pantalla nueva = un subcanal), `org_assignments`, `org_upsert`,
  `org_save_many`, `org_list`, `org_copy_day_v2`, `AssignmentDialog`,
  `ResultDialog`, el aviso de «Copiar día», el menú.
- **Se reutiliza**: `org_goal_flags`, `org_call_list_flag`, `org_norm`, `readGoals`, `suggestedTimes`, tabla con filtros por
  columna y exportación a Excel de la app.
- **No se toca**: canales, subcanales, volanteras, freelancers, «No corresponde», «Agregar otro», selección múltiple, reglas de
  cruce, cierre del día, reportes, y la pantalla Catálogo (sigue siendo de Sistemas).

## Vocabulario

- **Estrategia** (pantalla nueva): un subcanal con su guía. En la base, «strategy» sigue siendo Calle/Tienda.
- **Guía**: indicaciones, ejemplo de resultado, cuándo toca, metas sugeridas y lugar obligatorio de un subcanal.
- **Sugerido**: valor calculado desde la guía. **Manual**: valor que escribió la persona.

## Decisiones

- **D1 · Editan Gerencia, jefe de ventas y Sistemas** (usuario, 2026-12-30). La lista es una para todas las sucursales: un
  cambio del jefe de ventas afecta a todas y queda en el historial.
- **D2 · Con varios subcanales, el tiempo se reparte en partes iguales** entre los que tienen meta por hora (usuario,
  2026-12-30). Las metas fijas y los subcanales sin meta no consumen tiempo. Evita pedir 90 llamadas en 2 horas.
- **D3 · Bloqueo en tareas nuevas** (usuario, 2026-12-30): sin indicaciones no se guarda; sin lugar tampoco, si algún subcanal
  marcado lo exige. Vive en la pantalla: la base no lo rechaza, para no romper la app instalada anterior, la copia ni el MCP. Al editar una
  tarea existente solo avisa.
- **D4 · Las 24 metas escritas solo en el texto no pasan a número** (usuario, 2026-12-30). Cambiarían los totales de Metas;
  Ventas las decide una por una en la pantalla.
- **D5 · Canales nuevos: solo Sistemas**, en Catálogo (usuario, 2026-12-30).
- **D6 · Lo manual nunca se pisa.** Cambiar hora, lista o subcanales recalcula solo lo que sigue sugerido. El prototipo lo pisaba.
- **D7 · Cada subcanal lleva sus propias indicaciones.** El prototipo ponía solo las del primero.
- **D8 · No se elimina; se pausa.** Tampoco se cambia de canal una estrategia: descuadraría reportes. Se duplica en el otro canal.
- **D9 · Las guías son columnas de `org_subchannels`**, relación 1 a 1. **El historial va en tabla propia**: `audit_log.row_id`
  es `uuid` y los subcanales usan `smallint`.
- **D10 · Redondeo**: lista hacia arriba; metas al entero más cercano, mínimo 1; efectivas nunca mayores que la lista.
- **D11 · Las tareas ya creadas no cambian** cuando cambia la guía: guardan su propio texto y sus números, como hoy.
- **D12 · El ejemplo de resultado se lee de la guía vigente**, no se copia a la tarea: es una ayuda, no un dato.
- **D13 · La copia actualiza lo automático** (usuario, 2026-12-30). Cada tarea recuerda qué campos se llenaron solos. Las tareas
  anteriores a esta spec cuentan como manuales: solo se completan sus indicaciones vacías.
- **D14 · Lo pausado no se copia** (usuario, 2026-12-30), y el aviso lo nombra. Vale si está pausado el subcanal, el canal o Calle/Tienda.
- **D15 · Encargada y supervisor ven «Estrategias» en solo lectura** (usuario, 2026-12-30). El auxiliar no ve la pantalla.
- **D16 · Se cargan las 141 tal cual** (usuario, 2026-12-30), incluido el texto equivocado de «Preparacion de formularios». Ventas
  corrige en la pantalla. Costo aceptado: hasta entonces, el personal verá ese texto.

- **D17 · Precisiones de la revisión independiente** (Claude, 2026-12-30, derivadas de D2, D6, D10 y D13):
  - Al editar, cambiar de canal o subcanal conserva lo manual y cambia solo lo sugerido. «Volver a lo sugerido» toma todo de la guía.
  - Al editar, el tiempo se reparte igual que al crear y al copiar: entre las tareas activas de la misma carga (`batch_id`).
  - Al copiar, si la meta manual supera la lista automática, sube la lista (es lo sugerido) y el texto usa ese número.
  - Al copiar, si el catálogo ahora pide una lista o meta que la tarea no tenía, se completa con la guía y queda como automática.
    No toca «No corresponde».
- **D18 · Se publica primero la base y después la app; para volver atrás, primero la app.** La app nueva manda las indicaciones por
  subcanal y la función anterior las ignora sin avisar.
- **D19 · Dos correcciones a la carga** (usuario, 2026-12-30: «arregla la dos»; contenido propuesto por Claude según el uso real en producción).
  «Preparacion de formularios» lleva su propio texto (cambia D16 solo ahí). «SEGUIMIENTO A LA WEB» deja de pedir compartidas: ninguna tarea
  tuvo nunca esa meta. Ventas puede cambiar ambas en la pantalla.

## Clarifications

### Session 2026-12-30

- Q: Al copiar un día, si la estrategia cambió, ¿qué indicaciones y meta lleva la copia? → A: Se actualiza lo automático, se
  conserva lo manual y se completan las indicaciones vacías (D13).
- Q: ¿Qué pasa al copiar una tarea de una estrategia pausada? → A: No se copia y el aviso dice cuáles (D14).
- Q: ¿Quién ve «Estrategias»? → A: Quienes editan, más encargada y supervisor en solo lectura (D15).
- Q: ¿Cómo se cargan las 20 estrategias con texto genérico o equivocado? → A: Las 141 tal cual (D16).

## Historias

### H1 · Mantener las estrategias (P1)

1. **Dado** el jefe de ventas, **cuando** abre «Estrategias», **entonces** ve nombre, dónde, canal, cuándo toca, meta, estado y
   último cambio, con filtro por columna y buscador por nombre o texto.
2. **Cuando** crea una estrategia en un canal existente, **entonces** aparece en «Nueva asignación» de todas las sucursales.
3. **Cuando** cambia la meta de 6 a 8 por hora, **entonces** las tareas nuevas usan 8 y las ya creadas no cambian.
4. **Cuando** pausa una estrategia, **entonces** deja de ofrecerse y sus tareas siguen visibles.
5. **Cuando** escribe la meta, **entonces** una vista previa muestra el resultado para un horario de ejemplo.
6. **Permisos**: encargada y supervisor abren la pantalla sin botones de edición; el auxiliar no la ve. Auxiliar, volantera, encargada, supervisor y Cobros no guardan (`forbidden` en la base), aunque tengan «Planificar».
7. **Errores**: nombre repetido en el canal (sin distinguir mayúsculas ni tildes) → «Ya hay una estrategia con ese nombre en ese
   canal.»; sin indicaciones → «Escribe cómo se realiza.»; medida con número y meta vacía → «Escribe la meta en número.»; lista sin
   clientes por hora → «Escribe cuántos clientes en lista por hora.».
8. **Dos personas a la vez**: quien guarda segundo ve «Otra persona cambió esta estrategia. Vuelve a abrirla.» y no pisa nada.

### H2 · Historial (P2)

1. **Cuando** abre el historial, **entonces** ve quién, cuándo y qué campos cambiaron, del más nuevo al más viejo.
2. **Cuando** elige «Usar esta versión», **entonces** se carga en el editor y solo se aplica al guardar.
3. También quedan los cambios hechos desde Catálogo y «+ Agregar otro».

### H3 · Asignar con autollenado (P1)

1. **Dado** «Llamadas a clientes de recompra» (lista 15 y meta 6 por hora), **cuando** marca 10:00–12:00, **entonces** se llenan
   lista 30, efectivas 12 e indicaciones con «los 30 clientes».
2. **Cuando** cambia el fin a 11:00, **entonces** pasan a 15 y 6; si había escrito la meta a mano, esa no cambia.
3. **Cuando** corrige la lista a 20, **entonces** el texto sugerido dice 20; si editó las indicaciones, no cambian.
4. **Dadas** tres listas iguales en 2 horas, **entonces** cada una recibe 40 minutos: lista 10 y meta 4.
5. **Cuando** marca varios subcanales, **entonces** cada uno muestra y guarda sus propias indicaciones.
6. **Cuando** marca «No corresponde» y cambia la hora, **entonces** sigue en «No corresponde».
7. **Cuando** toca «Volver a lo sugerido», **entonces** los campos manuales de ese subcanal toman lo sugerido.
8. **Dado** un subcanal sin guía, **entonces** funciona como hoy, con las indicaciones obligatorias.
9. **Errores**: «Escribe las indicaciones de «X».» · «Escribe el lugar: barrio y calles.»

### H4 · Saber cómo se hace y cómo se reporta (P2)

1. **Dado** el auxiliar en «Mi plan», **cuando** abre «Resultado», **entonces** ve las indicaciones y el ejemplo de resultado.
2. Sin ejemplo cargado, la ventana es la de hoy.

### H5 · Copiar el día y revisar (P2)

1. **Cuando** copia un día con tareas de lista o de lugar, **entonces** al terminar ve cuáles revisar, con «Editar» en cada una.
2. Si ninguna tiene lista ni lugar, solo aparece el aviso de hoy.
3. **Dada** una tarea con meta e indicaciones automáticas, **cuando** la guía cambió y se copia, **entonces** la copia lleva los
   valores vigentes, y la tarea de origen no cambia.
4. **Dada** una meta manual, **entonces** se copia igual aunque la guía haya cambiado. «No corresponde» también se conserva.
5. **Dada** una tarea sin indicaciones cuya estrategia tiene guía, **entonces** la copia lleva las de la guía.
6. **Dada** una estrategia pausada, **entonces** su tarea no se copia y el aviso dice «1 no se copió por estar pausada: X».
7. Cruces, repetidas y resultados pendientes no cambian.

### H6 · Carga inicial (P1)

1. **Cuando** se aplica la carga, **entonces** las estrategias con nombre idéntico reciben su guía; no se crea ni renombra ninguna.
2. **Cuando** se repite, o alguien ya escribió la guía, **entonces** no se pisa.
3. Los nombres sin coincidencia se informan.

## Requisitos

- **RF-8601**: `org_subchannels` suma `instructions text` (≤300), `result_example text` (≤160), `when_due text` (≤80),
  `list_per_hour`, `goal_per_hour`, `share_per_hour` `numeric(6,2)` (>0), `goal_fixed`, `share_fixed` `smallint` (1–9999),
  `place_required boolean not null default false`, `revision integer not null default 1`, `updated_by uuid`, `updated_at
  timestamptz`. Checks: por hora y fija no conviven en la misma meta. Todo nulo = sin guía.
- **RF-8602**: `org_subchannel_history` (`id`, `subchannel_id`, `revision`, `actor_id`, `at`, `old jsonb`, `new jsonb`). RLS activa,
  sin acceso directo. La llenan disparadores de `org_subchannels` que suben `revision` y ponen `updated_by`/`updated_at`; un
  UPDATE sin cambios no escribe.
- **RF-8603**: `org_strategy_can() returns boolean`: activo y rol `admin`, `general_manager` o `sales_lead`.
- **RF-8604**: `org_strategy_save(p jsonb) returns jsonb` `{id, revision}`. Sin `id` crea; con `id` exige `revision`. Errores:
  `forbidden`, `not_found`, `stale_revision`, e `invalid_input` con detalle `name`, `name_taken`, `channel`, `channel_locked`,
  `instructions`, `result_example`, `when_due`, `goal`, `share_goal`, `list`. Recibe `uses_goal`, `uses_share_goal` y
  `uses_call_list`; admite que convivan. Limpia las metas de lo que no se mide.
- **RF-8605**: `org_strategy_history(p_id smallint) returns jsonb`, mismos permisos que guardar, últimas 50 versiones.
- **RF-8606**: `org_save_many` acepta `items[].notes`. Presente, reemplaza a `notes` del lote; ausente, se usa el del lote como hoy.
- **RF-8607**: Lógica pura en `src/features/organization/strategyGuide.ts`, con pruebas: minutos por subcanal (D2), metas (D10),
  texto con `[lista]`, estado sugerido/manual (D6), validación (D3).
- **RF-8608**: Pantalla `/estrategias`, carga diferida, en el grupo «Planificación» después de «Planificación». Filtros en la URL,
  Excel de lo filtrado, usable a 360 px.
- **RF-8609**: `AssignmentDialog` aplica H3. Lo sugerido se distingue por color **y** por texto.
- **RF-8610**: `ResultDialog` muestra «Ejemplo: …» desde el catálogo.
- **RF-8611**: `org_assignments` suma `auto_fields text[] not null default '{}'` (valores `notes`, `goal`, `call_list`, `share_goal`).
  `org_upsert` lo acepta. Ausente (app anterior, MCP): al crear queda vacío; al editar, sale de la lista el campo cuyo valor cambió.
  `org_list` lo devuelve.
- **RF-8613**: `org_guide_values(p_sub smallint, p_minutes numeric) returns jsonb`, interna: lista, metas y texto con las reglas de
  D10. La base y `strategyGuide.ts` se prueban con **la misma tabla de casos**, para que asignar y copiar den lo mismo.
- **RF-8614**: `org_copy_day_v2` aplica D13 y D14. El tiempo se reparte entre las tareas con meta por hora de la misma carga
  (`batch_id`) que no estén pausadas; sin `batch_id`, la tarea usa todo el horario. Al completar indicaciones vacías del destino
  (064), usa el mismo texto que llevaría la copia. La respuesta suma `paused` (cantidad) y `paused_names`; `skipped` no las cuenta.
  **Cambio de contrato**: las pruebas que comparan la respuesta completa (007, 051, 064) suman esos dos campos.
  Las pruebas 003, 007 y 064 borran las guías antes de copiar, porque D13 completa las indicaciones vacías. La 081 (menú) suma «Estrategias».
- **RF-8612**: Migraciones previstas `20270102000100_strategy_guide.sql` (estructura) y `20270102000200_strategy_guide_seed.sql`
  (contenido generado de `insumo-estrategias.json`), con precheck, poscheck y reversión.

## Casos límite

- Tarea de 15 minutos con 5 por hora → 1, nunca 0. El texto nunca supera 300 al
  reemplazar `[lista]` (7 caracteres por 4 como máximo).
- Horario incompleto o inválido → no se calcula lo que es por hora; metas fijas y texto sí se llenan. Sin número de lista → se quita `[lista]` y la frase queda «Llamar a los
  clientes…», sin hueco ni corchetes. Cubre «CLIENTES DE SEGUIMIENTO», que mide contactos.
- Sumar un subcanal a una tarea ya guardada en ese horario no recalcula las existentes.
- App instalada anterior: sigue guardando sin guía.
- La 077 y esta spec modifican `org_upsert`, `org_list` y `AssignmentDialog`. La que se integre segunda debe adaptar sus parches.

## Criterios de éxito

- Asignar una tarea con guía no exige escribir ni meta ni indicaciones.
- Un mes después, menos del 5 % de las tareas nuevas sin indicaciones (hoy 46 %).
- Cada escenario tiene pgTAP, Vitest o comprobación en navegador, y ninguna prueba existente deja de pasar.

## Fuera de alcance

Guías distintas por sucursal; usar «Cuándo toca» para programar o alertar; crear canales; cambiar metas de tareas ya creadas.

## Por validar con Ventas

- Las 24 con meta solo en el texto (D4) y las 19 administrativas con el mismo texto genérico.
- «Preparacion de formularios»: texto nuevo de D19, confirmar.
- «CLIENTES DE SEGUIMIENTO» usa `[lista]`, pero en la app mide contactos.
- «Grupos de difusión de WhatsApp» toca el sábado, pero no dice qué enviar ese día.
- «SEGUIMIENTO A LA WEB» dejó de pedir compartidas (D19), confirmar.
- Nombres con errores de escritura: renombrarlos cambia también cómo se ven en los reportes anteriores.
- Lugar obligatorio: propuesta, las 28 de Calle que no son mensajería ni LIVE.

# Especificación: Captación · Freelancers como personas

**Rama**: `feat/073-freelancers-personas` (worktree `RB-union/worktrees/captacion-073`, sale de `main` 2386294) ·
**Creada**: 2026-12-14 · **Estado**: **En producción 2026-12-14**: precheck 12/12 → migración `20261222000100` (`--linked --yes`, una
transacción) → poscheck 9/9 (28 freelancers actuales quedan «Falta CI») → merge `cfb0c1b` a `main` + push →
`migration repair` aplicado. Antes: pgTAP 79/79, Vitest 951/951, tsc, lint, build, navegador 33/33. Pendiente: confirmar
Vercel Ready, validar con Sistemas y ventas.

**Origen**: pedido del usuario (2026-12-14): «cómo gestionar a los freelancers, quién los cambia de sucursal, quién
puede dar de baja y dónde entro». Análisis en el chat: hoy un freelancer es solo un referidor (`referrers`,
`kind = 'freelance'`) de una sucursal, sin ficha, sin motivo de baja y sin forma de cambiarlo de sucursal
(`referrer_save` rechaza otro `branch_id`). Usa y amplía las specs 005, 010, 014, 017, 033, 035, 038 y 058.

## Qué resuelve

Los freelancers son personas que trabajan para Riber Bulma, a veces en varias sucursales a la vez. Hoy cada sucursal
los carga por su cuenta, solo con el nombre: se duplican, se dan de baja sin dejar rastro y no se pueden pasar de
una sucursal a otra. Con esta spec cada freelancer tiene **una ficha única con CI**, aparece en una o varias
sucursales y **solo Sistemas** lo administra, con historial de quién hizo qué y por qué.

## Cómo encaja en el sistema

- **Se conserva `referrers` como «freelancer en una sucursal».** Registro de venta (033/058), Planificación (035/036),
  metas y reporte de Referidos (005/014) siguen trabajando por sucursal y por `referrer_id` sin cambios. Lo nuevo
  se cuelga encima: la persona (`freelancers`) enlaza a sus filas de `referrers`, una por sucursal.
- **Se reutiliza**: `referrer_key`, el índice único por sucursal y nombre, el tope de 10 altas por día desde el
  registro (spec 010), `source = 'capture'`, el panel «¿Quién trajo al cliente?» de la 058, `Dialog`, filtros por
  columna de las tablas de Referidos y el patrón de datos sensibles sin lectura directa de `referrer_phones` (017).
- **No se toca**: el cálculo del reporte, las metas y su permiso, los referidores que no son freelancers (Personal,
  Cliente, Canal, Otro), las cuentas de usuario y los pagos.

## Decisiones (usuario, 2026-12-14)

- **D1 · Un freelancer puede trabajar en varias sucursales a la vez.** Por eso «mover» no existe: se **suma a otra
  sucursal** y, si deja una, se le da **baja en esa sucursal**. Reportes y metas siguen por sucursal.
- **D2 · El CI es obligatorio y es la llave de la persona en toda la empresa.** Un CI repetido nunca crea otra persona.
- **D3 · El CI se pide en el mismo registro de venta** cuando se escribe un freelancer nuevo (también en «+ Agregar
  freelancer» de la Planificación). Así no queda nadie a medias.
- **D4 · Solo Sistemas (rol `admin`) administra freelancers**: editar la ficha, sumar o quitar sucursales, dar de
  baja, bloquear, reactivar, unir y cambiar el tipo de/a Freelance. Gerencia, jefe de ventas y encargada con permiso
  «Referidos» pierden esas acciones sobre freelancers (las conservan sobre los demás tipos).
- **D5 · Las altas desde el registro siguen permitidas.** Si el CI ya existe y la persona está activa en otra
  sucursal, el servidor la suma a esta sucursal solo; queda como **alta nueva sin revisar** para Sistemas.
- **D6 · Las metas mensuales siguen con los jefes** (sin cambio de permiso). Recomendación de Claude, el usuario no
  la objetó.
- **D7 · Solo freelancers.** «Personal» (`staff`) sigue como hoy: tiene su ficha en RRHH y muchos tienen usuario.
- **D8 · Dos bajas, siempre con motivo y rastro (quién y cuándo)**: *baja en una sucursal* y *bloqueo general*
  (todas las sucursales; no se lo puede volver a sumar hasta que Sistemas lo desbloquee). Ambas solo Sistemas (D4).
- **D9 · Lo que Sistemas dio de baja no lo deshace el registro.** Un CI con baja en esta sucursal o bloqueado se
  rechaza al registrar; la vendedora ve a quién pedírselo. Costo aceptado: un registro hecho sin señal con ese CI
  vuelve con error en la cola de envío.
- **D10 · El CI es dato sensible**: solo Sistemas lo ve. Los demás ven el nombre. La búsqueda por CI del registro
  responde nombre y estado, nunca otros CI.
- **D11 · Los freelancers que ya existen no se bloquean.** Siguen funcionando como hoy y aparecen como **«Falta CI»**
  hasta que Sistemas lo complete. Al completarlo, si el CI ya es de otra persona, se enlazan; si las dos filas son de
  la misma sucursal, se ofrece **Unir** (`referrer_merge`, spec 014).
- **D12 · Compatibilidad con la app publicada y la cola sin señal.** La firma vieja `org_add_freelancer(smallint,
  text)` se conserva, y `submit_capture` y `referral_batch_save` aceptan un freelancer nuevo **sin** `ci` como antes
  (queda «Falta CI»). La app nueva siempre manda el CI (D3); el servidor exige formato válido cuando llega. **Motivo:**
  una venta guardada sin señal con la app vieja puede llegar días después y no debe perderse. Se quita en una limpieza
  posterior, con la app nueva ya en producción.
- **D13 · «Cargar» de Referidos sigue las mismas reglas que el registro** (RF-006b): es otra puerta de alta de
  freelancers y se cierra igual.

## Vocabulario

- **Freelancer (persona)**: fila de `freelancers`. Nombre, CI, celular, fecha de ingreso, estado general.
- **Freelancer en una sucursal**: fila de `referrers` con `kind = 'freelance'` y `freelancer_id`. Lleva el estado en
  esa sucursal, su meta y sus ventas.
- **Falta CI**: fila de `referrers` `freelance` sin `freelancer_id` (datos anteriores a esta spec o firma vieja).
- **Alta nueva sin revisar**: freelancer en una sucursal creado o sumado desde el registro o la Planificación, que
  Sistemas aún no marcó como revisado.

## Historias

### H1 · Registrar una venta con un freelancer nuevo (P1)

1. **Dado** el panel «¿Quién trajo al cliente?» en «Nueva persona» con tipo **Freelance**, **entonces** pide
   **Nombre** y **CI**, ambos obligatorios. Sin CI: «Escribe el CI del freelancer.». CI con formato inválido:
   «El CI no es válido. Ejemplo: 1234567 o 1234567-1B.».
2. **Dado** un CI que no existe, **cuando** se guarda la venta, **entonces** se crean la persona y su fila en la
   sucursal (`source = 'capture'`, sin revisar) y la venta queda con ese referidor.
3. **Dado** un CI de una persona activa en otra sucursal y con señal, **cuando** se termina de escribir el CI,
   **entonces** se ve «Ya existe: DALIA NOE SORIA (Guayaramerín). Se sumará a esta sucursal.»; al guardar, el
   servidor crea su fila en esta sucursal con el nombre de la ficha (no el escrito) y la venta queda con ella.
4. **Dado** un CI de una persona que ya está activa en esta sucursal, **entonces** se usa esa fila (aviso «Ya está en
   la lista: DALIA NOE SORIA») y no se crea nada.
5. **Dado** un CI con baja en esta sucursal, **entonces** no se puede guardar: «Este freelancer fue dado de baja en
   esta sucursal. Pide a Sistemas que lo reactive.». Bloqueado: «Este freelancer está bloqueado. Habla con
   Sistemas.». El servidor rechaza igual aunque la app no lo haya avisado (D9).
6. **Dado** un registro sin señal, **entonces** la venta entra a la cola con el CI y el servidor resuelve 2 a 5 al
   llegar.
7. **Dado** un CI nuevo cuyo nombre ya existe en la sucursal en otro referidor que **no** es un freelancer sin CI,
   **entonces** se rechaza con «Ya hay alguien con ese nombre en la sucursal. Elige de la lista o pide ayuda a
   Sistemas.». Si es un freelancer «Falta CI» con el mismo nombre, se le asigna esa persona (completa su CI).
8. El tope de 10 altas por persona y día desde el registro sigue (spec 010).

### H2 · Agregar un freelancer desde la Planificación (P2)

1. **Dado** «+ Agregar freelancer» en una asignación, **entonces** pide Nombre y CI con las mismas reglas y mensajes
   de H1 (crear, sumar desde otra sucursal, usar el existente, rechazar baja o bloqueo).
2. **Dado** quien no gestiona la Planificación de la sucursal, **entonces** `forbidden` (como hoy).

### H3 · Sistemas ve y filtra a todos los freelancers (P1)

1. **Dado** Sistemas en Captación → Referidos, **entonces** ve la pestaña **«Freelancers»** después de «Referidores
   y metas», con una fila por persona y una por cada freelancer «Falta CI»: Nombre, CI, Celular, Sucursales (cada
   una con su estado), Estado (Activo · Falta CI · Bloqueado · Sin sucursal activa), Alta nueva sin revisar (sí/no) e
   Ingreso.
2. **Dado** cualquier columna, **entonces** tiene embudo con buscador y orden (regla de tablas). Atajos arriba:
   «Altas nuevas sin revisar (N)» y «Falta CI (N)».
3. **Dado** gerencia, jefe de ventas, encargada o supervisora, **entonces** no ven la pestaña y las funciones de
   lectura les responden `forbidden`.

### H4 · Sistemas administra la ficha y las sucursales (P1)

1. **Dado** una fila, **cuando** Sistemas la abre, **entonces** ve la ficha (nombre, CI, celular, ingreso), sus
   sucursales con estado y el historial (fecha, quién, acción, sucursal, motivo).
2. **Editar ficha**: nombre (2 a 60), CI (único, D2), celular (opcional, 8 dígitos), ingreso (no futura). El nombre
   nuevo se copia a todas sus filas de `referrers`; si choca con otro referidor de alguna sucursal, se rechaza con
   «Ya hay alguien con ese nombre en <sucursal>.».
3. **Sumar a una sucursal**: crea su fila o reactiva la que tenía con baja. Bloqueado: no se puede.
4. **Baja en una sucursal**: motivo obligatorio (Renunció · Sin actividad · Mal desempeño · Ya no trabaja en esta
   sucursal · Otro, con nota obligatoria). Deja de ofrecerse en esa sucursal; sigue en las otras; sus ventas y metas
   pasadas no cambian.
5. **Reactivar en una sucursal**: vuelve a ofrecerse. Queda en el historial.
6. **Bloqueo general**: motivo obligatorio (Mal desempeño · Fraude · Renuncia definitiva · Otro con nota). Da de baja
   todas sus sucursales activas con motivo «Bloqueado». **Desbloquear** pide nota y no reactiva sucursales: Sistemas
   elige cuáles.
7. **Completar CI de un «Falta CI»**: si el CI es nuevo, crea la persona; si ya existe en otra sucursal, enlaza la
   fila a esa persona; si la persona ya tiene fila en la misma sucursal, rechaza con «Ya está en esta sucursal como
   <nombre>. Únelos.» y ofrece **Unir**.
8. **Revisar alta nueva**: «Marcar como revisada» la saca del atajo y queda en el historial.
9. **Dado** cualquier otro rol, **entonces** todas estas funciones responden `forbidden`.

### H5 · Los demás ya no administran freelancers (P1)

1. **Dado** jefe de ventas, gerencia o encargada con permiso en «Referidores y metas», **entonces** las filas
   Freelance no tienen Editar, Desactivar ni Unir; muestran «Lo gestiona Sistemas». Siguen pudiendo poner su meta.
2. **Dado** `referrer_save` o `referrer_merge` sobre un referidor `freelance`, o para cambiar el tipo a o desde
   `freelance`, **cuando** no es Sistemas, **entonces** `forbidden`. Al crear desde esa pestaña, el tipo Freelance no
   se ofrece a quien no es Sistemas.
3. Los demás tipos siguen exactamente como hoy.

### H6 · Barra de filtros visible en «Freelancers» (P1) · ajuste 2026-12-14

Origen: el usuario revisó la pantalla en producción: «esos filtros no cumplen la experiencia de usuario». Decisión
(D14): **barra visible arriba** en vez de filtros en los títulos de columna (excepción a la regla de tablas para esta
pantalla: pocas columnas y tareas fijas; se entiende sin explicar y funciona igual en celular).

1. **Bandejas** como pestañas con contador y la activa resaltada (`aria-selected`): «Todos (N) · Falta CI (N) · Altas
   sin revisar (N) · Bloqueados (N)».
2. **Buscador** siempre visible, «Buscar por nombre, CI o celular»: sin tildes ni mayúsculas; el CI se encuentra con
   puntos, espacios o extensión (7.300.869, 7300869 LP) y por parte (7300); el celular con espacios.
3. **Sucursal** (lista con la cantidad de freelancers que pasaron por cada una) y **En la sucursal** (Todos · Activo ·
   Dado de baja). El selector de sucursal de arriba de Referidos no se muestra en esta pestaña (había dos que se pisaban).
4. **Línea de resumen**: «Mostrando N de M» y una etiqueta por filtro con ✕ («Falta CI ✕ · Búsqueda: 7300 ✕ ·
   Sucursal: TRINIDAD ✕ · En la sucursal: Dado de baja ✕») y «Limpiar todo».
5. **Orden** tocando el título de Nombre, CI o Ingreso, con flecha y `aria-sort`; los sin CI o sin fecha van al final.
6. Bandeja, sucursal, estado y orden quedan en la URL; **el texto buscado no** (el CI es dato personal).
7. **Sucursales** como etiquetas: activa en verde, dada de baja en gris tachado con su motivo al pasar o tocar.
   Ingreso como dd/mm/aaaa. Sin columna «Alta nueva»: se ve como etiqueta «Nueva» junto al nombre.
8. **Celular (≤ 640 px)**: tarjetas en vez de tabla (nombre, CI, etiquetas de sucursal, estado); la barra se apila.
9. Sin resultados: «No hay freelancers con estos filtros.» con «Limpiar todo».
10. Permisos sin cambios: solo Sistemas ve la pestaña.

Lógica pura en `freelancerPeople.ts`: `trayCounts`, `applyFreelancerView`, `branchOptions`, `viewChips`,
`formatJoined` (prueba `tests/unit/freelancerView073.test.ts`).

## Requisitos

### Base

- **RF-001** Tabla `freelancers`: `id integer identity`, `full_name text` (2 a 60, limpio), `ci text not null` (como
  se escribió), `ci_key text not null unique`, `phone text null`, `joined_on date not null default` hoy de La Paz,
  `blocked_at timestamptz`, `blocked_by uuid`, `block_reason text`, `block_note text`, `created_by`, `created_at`,
  `updated_by`, `updated_at`. RLS activa y **sin lectura directa** para `authenticated` (D10).
- **RF-002** `referrers` suma: `freelancer_id integer null references freelancers`, índice único
  `(freelancer_id, branch_id)` donde no es nulo; `deactivated_at`, `deactivated_by`, `deactivation_reason`,
  `deactivation_note`; `reviewed_at`, `reviewed_by`. Las filas actuales quedan con `freelancer_id` nulo (D11).
- **RF-003** Tabla `freelancer_events` (historial): `id`, `freelancer_id null`, `referrer_id null`, `branch_id null`,
  `action` (`created`, `branch_added`, `branch_removed`, `branch_reactivated`, `blocked`, `unblocked`, `edited`,
  `ci_completed`, `reviewed`), `reason`, `note`, `by uuid`, `at timestamptz`. Sin lectura directa.
- **RF-004** `freelancer_ci_key(p text) returns text` (pura, `immutable`): mayúsculas, sin espacios ni puntos, sin
  extensión de departamento al final (LP, SC, CB, OR, PT, CH, TJ, BE, PD; también EXT, exigido por la prueba de contrato); válido si queda `^\d{4,10}(-[0-9A-Z]{2})?$`;
  si no, `null`. Igual en TypeScript (`ciKey` en `src/features/referrals/freelancerPeople.ts`).
- **RF-005** `freelancer_lookup(p_branch smallint, p_ci text) returns jsonb` para todo usuario activo que pueda
  registrar en esa sucursal: `{status: 'new' | 'here' | 'elsewhere' | 'removed_here' | 'blocked' | 'invalid', name,
  branches: [nombres]}`. Nunca devuelve CI.
- **RF-006** `submit_capture(p jsonb)` (parche con `pg_temp.patch_function`, sin copiar el cuerpo): si
  `referrer_new.kind = 'freelance'` exige `referrer_new.ci`; aplica H1.2 a H1.8. Errores: `invalid_input` con detalle
  `referrer_ci` (falta o inválido), `referrer_inactive`, `referrer_blocked`, `referrer_name_taken`. Sin `ci` y con
  otro tipo, igual que hoy. Sin `ci` y con tipo `freelance`: como antes (D12).
- **RF-006b** `referral_batch_save(p jsonb)` (parche): `referrer_new.ci` con las mismas reglas y errores de RF-006.
  Las tres puertas de alta (RF-006, RF-006b, RF-007) usan una sola función interna
  `_freelancer_resolve(p_branch smallint, p_name text, p_ci text, p_source text) returns smallint` (sin `execute` para
  `authenticated`), que crea, suma o rechaza y escribe el historial.
- **RF-007** `org_add_freelancer(p_branch smallint, p_name text, p_ci text) returns jsonb` (firma nueva, mismas
  reglas que RF-006, devuelve `{id, existed, added_from}`); la de dos argumentos queda como está (D12).
- **RF-008** Funciones solo para Sistemas (`app_is_active()` y `app_role() = 'admin'`; si no, `forbidden`), cada
  escritura con su fila en `freelancer_events`:
  - `freelancer_list() returns jsonb`
  - `freelancer_get(p_id integer) returns jsonb`
  - `freelancer_save(p jsonb) returns integer` (crear, editar ficha, completar CI de un «Falta CI» con `referrer_id`)
  - `freelancer_branch_add(p_freelancer integer, p_branch smallint) returns smallint`
  - `freelancer_branch_remove(p_referrer smallint, p_reason text, p_note text) returns void`
  - `freelancer_branch_reactivate(p_referrer smallint) returns void`
  - `freelancer_block(p_freelancer integer, p_reason text, p_note text) returns void`
  - `freelancer_unblock(p_freelancer integer, p_note text) returns void`
  - `freelancer_mark_reviewed(p_referrer smallint) returns void`

  Formatos y errores (los fija `supabase/tests/freelancer_people_073_test.sql`):
  - `freelancer_list()` → arreglo de filas `{key, freelancer_id, referrer_id, name, ci, phone, joined_on, status,
    needs_review, branches: [{referrer_id, branch_id, branch_name, active, reason, needs_review}]}`; una fila por
    persona y una por cada «Falta CI» (`freelancer_id` nulo, `referrer_id` con valor). `status`: `active`,
    `missing_ci`, `blocked`, `no_branch`. `needs_review` = alguna sucursal sin revisar.
  - `freelancer_get(id)` → la fila de la persona más `events: [{at, by_name, action, branch_name, reason, note}]`.
  - Errores `invalid_input` con detalle: `name`, `ci`, `ci_taken`, `phone` (8 dígitos tras limpiar), `joined_on`
    (futura), `name_taken`, `same_branch`, `blocked`, `reason`, `note`. Sin permiso: `forbidden`. No existe: `not_found`.
  - Motivos de baja en sucursal: `quit`, `inactive`, `performance`, `left_branch`, `other` (nota obligatoria); el
    bloqueo deja en las sucursales `blocked`. Motivos de bloqueo: `performance`, `fraud`, `quit_final`, `other` (nota
    obligatoria). Reactivar limpia `deactivated_*`.
- **RF-009** `referrer_save(jsonb)` y `referrer_merge(jsonb)` (parches): `forbidden` para quien no es Sistemas si el
  referidor es o pasa a ser `freelance` (H5).
- **RF-010** Migración `20261222000100_freelancer_people.sql`, aditiva; la app publicada sigue funcionando.

### App

- **RF-011** Pestaña «Freelancers» en Referidos (`seccion=freelancers` en la URL), solo para Sistemas; tabla con
  filtros por columna, atajos y ficha en `Dialog` con pasos internos (nunca modal sobre modal).
- **RF-012** Registro: el paso «Nueva persona» de la 058 pide CI si el tipo es Freelance, consulta `freelancer_lookup`
  con señal y viaja `referrer_new.ci` en la cola.
- **RF-013** Planificación: «+ Agregar freelancer» pide CI y usa la firma de tres argumentos.
- **RF-014** «Referidores y metas»: filas Freelance de solo lectura para quien no es Sistemas (H5).
- **RF-015** Lógica pura con pruebas: `ciKey`, mensajes por estado de `freelancer_lookup`, armado de filas y estados
  de la tabla.

## Criterios de éxito

- Cada escenario tiene una prueba de base (pgTAP), de lógica (Vitest) o una comprobación de QA en el navegador,
  también a 360 px.
- Sistemas suma un freelancer a otra sucursal o le da de baja con motivo en menos de un minuto, sin salir de la ficha.
- Pruebas existentes cambiadas por contrato (H5): `referrals_test.sql` (los referidores W y D que crea el jefe pasan
  de `freelance` a `staff`) y `referrer_asks_test.sql` («Seg Ana» y «Seg Ana Dos», mismo cambio) y `referrals_range_test.sql` («Rango Beto», que
  después une un jefe). Lo que prueban no
  depende del tipo.
- Ninguna otra prueba existente deja de pasar (en especial `freelance_sale`, `freelance_or_staff_058`,
  `freelancers_assignment`, `referrer_on_capture`, `submit_capture`).

## Fuera de alcance (después)

- Cuentas de acceso para freelancers, comisiones y pagos.
- Ficha y CI para «Personal» (D7).
- Quitar la firma vieja de `org_add_freelancer` (D12).
- Total del freelancer sumando todas sus sucursales en el reporte de gerencia.
- Avisos a Sistemas fuera de la app (correo, WhatsApp).

## Por validar con Sistemas y ventas

- Formato del CI y extensiones (RF-004).
- Lista de motivos de baja y de bloqueo (H4.4 y H4.6).
- Que la encargada ya no pueda corregir el tipo de un freelancer mal cargado (pasa a Sistemas).
- Quién de Sistemas revisa las altas nuevas y con qué frecuencia.

## Nota para Fer (pase a producción)

- **Migración**: `supabase/migrations/20261222000100_freelancer_people.sql`, una sola, en una transacción. Es aditiva:
  la app publicada sigue funcionando (D12). Antes de aplicarla, comparar en producción que `submit_capture`,
  `referral_batch_save`, `referrer_save` y `referrer_merge` contienen los fragmentos que parchea (si falta uno, la
  migración aborta sin cambiar nada).
- **Orden**: migración primero, después la app. Con la migración y la app vieja, los jefes ya no pueden editar
  freelancers en «Referidores y metas» (verán un error), y el registro sigue igual.
- **Archivos compartidos tocados**: `src/lib/errors.ts`, `src/features/sync/*` (CI en la cola sin señal),
  `supabase/scripts/clean-test-data.sql` (solo local).
- **Variables de entorno**: ninguna.
- **Verificar**: entrar como Sistemas → Referidos → «Freelancers» (todos los actuales salen como «Falta CI»); como
  jefe de ventas, la pestaña no aparece y las filas Freelance dicen «Lo gestiona Sistemas».
- **Volver atrás**: app anterior primero; después el bloque «Deshacer» de la migración (exportar antes
  `freelancers` y `freelancer_events`).
- **Riesgos nuevos**: el CI es dato personal (solo Sistemas lo ve, sin lectura directa de la tabla); toda la
  administración de freelancers depende de Sistemas.

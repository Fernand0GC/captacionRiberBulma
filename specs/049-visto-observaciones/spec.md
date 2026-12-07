# Spec 049 · Visto y observaciones en la Planificación

**Rama**: `feat/049-visto-observaciones` · **Creada**: 2026-12-07 · **Estado**: Implementada 2026-12-07 (rama local, sin push ni producción).

**Origen**: pedido de Maya Salinas (WhatsApp, 2026-12-07 10:52): «en la app de captaciones que se pueda poner visto y
observaciones, así como en el módulo de Tareas en Seguimiento RB». Captura: Planificación con las asignaciones de Deisy
Ribera y Juan Felipe Tamo. Modelo: Tareas de Seguimiento (`seguimiento`, `origin/main`, migración
`20261125040939_revision_en_tareas.sql`, `src/app/(app)/tareas/revision.tsx`, `src/app/ui/revision-en-fila.tsx`).
Usa los permisos de la spec 003 (`manages_org`), «Mi plan» de la 039 y la campanita de la 044/046.

## Qué resuelve

Hoy la jefa revisa la Planificación pero no puede dejar constancia de que la revisó, ni decirle algo a la persona sobre
una asignación sin pisar las «Observaciones» de la propia asignación. Con esta spec la jefa da **visto** (una o todas las
asignaciones de una persona en el día) y deja **observaciones**; la persona las ve en «Mi plan», le llega a la campanita
y puede **responder**. Si después cambia el resultado o la planificación, el visto queda «antes del último cambio».

## Cómo encaja en el sistema

- **Tabla nueva** `org_assignment_reviews`: historial de vistos, observaciones y respuestas (como `tarea_revision`).
- **`org_assignments`** suma `review_version` (sube con un disparador cuando cambia algo que se revisa).
- **Funciones nuevas** solo por RPC: firmar (visto u observación), visto a todo, responder, resumen, hilo y bandeja.
- **`org_list` no se toca**: el resumen de revisión se pide aparte con los ids que ya trajo `org_list` (menos riesgo con
  otras specs que cambian `org_list`).
- **Pantalla**: la misma `/planificacion` (y «Mi plan» del auxiliar). Contadores por fila, panel que se abre bajo la
  fila, «Visto a todo» en el encabezado de cada persona, filtro «Revisión».
- **Campanita** (`useAppAlerts` / `collectAlerts`): suma las observaciones y respuestas dirigidas a la persona; «visto»
  de la campanita sigue en `localStorage`, como hoy.
- **No se toca**: la columna `notes`, `ResultDialog`, `org_report_result`, `org_verify_shares`, la Excel.

## Decisiones (usuario, 2026-12-07)

- **D1 · Historial, no columnas.** Una fila por visto, observación o respuesta; nada se edita ni se borra. Varias jefas
  pueden revisar la misma asignación sin pisarse. Es el modelo de Seguimiento («así como en Tareas»).
- **D2 · Visto por asignación y «Visto a todo» por persona y día.** El botón del encabezado da visto a todas las
  asignaciones de esa persona en ese día que la jefa puede firmar y que no tienen ya su visto vigente.
- **D3 · Firman quienes manejan la sucursal** (`manages_org`: supervisor, encargada, jefe de ventas de la sucursal,
  gerente, Sistemas), en cualquier día (revisar ayer es el uso normal). **Nadie firma una asignación propia.**
- **D4 · Una observación también es visto.** Al publicarla queda el visto de quien la escribió.
- **D5 · El visto caduca.** `review_version` sube cuando cambian horario, día, persona, estrategia, canal, subcanal,
  lugar, metas, volanteras, freelancers, resultado (captados, compartidas, hecho) u observaciones (`notes`). Un visto con
  versión menor se muestra «antes del último cambio» y se puede volver a dar. Firmar con una versión vieja se rechaza
  (`review_changed`): obliga a mirar el cambio.
- **D6 · La persona de la asignación responde** (decisión del usuario; en Seguimiento no existe). La respuesta va en el
  mismo hilo, colgada de la observación que contesta; **no es visto y no hace caducar el visto**. Solo la persona de la
  asignación responde; las jefas contestan con otra observación.
- **D7 · Avisos.** La observación avisa a la persona de la asignación; la respuesta avisa a quien escribió la
  observación. El visto no avisa. Los avisos salen en la campanita (sin tabla de avisos: se calculan de la bandeja de
  los últimos 7 días).
- **D8 · No cambia el estado.** Ni la observación ni la respuesta cambian «Pendiente / Hecho / …». Se ven por contadores
  y por el filtro «Revisión».
- **D9 · No se usa `notes`.** Las observaciones de la jefa van aparte. Hallazgo (fuera de alcance): hoy `ResultDialog`
  sobrescribe con lo del auxiliar las «Observaciones» que la jefa escribió al planificar (D6 de la spec 039).

## Vocabulario

- **Visto**: constancia de que una jefa revisó la asignación en su estado actual.
- **Observación**: comentario de una jefa sobre la asignación (máx. 300 caracteres). Cuenta como visto.
- **Respuesta**: comentario de la persona de la asignación a una observación (máx. 300 caracteres).
- **Vigente / antes del último cambio**: el visto se dio sobre la versión actual / sobre una anterior.

## Historias

Cuentas del seed: 3 `enc.verdolago` (encargada, sucursal 5), 4 `aux.verdolago` (auxiliar, 5), 5 `sup.verdolago`
(supervisor, 5), 6 `vol.verdolago` (volantera, 5), 9 `jefe.ventas`, 2 gerente.

### H1 · La jefa da visto a una asignación (P1)

1. **Dado** una asignación del auxiliar, **cuando** la encargada abre su revisión y toca «Dar visto», **entonces** queda
   su visto, el contador 👁 pasa a 1, el botón dice «Visto por ti» (deshabilitado) y el aviso dice «Visto registrado».
2. **Dado** que ya dio visto a la versión actual, **cuando** vuelve a firmar sin texto, **entonces** no se duplica (la
   base devuelve la fila que ya había).
3. **Dado** un visto de la encargada, **cuando** el auxiliar registra su resultado, **entonces** el visto se muestra
   «Antes del último cambio» y la encargada puede volver a dar visto.
4. Error: firmar con una versión vieja → `review_changed`; la app dice «La asignación cambió. Revisa lo nuevo antes de
   dar visto.» y recarga la revisión.
5. Permisos: el auxiliar no puede firmar su asignación (`forbidden`, sin botón); el supervisor no puede firmar una
   asignación propia; la volantera no puede nada (`forbidden`); una encargada de otra sucursal no puede (`forbidden`).
6. Reintento seguro: la misma solicitud (mismo `p_request`) enviada dos veces deja una sola fila.

### H2 · Visto a todo por persona y día (P1)

1. **Dado** Deisy con 6 asignaciones hoy, 2 ya con visto vigente de la encargada, **cuando** la encargada toca «Visto a
   todo» en el encabezado de Deisy, **entonces** quedan con visto las otras 4 y el encabezado dice «Todo visto ✓».
2. **Dado** que una de esas asignaciones cambió desde que se cargó la pantalla, **entonces** la base rechaza con
   `review_changed`, **no firma ninguna** y la app recarga.
3. El botón no aparece en «Mi plan» ni en el grupo de la propia jefa; con todo visto muestra «Todo visto ✓».

### H3 · Observaciones (P1)

1. **Dado** una asignación, **cuando** la encargada escribe «Faltó subir la foto del stand» y toca «Publicar»,
   **entonces** la observación aparece en el hilo con su nombre y hora, el contador 💬 pasa a 1, queda también su visto
   y el aviso dice «Observación publicada y visto registrado».
2. Error: más de 300 caracteres → `invalid_input` / `text`. Texto vacío o solo espacios cuenta como visto (en la
   pantalla, «Publicar» está deshabilitado mientras el cuadro esté vacío).
3. El auxiliar ve la observación en «Mi plan» (contador y panel) y en su campanita: «Enc. Verdolago observó: Faltó subir
   la foto del stand» con enlace a «Mi plan» en ese día.

### H4 · La persona responde (P1)

1. **Dado** una observación en su asignación, **cuando** el auxiliar toca «Responder», escribe «Ya la subí» y toca
   «Enviar», **entonces** la respuesta aparece debajo de esa observación, con su nombre y hora.
2. La respuesta no suma visto ni cambia `review_version`: el visto de la encargada sigue vigente.
3. La encargada recibe en la campanita: «Auxiliar Verdolago respondió: Ya la subí».
4. Permisos: la encargada (u otra persona que no es la de la asignación) no puede responder (`forbidden`); responder a
   un visto o a otra respuesta → `invalid_input` / `reply_to`; a una observación de otra asignación → `not_found`.
5. Error: texto vacío o de más de 300 → `invalid_input` / `text`.

### H5 · Ver la revisión (P1)

1. En la fila, los contadores «👁 N» (personas distintas con visto) y «💬 N» (observaciones, sin contar respuestas);
   si la jefa tiene un visto vigente, el 👁 se ve resaltado; si su visto quedó viejo, se ve en ámbar.
2. Al tocarlos se abre un panel bajo la fila (no un modal) con: «Quiénes la vieron» (una línea por persona, el último
   visto, con «antes del último cambio» si corresponde), las observaciones en orden de hora con sus respuestas debajo,
   y los botones que la persona puede usar.
3. Leen el hilo: la persona de la asignación y quien maneja la sucursal. Otro → `forbidden`.
4. Celular (360 px): la vista de tarjetas muestra los mismos contadores y el panel debajo de la tarjeta, sin desbordar.

### H6 · Filtro «Revisión» (P2)

1. Junto a los filtros por columna, un selector «Revisión» con: «Con observaciones», «Sin mi visto», «Con cambios desde
   mi visto». Para el auxiliar solo «Con observaciones».
2. Al elegir uno, la tabla, los totales y el resumen por estrategia muestran solo esas filas (igual que los demás
   filtros).

## Requisitos

### Base — migración `supabase/migrations/20261207000100_org_reviews.sql`

- **RF-01** `alter table public.org_assignments add column review_version integer not null default 0`. Disparador
  `before update` que suma 1 cuando cambia (con `is distinct from`) alguna de: `work_date, shift, start_time, end_time,
  profile_id, strategy_id, channel_id, subchannel_id, place, goal, share_goal, result, share_result, done, notes,
  flyer_ids, freelancer_ids`. No sube por `share_verified*`, `updated_*`, `result_by`, `result_at`, `batch_id`.
- **RF-02** Tabla `public.org_assignment_reviews`:
  `id uuid primary key` (lo manda la app: reintento seguro), `assignment_id uuid not null references
  public.org_assignments(id) on delete cascade`, `kind text not null check (kind in ('seen','observation','reply'))`,
  `author_id uuid not null references public.profiles(id)`, `author_name text not null` (foto del nombre),
  `created_at timestamptz not null default clock_timestamp()`, `version integer not null`, `text text null`,
  `reply_to uuid null references public.org_assignment_reviews(id)`. Checks: `seen` sin texto; `observation` y `reply`
  con texto no vacío de hasta 300; `reply_to` solo y siempre en `reply`. Índices por `(assignment_id, created_at)` y
  `(author_id, created_at)`. RLS activada, `revoke all` de `anon` y `authenticated`: solo por RPC.
- **RF-03** `public.org_review_sign(p_id uuid, p_version integer, p_request uuid, p_text text default null) returns
  uuid`. `security definer`, `search_path = ''`, `execute` solo `authenticated`.
  - `not_found` si la asignación no existe.
  - `forbidden` si no `app_is_active()`, o no `manages_org(branch_id)`, o `profile_id = auth.uid()`.
  - Si ya existe una fila con `id = p_request` (del mismo autor), devuelve ese id sin hacer nada.
  - `review_changed` si `p_version <> review_version`.
  - Texto recortado; vacío = null. Con texto de más de 300 → `invalid_input` / `text`.
  - Sin texto y ya hay un `seen` u `observation` suyo con `version = review_version` → devuelve ese id, sin fila nueva.
  - Inserta `seen` (sin texto) u `observation` (con texto) con `id = p_request`, su nombre y la versión. Devuelve el id.
- **RF-04** `public.org_review_sign_many(p_items jsonb) returns integer` (`[{ "id": uuid, "version": int }]`, hasta 50;
  más → `invalid_input` / `items`). Todo o nada: si alguna no se puede firmar → `forbidden`; si alguna cambió →
  `review_changed`; inexistente → `not_found`. Las que ya tienen visto vigente del autor se saltan. Inserta `seen` con
  `gen_random_uuid()` para el resto y devuelve cuántas firmó.
- **RF-05** `public.org_review_reply(p_reply_to uuid, p_request uuid, p_text text) returns uuid`.
  - `not_found` si `p_reply_to` no existe.
  - `invalid_input` / `reply_to` si no es `observation`.
  - `forbidden` si quien responde no está activo o no es `profile_id` de la asignación.
  - Texto recortado: vacío o más de 300 → `invalid_input` / `text`.
  - Reintento: si ya existe `p_request`, devuelve ese id.
  - Inserta `reply` con `version` = `review_version` actual (solo informativo) y devuelve el id.
- **RF-06** `public.org_review_summary(p_ids uuid[]) returns jsonb` (hasta 1000 ids): arreglo con una entrada por
  asignación que la persona puede leer (las demás se omiten, sin error): `{ id, version, observations, signers,
  my_version, can_sign, can_reply }`. `observations` = cantidad de `observation`; `signers` = autores distintos de
  `seen`/`observation`; `my_version` = mayor versión firmada por quien consulta (null si nunca); `can_sign` = regla de
  RF-03 sin la versión; `can_reply` = es la persona de la asignación y hay al menos una observación.
- **RF-07** `public.org_review_thread(p_id uuid) returns jsonb`: arreglo en orden de `created_at` con `{ id, kind,
  author_id, author_name, created_at, version, text, reply_to }`. `not_found` / `forbidden` (lee: la persona de la
  asignación o `manages_org(branch_id)`).
- **RF-08** `public.org_review_inbox() returns jsonb`: lo dirigido a quien consulta en los últimos 7 días, sin lo
  escrito por sí mismo: (a) `observation` en asignaciones donde es `profile_id`; (b) `reply` a observaciones que escribió.
  Cada entrada: `{ id, kind, assignment_id, work_date, branch, activity (subcanal o, si no hay, canal), author_name,
  text, created_at }`, más nuevas primero, hasta 50.
- **RF-09** Comentario en la migración con el modelo de Seguimiento y esta spec. Es idempotente (se puede reaplicar).

### App

- **RF-10** Lógica pura en `src/features/organization/review.ts`, con pruebas en `tests/unit/orgReview.test.ts`:
  - `type ReviewSummary = { id: string; version: number; observations: number; signers: number; my_version: number |
    null; can_sign: boolean; can_reply: boolean }`.
  - `type ReviewEntry = { id: string; kind: 'seen' | 'observation' | 'reply'; author_id: string; author_name: string;
    created_at: string; version: number; text: string | null; reply_to: string | null }`.
  - `mySeenState(s: ReviewSummary): 'none' | 'current' | 'stale'`.
  - `pendingForGroup(rows: { id: string }[], summaries: Map<string, ReviewSummary>): { id: string; version: number }[]`
    → las que `can_sign` y no tienen visto vigente (en el orden de `rows`).
  - `threadView(entries: ReviewEntry[], version: number): { seen: { author_id: string; author_name: string; at: string;
    stale: boolean }[]; observations: (ReviewEntry & { stale: boolean; replies: ReviewEntry[] })[] }` → un visto por
    persona (el más nuevo; una observación cuenta como visto); `stale` = versión menor que `version`; observaciones y
    respuestas por hora.
  - `matchesReview(s: ReviewSummary | undefined, filter: 'observed' | 'unseen' | 'changed'): boolean` → `observed`:
    `observations > 0`; `unseen`: `can_sign` y `my_version` null; `changed`: `my_version !== null && my_version <
    version`. Sin resumen = false.
  - `reviewAlerts(inbox: InboxEntry[]): AppAlert[]` → `key` `review:<id>`, `kind` `review`, `severity` `medium`,
    `text` «<autor> observó: <texto>» o «<autor> respondió: <texto>» (texto cortado a 80 con «…»), `url`
    `/planificacion?dia=<work_date>&revision=<assignment_id>`, `branch` = sucursal.
- **RF-11** Datos (`src/features/organization/api.ts` o `reviewApi.ts`): wrappers de las 6 RPC, con zod como el resto.
  Mensajes: `review_changed` → «La asignación cambió. Revisa lo nuevo antes de dar visto.»; `forbidden`, `not_found` e
  `invalid_input` con los mensajes del proyecto (texto: «Escribe hasta 300 caracteres.»).
- **RF-12** Pantalla `/planificacion` (y «Mi plan»):
  - Tras `org_list`, se pide `org_review_summary` con los ids visibles (una sola llamada; se refresca al firmar,
    responder o guardar un resultado).
  - En la celda de acciones de cada fila (tabla y tarjetas), antes de «Resultado»: botón `data-testid="review-toggle"`
    con «👁 N · 💬 N», `aria-label` «Revisión». Abre/cierra el panel bajo la fila (`<tr>` con `colSpan` en la tabla;
    bloque bajo la tarjeta en celular).
  - Panel `data-testid="review-panel"`: «Quiénes la vieron», observaciones con respuestas; botón «Dar visto» (o «Visto
    por ti» deshabilitado) si `can_sign`; cuadro «Observación» (300, con contador) y «Publicar» con la nota «Al publicar
    se registra tu visto.»; «Responder» bajo cada observación si `can_reply`, con cuadro y «Enviar».
  - Encabezado de cada persona y día (donde dice «N asignaciones»): botón «Visto a todo» si `pendingForGroup` no está
    vacío; si está vacío y hay alguna firmable, texto «Todo visto ✓». Nada en «Mi plan».
  - Filtro «Revisión» (`data-testid="review-filter"`) según H6, sumado a los filtros existentes (cuenta para «Quitar
    filtros»).
  - `?revision=<id>` abre el panel de esa asignación y la desplaza a la vista (desde la campanita). `?dia=` usa el
    filtro de fecha que ya exista; si no existe, se agrega solo para elegir el día.
  - Botones deshabilitados mientras guarda; error en línea en el panel sin cerrarlo.
- **RF-13** Campanita: `collectAlerts`/`useAppAlerts` suman `reviewAlerts(org_review_inbox())` para todos los roles de
  `ORG_VIEW_ROLES`; `AppAlert['url']` acepta la ruta de Planificación con query. Lo demás de la campanita no cambia.

## Criterios de éxito

- Cada escenario tiene prueba de base (`supabase/tests/org_reviews_test.sql`), de lógica (`tests/unit/orgReview.test.ts`)
  o comprobación en el navegador.
- La jefa da visto a todo el día de una persona con 1 toque.
- Ninguna prueba existente deja de pasar.

## Fuera de alcance (después)

- Arreglar que `ResultDialog` pise las «Observaciones» de la jefa (D9, hallazgo).
- Aviso del navegador (push) por observación; solo campanita.
- Editar o borrar observaciones; adjuntar foto.
- Excel con vistos u observaciones.

## Por validar con Maya

- Que la volantera no participe (no ve la Planificación).
- Si el supervisor también debe recibir las respuestas de observaciones que escribió otra jefa.
- Si la campanita del auxiliar alcanza o hace falta aviso del navegador.

## Evidencia (2026-12-07)

| Comprobación | Resultado |
|---|---|
| pgTAP `org_reviews_test.sql` | 66/66 |
| pgTAP del proyecto | Sin rojos nuevos. 8 rojos previos por hora del día y datos locales (acomodo_tienda_channel, capture_high_interest, capture_task, followup, list_prospects, org_catalog, referrals, volunteer_outings); capture_task y volunteer_outings fallan igual con el disparador nuevo apagado |
| Vitest | 697/697 (incluye `orgReview.test.ts` y `orgReviewApi.test.ts`) |
| tsc / eslint | 0 errores |
| Migración | Aplicada dos veces sobre la base local (idempotente) |
| Navegador (enc, aux, sup; escritorio y 360 px) | 46/46 |

Correcciones de QA: C1 resumen en tandas de 500 ids (tope de 1000 por llamada); C2 «👁 · 💬» bajo el resultado en la
tabla, para que las acciones no ocupen dos líneas. Ajuste de prueba propia: en H2.1, `a1` tenía 3 vistos (también el
del supervisor).

Decisión de Codex: los datos de revisión se validan con funciones de tipo propias (sin zod) en `reviewApi.ts`.

## Nota para Fer

- Archivos: `src/features/organization/{OrganizationPage.tsx,ReviewPanel.tsx,review.ts,reviewApi.ts}`,
  `src/features/alerts/{summary.ts,useAppAlerts.ts,AlertsBell.tsx,AlertsPage.tsx}`, `src/app/router.tsx`
  (`/planificacion` acepta `?dia=` y `?revision=`).
- Migración `20261207000100_org_reviews.sql` (idempotente): columna `org_assignments.review_version` con disparador
  `before update`, tabla `org_assignment_reviews` (solo por RPC) y 6 funciones `org_review_*`. **Orden: migración
  primero, push después** (la app nueva llama a las RPC; la app vieja sigue igual con la base nueva). No cambia
  `org_list` ni otras funciones.
- Sin variables de entorno nuevas.
- Verificar: con una encargada, en Planificación cada fila muestra «👁 0 · 💬 0»; «Dar visto» lo pasa a 1.
- Volver atrás: `drop table public.org_assignment_reviews; drop trigger org_assignments_review_version on
  public.org_assignments; drop function public.org_review_version(), public.org_review_sign(uuid,integer,uuid,text),
  public.org_review_sign_many(jsonb), public.org_review_reply(uuid,uuid,text), public.org_review_summary(uuid[]),
  public.org_review_thread(uuid), public.org_review_inbox(); alter table public.org_assignments drop column
  review_version;` y revertir el commit.
- Riesgo nuevo: cualquier `update` de `org_assignments` pasa por el disparador (barato: solo compara columnas).

## Ajuste 2026-12-07 · Botones 👁 y 💬 separados (pedido de Maya)

- 👁 (`review-eye`): si puede firmar y no tiene visto vigente, **un toque registra el visto** sin abrir nada; con visto
  vigente, o si no puede firmar (auxiliar, asignación propia), abre la cajita «Quiénes la vieron».
- 💬 (`review-message`): panel solo de observaciones (hilo, respuestas, cuadro con el foco); **se cierra al publicar o
  enviar con éxito**; con error no se cierra y conserva el texto. Sale del panel «Dar visto» y «Quiénes la vieron».
- Sin cambios de base. Lógica pura `eyeAction`, `eyeLabel`, `messageLabel` (`tests/unit/reviewButtons.test.ts`).
- Evidencia: Vitest 708/708, tsc/eslint/build 0, navegador 34/34 (enc, aux, sup; 360 px y escritorio). Sale junto con
  la spec 050.

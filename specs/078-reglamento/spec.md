# Especificación: Captación · Reglamento (reglas de la gerencia)

**Rama**: `feat/078-reglamento` · **Creada**: 2026-12-16 · **Estado**: Implementada en local 2026-12-16 (pgTAP 50/50, Vitest 1019/1019, navegador 29/29); sin push ni producción.

**Origen**: pedido del usuario (2026-12-16): llevar a Captación **la misma lógica** del módulo «Reglas y criterios»
de Verificación en Seguimiento (`seguimiento/src/app/(app)/verificacion/reglas/`, tablas `verif_lista_version`,
`verif_item`, `verif_criterio`, funciones `verif_lista_duplicar`, `verif_item_guardar`, `verif_lista_publicar`), para
que Gerencia (p. ej. Maya Salinas, `general_manager`) escriba y publique las reglas de Captación.

## Qué resuelve

Hoy las reglas de Captación viven repartidas en specs y conversaciones que Gerencia no ve. Con esta spec, Gerencia y
Sistemas escriben las reglas del área en un **reglamento versionado**: arman un borrador, lo publican con fecha
«rige desde» y queda el historial de qué regía cada día y quién lo publicó. Junto a esas reglas se ven, sin editar,
las que el sistema ya aplica (strikes, días para reasignar, fuera de horario, corte de turno, tope de referidores).

## Cómo encaja en el sistema

- **Se toma de Seguimiento (la lógica)**: versión numerada con estado borrador/publicada; un solo borrador a la vez,
  que nace como copia de la última publicada; publicar fija «rige desde» (hoy o después, y posterior a la última
  publicación); lo publicado no se modifica; la vigente es la última publicada con «rige desde» ≤ hoy; escritura solo
  por funciones con bloqueo (`pg_advisory_xact_lock`).
- **No se toma**: puntos que restan nota, gravedad, IA que aplica criterios, sugerencias de la tienda, parámetros por
  categoría/monto. Captación no tiene motor que lea texto: las reglas de la gerencia **son la referencia oficial y no
  cambian el comportamiento del sistema**.
- **Se reutiliza de Captación**: `app_role()`, `app_is_active()`, `audit_row()` (rastro de cambios), `GLOBAL_ROLES`
  (`general_manager`, `admin`) para el acceso, `RequireRole`, el menú de `AppShell.tsx`, `src/lib/errors.ts`
  (`forbidden`, `invalid_input`, `not_found`), `settings.shift_cutoff` para mostrar el corte de turno y
  `RESULT_GRACE_MINUTES` de `src/features/organization/logic.ts` para el margen de «fuera de horario».
- **No se toca**: ninguna regla existente de Captación ni sus funciones (`add_followup`, `list_followup_status`,
  `submit_capture`, `org_*`).

## Decisiones

- **D1 · Solo Gerencia y Sistemas ven y editan.** Decisión del usuario. Roles `general_manager` y `admin`; Sistemas
  actuando como otra persona queda con el rol de esa persona (spec 027). El jefe de ventas y la tienda no entran.
- **D2 · Ambos editan y publican.** Decisión del usuario: Maya no depende de Sistemas para publicar. En Seguimiento
  solo edita Sistemas; aquí se abre a Gerencia porque las reglas son del área.
- **D3 · Reglamento oficial, sin vigilancia automática.** Decisión del usuario. Las reglas son texto (título y
  explicación). El sistema no las hace cumplir; la IA queda para una fase posterior.
- **D4 · Versión con «rige desde».** Decisión del usuario, igual que Seguimiento. Así se puede responder «¿qué regla
  regía el día X?». La fecha mínima es hoy (Bolivia) y debe ser posterior a la última publicación; se puede publicar
  con fecha futura (queda «programada»).
- **D5 · Un solo borrador compartido.** Si Maya y Sistemas editan a la vez, trabajan sobre el mismo borrador; cada
  regla guarda quién la tocó por última vez. Igual que Seguimiento. Costo aceptado: no hay aviso de edición simultánea.
- **D6 · Cada regla tiene identidad estable entre versiones (`rule_key`).** Permite marcar en el borrador qué es
  **nuevo**, **cambiado** o **quitado** frente a la vigente, y seguir una regla en el historial.
- **D7 · Grupos fijos.** Captación y registro · Seguimiento de clientes · Planificación y tareas · Resultados ·
  Metas y ventas · Equipo y turnos · General. Lista cerrada (clave en inglés, nombre en español en la app), igual que
  los grupos fijos de Verificación. Por validar con Maya.
- **D8 · Las reglas del sistema son un catálogo fijo en la app.** Muestran el valor que aplica hoy el código. No se
  guardan en la base porque no se editan; se actualizan en la misma spec que cambie la regla. El margen de fuera de
  horario sale de `RESULT_GRACE_MINUTES` y el corte de turno de `settings`, para que no se desfasen.
- **D9 · Sin sugerencias de la tienda por ahora.** Decisión del usuario.
- **D10 · Tablas solo por RPC.** Igual que `profile_permissions` o `contact_priorities`: RLS activado, sin permisos
  directos para `authenticated`; todo pasa por funciones `security definer` que validan rol y estado activo.

## Vocabulario

- **Reglamento**: conjunto de reglas de una versión.
- **Vigente**: la versión publicada con «rige desde» más reciente que no es futura.
- **Programada**: publicada con «rige desde» futura.
- **Borrador**: la versión que se está editando; no la ve nadie como vigente.
- **Regla del sistema**: regla que el código ya aplica; se muestra, no se edita aquí.

## Historias

### H1 · Ver el reglamento vigente (P1)

1. **Dado** un reglamento publicado vigente, **cuando** Maya abre `/reglas`, **entonces** ve «Versión N vigente» y
   «Desde dd/mm/aaaa», las reglas de la gerencia agrupadas por grupo (en orden) y la sección «Lo que el sistema ya
   aplica» con su valor.
2. **Dado** que no hay ninguna versión publicada, **cuando** abre `/reglas`, **entonces** ve «Todavía no hay reglas de
   la gerencia», el botón «Escribir reglas» y igual ve las reglas del sistema.
3. **Dado** una versión publicada con fecha futura, **cuando** abre `/reglas`, **entonces** sigue viendo la vigente y un
   aviso «Versión N+1 programada desde dd/mm».
4. Filtros: buscador por texto (título, explicación, grupo; sin tildes ni mayúsculas), índice por grupo con cantidad y
   filtro por origen «Gerencia / Sistema». «Quitar filtros» vuelve a todo. Funciona a 360 px.
5. Permisos: jefe de ventas, encargada, supervisor, auxiliar, volantera y Cobros **no** ven «Reglas» en el menú; si
   entran por URL, `RequireRole` los saca; la base les responde `forbidden` en todas las funciones.

### H2 · Escribir y publicar reglas (P1)

1. **Dado** que no hay borrador, **cuando** Maya toca «Editar reglas», **entonces** se crea el borrador N+1 como copia
   de la última publicada (o vacío si no hay ninguna) y entra a `/reglas/editar`.
2. **Dado** el borrador, **cuando** agrega una regla (grupo, título 3–120 caracteres, explicación 5–4000), **entonces**
   aparece en su grupo marcada «Nueva», con «Editado por Maya Salinas».
3. **Dado** una regla copiada de la vigente, **cuando** cambia su texto o grupo, **entonces** se marca «Cambiada»; si la
   quita, aparece en «Quitadas en este borrador» con opción de devolverla (vuelve a agregarse con el mismo `rule_key`).
4. **Dado** el borrador con al menos una regla, **cuando** publica con «Rige desde» = hoy, **entonces** pasa a vigente
   al instante, el borrador desaparece y `/reglas` muestra la nueva versión.
5. **Dado** el borrador, **cuando** publica con fecha futura, **entonces** queda programada y la vigente no cambia hasta
   esa fecha.
6. Errores: fecha anterior a hoy o no posterior a la última publicación → «Elige una fecha desde hoy, posterior a la
   última publicación»; borrador sin reglas → «Agrega al menos una regla antes de publicar»; título o explicación fuera
   de largo → mensaje del campo; grupo fuera de la lista → `invalid_input`; editar una versión ya publicada →
   «Esta versión ya se publicó; abre el borrador de nuevo».
7. «Descartar borrador» (con confirmación) lo borra y deja todo como estaba.
8. Permisos: Gerencia y Sistemas sí; el resto `forbidden` en `rulebook_draft`, `rulebook_rule_save`,
   `rulebook_rule_remove`, `rulebook_publish` y `rulebook_draft_discard`. Un perfil inactivo tampoco.

### H3 · Historial de versiones (P2)

1. **Dado** varias versiones publicadas, **cuando** Maya abre «Versiones», **entonces** ve cada una con número, «rige
   desde», quién y cuándo la publicó, cantidad de reglas y su estado (Vigente / Programada / Anterior).
2. **Cuando** abre una versión anterior, **entonces** ve sus reglas tal como quedaron (solo lectura), con la URL
   `/reglas?version=<id>`.
3. **Dado** una fecha, `rulebook_current(fecha)` devuelve la versión que regía ese día.

## Requisitos

### Base (migración `20261226000100_rulebook.sql`)

- **RF-001**: Tabla `rulebook_versions(id uuid pk, number int unique > 0, status text check in ('draft','published'),
  effective_from date null, created_by uuid, created_at timestamptz, published_by uuid null, published_at
  timestamptz null)`. Índice único parcial: un solo `draft`; `effective_from` único entre publicadas. Publicada ⇒
  `effective_from`, `published_by` y `published_at` no nulos.
- **RF-002**: Tabla `rulebook_rules(id uuid pk, version_id uuid fk on delete cascade, rule_key uuid not null,
  group_key text check in ('capture','followup','planning','results','goals','team','general'), title text 3–120,
  body text 5–4000, position int, updated_by uuid, updated_at timestamptz)`, único `(version_id, rule_key)`.
  Trigger `audit_row` en actualizaciones.
- **RF-003**: Ambas tablas con RLS y sin permisos para `anon`/`authenticated` (D10).
- **RF-004**: `rulebook_can() returns boolean`: perfil activo con rol `general_manager` o `admin`.
- **RF-005**: `rulebook_current(p_on date default <hoy Bolivia>) returns jsonb`: `forbidden` si no `rulebook_can()`.
  Devuelve `{version: {id, number, effective_from, published_at, published_by_name} | null, rules: [{rule_key,
  group_key, title, body, position}], scheduled: {id, number, effective_from} | null, draft: {id, number} | null,
  system: {shift_cutoff: 'HH:MM'}}`. `scheduled` es la próxima publicada con fecha > `p_on`.
- **RF-006**: `rulebook_versions() returns jsonb` = `{versions: [...], draft: {id, number} | null}`: versiones publicadas (más reciente primero) con `id,
  number, effective_from, published_at, published_by_name, rules_count`, más el borrador si existe.
- **RF-007**: `rulebook_version(p_id uuid) returns jsonb`: una versión (publicada o borrador) con sus reglas, y por regla
  `updated_by_name` y `updated_at`. `not_found` si no existe.
- **RF-008**: `rulebook_draft() returns uuid`: devuelve el borrador; si no hay, lo crea con `number = max+1` copiando
  las reglas de la última publicada (misma `rule_key`, grupo, texto y orden). Con bloqueo.
- **RF-009**: `rulebook_rule_save(p_version uuid, p_rule jsonb) returns uuid`: solo sobre el borrador (si no,
  `invalid_input` detalle `not_draft`). `p_rule` = `{rule_key?, group_key, title, body, position?}`; sin `rule_key`
  crea una nueva; con `rule_key` la actualiza o la vuelve a agregar si se había quitado. Recorta espacios y valida
  largos (detalle `title` / `body` / `group`). Guarda `updated_by = auth.uid()`.
- **RF-010**: `rulebook_rule_remove(p_version uuid, p_rule_key uuid) returns void`: solo borrador; `not_found` si la
  regla no está.
- **RF-011**: `rulebook_publish(p_version uuid, p_effective_from date) returns void`: solo borrador; fecha ≥ hoy
  (Bolivia) y > toda publicada (detalle `effective_from`); al menos una regla (detalle `empty`).
- **RF-012**: `rulebook_draft_discard(p_version uuid) returns void`: borra el borrador y sus reglas.
- **RF-013**: Todas las funciones `security definer`, `set search_path = ''`, `revoke` a `public`/`anon` y `grant
  execute` a `authenticated`.

### Lógica pura (Vitest, `src/features/rulebook/logic.ts`)

- **RF-020**: `RULE_GROUPS` (clave → nombre, explicación, orden) según D7.
- **RF-021**: `diffRules(published, draft)` → por `rule_key`: `new`, `changed` (título, explicación o grupo),
  `unchanged`; y la lista de `removed`.
- **RF-022**: `filterRules(rules, {q, group, source})` sin tildes ni mayúsculas, sobre título, explicación y nombre del
  grupo.
- **RF-023**: `versionState(v, versions, today)` → `current` / `scheduled` / `previous` / `draft`.
- **RF-024**: `SYSTEM_RULES` (catálogo fijo, D8): «Strikes para dar al cliente por perdido: 3 llamadas sin respuesta»
  (spec 074), «Máximo un strike por día; un mensaje sin respuesta no suma» (074), «Un cliente = una persona hasta la
  venta o el descarte» (074), «Reasignar suelto solo con más de 5 días sin contactar o recibido hoy» (074), «Una
  persona, una tarea por horario» (051), «Fuera de horario: resultado más de `RESULT_GRACE_MINUTES` min después del
  fin, antes del inicio u otro día» (076), «Corte de turno mañana/tarde: `shift_cutoff`» (settings), «Solo Gerencia,
  jefe de ventas y Sistemas planifican; la tienda con la casilla «Planificar»» (053), «Tope de 10 referidores nuevos
  por persona al día al registrar» (submit_capture). Cada una con grupo y spec de origen.

### Pantalla

- **RF-030**: Ruta `/reglas` y `/reglas/editar` con `RequireRole roles={GLOBAL_ROLES}`; ítem de menú «Reglas» en
  `MANAGE_NAV` después de «Permisos» con roles `GLOBAL_ROLES`.
- **RF-031**: `/reglas` según H1 y H3 (`?version=<id>` para ver una anterior). `/reglas/editar` según H2, con
  marcas Nueva / Cambiada, «Quitadas en este borrador», selector de fecha (por defecto hoy) y confirmaciones para
  publicar y descartar.
- **RF-032**: Mensajes de error en español desde `src/lib/errors.ts` (detalles con prefijo `rulebook_`: `rulebook_not_draft`, `rulebook_effective_from`, `rulebook_empty`,
  `rulebook_title`, `rulebook_body`, `rulebook_group`; QA 2026-12-16: un detalle genérico chocaría con otras funciones).

## Criterios de éxito

- Cada escenario tiene prueba de base (pgTAP), de lógica (Vitest) o comprobación de QA en el navegador.
- Maya escribe y publica una regla nueva en menos de un minuto sin ayuda.
- Ninguna prueba existente deja de pasar; `tsc`, lint y build en verde.

## Fuera de alcance (después)

- IA que revise resultados o comentarios contra las reglas de la gerencia.
- Sugerencias de la tienda y lectura para la tienda o el jefe de ventas.
- Volver editables los números del sistema (3 strikes, 5 días, 30 min, 10 referidores).
- Notificar a la gente cuando se publica una versión.

## Por validar con Maya (Gerencia)

- Nombres y lista de grupos (D7).
- Texto de las reglas del sistema (RF-024).
- Si el jefe de ventas debería ver el reglamento.

# Encargo para Codex · Spec 045: salidas de volanteras

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/captacionRiberBulma`, rama `feat/045-salidas-volanteras`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/045-salidas-volanteras/spec.md` **completa**
  (D1–D10, H1–H4, RF-01 a RF-07).
- Modelos a seguir:
  - Base: `supabase/migrations/20261105000100_team.sql` (`team_members`: permiso y alcance con `scoped_branch`),
    `20261201000200_daily_sales.sql` (`_daily_sales_can_edit`: regla «hoy / días pasados solo jefe, gerente, admin»,
    `security definer`, `search_path = ''`, `revoke`/`grant`). Busca un `insert into public.audit_log` en migraciones
    anteriores para copiar la forma de registrar cambios.
  - App: `src/features/team/` (`TeamPage.tsx`, `api.ts`, `team.ts`), las pestañas subrayadas o tipo píldora de
    `TeamPage.tsx` (Activas/Inactivas), `src/ui/*` (`Dialog`, `Field`, `TextInput`, `Button`, `Badge`, `Toast`).
- Se reutiliza **sin modificar**: `team_members`, Edge Function `admin-users`, `useBranchScope`, `laPazDate`,
  `normalizeText`, `useOnline`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/volunteer_outings_test.sql` (48 asserts; RF-01 a RF-04). La corre QA, tú no tienes Docker.
- `tests/unit/outings.test.ts` (RF-05 y RF-06).

Deben seguir pasando: todo `npx vitest run` y las pgTAP existentes.

## Qué construir

### A. Migración `supabase/migrations/20261202000100_volunteer_outings.sql` (ya creada con un comentario)

1. Encabezado con el «Deshacer» de la Nota para Fer de la spec.
2. `alter table public.org_channels add column volunteer_outings boolean not null default false;` y
   `update … set volunteer_outings = true where lower(replace(name, ' ', '')) = 'volantes';`.
3. Tabla `public.volunteer_outings` según RF-01 (FK, checks, índices, `enable row level security`, sin políticas,
   `revoke all … from anon, authenticated`).
4. `volunteer_outing_save(p jsonb) returns uuid` con las 11 validaciones de RF-02 **en ese orden** y los códigos exactos
   (`forbidden`, `not_found`, `invalid_input` con `detail`, `day_closed`, `outing_overlap`). Detalles:
   - hora: `(p ->> 'start_time')::time`; si el cast falla, `invalid_input` detalle `time` (no un error de Postgres);
     lo mismo para fecha (`work_date`) y pago (`paid`: rechaza `round(paid, 2) <> paid`).
   - zona: `regexp_replace(btrim(zone), '\s+', ' ', 'g')`.
   - el paso 4 usa `public.scoped_branch(<sucursal de la volantera>)` y compara: si devuelve otra sucursal →
     `forbidden` (la encargada recibe siempre la suya).
   - `audit_log`: `old`/`new` = `to_jsonb(fila)`.
   Sugerencia: una función interna `public._outing_can_edit(p_day date) returns boolean` (día ≤ hoy y, si no es hoy,
   rol `sales_lead`/`general_manager`/`admin`), reutilizada por save, delete y la lectura.
5. `volunteer_outing_delete(p_id uuid) returns void` (RF-03).
6. `volunteer_outings(p_branch smallint, p_from date, p_to date) returns jsonb` (RF-04). Formato de horas
   `to_char(start_time, 'HH24:MI')`; `paid` como número JSON (50, no "50.00": usa `paid::float8` o `to_jsonb(paid)` y
   comprueba que `'{"paid":50}'` sea igual a lo que sale para 50.00 — la prueba compara jsonb, y jsonb `50.00 = 50`);
   `captures` según D7: `created_by = volunteer_id`, `status <> 'duplicate_rejected'`,
   `(client_created_at at time zone 'America/La_Paz')::date = work_date` y la hora local
   `>= start_time` y `< end_time + interval '1 minute'`.
7. `revoke execute … from public, anon;` `grant execute … to authenticated;` para las 3 públicas; la interna sin grant.
8. Relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

### B. Errores

`src/lib/errors.ts`: agrega `outing_overlap` a `RpcErrorCode` y `MESSAGES` con
«Se cruza con otra salida de esta volantera ese día.».

### C. Dominio `src/features/team/outings.ts` (RF-05)

Exporta lo que pide `tests/unit/outings.test.ts`, con esos nombres, tipos (`Outing`, `OutingDraft`, `Period`,
`OutingSummary`) y textos exactos. `fmtBs` con separador de miles «.» y decimales «,», sin decimales si es entero,
2 decimales si no. Funciones puras, sin React ni Supabase.

### D. Datos `src/features/team/api.ts`

- `useOutings(branch, from, to)`: TanStack Query, clave `['outings', branch, from, to]`, `rpc('volunteer_outings', …)`.
- `useSaveOuting()` y `useDeleteOuting()`: `useMutation` que invalidan `['outings']` y `['team']`.
- Errores con `toAppError`, como `useTeam`.

### E. Pantalla `/equipo` (RF-07). Diseño

Mantén el estilo de la pantalla (tarjetas `rounded-3xl bg-white shadow-sm ring-1 ring-ink/5`, dorado/negro, `tabular-nums`
en cifras). Componentes nuevos en `src/features/team/`: `OutingsSummary.tsx`, `OutingDialog.tsx`,
`OutingHistoryDialog.tsx`; `TeamPage.tsx` solo los conecta (que no crezca de más).

La página carga **una vez** `useOutings(branch, hoy − 89 días, hoy)` (D10) y de ahí sale todo.

1. **Resumen** (H3), debajo del selector de sucursal y del aviso de inactivas: tarjeta con título «Resumen», pestañas
   píldora «Hoy» · «Semana» · «Mes» (entra en «Hoy», `role="tablist"`), y una grilla de cinco cifras
   (`data-testid="summary-<clave>"`): «Salidas», «Horas» (`fmtDuration`), «Pagado» (`fmtBs`), «Captados»,
   «Por captado» (`fmtBs` o «—»). Cifra grande arriba, etiqueta chica abajo. Debajo: «N volanteras · X captados por
   hora» (X con coma decimal; sin la parte por hora si `capturesPerHour` es null). Sin salidas en el período:
   «Sin salidas registradas en este período.» en lugar de la grilla. 360 px: grilla de 2 columnas (la quinta ocupa
   el ancho); desde `sm`, 5 columnas.
2. **Tarjeta de volantera activa**: debajo de «Hoy / Total», si tiene salida en los 90 días, una línea
   `data-testid="last-outing"`: «<outingDayLabel> 08:00–12:30 · Plaza principal · Volanteras semáforos · Bs 50»
   (texto pequeño, truncado con `title` completo). Botón secundario compacto «Registrar salida» en la tarjeta (las
   inactivas no lo tienen). En el menú «⋯», arriba: «Ver salidas».
3. **Tras crear una volantera** (diálogo de credenciales con título «Volantera creada»): botón «Registrar su salida de
   hoy», que abre el diálogo de salida para esa volantera (H2). Solo en ese caso, no en «Clave nueva».
4. **Diálogo «Registrar salida»** / «Editar salida» (descripción: nombre de la volantera):
   - «Fecha»: `type="date"`, `max` = hoy, `min` = hoy si `!can_edit_past` (para la encargada queda fija en hoy).
   - «Inicio» y «Fin»: `type="time"` lado a lado; debajo, en vivo, «Duración: 4 h 30 min» (solo si es > 0).
   - «Pago (Bs)»: `inputMode="decimal"`, prefijo visual «Bs» dentro del campo.
   - «Zona»: `TextInput` + hasta 6 sugerencias (`zoneSuggestions`) como chips tocables debajo; tocar una la completa.
   - «Estrategia»: chips en `role="radiogroup"` con los `strategies` (cada chip `role="radio"`, `aria-checked`); elegida
     en negro con texto dorado, como las píldoras activas. Si no hay estrategias: el texto de H1.8 y «Guardar» deshabilitado.
   - Errores de `validateOuting` debajo de cada campo **después del primer intento de guardar**; el aviso de cruce
     (`overlapping` + `overlapText`) se muestra en vivo con fondo de aviso y no deja guardar.
   - Error de la base: texto rojo arriba de los botones, el diálogo no se cierra.
   - Botones «Cancelar» y «Guardar salida» (pendiente: «Guardando…»). Al acertar: cierra, toast «✓ Salida registrada»
     (o «✓ Salida actualizada»), el resumen y la tarjeta se actualizan sin recargar.
5. **Diálogo «Salidas de <nombre>»** (H4): arriba, totales de esa volantera en los 90 días («N salidas · 12 h ·
   Bs 300 · 40 captados»); lista de la más nueva a la más vieja, cada fila con fecha (`outingDayLabel`), horario y
   duración, zona · estrategia, pago y «N captados». Si `can_edit`: «Editar» (abre el diálogo 4 con los datos) y
   «Quitar», que confirma «¿Quitar la salida del dd/mm?» con «Quitar» / «Cancelar» y luego toast «Salida quitada».
   Sin salidas: «Todavía no tiene salidas registradas.».
6. Sin internet: «Registrar salida», guardar, editar y quitar deshabilitados (como «Nueva volantera»).
7. Accesibilidad: todo campo con `label`; botones con texto o `aria-label`; foco visible.
8. 360 px: nada desborda horizontalmente (las tarjetas ya usan `min-w-0`/`truncate`; respétalo).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `team_members`, `supabase/functions/`, la Planificación ni `submit_capture`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. async/await, sin `.then()`. Mismo formato que los archivos vecinos (Prettier).

## Cómo comprobar

```sh
npx vitest run
pnpm typecheck
pnpm lint
```

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio (H1–H4, RF-01–07) y tus
decisiones propias.

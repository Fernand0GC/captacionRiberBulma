# Encargo para Codex · Spec 046: calendario de calle con alertas

Reparto: el PM y QA (Claude) definió los criterios y escribió las pruebas; **tú programas**.

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-046` (worktree), rama `feat/046-calendario-calle`.
  No toques la carpeta `captacionRiberBulma` (otra rama en curso).
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/046-calendario-calle/spec.md` **completa**
  (D1–D10, H1–H4, RF-01 a RF-07).
- Modelos a seguir:
  - Base: `public.org_list` en `supabase/migrations/20261128000100_own_result.sql` (la última versión): permisos por
    rol, sucursales y «auxiliar solo lo suyo». Copia esa lógica de permisos en `org_calendar`. Funciones internas
    para `service_role`: `_data_quality_rows` / `_channel_performance_rows` en `20261201000600_push.sql`.
  - App: `src/features/alerts/` (`api.ts`, `summary.ts`, `useAppAlerts.ts`, `AlertsBell.tsx`, `AlertsPage.tsx`),
    `src/features/distribution/DistributionCalendar.tsx` (cuadrícula mensual), `src/features/organization/`
    (`OrganizationPage.tsx`: filtros, selector de sucursal, estilo de la tabla; `CatalogPage.tsx`: interruptores
    `PLACE_FLAGS`), `src/app/AppShell.tsx` (menú y campanita), `src/app/router.tsx`, `src/ui/*`.
  - Edge Function: `supabase/functions/daily-alerts/index.ts`.
- Se reutiliza **sin modificar su comportamiento**: `org_list`, `org_report_result`, `laPazDate`, `alertRanges`,
  `collectAlerts`, `unseenCount`, `shouldRemoveSubscription`, `push_subscribe`/`push_targets`.

## Pruebas que ya existen y hoy fallan (NO las modifiques)

- `supabase/tests/org_calendar_test.sql` (32 asserts; RF-01 a RF-03, H1, H2, D1, D2, D9). La corre QA: tú no tienes
  Docker. Léela para ver nombres exactos, formato de horas y orden.
- `tests/unit/calendar.test.ts` (RF-04: firmas, textos y orden exactos).
- `tests/unit/alertsSummary.test.ts`, bloque «spec 046» al final (RF-06). Las pruebas de la 044 de arriba deben seguir
  pasando sin cambios.

Deben seguir pasando: todo `npx vitest run`, `npx tsc -b`, `npx eslint .` y las pgTAP existentes.

## Qué construir

### A. Migración `supabase/migrations/20261202000200_org_calendar.sql` (ya creada con un comentario)

1. Encabezado con «Deshacer» (drop de las dos funciones y de la columna).
2. RF-01: `alter table public.org_strategies add column if not exists in_calendar boolean not null default false;`
   y `update public.org_strategies set in_calendar = true where lower(replace(name, ' ', '')) = 'calle';`.
3. RF-02: `public._calendar_rows(p_from date, p_to date, p_branches smallint[], p_profile uuid default null)
   returns jsonb`, `language sql stable security definer set search_path = ''`.
   - Une `org_assignments` con `branches`, `profiles`, `org_strategies` (`in_calendar`), `org_channels` y
     `left join org_subchannels`.
   - D2, «hecha»: `coalesce(a.done, a.result is not null or a.share_result is not null)`. **Ojo**: `done = false`
     tiene que dar `false` aunque haya número; el `coalesce` ya lo cumple, compruébalo.
   - D3: `a.work_date >= hoy La Paz or <hecha>` (hoy = `(now() at time zone 'America/La_Paz')::date`).
   - Orden: `work_date, start_time nulls last, p.full_name, a.id`. Arreglo vacío = `'[]'::jsonb`.
   - Campos exactos de RF-02. Horas con `to_char(…, 'HH24:MI')`. `is_done` es booleano JSON.
   - `revoke execute … from public, anon, authenticated; grant execute … to service_role;`.
4. RF-03: `public.org_calendar(p_from date, p_to date, p_branch smallint default null) returns jsonb`, `plpgsql
   stable security definer set search_path = ''`.
   - Permisos como `org_list`, pero con **una** sucursal opcional (`p_branch`) en vez de un arreglo.
   - Rango: nulo, al revés o `p_to - p_from > 41` → `raise exception 'invalid_input' using detail = 'range'`.
   - Devuelve `jsonb_build_object('today', <hoy La Paz>, 'rows', public._calendar_rows(…, <auth.uid() si es
     field_assistant, si no null>))`.
   - `revoke execute … from public, anon; grant execute … to authenticated;`.
5. Relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

### B. Dominio `src/features/calendar/logic.ts` (RF-04)

Exporta lo que pide `tests/unit/calendar.test.ts`, con esos nombres y tipos (`CalendarRow`, `ActivityState`,
`STATE_LABEL`), sin React ni Supabase. Reglas que la prueba fija:
- «pronto» = faltan 30 minutos o menos (incluido 30) y todavía no empezó; «en curso» desde el inicio (incluido) hasta
  antes del fin; «sin resultado» desde el fin (incluido).
- `calendarAlerts` solo mira filas de **hoy** (`laPazClock(now).date`), no hechas. Orden: gravedad (`high`, `medium`,
  `info`) y luego `start_time`. Texto: `<canal>[ · <subcanal>] — <persona>[ en <lugar>] (<inicio>–<fin>)` con raya
  «—» y guion «–» como en la prueba. Prefijos «En N min: », «En curso: », «Terminó sin resultado: » (la de sin
  resultado no lleva lugar).
- `calendarAlerts` devuelve `AppAlert` (tipo de `src/features/alerts/summary.ts`).
- `monthGrid`: 42 fechas `YYYY-MM-DD` desde el lunes de la semana del día 1; trabaja con fechas UTC a mediodía para no
  correrse de día. `monthTitle` en minúsculas: «diciembre 2026».

### C. Alertas (RF-05 y RF-06)

1. `src/features/alerts/summary.ts`: `AppAlert.url` pasa a `'/panel' | '/rendimiento' | '/calendario'`.
   `pushSummary(alerts, calle?: { count: number; branch: string })` con los textos exactos de H4 y de la prueba.
2. `src/features/alerts/api.ts` (`loadAppAlerts`): suma `calendarAlerts` de `org_calendar(hoy, hoy, branch)` (el jefe
   de ventas, por cada sucursal suya, como ya hace con las otras). Para `field_assistant`: **solo** las de calendario
   (no llames a `data_quality_alerts` ni a `channel_performance`). Para poder recalcular cada minuto sin volver a
   pedir datos, separa «cargar filas» de «calcular alertas»: por ejemplo, la consulta guarda las alertas de calidad y
   rendimiento y las filas de calendario, y `useAppAlerts` calcula `calendarAlerts(filas, now)` con un `now` que se
   actualiza cada 60 s (`setInterval` limpiado al desmontar; solo con la pestaña visible).
3. `useAppAlerts`: habilitado también para `field_assistant`. `src/app/AppShell.tsx`: la campanita (las dos
   apariciones) también para `field_assistant`. `/avisos` debe funcionar para el auxiliar (solo verá las suyas).
   Al tocar una alerta de calendario se va a `/calendario?dia=<hoy>`.
4. `supabase/functions/daily-alerts/index.ts`: por cada grupo de sucursales, cuenta las filas de hoy con
   `admin.rpc('_calendar_rows', { p_from: today, p_to: today, p_branches: branches })` y pasa
   `{ count, branch }` a `pushSummary` (`branch` = el mismo rótulo que ya se usa: nombre de la sucursal si es una,
   «Tus sucursales» si son varias). Si esa llamada falla, manda el resumen sin la parte de calle (no rompas el envío).

### D. Datos `src/features/calendar/api.ts`

`useCalendar(from, to, branch)`: TanStack Query, clave `['calendar', from, to, branch]`, `rpc('org_calendar', …)`,
errores con `toAppError`, tipos de `logic.ts`. Que conserve lo último cargado sin internet, como las demás pantallas.

### E. Catálogo

`CatalogPage.tsx`: en estrategias, segundo interruptor «Va al calendario» (`in_calendar`, por defecto `false` al crear)
junto a «Pide ubicación». Tipo `Strategy` en `src/features/organization/api.ts` suma `in_calendar: boolean`.

### F. Pantalla `/calendario` (RF-07)

- Ruta en `src/app/router.tsx` dentro de un layout con `RequireRole roles={ORG_VIEW_ROLES}` (como Planificación).
  Ítem «Calendario» (icono `MdCalendarMonth` de `react-icons/md`, ya instalado) justo después de «Planificación» /
  «Mi plan» en los tres grupos de menú de `AppShell.tsx` donde aparece Planificación.
- Componentes en `src/features/calendar/`: `CalendarPage.tsx` (conecta), `MonthGrid.tsx`, `DayList.tsx`. Si reutilizas
  la cuadrícula de `DistributionCalendar.tsx`, lleva la parte común a `src/ui/` **sin cambiar** cómo se ve ni cómo
  funciona Reparticiones.
- Criterios que QA prueba en el navegador (textos exactos):
  1. Título «Calendario de calle». Encabezado del mes con «‹» (`aria-label="Mes anterior"`), el título del mes
     (`monthTitle`, primera letra en mayúscula al mostrarlo) y «›» (`aria-label="Mes siguiente"`), y botón «Hoy».
  2. Cuadrícula de 7 columnas «Lu Ma Mi Ju Vi Sa Do». Cada celda (`data-testid="day-YYYY-MM-DD"`) muestra el número
     del día; los días de otro mes en gris; hoy con anillo dorado; el día elegido con fondo. Si el día tiene
     actividades: un contador (`data-testid="count-YYYY-MM-DD"`) con el total; en rojo si hay alguna
     «Sin resultado» (`overdue` > 0), verde si todas están hechas, dorado en otro caso.
  3. Debajo (o al costado desde `lg`), la lista del día elegido con el título «Martes 2 de diciembre» (día de la
     semana con mayúscula) y una fila por actividad (`data-testid="activity"`): horario «15:00–17:00» (o «Sin
     horario»), persona, «canal · subcanal», lugar, «Meta 20» o, si está hecha, el resultado («Captados 12»,
     «Compartidas 3» o «Hecho»), y un `Badge` con `STATE_LABEL` del estado (colores: hecha verde, sin resultado
     rojo, empieza pronto naranja, en curso azul, programada gris). El estado se recalcula cada 60 s.
  4. Día sin actividades: «Sin actividades de calle este día.». Mes sin ninguna: «No hay actividades de calle en este
     mes.».
  5. Filtros arriba (como en Planificación): «Persona» y «Canal» con las opciones que salen de las filas cargadas,
     y «Sucursal» solo si la persona tiene más de una (gerente, Sistemas, jefe de ventas). Afectan contadores y lista.
     El auxiliar no ve el filtro «Persona».
  6. URL: `?dia=YYYY-MM-DD` elige ese día y su mes; sin parámetro, hoy. Cambiar de día actualiza la URL.
  7. Carga `org_calendar(primer día de la cuadrícula, último día de la cuadrícula, sucursal)`; al cambiar de mes,
     carga el nuevo rango. Datos dentro de `<Suspense>` o con el estado de carga que usan las páginas vecinas.
  8. 360 px: la cuadrícula cabe (celdas cuadradas chicas, contador como punto con número) y la lista no desborda.
  9. Estilo de las demás pantallas (tarjetas `rounded-3xl bg-white shadow-sm ring-1 ring-ink/5`, dorado/negro,
     `tabular-nums` en cifras, modo noche si las demás lo tienen).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No cambies `org_list`, `org_report_result` ni quién puede suscribirse al push.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos; sin líneas de JSX kilométricas.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint .
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los tres comandos; dónde se resuelve cada criterio (A–F); y las
decisiones propias.

# Encargo para Codex · Spec 078: Reglamento de Captación

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-078`, rama `feat/078-reglamento`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y **`specs/078-reglamento/spec.md` completa** (decisiones D1–D10 y
  RF-001…RF-032 mandan).
- Modelos a seguir:
  - Tablas solo por RPC, `security definer`, `search_path = ''`, `revoke`/`grant`, errores `forbidden` /
    `invalid_input` con `detail`: `supabase/migrations/20261202000100_volunteer_outings.sql` y
    `20261126000100_profile_permissions.sql`.
  - Pantalla con datos por RPC y TanStack Query: `src/features/permissions/` (`PermissionsPage.tsx`, `api.ts`,
    lógica pura aparte en `permissions.ts`) y `src/features/team/` (diálogos).
  - Rutas y menú: `src/app/router.tsx` (layout con `RequireRole`, `lazyRouteComponent`) y `src/app/AppShell.tsx`
    (`MANAGE_NAV`).
  - La lógica de la misma idea en Seguimiento, solo como referencia de comportamiento (no copiar estilo):
    `/Users/daniel/Documents/RB-union/seguimiento` → `git show origin/main:supabase/migrations/20261130201112_verif_lista_edicion.sql`
    (`verif_lista_duplicar`, `verif_item_guardar`, `verif_lista_publicar`).
- Reutiliza **sin modificar su comportamiento**: `app_role()`, `app_is_active()`, `audit_row()`, `GLOBAL_ROLES`,
  `RequireRole`, `src/lib/search.ts` (normalizar texto, si sirve), `src/lib/dates.ts` (hoy en La Paz),
  `src/lib/errors.ts` (solo **agregar** los mensajes nuevos).

## Pruebas que ya existen y hoy fallan

- `supabase/tests/rulebook_078_test.sql` (50): contrato de la base. Léela entera: fija nombres, la forma del jsonb
  (`version`, `rules`, `scheduled`, `draft`, `system.shift_cutoff`, `rules[].updated_by_name`, `published_by_name`,
  `versions()` → `{versions, draft}`), y los fragmentos de error que se buscan (`forbidden`, `empty`, `title`,
  `body`, `group`, `not_draft`, `effective_from`). Los errores van como `raise exception 'invalid_input' using
  detail = '<fragmento>'` (la prueba mira `sqlerrm || ':' || detail`).
- `tests/unit/rulebook078.test.ts`: `src/features/rulebook/logic.ts` con `RULE_GROUPS`, `SYSTEM_RULES`, `diffRules`,
  `filterRules`, `versionState`, tipo `RuleItem`. Además exige **exportar** `RESULT_GRACE_MINUTES` desde
  `src/features/organization/logic.ts` (solo agregar `export`, sin cambiar su valor ni su uso).

Deben seguir pasando todas las demás: `pnpm test` completo y los pgTAP existentes.

## Qué construir

1. **Migración `supabase/migrations/20261226000100_rulebook.sql`** (ya existe con un comentario): RF-001…RF-013.
   - «Hoy» = `(now() at time zone 'America/La_Paz')::date`.
   - `rulebook_current(p_on date default …)`: la vigente es la publicada con `effective_from <= p_on` más reciente;
     `scheduled` la siguiente publicada con fecha `> p_on`; `version`, `scheduled` y `draft` son JSON `null` si no hay.
     `system.shift_cutoff` en formato `HH:MM` desde `settings` (por defecto `13:00`).
   - Nombres (`published_by_name`, `updated_by_name`) desde `profiles.full_name`.
   - `rulebook_draft()` con `pg_advisory_xact_lock`; copia de la última publicada por `number` conservando `rule_key`.
   - `rulebook_rule_save`: sin `rule_key` genera uno nuevo; con `rule_key` hace upsert en el borrador. `position`
     opcional (si falta, al final de su grupo). Recorta espacios.
   - `rulebook_publish`: fecha ≥ hoy y > `max(effective_from)` publicada (si no, detalle `effective_from`); borrador
     sin reglas → detalle `empty`; no borrador → detalle `not_draft`.
   - Trigger `audit_row` (`after update`) en `rulebook_rules`.
2. **Tipos**: si el proyecto tiene tipos generados de Supabase, agrega las funciones nuevas en el mismo formato; si
   no, tipa las respuestas en `src/features/rulebook/api.ts`.
3. **Lógica pura** `src/features/rulebook/logic.ts`: lo que pide la prueba. `SYSTEM_RULES` según RF-024, con
   `rule_key` `system.*` (ver la prueba), `group_key`, `title`, `body` (en lenguaje de Ventas, corto) y `origin`
   (p. ej. «Spec 074»). El body de `system.result_outside_schedule` usa `RESULT_GRACE_MINUTES`; el de
   `system.shift_cutoff` recibe el valor desde `rulebook_current().system.shift_cutoff` (p. ej. una función
   `systemRules(shiftCutoff)` o un marcador que la pantalla reemplaza; elige lo más simple y que la prueba acepte).
4. **API** `src/features/rulebook/api.ts`: hooks de TanStack Query para leer (`current`, `versions`, `version(id)`) y
   mutaciones (abrir borrador, guardar, quitar, publicar, descartar) que invalidan las lecturas.
5. **Mensajes** en `src/lib/errors.ts` (detalles): `not_draft` «Esta versión ya se publicó; abre el borrador de
   nuevo.», `effective_from` «Elige una fecha desde hoy, posterior a la última publicación.», `empty` «Agrega al menos
   una regla antes de publicar.», `title` «El título debe tener entre 3 y 120 caracteres.», `body` «La explicación
   debe tener entre 5 y 4000 caracteres.», `group` «Elige un grupo de la lista.». Sin romper los mapeos existentes.
6. **Pantallas** (`src/features/rulebook/RulebookPage.tsx`, `RulebookEditPage.tsx` y lo que haga falta):
   rutas `/reglas` (search `version?: uuid`) y `/reglas/editar` dentro de un layout `RequireRole roles={GLOBAL_ROLES}`;
   ítem «Reglas» en `MANAGE_NAV` después de «Permisos» (`roles: GLOBAL_ROLES`). Criterios que QA prueba:
   1. `/reglas` muestra «Reglamento de Captación», chip «Versión N vigente» y «Desde dd/mm/aaaa»; reglas de la
      gerencia por grupo (orden de `RULE_GROUPS`, luego `position`) y la sección «Lo que el sistema ya aplica»
      (etiqueta «Sistema» en cada una, con su origen). Botón «Editar reglas».
   2. Sin versión: «Todavía no hay reglas de la gerencia» y botón «Escribir reglas»; las del sistema se ven igual.
   3. Con una versión programada: aviso «Versión N programada desde dd/mm/aaaa».
   4. Filtros: buscador «Buscar una regla», índice por grupo con cantidades, filtro «Gerencia / Sistema», texto
      «N reglas» y «Quitar filtros». Estado vacío «Ninguna regla coincide».
   5. «Versiones»: lista con número, rige desde, «Publicada por X el dd/mm», cantidad de reglas y etiqueta
      Vigente / Programada / Anterior; al abrir una, `/reglas?version=<id>` la muestra en solo lectura con un enlace
      «Volver a la vigente».
   6. `/reglas/editar`: abre (o crea) el borrador; «Agregar regla» abre un diálogo con Grupo (lista), Título y
      Explicación; cada regla muestra marca «Nueva» o «Cambiada» (según `diffRules` contra la vigente),
      «Editado por X», botones «Editar» y «Quitar»; sección «Quitadas en este borrador» con «Devolver».
   7. Publicar: campo «Rige desde» (por defecto hoy), botón «Publicar versión N» con confirmación; al publicar vuelve
      a `/reglas` y se ve la nueva vigente o el aviso de programada. «Descartar borrador» con confirmación.
   8. Si la base rechaza, el diálogo muestra el mensaje de `errors.ts` y no se cierra; al acertar, la lista se
      actualiza sin recargar.
   9. Otro rol que entra por URL no ve la página (`RequireRole`); el menú no muestra «Reglas».
   10. Celular de 360 px: nada desborda; el índice por grupo pasa a fila con scroll horizontal.
   - Usa los componentes y clases que ya usa la app (mira `PermissionsPage.tsx` y los diálogos de `team/`); sin
     librerías nuevas.

## Límites

- No modifiques pruebas existentes (incluidas las dos de esta spec) ni migraciones anteriores.
- No cambies el comportamiento de ninguna regla existente de Captación ni de sus funciones.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`; async/await. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
corepack pnpm exec vitest run tests/unit/rulebook078.test.ts
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar, y contrasta cada
`select` de `supabase/tests/rulebook_078_test.sql` con tu migración.

## Qué entregar

Resumen corto: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y tus decisiones propias.

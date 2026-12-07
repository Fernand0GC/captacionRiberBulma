# Encargo para Codex · Spec 049: visto, observaciones y respuestas en la Planificación

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-049`, rama `feat/049-visto-observaciones`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y `specs/049-visto-observaciones/spec.md` completa (manda la spec).
- Modelos a seguir:
  - Base: `supabase/migrations/20261128000100_own_result.sql` (estilo de RPC, `security definer`, `search_path = ''`,
    errores `forbidden` / `not_found` / `invalid_input` con `detail`), `20261117000200_org_assignments.sql`
    (`manages_org`, `revoke`/`grant`), `20261202000100_volunteer_outings.sql` (tabla nueva solo por RPC).
  - Pantalla: `src/features/organization/OrganizationPage.tsx` (tabla compacta `CompactLine`, tarjetas, encabezado por
    persona con `countText`, filtros por columna), `src/features/verification/VerifySharesPage.tsx` (patrón de revisión).
  - Campanita: `src/features/alerts/{summary.ts,useAppAlerts.ts,api.ts,AlertsBell.tsx}` y
    `src/features/calendar/logic.ts` (`calendarAlerts`, otra fuente de `AppAlert`).
- Se reutiliza **sin modificar**: `ResultDialog.tsx`, `org_report_result`, `org_list`, `org_verify_shares`, la Excel.

## Pruebas que ya existen y hoy fallan

- `supabase/tests/org_reviews_test.sql` (66): contrato de la base (firmas, columnas, mensajes, historial, permisos).
- `tests/unit/orgReview.test.ts`: funciones puras de `src/features/organization/review.ts`.

Deben seguir pasando: todas las de `tests/unit` y las pgTAP del módulo (`own_result_test`, `org_assignments_test`,
`org_goals_multi_test`, `org_no_duplicates_test`, `org_calendar_test`, `day_close_test`, `ajustes_ventas_2_test`,
`freelancers_assignment_test`, `push_test`).

## Qué construir

1. **Migración `supabase/migrations/20261207000100_org_reviews.sql`** (ya creada con un comentario; complétala):
   RF-01 a RF-09 tal cual la spec. Detalles:
   - Idempotente: `add column if not exists`, `create table if not exists`, `create or replace function`,
     `drop trigger if exists` antes de crear el disparador.
   - El disparador de RF-01 es `before update` y solo suma cuando alguna columna listada cambió (`is distinct from`).
     Comprueba que no choque con otros disparadores `before update` de `org_assignments` (auditoría, `updated_at`).
   - `org_review_sign` y `org_review_reply`: el reintento con un `p_request` que ya existe devuelve ese id **antes** de
     comprobar la versión (la prueba reenvía una solicitud vieja tras un cambio).
   - `review_changed` se lanza como `raise exception 'review_changed'` sin `detail`.
   - Las 6 funciones con `revoke all … from public, anon` y `grant execute … to authenticated`. Tabla con RLS y
     `revoke all on public.org_assignment_reviews from anon, authenticated`.
   - Nombres desde `public.profiles.full_name`.
2. **Dominio** `src/features/organization/review.ts`: exactamente lo que pide RF-10 y la prueba (tipos exportados
   `ReviewSummary`, `ReviewEntry`, `InboxEntry` y las 5 funciones).
3. **Datos**: wrappers de las 6 RPC con zod, en el estilo de `src/features/organization/api.ts` (puede ser un archivo
   `reviewApi.ts` al lado). Mensajes de RF-11.
4. **Campanita** (RF-13): `AppAlert['url']` acepta la Planificación con query (por ejemplo `` `/planificacion?${string}` ``);
   las alertas de revisión se suman para todo `ORG_VIEW_ROLES`. La llamada a `org_review_inbox` no debe tumbar las demás
   alertas si falla.
5. **Pantalla** (RF-12). Criterios que QA prueba en el navegador:
   1. Cada fila (tabla y tarjetas) tiene `data-testid="review-toggle"` con «👁 N · 💬 N» y `aria-label="Revisión"`; con
      mi visto vigente el 👁 se resalta (verde); con mi visto viejo, ámbar.
   2. Tocarlo abre `data-testid="review-panel"` debajo de la fila (`<tr><td colSpan=…>` en la tabla), sin modal.
   3. Panel: «Quiénes la vieron» (o «Nadie la vio todavía»), «Antes del último cambio» en vistos viejos; observaciones
      con autor, hora (La Paz, `HH:mm`, con fecha si no es hoy) y texto; respuestas debajo con sangría.
   4. «Dar visto» → aviso «Visto registrado» y el botón pasa a «Visto por ti» deshabilitado.
   5. Cuadro «Observación» (máx. 300, contador «N/300»), «Publicar» deshabilitado si está vacío, nota «Al publicar se
      registra tu visto.» → aviso «Observación publicada y visto registrado».
   6. «Responder» bajo cada observación solo si `can_reply`; cuadro y «Enviar» → aviso «Respuesta enviada».
   7. Encabezado de cada persona y día: «Visto a todo» (`data-testid="review-all"`) si `pendingForGroup` no está vacío;
      si no y había alguna firmable, «Todo visto ✓». Nunca en «Mi plan».
   8. `review_changed` → mensaje de RF-11 en el panel (o junto al encabezado en «Visto a todo») y se recargan el resumen
      y el hilo. El panel no se cierra con un error.
   9. Filtro «Revisión» (`data-testid="review-filter"`) junto a los filtros por columna: «Con observaciones», «Sin mi
      visto», «Con cambios desde mi visto» (al auxiliar solo la primera). Afecta tabla, totales y resumen por estrategia,
      y lo limpia «Quitar filtros».
   10. `/planificacion?dia=AAAA-MM-DD&revision=<id>` abre ese día con el panel de esa asignación abierto y visible.
   11. Guardar un resultado, editar o quitar una asignación refresca el resumen de revisión.
   12. Celular 360 px: la página no desborda; el panel ocupa el ancho de la tarjeta.
   13. Sin `any`, sin dependencias nuevas, sin librería de íconos (emoji o texto, como el resto de la app).

## Límites

- No modifiques pruebas existentes ni migraciones anteriores.
- No toques `ResultDialog.tsx`, la columna `notes` ni `org_list`.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos: nada de líneas JSX kilométricas.
- `node_modules` es un enlace a la carpeta principal: no instales nada.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
npx vitest run
npx tsc -b
npx eslint src tests
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con: archivos cambiados; salida de los tres comandos; dónde se resuelve cada criterio (1–13); decisiones
propias.

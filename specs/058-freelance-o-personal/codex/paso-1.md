# Encargo para Codex · Spec 058: canal «Freelance o personal»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-058`, rama `feat/058-freelance-o-personal`.
- Lee `CLAUDE.md`, `AGENTS.md` si existe, `.specify/memory/constitution.md` y `specs/058-freelance-o-personal/spec.md`
  completa (decisiones D1–D10, historias H1–H7, requisitos RF-01–RF-09).
- Boceto aprobado (referencia visual, adáptalo a los componentes y clases Tailwind del proyecto):
  https://claude.ai/artifact/89Pwx4U9wRVPYprBBtP3sa — tres pantallas: formulario con atajos, panel de lista, mismo panel
  en el paso «Nueva persona».
- Modelos a seguir: `src/features/capture/FreelancerPicker.tsx` y `ReferrerPicker.tsx` (estilo, accesibilidad),
  `src/features/capture/ChannelPicker.tsx` (uso de `Dialog`), `src/features/capture/referrerPick.ts` (lógica pura y
  `localStorage` con try/catch).
- Se reutiliza **sin modificarlo**: `src/ui/Dialog.tsx`, `ProductPicker.tsx`, `useCatalogs.ts`, `submit_capture` y toda la
  base salvo el nombre del canal, la Planificación (`AssignmentDialog.tsx`, `freelancerView.ts`, `organization/api.ts`).

## Pruebas que ya existen y hoy fallan

- `tests/unit/broughtBy058.test.ts`: `broughtBy.ts`, `phoneHint`, `isFreelanceChannel`, `NEW_KIND_LABEL.staff`.
- `tests/unit/freelance.test.ts`: nombre nuevo del canal.
- `supabase/tests/freelance_or_staff_058_test.sql` y `channel_groups_test.sql`: el canal renombrado (QA las corre).
- `tests/e2e/capture-freelance.spec.ts`: contrato de pantalla (roles, nombres accesibles y textos exactos). QA lo corre.

Deben seguir pasando: toda la suite de Vitest (`pnpm vitest run`), en especial `referrerPick.test.ts`,
`freelancerView.test.ts`, `referrals*.test.ts`, `occupation.test.ts`.

## Qué construir

1. **Migración `supabase/migrations/20261209000100_freelance_or_staff_channel.sql`** (ya creada con un comentario):
   RF-01. Solo `update public.channels set name = 'Freelance o personal' where name = 'Freelance';`. Idempotente.
2. **`src/features/capture/freelance.ts`**: RF-02.
3. **`src/features/capture/referrerPick.ts`**: RF-03 (`staff: 'Personal'`).
4. **`src/features/capture/broughtBy.ts`** (nuevo, puro): RF-04 con las firmas exactas de la spec.
5. **`src/lib/phone.ts`**: `phoneHint` (RF-05).
6. **`src/features/capture/BroughtByPicker.tsx`** (nuevo): RF-06. Criterios que QA prueba en el navegador:
   1. Grupo `role="radiogroup"` con nombre «¿Quién trajo al cliente?» y asterisco; atajos (hasta 3, `recentOptions`) como
      radios con el nombre de la persona; si lo elegido no está entre los atajos, va primero marcado.
   2. Botón «Ver todas (N en <nombre de la sucursal>)» (N = `counts.all`; nombre de `catalogs.branches`).
   3. Debajo, lo elegido: «Freelance · DALIA NOE SORIA» / «Personal · Juan Pérez · nuevo».
   4. Panel: `Dialog` con título «¿Quién trajo al cliente?»; buscador con `aria-label="Buscar por nombre"`; filtros como
      radios «Todos · N», «Freelancers · N», «Personal · N»; lista de radios con la etiqueta del tipo a la derecha;
      `emptyText` si no hay coincidencias; botón «Agregar nueva persona» abajo.
   5. Paso 2 **en el mismo `Dialog`** (cambia `title` a «Nueva persona»; nunca otro `<dialog>` abierto): botón «←» con
      `aria-label="Volver a la lista"` que conserva lo buscado; campo «Nombre completo» (2–60, `validName`); si hay
      `similarPeople`, bloque «¿Es alguna de estas personas?» con un botón por persona que la elige y cierra; si el
      nombre ya existe exacto (`findExact`), aviso «Ya está en la lista» con botón «Elegir a <nombre>» y sin poder crear;
      `fieldset` con `legend` «Tipo» y dos radios «Freelance» (ayuda «Externo: trae clientes y no es empleado de la
      tienda») y «Personal» (ayuda «Empleado de Riber Bulma que trae un cliente»), ninguno marcado al entrar; botón
      «Agregar y elegir» deshabilitado hasta tener nombre válido y tipo.
   6. Elegir o agregar cierra el panel. Al abrirlo otra vez empieza en la lista (paso 1).
7. **`src/features/capture/CaptureForm.tsx`**: RF-07.
   1. Con «Freelance o personal» (`freelanceMode`): orden Quién trajo → Nombre completo → Celular → Producto; opciones =
      `mergeOptions(...)` filtradas con `isBroughtByKind`; error «Elige quién trajo al cliente.»; botón «Guardar venta».
      Al guardar con éxito, `pushRecent` + `saveRecent` con la persona (nombre, tipo y sucursal de registro); el
      recordatorio de nuevos (`nextRemembered`) sigue igual.
   2. Todos los canales: bloque «Canal» + nombre (+ detalle si hay) con botón «Cambiar» que abre el `ChannelPicker`; quitar
      el subtítulo de `PageTitle` y el enlace subrayado «Origen: … · Cambiar».
   3. Celular: «+591» delante del campo (visual, no cambia el valor); `phoneHint` debajo, visible desde que el campo
      pierde el foco por primera vez, en vivo después; `aria-describedby` apuntando a la ayuda. La validación al guardar
      no cambia.
   4. Botón Guardar fijo abajo (`sticky bottom-0` con fondo), visible sin bajar a 360 px; el contenido no queda tapado.
   5. Borra `FreelancerPicker.tsx` si queda sin uso (no lo usa la Planificación).
8. **`src/features/referrals/ReferrersSection.tsx`** (alta, ~línea 236): RF-08. Tipo inicial vacío, primera opción «Elige
   el tipo», guardar sin tipo muestra «Elige el tipo.» y no llama a la base. Usa `KIND_LABEL` para las etiquetas.
9. **`src/features/prospects/ProspectsPage.tsx`** (tabla ~línea 406 y tarjeta ~472): RF-09. Hook pequeño (en
   `src/features/prospects/api.ts` o junto a la página) que lee `referrers` `id, kind` sin filtrar por activo, con
   TanStack Query; muestra «<nombre> · <KIND_LABEL[kind]>».

## Límites

- No modifiques pruebas existentes (`tests/`, `supabase/tests/`) ni migraciones anteriores.
- No toques la Planificación ni las funciones SQL de reportes.
- Sin dependencias nuevas. Sin `config.toml` ni `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`, async/await. Mismo formato que los archivos vecinos (sin líneas de JSX kilométricas).
- Textos de la UI en español exactamente como en la spec y aquí.

## Cómo comprobar

No tienes Docker: QA corre la base, Playwright y el navegador.

```sh
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm size
```

Antes de entregar, relee la migración completa.

## Qué entregar

Un resumen corto con: los archivos cambiados; la salida de los comandos; dónde se resuelve cada criterio (H1–H7,
RF-01–RF-09); las decisiones propias.

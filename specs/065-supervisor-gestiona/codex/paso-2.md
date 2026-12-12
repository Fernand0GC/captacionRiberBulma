# Encargo para Codex · Spec 065 · paso 2 (D8 y D9)

Mismo lugar, rama y límites que `paso-1.md`. Lee en `spec.md` las decisiones **D8** y **D9** y la historia H2.5.
La QA independiente encontró estos dos puntos; todo lo demás del paso 1 quedó verde (pgTAP sin regresiones,
Vitest 871, tsc, lint, build, navegador).

## Pruebas que hoy fallan

- `supabase/tests/supervisor_branch_lead_test.sql` 170–172 (D8): `get_prospect` debe devolver `can_assign`:
  `true` para encargada y supervisor de la sucursal del cliente, `false` para la auxiliar responsable.
- Navegador (QA lo corre): «D8 la ficha ofrece cambiar el responsable» (selector con `aria-label="Responsable"` para
  el supervisor) y «D9 tras cambiar de usuario no aparece TRINIDAD ni sus clientes» (en el mismo navegador, la
  encargada de Trinidad abre Captaciones › Este mes, sale, entra el supervisor de Verdolago y va a Captaciones ›
  Este mes por el menú: hoy ve por un instante los clientes de Trinidad desde la caché de React Query).

## Qué construir

1. **Migración** (la misma `20261214000100_supervisor_branch_lead.sql`, al final, con `pg_temp.patch_function`):
   `get_prospect` suma `'can_assign', public.leads_branch(v.branch_id) and v.status = 'active'` junto a `can_edit`.
   `can_edit` no cambia.
2. **Ficha** (`src/features/client/ClientPage.tsx` y su tipo de datos): el selector «Responsable» y `useAssignees`
   usan `can_assign`; editar datos sigue con `can_edit`.
3. **Caché (D9)**: al cerrar sesión y cada vez que cambia el usuario autenticado (incluye «Actuar como» y su fin), se
   vacía la caché de React Query antes de mostrar pantallas del usuario nuevo. Hazlo en un solo lugar (por ejemplo
   donde vive el `QueryClient` o en `AuthProvider`), sin recargar la página. Si hay datos en IndexedDB/Dexie que
   dependan del usuario, no los toques en este paso: anótalo en tu resumen.

## Límites

Los de `paso-1.md`. No toques pruebas. Sin commit.

## Cómo comprobar

`npx vitest run`, `npx tsc -b`, `npx eslint .`. Entrega un resumen corto con archivos, fragmento SQL nuevo y dónde
se resuelve D9.

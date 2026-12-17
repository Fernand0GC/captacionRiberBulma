# Encargo para Codex · Spec 081: menú lateral con desplazamiento y grupos

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-081`, rama `fix/081-menu-lateral`.
- Lee `CLAUDE.md` y **`specs/081-menu-lateral/spec.md` completa** (D1–D5 y C1–C6 mandan).
- Archivo a tocar: `src/app/AppShell.tsx` (listas `MANAGE_NAV`/`FIELD_NAV`, `useNav`, `NavLinks`, `aside` y panel ☰).

## Prueba que ya existe y hoy falla

- `tests/unit/nav_groups_081.test.ts`: léela entera; es el contrato. Toda la suite Vitest debe seguir en verde.

## Qué construir

1. **Archivo nuevo `src/app/nav.tsx`** con lo que hoy está en `AppShell.tsx` sobre las opciones del menú:
   - `export type NavItem` (igual que hoy: `to`, `label`, `icon`, `roles?`, `allow?`).
   - `export type NavGroup = { title: string | null; items: NavItem[] }`.
   - `export function navGroupsFor(p: Pick<Profile, 'role' | 'permissions'>, acting: boolean): NavGroup[]`:
     - rol en `BRANCH_LEAD_ROLES` → los 4 grupos de D2, en ese orden, cada opción filtrada con la misma regla de hoy
       (`allow(p, acting)` si tiene `allow`, si no `roles.includes(role)`); **se omiten los grupos vacíos**.
     - otro rol → un solo grupo `{ title: null, items }` con la lista de campo de hoy, mismo orden, mismo filtro;
       si queda vacía, `[]`.
   - Las funciones `allow` hoy reciben `Profile`; ajústalas o el tipo para que acepten `Pick<Profile,'role'|'permissions'>`
     (las de `access.ts` ya usan `Who`). Sin `any`.
   - Cada opción conserva su ruta, su ícono y su regla de acceso actuales; solo cambian orden y grupo.
2. **`AppShell.tsx`**:
   - `useNav()` pasa a devolver grupos (`navGroupsFor(profile, impersonation !== null)`, `[]` sin perfil). Donde hoy
     se busca la opción actual para el título del celular (`current`), usa las opciones aplanadas.
   - `NavLinks` dibuja cada grupo: si `title` no es null, un título chico (texto pequeño, mayúsculas o versalitas,
     color tenue tipo `text-white/40`, con algo de aire arriba salvo el primero). El `<nav aria-label="Secciones">`
     se mantiene; cada grupo puede ser un `<div role="group" aria-label={title}>` o similar accesible.
     Los enlaces quedan con el mismo estilo, `aria-current` y el contador de Mis contactos.
   - **Escritorio (D1):** el `aside` sigue `h-dvh sticky`; arriba (logo + campanita) y abajo (`UserCard`) no se encogen
     (`shrink-0`); la lista en medio con `min-h-0 flex-1 overflow-y-auto` (y un poco de padding/margen negativo para que
     la sombra del ítem activo no se corte). La barra de desplazamiento debe verse discreta sobre el fondo oscuro.
   - **C4:** al cambiar de ruta (y al montar), el enlace con `aria-current="page"` hace
     `scrollIntoView({ block: 'nearest' })` dentro de la lista. No debe mover la página principal.
   - **Celular (D4/C6):** el panel ☰ usa el mismo `NavLinks` (con títulos) y sigue desplazándose como hoy.
3. Criterios que QA prueba en el navegador: C1 (1366×768 y 1440×800, Gerente y Sistemas: la rueda llega a «Reglas»,
   «Salir» siempre visible), C4 (`/reglas` directo deja «Reglas» visible y marcado), C6 (360 px sin desborde).

## Límites

- No modifiques pruebas existentes. Sin cambios en la base ni en `router.tsx`, `access.ts` ni `types.ts` salvo lo
  mínimo de tipos del punto 1.
- Sin dependencias nuevas. Sin `.env*`. Sin commit ni push.
- TypeScript estricto, sin `any`. Corre al final `corepack pnpm exec vitest run`, `corepack pnpm typecheck` y
  `corepack pnpm lint`, y deja el resultado en `specs/081-menu-lateral/codex/paso-1-log.md`.

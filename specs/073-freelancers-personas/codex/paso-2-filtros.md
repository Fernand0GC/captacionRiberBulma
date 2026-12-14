# Encargo para Codex · Spec 073 paso 2: barra de filtros en «Freelancers»

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-073`, rama `fix/073-filtros-freelancers` (sale de `main`
  `86e849c`, con la 073 ya en producción).
- Lee `specs/073-freelancers-personas/spec.md`, en especial **H6** (y D14 dentro de H6). Manda la spec.
- Archivos: `src/features/referrals/FreelancersSection.tsx`, `freelancerPeople.ts`, `ReferralsPage.tsx` (ocultar el
  selector de sucursal en `seccion=freelancers`) y `parts.tsx` si necesitas el estado de la URL.
- Modelos: filtros en la URL con `s.setSearch` como en `ContactsSection.tsx`; orden con `aria-sort` como `SortHeader`
  en `parts.tsx`; pestañas como el componente `Tabs` de `parts.tsx`; colores y botones de `src/ui`.
- **Sin cambios en la base, la migración ni los permisos.** La ficha (diálogo) no cambia.

## Pruebas que hoy fallan

- `tests/unit/freelancerView073.test.ts`: `trayCounts`, `applyFreelancerView`, `branchOptions`, `viewChips`,
  `formatJoined` y el tipo `FreelancerView` (`tray: 'all' | 'missing_ci' | 'review' | 'blocked'`, `q`, `branch: number | null`,
  `branchState: 'active' | 'removed' | null`, `sort: 'name' | 'ci' | 'joined_on'`, `dir: 'asc' | 'desc'`).
  Ojo: si lo buscado no tiene dígitos, no compares por CI ni celular (si no, todo coincide).

Deben seguir pasando: `tests/unit/freelancerPeople073.test.ts` (no borres `filterFreelancerRows`; puede quedar sin uso
en pantalla) y todo Vitest.

## Qué construir (criterios que QA prueba en el navegador)

1. Bandejas como pestañas (`role="tab"`, `aria-selected`) con estos textos exactos: «Todos (N)», «Falta CI (N)»,
   «Altas sin revisar (N)», «Bloqueados (N)».
2. Buscador `type="search"` con `aria-label="Buscar por nombre, CI o celular"` y ese placeholder, siempre visible.
3. Dos `select` con etiqueta visible: «Sucursal» (primera opción «Todas»; cada opción «NOMBRE (N)») y «En la sucursal»
   (Todos · Activo · Dado de baja).
4. Línea: «Mostrando N de M» y, si hay filtros, un botón por etiqueta de `viewChips` con texto «<label> ✕» que quita
   solo ese filtro, y «Limpiar todo».
5. Títulos Nombre, CI e Ingreso son botones de orden con flecha y `aria-sort` en el `th`; tocar de nuevo invierte.
6. URL: `bandeja`, `sucursal`, `en_sucursal`, `orden`, `dir`. El buscador NO va en la URL. Recargar conserva lo demás.
7. Columna Sucursales: etiquetas; activa en verde; dada de baja en gris tachado con `title` = motivo en español
   (`REMOVE_REASONS`, o «Bloqueado»). Sin columna «Alta nueva»: etiqueta «Nueva» junto al nombre si `needs_review`.
   Ingreso con `formatJoined`.
8. A ≤ 640 px: lista de tarjetas (cada una es un botón que abre la ficha) en vez de la tabla; la barra se apila; nada
   desborda a 360 px.
9. Sin resultados: «No hay freelancers con estos filtros.» con botón «Limpiar todo».
10. En `seccion=freelancers` no se muestra el selector de sucursal de arriba de Referidos.

## Límites

- No modifiques pruebas existentes, migraciones, `config.toml`, `.env*` ni `node_modules` (enlace).
- Sin dependencias nuevas. Sin commit ni push. TypeScript estricto, sin `any`; formato de los archivos vecinos.

## Cómo comprobar

```sh
npx vitest run --configLoader runner
npx tsc -p tsconfig.app.json --noEmit
npx eslint .
```

Entrega: archivos cambiados, salida de los comandos, dónde se resuelve cada criterio y decisiones propias.

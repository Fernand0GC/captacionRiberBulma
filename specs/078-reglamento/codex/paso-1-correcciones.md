# Correcciones de QA · Spec 078

Mismo lugar, rama y límites que `paso-1.md`. QA corrió: pgTAP `rulebook_078_test.sql` 50/50 (el resto de la suite sin
fallos nuevos atribuibles a la 078), Vitest 1019/1019, tsc y lint en verde, navegador 29/29 en lo funcional. Falta esto:

1. **Sobra `rulebook_version(p_text text)` (importante).** Existía solo porque la prueba pasaba el id como texto; QA
   ya corrigió la prueba (`::uuid`). Quita esa función, su `revoke` y su `grant` de la migración. Una sola firma:
   `rulebook_version(p_id uuid)`.
2. **Detalles de error genéricos (importante).** `src/lib/errors.ts` traduce `invalid_input` con detalle `title`,
   `body`, `group`, `empty`… para **cualquier** función de la base; una función futura con `detail = 'title'`
   mostraría el mensaje del reglamento. Usa detalles propios en la migración y en `RULEBOOK_DETAILS`:
   `rulebook_not_draft`, `rulebook_effective_from`, `rulebook_empty`, `rulebook_title`, `rulebook_body`,
   `rulebook_group`, `rulebook_position`. (La prueba busca por fragmento y sigue pasando.)
3. **Título repetido (menor).** `RulebookPage` y `RulebookEditPage` muestran el título en `PageTitle` y otra vez en un
   `h1`. Deja solo `PageTitle`, como las demás páginas.
4. **Plurales (menor).** «1 reglas» en la lista de versiones y en el contador: debe decir «1 regla» / «N reglas».
5. **Fecha en la confirmación (menor).** «¿Publicar la versión 2 desde 2026-12-19?» → `dd/mm/aaaa`.
6. **Parámetro `version` (menor).** `RulebookPage` lee la URL con `useRouterState` y un cast. Usa el patrón del
   proyecto (`useSearch`, como `src/features/referrals/parts.tsx`) para que pase por el `validateSearch` de la ruta.
7. **Líneas de JSX muy largas (menor).** Parte las líneas de más de ~130 caracteres en los dos archivos de pantalla,
   con el formato de los archivos vecinos.

No cambies nada más. Comprueba con:

```sh
corepack pnpm exec vitest run tests/unit/rulebook078.test.ts
corepack pnpm test
corepack pnpm typecheck
corepack pnpm lint
```

Entrega un resumen corto.

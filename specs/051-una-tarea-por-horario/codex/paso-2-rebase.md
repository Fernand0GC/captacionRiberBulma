# Encargo para Codex · Spec 051, paso 2: resolver conflictos con main (specs 050 y 052)

## Dónde trabajas

- Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-051`, rama `feat/051-una-tarea-por-horario`, **en medio
  de un `git rebase origin/main`**. El único archivo en conflicto es `src/features/organization/OrganizationPage.tsx`
  (5 bloques `<<<<<<<`). El resto ya se mezcló solo.
- Lado `HEAD` = main (specs 050 y 052). Lado `c46f303` = spec 051 (tuyo, paso 1).

## Qué cambió main en ese archivo (hay que conservarlo todo)

Mira `git diff d6d3483 origin/main -- src/features/organization/OrganizationPage.tsx`:
- `ReviewToggle` → `ReviewButtons` (recibe además `id={r.id}`); la prop de `CompactLine` se llama `reviewButtons`.
- `ReviewPanel` recibe `onClose={() => setOpenReview(null)}`.
- Encabezado de la tabla compacta: «Observaciones» → «Indicaciones»; en tarjetas, las notas se muestran como
  «Indicaciones: …».
- `ResultCell` muestra `resultComment(r)` (`data-testid="result-comment"`).

## Qué hacer

1. Resuelve los 5 bloques conservando **toda** la spec 051 (bloques por tarea, canal/lugar/volanteras/freelancers/
   metas/resultado/revisión/acciones por fila, «Se cruza», «Solo cruces», «+ Subcanal», sin `BatchTag`) **y** todo lo de
   main de la lista anterior. En la tabla por tarea, «Indicaciones» va por fila (son las `notes` de cada subcanal).
2. No ejecutes `git add`, `git rebase --continue` ni ningún commit: QA lo hace.
3. No toques otros archivos.

## Cómo comprobar

```sh
grep -n '^<<<<<<<\|^=======\|^>>>>>>>' src/features/organization/OrganizationPage.tsx   # sin salida
corepack pnpm exec vitest run
corepack pnpm exec tsc -b
corepack pnpm exec eslint .
```

## Qué entregar

Resumen corto: cómo resolviste cada bloque y la salida de los tres comandos.

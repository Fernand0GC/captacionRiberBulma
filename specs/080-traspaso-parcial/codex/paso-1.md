# Encargo para Codex · Spec 080: traspaso parcial de clientes

## Dónde trabajas

- Carpeta: `/Users/daniel/Documents/RB-union/worktrees/captacion-080`, rama `fix/080-traspaso-parcial`.
- Lee `CLAUDE.md`, `.specify/memory/constitution.md` y **`specs/080-traspaso-parcial/spec.md` completa** (D1–D5 y
  criterios 1–7 mandan). Contexto: D10 y H6 de `specs/074-seguimiento-strikes-exclusivo/spec.md`.
- Código actual:
  - `public.transfer_clients(uuid, text, jsonb, uuid[])` en `supabase/migrations/20261223000200_followup_strikes_transfer.sql`
    (líneas 271–337). No hay parches posteriores: esa es la versión vigente.
  - `src/features/prospects/transferRules.ts` (`transferReady`, `TRANSFER_REASON_LABEL`).
  - `src/features/prospects/TransferDialog.tsx` (contador y botón).

## Pruebas que ya existen y hoy fallan

- `tests/unit/transferPartial080.test.ts` (7 en rojo): `transferReady`, y las funciones nuevas `transferCounter` y
  `transferButtonLabel`. Léela entera: textos exactos.
- `supabase/tests/strikes_transfer_074_test.sql`: casos «080 C1/C2…» (104–109, dentro de `savepoint p080`).

Deben seguir pasando: toda la suite Vitest y el resto de `strikes_transfer_074_test.sql` (125 en verde hoy).

## Qué construir

1. **Migración `supabase/migrations/20261228000100_transfer_partial.sql`** (ya creada, solo con un comentario).
   - Encabezado con cómo deshacerla: volver a crear la función con el cuerpo de la 20261223000200.
   - `create or replace function public.transfer_clients(...)` con la **misma firma**, `security definer`,
     `search_path = ''`, y repite al final el `revoke`/`grant` de la 074.
   - Igual que hoy en todo, salvo la validación de cupos:
     - `v_total = 0` → `invalid_input`/`quotas` (sirve también para `p_quotas = '[]'`, que hoy rompería el reparto).
     - `p_reason = 'retired'` → `v_total` debe ser **igual** a los disponibles (como hoy).
     - `vacation` / `day_off` → `v_total` debe ser **menor o igual** a los disponibles.
     - Los dos chequeos (antes y después del `for update`) aplican la misma regla.
   - **Reparto**: mover solo los `v_total` primeros del orden de urgencia actual (`next_contact_at asc nulls first,
     client_created_at, id`), intercalados como hoy. **Ojo:** el bucle actual recorre todos los disponibles y el
     `while v_remaining[v_index] = 0` daría vueltas infinitas cuando se acaben los cupos; corta al llegar a
     `v_total` (por ejemplo, `limit v_total` en la consulta del reparto, o `exit` cuando `v_moved = v_total`).
   - Los que no se mueven no se tocan ni generan `assignment_events`.
2. **`transferRules.ts`**:
   - `transferReady(total, quotas, reason)`: motivo no nulo, `total > 0`, cupos enteros `>= 0`, suma `>= 1`;
     `retired` → suma `=== total`; los demás → suma `<= total`.
   - `transferCounter(sum, total, fromName, reason)` → `{ text, warning, ok }` según la prueba.
   - `transferButtonLabel(sum, total)` según la prueba (singular «1 cliente»).
3. **`TransferDialog.tsx`**:
   - El contador usa `transferCounter` (rojo si `!ok`) y, si hay `warning`, lo muestra debajo en rojo.
   - El botón usa `transferButtonLabel(sum, total)` y se activa con `transferReady`.
   - El aviso de éxito usa `result.moved` (ya lo hace).
   - El nombre de la persona es `data?.from.full_name`.

Criterios que QA prueba en el navegador (textos exactos):
1. Libre + Lissy 57 de 229 → «57 de 229 · 172 se quedan con Yasser Rodriguez», sin rojo; botón «Traspasar 57
   clientes» activo; al confirmar, «✓ 57 clientes traspasados».
2. Retirado con suma parcial → botón apagado, contador rojo y «Con Retirado se traspasan todos».
3. Suma 0 o mayor al total → botón apagado.
4. Celular de 360 px: el contador largo no desborda (puede ocupar dos líneas).

## Límites

- No modifiques pruebas ni migraciones anteriores.
- No toques `transfer_preview`, `transfer_pending`, `assign_prospects` ni otras pantallas.
- Sin dependencias nuevas; sin `config.toml` ni `.env*`; sin commit ni push.
- TypeScript estricto, sin `any`. Mismo formato que los archivos vecinos.

## Cómo comprobar

No tienes Docker: QA corre la base y el navegador.

```sh
pnpm vitest run
pnpm typecheck
pnpm lint
```

Antes de entregar, relee la migración completa buscando líneas cortadas o paréntesis sin cerrar.

## Qué entregar

Un resumen corto con los archivos cambiados, la salida de los comandos, dónde se resuelve cada criterio y las
decisiones propias.

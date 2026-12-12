# Correcciones de QA · Spec 065

Mismo lugar, rama y límites que `paso-1.md`. QA corrió: pgTAP completo (85 archivos) contra la base local con la
migración aplicada — `supervisor_branch_lead_test.sql` 122/122 y sin regresiones salvo la del punto 1; navegador 30/30.
Falta esto:

1. **`assign_prospects` cambia el error de la encargada (bloqueante).** El fragmento nuevo
   `or (p_to is not null and not public.leads_branch(v_to.branch_id))` hace que la encargada que reasigna a alguien de
   otra sucursal reciba `forbidden` en vez de `invalid_input`. Rompe `supabase/tests/agenda_reassign_test.sql`,
   prueba 5 («no se reasigna a alguien de otra sucursal»: `wanted invalid_input`, `caught forbidden`), que en `main`
   pasa. La validación de destinatario que ya existía alcanza para el supervisor (su `app_branch()` es la del
   cliente). Deja el reemplazo solo en `not public.manages_branch(r.branch_id)` → `not public.leads_branch(r.branch_id)`.

2. **`can_work_prospect` le quita algo al supervisor (importante).** La condición
   `public.app_role() <> 'field_supervisor'` saca al supervisor de la vía «el cliente me está asignado». Eso no está en
   la spec: hoy un supervisor trabaja sus clientes asignados como cualquier responsable y debe seguir así. Quita esa
   condición. **Conserva** `p_assigned is not null`: corrige un hueco previo (con responsable nulo el `if not (…)` de
   `get_prospect` no rechazaba). Anota ese hueco en tu resumen como hallazgo previo.

No cambies nada más. Comprueba con `npx vitest run`, `npx tsc -b`, `npx eslint .`. Entrega un resumen corto.

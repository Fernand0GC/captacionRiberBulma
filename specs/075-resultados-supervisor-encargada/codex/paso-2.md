# Encargo para Codex · Spec 075, paso 2: correcciones de la QA independiente

Misma carpeta y rama que el paso 1 (`/Users/daniel/Documents/RB-union/worktrees/captacion-075`). Tu migración del
paso 1 (`supabase/migrations/20261224000100_result_leads.sql`) pasa las pruebas; la QA independiente
(`codex/qa-1.log`) dejó tres correcciones. Solo estas; el resto de hallazgos quedan fuera de alcance (son previos).

1. **Guardados simultáneos (alta).** En `org_report_result`, la lectura de la asignación (el `select ... into v_branch,
   v_day, v_profile, v_result_by, v_call_list`, ver `funciones-vivas.sql` líneas 108–112) debe bloquear la fila
   (`for update`) para que el permiso y el candado se evalúen sobre la fila bloqueada. Hazlo en la misma migración, con
   otro `patch_function` cuyo texto viejo exista literalmente una sola vez. Actualiza `reverso.sql` para que siga
   devolviendo el md5 original.
2. **Exposición (media).** `org_result_by_boss` y `org_lead_result_scope` son internas: `revoke execute ... from
   public, anon, authenticated` (sin `grant`). Las usan `org_list` y `org_report_result`, que son `security definer`.
   Prueba en rojo: casos 9 de `supabase/tests/result_leads_075_test.sql`.
3. **Mensaje del candado (baja).** `src/features/organization/api.ts`, `result_locked`: hoy dice «El encargado ya
   corrigió este resultado. Si hay que cambiarlo, pídeselo.», pero también puede haberlo corregido jefatura o el
   supervisor. Nuevo texto exacto: «Otra persona ya corrigió este resultado. Si hay que cambiarlo, pídeselo a quien
   lo registró.» Si alguna prueba de `tests/` o `e2e/` busca el texto viejo, avisa en vez de cambiarla.

Límites: no modifiques pruebas ni migraciones anteriores; sin dependencias, sin commit ni push. Corre
`corepack pnpm exec tsc -b`, `corepack pnpm lint` y `corepack pnpm exec vitest run` si tu sandbox lo permite.

Entrega: resumen corto con archivos cambiados y salida de comandos.

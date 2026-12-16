# QA independiente · Spec 075 (solo lectura, no edites archivos)

Carpeta `/Users/daniel/Documents/RB-union/worktrees/captacion-075`, rama `feat/075-resultados-supervisor-encargada`,
HEAD `32c6c86` + cambios sin commit (`git status`, `git diff`, archivos nuevos en `specs/075-…`, la migración
`supabase/migrations/20261224000100_result_leads.sql` y `supabase/tests/result_leads_075_test.sql`).

Lee `specs/075-resultados-supervisor-encargada/spec.md` (criterios y D1–D4) y `codex/funciones-vivas.sql`
(definiciones de producción). Revisa como auditor de permisos, sin confiar en el resumen del implementador:

1. ¿La migración cumple cada criterio y decisión? ¿Abre algo de más (otra sucursal, otros roles, días fuera de
   hoy/ayer, cuentas inactivas, «Actuar como», volantera/auxiliar)? ¿Cierra algo que antes se podía?
2. Zona horaria y bordes de medianoche; valores nulos (`app_branch()` nulo, `result_by` nulo, perfil borrado).
3. Coherencia entre `org_list.can_set_result` y la guarda de `org_report_result` (botón visible ⇔ guardado permitido).
4. `security definer`, `search_path`, revoke/grant; ¿las funciones nuevas filtran información sensible a quien las llame?
5. `reverso.sql`: ¿deja todo como estaba?
6. Las pruebas: ¿cubren los criterios? ¿Los cambios a `plan_permission_053_test.sql` y `own_result_test.sql` son
   cambios de contrato justificados por la spec y no ocultan una regresión?
7. Otras funciones de la base o del front que dependan de la regla vieja (busca `org_report_result`, `can_set_result`,
   `result_locked`, `org_set_result` en `src/` y `supabase/`).

Entrega: veredicto (APROBADO / CON HALLAZGOS), y por hallazgo: severidad, archivo:línea, reproducción y criterio.

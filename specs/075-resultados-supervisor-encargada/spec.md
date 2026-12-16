# Especificación: Supervisor y encargada registran resultados de su sucursal (hoy y ayer)

**Rama**: `feat/075-resultados-supervisor-encargada` · **Creada**: 2026-12-16 · **Estado**: Implementada y verificada en local (2026-12-16), sin commit ni producción.

**Origen**: observación de Ventas (2026-12-16): «darle la opción a las encargadas y supervisores para responder el
resultado de las activaciones». Caso: Rene Chayana (supervisor, sucursal 4) no puede cargar el resultado de
«Volanteras semáforos» de la volantera Ana Paula Chayana, que queda «Pendiente». Las volanteras no registran en la
app (de 33 asignaciones con meta desde el 08/12, solo 4 tienen resultado, todas cargadas por otra persona).
Desde la 053 la tienda registra solo **su** resultado de hoy; ningún supervisor ni encargada tiene «Planificar».

## Qué resuelve

El supervisor (`field_supervisor`) y la encargada (`branch_manager`) registran o corrigen el resultado de cualquier
asignación de **su** sucursal (`app_branch()`) de **hoy o ayer** (America/La_Paz), sin el permiso «Planificar» y sin
poder crear, editar, copiar ni quitar tareas. Usa el botón «Resultado» y el diálogo que ya existen.

## Decisiones

- **D1 · Hoy y ayer.** La actividad de la tarde termina tarde y el resultado llega al día siguiente. Anteayer y antes,
  y días futuros: siguen como hoy (jefatura o «Planificar» + «Editar días pasados»). Aprobado por el usuario 2026-12-16.
- **D2 · Por rol, solo su sucursal**, cuenta activa. No se toca `manages_org`, `org_can_replan` ni `org_set_result`
  (versión vieja que la app no usa).
- **D3 · Candado.** Supervisor y encargada pueden pisar un resultado cargado por cualquier persona salvo si lo cargó
  jefatura (`sales_lead`, `general_manager`, `admin`): ahí sigue `result_locked` (se conserva B8 de la 053). Confirmado
  por el usuario 2026-12-16. El
  auxiliar sigue bloqueado si otro corrigió (039).
- **D4 · Sin pantalla nueva.** El botón sale de `can_set_result` de `org_list`.
- Reemplaza, para supervisor y encargada, la regla B6/B7 de la 053 («solo su resultado de hoy»).

## Criterios de aceptación (aprobados 2026-12-16)

1. Rene (supervisor, suc. 4) ve «Resultado» en la tarea de hoy de la volantera, guarda «30» con comentario y la fila
   muestra número y comentario.
2. Igual con una asignación de ayer.
3. La encargada corrige un resultado que cargó la auxiliar: queda a su nombre.
4. Después la auxiliar sigue bloqueada (`result_locked`).
5. Sin botón y `forbidden`: anteayer o antes, mañana, otra sucursal, cuenta desactivada. Lo corregido por jefatura:
   sin botón y `result_locked`.
6. El supervisor sigue sin «Editar», «✕», «+ Subcanal»; la base le rechaza crear y quitar.
7. Si la base rechaza el guardado, se ve el mensaje y no se guarda.
8. Sin regresiones: auxiliar solo lo suyo de hoy; jefatura igual.

## Pruebas

- `supabase/tests/result_leads_075_test.sql` (34 casos, nueva).
- `supabase/tests/plan_permission_053_test.sql`: B6 y B7 cambian de contrato (marcados «(075)»).

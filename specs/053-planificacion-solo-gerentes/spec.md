# Spec 053 · Planificación solo para gerentes (casilla «Planificar» por persona)

**Rama**: `feat/053-planificacion-solo-gerentes` · **Creada**: 2026-12-07 · **Estado**: en desarrollo (TDD, Codex programa).

**Origen**: directriz de gerencia del 2026-12-07: «quitar permiso a planificación a los de tienda; solo los gerentes de
ventas pueden verlo». Precisado con el usuario: la tienda ejecuta y revisa, pero no planifica.

## Decisiones

- **D1 · Planificar** (crear, editar, copiar, quitar tareas, agregar subcanal o freelancer, lista para asignar): jefe de
  ventas en sus sucursales, gerente y Sistemas. Encargada y supervisor **solo con el permiso por persona `plan`**
  («Planificar»), en su sucursal. Nadie de tienda lo tiene al empezar.
- **D2 · Revisar** (ver las tareas de la sucursal, dar visto, «visto a todo», observar): encargada y supervisor de la
  sucursal, más quienes planifican. Sigue sin poder firmar la propia tarea. Reemplaza D3 de la 049.
- **D3 · Resultado propio**: auxiliar, supervisor y encargada registran el resultado de **su** tarea de **hoy** (amplía
  la 039, que era solo del auxiliar). El de otra persona o el de días pasados: solo quien planifica. `result_locked`
  igual que en la 039.
- **D4 · «Editar días pasados» (`replan_past`) depende de «Planificar»**: sin `plan` no da nada. No se juntan.
- **D5 · Responder observaciones**: la persona de la tarea, igual que en la 049.
- **D6 · Pantalla**: la misma `/planificacion`. El auxiliar sigue con «Mi plan» (solo lo suyo). Encargada y supervisor
  ven la sucursal en modo revisión: sin «Nueva», «Editar», «Quitar», «Copiar día» ni selección para editar.
  Calendario y «Planificación anterior» sin cambios.
- Reemplaza: 018 (encargada y supervisor editan hoy) y el alcance de `manages_org` de la 003.

## Criterios de aceptación (aprobados por el usuario el 2026-12-07)

A. Planificar
1. Jefe de ventas, gerente y Sistemas crean, editan, copian y quitan igual que hoy.
2. Encargada o supervisor sin «Planificar»: la base responde `forbidden` a crear, editar, copiar, quitar, agregar
   subcanal/freelancer y `org_staff`; `org_list` devuelve `can_manage = false` y `can_replan = false`.
3. Con «Planificar»: su sucursal como antes (hoy y futuro); otra sucursal `forbidden`.
4. Con «Editar días pasados» pero sin «Planificar»: días pasados `forbidden`.

B. Resultados
5. Auxiliar, supervisor y encargada registran el resultado de su tarea de hoy; «Registrado por» a su nombre.
6. Sin «Planificar», el resultado de otra persona: `forbidden` (y `can_set_result = false` en `org_list`).
7. Su tarea de un día pasado: `forbidden`.
8. Después de la corrección del jefe: `result_locked`.

C. Visto y observaciones
9. Encargada y supervisor sin «Planificar» ven todas las tareas de su sucursal, dan visto, «visto a todo» y observan.
10. Nadie firma su propia tarea. 11. Auxiliar y encargada de otra sucursal: `forbidden`.
12. La persona de la tarea responde las observaciones.

D. Pantalla
13. Auxiliar: «Mi plan». Encargada y supervisor: Planificación de su sucursal sin botones de planificar. Volantera: no.
14. Calendario e historial sin cambios.

E. Casilla «Planificar» en `/permisos`
15. Quien da permisos (Sistemas, gerente, jefe de ventas en sus sucursales) marca y desmarca «Planificar»; vale al
    instante, sin volver a entrar.
16. Auxiliar y volantera: no aparece y la base responde `invalid_input` (`role`).
17. Un cambio de rol apaga el permiso (regla de la 029).

F. Errores y datos
18. Un `forbidden` se muestra con mensaje claro, sin datos a medias.
19. En producción nadie de tienda empieza con «Planificar»; no se borra ni cambia ningún dato.

## Pruebas

- `supabase/tests/plan_permission_053_test.sql` (pgTAP, 46): A1–A4, B5–B8, C9–C12, E15–E16.
- `tests/unit/plan_permission_053.test.ts` y `tests/unit/permissions.test.ts` (orden de casillas).
- QA en el navegador: criterios 13, 15 y 18.

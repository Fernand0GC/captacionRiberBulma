# Spec 068 · Ocultar los «Sin interés» de los paneles de gestión
Pedido: 2026-12-12, área de captación (Mayita Salinas, vía Daniel): «los clientes que no están interesados deben salir
del sistema de una vez y no esperar al mes». Aprobado por el Product Owner el 2026-12-12.

## Problema
Al cerrarse un cliente como «No le interesa» la ficha pasa a `lost` en el acto y sale de «Mis contactos». Pero en los
paneles de gestión sigue apareciendo mientras el rango de fechas lo incluya (normalmente el mes):
- **Seguimientos** (`FollowupStatusView`, RPC `list_followup_status`): la pestaña «Todos» incluye a los `lost`.
- **Clientes asignados** de Actividad (`AssignedPanel`, RPC `list_agent_assigned`): solo se ocultan a mano (spec 021).

## Decisiones (Product Owner)
- D1 · **Ocultar, no borrar.** No se borra ni modifica ninguna ficha, contacto ni historial.
- D2 · Se oculta **todo el grupo Sin interés** (`stage = 'lost'`, cualquier motivo: No le interesa, Rechazado,
  Número equivocado, No contesta 3 intentos).
- D3 · Seguimientos: fuera de «Todos», con nota «sin contar Sin interés»; la pestaña «Sin interés» sigue igual.
- D4 · Clientes asignados: oculto calculado al consultar (`auto_hidden = stage_now = 'lost'`), sin guardar marcas.
  Se ven con «Ver ocultos», con etiqueta «Sin interés» y sin botón «Mostrar». Al reabrirse, reaparecen solos.
- D5 · Las métricas no cambian: embudo, Actividad, rendimiento, `summary`, `total` de asignados y conteos por pestaña
  (salvo `todos`, que por D3 deja de sumar Sin interés).
- Fuera de alcance: «Mis contactos», «Ver cerrados anteriores», Dashboard.

## Criterios de aceptación
1. Seguimientos sin pestaña (`tab` nulo): filas y `total` sin `lost`; `by_tab.todos` sin `lost`; demás `by_tab` igual.
   En pantalla, junto al total de «Todos», la nota «sin contar Sin interés».
2. Pestaña «Sin interés»: los `lost` de todos los motivos, con el filtro por motivo existente.
3. El cierre se refleja al actualizar, sin esperar a fin de mes.
4. Clientes asignados: fila `lost` con `hidden = true` y `auto_hidden = true` sin marca en `assigned_hidden`.
5. Con «Ver ocultos»: aparece con etiqueta «Sin interés» y sin botón Ocultar/Mostrar. El ocultado a mano conserva
   «Oculto» y «Mostrar».
6. `hidden_total` los cuenta; `contacted_visible` (aviso «¿ocultar los ya contactados?») no. `hide_assigned_contacted`
   no inserta marcas para filas `lost`.
7. Reabierto (contacto nuevo sobre el cerrado): vuelve a «Todos» y a la lista visible de asignados.
8. Métricas iguales (D5).
9. Permisos sin cambios: auxiliar y captador reciben `forbidden`; cada jefa solo sus sucursales.
10. Error de consulta: el panel muestra el error existente, nunca una lista vacía.

## Pruebas
- `supabase/tests/hide_lost_068_test.sql` (pgTAP, 24, nueva).
- `supabase/tests/followup_status_test.sql`: 10 aserciones ajustadas a D3 (todas marcadas «068»).
- `tests/unit/hideLost068.test.ts` (Vitest, nueva).

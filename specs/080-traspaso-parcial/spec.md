# Spec 080 · Traspaso parcial de clientes

- Proyecto: Captación (`captacionRiberBulma`). Ajusta la **074** (D10, H6.2, H6.9).
- Origen: observación de ventas 2026-12-17. Al traspasar los 229 clientes de Yasser Rodriguez (motivo «Libre") se quiso
  pasar 57 a Lissy Medina y el botón no se activó: «NO DEJA PASAR CLIENTES PARCIALES, SOLO LA TOTALIDAD».
- Aprobado por el usuario 2026-12-17 (incluye Vacaciones).

## Problema

La 074 exige que la suma de «Recibe» sea igual al total de clientes a mover (pantalla: `transferReady`; base:
`transfer_clients` → `invalid_input`/`quotas`). Para mover una parte había que destildar uno por uno los que se quedan
(172 de 229), algo que en la práctica nadie hace.

## Decisiones

- **D1 · Parcial con «Vacaciones» y «Libre».** La suma de «Recibe» puede ir de **1** al total. Los clientes que no se
  reparten **se quedan con la persona** que se va. Motivo: en ambos casos la persona vuelve.
- **D2 · «Retirado» mueve todo.** Con «Retirado» la suma debe dar el total, como en la 074: un retirado no puede
  quedarse con clientes.
- **D3 · Se mueven los más urgentes.** Con N cupos se mueven los **N primeros** del orden de urgencia de la 074
  (`next_contact_at` ascendente, sin fecha primero; luego `client_created_at`, `id`), intercalados entre quienes
  reciben como hoy. Los menos urgentes se quedan.
- **D4 · Destildar sigue igual.** Los destildados se quedan con la persona y no cuentan en el total. La propuesta
  automática al marcar receptores sigue repartiendo el total; la persona baja los números a mano.
- **D5 · Concurrencia.** En parcial ya no se exige que la suma coincida con la cartera; se rechaza pedir **más** de los
  que hay en ese momento (con el bloqueo `for update` de la 074). Con «Retirado» se mantiene la igualdad exacta.

## Criterios de aceptación

1. **Dado** Yasser con 229 clientes y el motivo **Libre**, **cuando** se marca a Lissy y se escribe 57, **entonces** el
   contador dice «57 de 229 · 172 se quedan con Yasser Rodriguez» (sin rojo) y el botón dice **«Traspasar 57
   clientes»**, activo.
2. **Cuando** confirma, Lissy recibe los 57 más urgentes, los 172 siguen con Yasser, hay un evento por cliente movido
   y el aviso dice «✓ 57 clientes traspasados». **Vacaciones** funciona igual.
3. **Dado** el motivo **Retirado** y una suma menor al total, **entonces** el botón queda apagado, el contador en rojo
   y debajo «Con Retirado se traspasan todos».
4. **Dado** una suma 0 o mayor al total, el botón queda apagado; si la pantalla se lo salta, la base responde
   `invalid_input`/`quotas` y no mueve nada.
5. Destildar clientes y la propuesta automática funcionan como en la 074.
6. Permisos sin cambios: auxiliar u otra sucursal → `forbidden`.
7. Si la base rechaza, el mensaje aparece en el diálogo, que no se cierra, y no se mueve ningún cliente.

## Pruebas

- `tests/unit/transferPartial080.test.ts`: `transferReady`, `transferCounter`, `transferButtonLabel`.
- `supabase/tests/strikes_transfer_074_test.sql`: casos «080 …» (parcial en savepoint, Retirado, 0 y más de los que hay).
- `tests/unit/strikesTransfer074.test.ts`: H6.2 pasa a usar «Retirado» para la suma menor al total.

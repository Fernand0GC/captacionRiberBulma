# Spec 063 · Resultado «Rechazado» en el seguimiento

Pedido: 2026-12-12, área de captación (vía Daniel). Aprobado por el Product Owner el 2026-12-12.
Maqueta aprobada: https://claude.ai/artifact/T2deXVsy7CMS2716ZiQWbf

## Problema
En el diálogo de seguimiento no hay forma de marcar a un cliente que la tienda no quiere atender (moroso u otro motivo).
Hoy se cierra como «No le interesa» o «Número equivocado», que no es verdad y mezcla los números. La observación es opcional.

## Decisiones (Product Owner)
- D1 · Motivo en lista corta: **Cliente moroso** (`debtor`) u **Otro** (`other`).
- D2 · Observación: opcional con «Cliente moroso»; **obligatoria** con «Otro» (sin contar espacios).
- D3 · La ficha rechazada **se puede reabrir** (ciclo nuevo), igual que «No le interesa». Solo «Número equivocado» queda cerrado para siempre.
- D4 · Lo pueden usar todos los que hoy registran seguimiento, con las mismas reglas de alcance (`can_work_prospect`).
- D5 · Cierra la ficha como `lost` con motivo de cierre «Rechazado: cliente moroso» o «Rechazado: otro». Cuenta como contacto efectivo.

## Criterios de aceptación
1. Botón «Rechazado» en el grupo «Sin interés», con los tres medios.
2. Al elegirlo aparece «Motivo del rechazo *» (Cliente moroso / Otro). Sin motivo, Guardar deshabilitado. Con «Otro», Guardar deshabilitado hasta escribir la observación, y el rótulo dice «(obligatoria: explica el motivo)».
3. La base exige lo mismo: `add_followup` rechaza con `invalid_input`; la tabla `followups` tiene checks que lo exigen aunque se escriba directo.
4. Rechazo válido: etapa `lost`, motivo de cierre según D5, sin próxima fecha, `effective = true`. Aviso «✓ Rechazado → Sin interés».
5. Aparece en «Ver cerrados anteriores» y se le puede registrar un contacto nuevo.
6. Permisos: quien no puede trabajar la ficha recibe `forbidden` (supervisor sobre una ficha asignada a otra persona, encargado de otra sucursal).
7. Si el guardado falla, el diálogo queda abierto con el error y no se pierde lo escrito.
8. Historial de la ficha: «Rechazado · Cliente moroso» (u «Otro») con la observación.
9. Filtro «Resultado» de Gestión acepta `rejected`.

## Pruebas
- `supabase/tests/rejected_063_test.sql` (pgTAP, 25).
- `tests/unit/rejected063.test.ts` (Vitest).

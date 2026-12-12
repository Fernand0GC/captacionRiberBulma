# Spec 067 · «Gerente:» en vivo con la gerente nacional de la sucursal

**Rama**: `fix/067-gerente-nacional` · **Creada**: 2026-12-12 · **Estado**: pruebas en rojo, encargo a Codex.

**Origen**: observación de ventas del 2026-12-12: en Planificación, la sucursal Cobija dice «Gerente: Fabricio Vaca
Claure» y debe decir la gerente nacional asignada a la sucursal. «Favor corregir en todas las sucursales.»

## Causa

`org_list` devuelve `'lead', l.full_name` con `left join public.profiles l on l.id = a.lead_id`. `lead_id` se guarda al
crear o copiar cada asignación con `branch_lead(branch)`, que elige **un** `sales_lead` activo de la sucursal por orden
alfabético (`order by full_name limit 1`). Resultado: gana el primero por nombre y el dato queda congelado aunque la
sucursal cambie de nacional.

## Gerentes nacionales (Excel de planificación, spec 003)

| Gerente | Sucursales |
|---|---|
| Jessica Margareth Cortez Sandoval | Verdolago, San José |
| María Isabel Aparicio Vargas | Cobija, Santa Cruz |
| María Isabel Vega de Butto | Guayaramerín, San Borja |
| Katsuko Chávez Wiess | Trinidad, San Ignacio, Rurrenabaque, Reyes |

En Captación son usuarios `sales_lead` con sus sucursales en `profile_branches` (se verifica en producción al pase).

## Decisiones (aprobadas por el usuario 2026-12-12)

- D1. «Gerente» = todos los `sales_lead` **activos** que hoy tienen la sucursal en `profile_branches`, leídos al listar.
- D2. Si hay más de uno, se muestran todos en orden alfabético separados por « · » (caso raro: pocas nacionales, una
  por sucursal). Si no hay ninguno, `lead` = null y la app muestra «Sin gerente».
- D3. `lead_id` sigue en la tabla y se sigue guardando; no se usa para mostrar. No se borra (sin beneficio, más riesgo).
- D4. Sin cambios de permisos ni de app: encabezado, filtro «Gerente» y Excel ya leen `lead` de `org_list`.

## Criterios de aceptación

1. Cobija con María Isabel Aparicio (`sales_lead` activa) → «Gerente: María Isabel Aparicio Vargas».
2. Asignación con `lead_id` viejo (también de días pasados) → muestra la nacional de hoy.
3. Dos `sales_lead` activos en la sucursal → ambos, alfabético, « · ».
4. Sin nacional activa (ninguna, dada de baja u otro rol) → `lead` null → «Sin gerente».
5. Filtro de columna «Gerente» y Excel muestran lo mismo que el rótulo.
6. Permisos iguales: cada rol ve solo sus sucursales.
7. Sin nacional la planificación carga igual.

## Pruebas

- `supabase/tests/branch_lead_live_067_test.sql` (10): en rojo 2, 3, 4, 5, 6, 8 antes del cambio.
- Sigue verde `org_assignments_test.sql` («el gerente a cargo se copia solo» = Jefe de Ventas Prueba).
- e2e `tests/e2e/organization.spec.ts:55` y `:451` siguen esperando «Gerente: Jefe de Ventas Prueba».

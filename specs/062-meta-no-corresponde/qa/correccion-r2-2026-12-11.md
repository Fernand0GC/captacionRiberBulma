# Corrección R2 · concurrencia de D7 en org_upsert

Fecha: 2026-12-11. Base: `09c4f1f` (R1 ya en commit). Prueba y QA: Claude. Código: Codex (`codex/paso-3-r2.md`).

**TERMINADO: R2 reproducido en rojo y corregido en local. Sin commit, push ni producción.**

## El problema
`org_upsert` leía la tarea antes de tomar el candado del día y con esa lectura decidía D7 (clave ausente conserva
N/C), notas, volanteras y freelancers. Si otra sesión cambiaba la tarea mientras esta esperaba el candado, se
guardaba con el estado viejo.

Caso reproducido: tarea N/C; la sesión B le pone meta 5 con el candado tomado; la sesión A (app publicada, sin
`goal_na` y sin meta) espera y luego **guarda la tarea como N/C y borra la meta 5 sin error**.

## Cambio
`supabase/migrations/20261211000100_goal_not_applicable.sql`, solo `org_upsert`, rama de edición: lee sucursal y
día, toma `pg_advisory_xact_lock` y recién entonces lee la fila vigente (`v_old`) para permisos, D7 y campos
conservados. La creación no cambia. Se editó la migración 062 en su lugar porque no está en producción.

## Evidencia
- `qa/r2-concurrencia.sh` (dos sesiones psql reales, base local):
  - Antes: salida 1 en 3/3 corridas (`r2-rojo-*.log`): tarea final `null|true`.
  - Después: salida 0 en 3/3 + corrida final (`r2-verde-final.log`): A esperó 2 s, `invalid_input` con
    `DETAIL: goal`, tarea final `5|false`.
- pgTAP, 81 archivos, con la función anterior y con la nueva: **resultados idénticos** (`pgtap-antes.txt`,
  `pgtap-nueva.txt`). 062: 43/43 y 4/4. Los 9 archivos con fallos ya fallaban antes (datos locales ajenos).
- `pnpm test` 852/852 · `tsc -b` · `pnpm lint` (Codex) aprobados.
- Base local: `org_upsert` quedó con la versión nueva.

## Observación menor
Al editar, el candado se toma antes del control de permisos (`org_can_replan`). Quien no tiene permiso lo retiene
solo el instante hasta su error; sin efecto práctico.

## Pendientes ajenos a R2
Contratos null/Cobros, sesiones antiguas de la PWA, validación D6 y procedimiento de pase/reversión
(`revision-produccion-2026-12-11.md`).

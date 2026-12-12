# QA 064 · 2026-12-12

## pgTAP antes de la migración
copy_day_notes_064: 13 ok, 10 not ok, 0 err
ajustes_ventas_3: 12 ok, 0 not ok, 0 err
day_close: 7 ok, 14 not ok, 0 err
one_task_per_slot: 36 ok, 0 not ok, 0 err
call_list_056: 40 ok, 0 not ok, 0 err
goal_not_applicable_062: 43 ok, 0 not ok, 0 err
goal_na_null_062: 12 ok, 0 not ok, 0 err
freelancers_assignment: 15 ok, 0 not ok, 0 err
shift_hours_054: 20 ok, 0 not ok, 0 err
share_goal_required: 13 ok, 0 not ok, 0 err
plan_permission_053: 48 ok, 0 not ok, 0 err

## pgTAP después (con ajustes_ventas_3 y one_task_per_slot actualizados por RF-6403)
copy_day_notes_064: 23 ok, 0 not ok, 0 err
ajustes_ventas_3: 12 ok, 0 not ok, 0 err
day_close: 7 ok, 14 not ok, 0 err
one_task_per_slot: 36 ok, 0 not ok, 0 err
call_list_056: 40 ok, 0 not ok, 0 err
goal_not_applicable_062: 43 ok, 0 not ok, 0 err
goal_na_null_062: 12 ok, 0 not ok, 0 err
freelancers_assignment: 15 ok, 0 not ok, 0 err
shift_hours_054: 20 ok, 0 not ok, 0 err
share_goal_required: 13 ok, 0 not ok, 0 err
plan_permission_053: 48 ok, 0 not ok, 0 err

day_close: 14 fallas ya existían antes (datos locales ajenos), sin cambio.

## App
Vitest 858/858 (72 archivos) · tsc -b OK · eslint OK

## Navegador (qa-navegador.mjs, gerente, Verdolago hoy+50 → hoy+51)
8/8 criterios OK a 1280 y 360 px. Los 2 «errores de consola» son 403 de fuentes Fredoka servidas desde el node_modules enlazado fuera del worktree (fs.allow de Vite): ambiente de QA, no código.
Capturas: planificacion-1280.png, planificacion-360.png. Datos de QA borrados (DELETE 6).
